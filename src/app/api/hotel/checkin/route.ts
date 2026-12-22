import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { sendMetaWhatsAppTemplate } from '@/lib/whatsapp';
import { sendBookingConfirmationEmail } from '@/lib/mail';
import { LOCK_TX } from '@/lib/db-lock';
import { StayError, checkInRooms, lockRoomInventory } from '@/lib/hotel/stay-service';
import { canAccessProperty } from '@/lib/property-access';
import { checkRoomAvailability } from '@/server/services/availability.service';

function generateWiFiPassword(roomNumber: string): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let randomPart = '';
  for (let i = 0; i < 4; i++) {
    randomPart += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${roomNumber}-${randomPart}`;
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    let propertyId = body.propertyId || (await resolveAdminProperty(session, prisma));

    if (propertyId) {
      const prop = await prisma.property.findUnique({
        where: { id: propertyId },
        select: { hmsEnabled: true, type: true, organizationId: true },
      });
      if (prop && !prop.hmsEnabled && prop.type !== 'HOTEL') {
        const hotelProp = await prisma.property.findFirst({
          where: {
            organizationId: prop.organizationId || session.organizationId,
            OR: [{ hmsEnabled: true }, { type: 'HOTEL' }],
          },
          select: { id: true },
        });
        if (hotelProp) {
          propertyId = hotelProp.id;
        }
      }
    }

    if (!propertyId) {
      return apiError(new Error('No property context found.'), 400);
    }
    if (!(await canAccessProperty(session, propertyId, prisma))) {
      return apiError(new Error('You do not have access to this hotel.'), 403);
    }

    const {
      reservationId,
      guestId,
      roomId,
      expectedCheckoutAt,
      kycData,
      walkInData,
    } = body;

    // Strict validation: Room ID and expected checkout are mandatory (C1, H3)
    if (!guestId || !roomId || !expectedCheckoutAt) {
      return apiError(new Error('Guest ID, Room assignment, and Expected Checkout date are strictly required.'), 400);
    }

    // Verify room exists and is not occupied
    const room = await prisma.room.findUnique({
      where: { id: roomId },
      include: { roomType: { select: { baseRate: true } } },
    });

    if (!room || room.propertyId !== propertyId) {
      return apiError(new Error('Selected room not found.'), 404);
    }
    if (reservationId) {
      const r = await prisma.reservation.findFirst({ where: { deletedAt: null, id: reservationId }, select: { propertyId: true } });
      if (!r || r.propertyId !== propertyId) return apiError(new Error('Reservation not found.'), 404);
    }
    // C14: the room must not be booked by another guest for these nights
    {
      const avail = await checkRoomAvailability({
        propertyId, roomId, checkIn: new Date(), checkOut: new Date(expectedCheckoutAt),
        ...(reservationId ? { excludeReservationId: reservationId } : {}),
      });
      if (!avail.available && avail.reason !== 'Check-out date must be after check-in date') {
        return apiError(new Error(`This room is booked by another guest for these dates: ${avail.reason || ''}`.trim()), 409);
      }
    }

    const activeOccupant = await prisma.checkIn.findFirst({
      where: { roomId, status: 'ACTIVE' },
    });

    if (activeOccupant || room.status === 'OCCUPIED') {
      return apiError(new Error(`Room ${room.roomNumber} is already occupied. A second guest cannot be checked in.`), 409);
    }

    // Verify Guest details & KYC (H3)
    const existingGuest = await prisma.guest.findUnique({ where: { id: guestId } });
    const mb = (body.mobile || body.guestMobile || body.phone || kycData?.mobile || existingGuest?.mobile || '').trim();
    const cleanMobile = mb.replace(/[^0-9]/g, '');

    if (!cleanMobile || cleanMobile === '0000000000' || cleanMobile.length < 10) {
      return apiError(new Error('A valid 10-digit guest mobile number is required for check-in.'), 400);
    }

    const idType = (kycData?.idType || body.idType || existingGuest?.idType || '').trim();
    const idNumber = (kycData?.idNumber || body.idNumber || existingGuest?.idNumber || '').trim();

    if (!idType || !idNumber || idNumber.length < 4) {
      return apiError(new Error('Guest KYC (ID Type & valid ID Number) is strictly required to check-in.'), 400);
    }

    // Update guest KYC details if sent
    const gUpdate: any = {};
    if (idType) gUpdate.idType = idType;
    if (idNumber) gUpdate.idNumber = idNumber;
    if (mb) gUpdate.mobile = mb;
    const em = body.email || body.guestEmail || kycData?.email;
    if (em) gUpdate.email = String(em).trim();
    const addr = kycData?.address || body.address || body.guestAddress;
    if (addr) gUpdate.address = String(addr).trim();
    const nat = kycData?.nationality || body.nationality || body.guestNationality;
    if (nat) gUpdate.nationality = String(nat).trim();

    if (Object.keys(gUpdate).length > 0) {
      await prisma.guest.update({
        where: { id: guestId },
        data: gUpdate,
      }).catch(() => null);
    }

    if (kycData?.documentUrl) {
      await prisma.guestDocument.create({
        data: {
          guestId,
          documentType: kycData.documentType || idType || 'ID_PROOF',
          documentUrl: kycData.documentUrl,
          verified: true,
        },
      }).catch(() => null);
    }

    const wifiPassword = generateWiFiPassword(room.roomNumber);
    // Everything below is saved together or not at all, and one check-in at a time per hotel
    const { finalReservationId, checkIn, folio, roomRentTotal } = await prisma.$transaction(async (tx: any) => {
      await lockRoomInventory(tx, propertyId);
      const avail = await checkRoomAvailability({
        propertyId, roomId, checkIn: new Date(), checkOut: new Date(expectedCheckoutAt), db: tx,
        ...(reservationId ? { excludeReservationId: reservationId } : {}),
      });
      if (!avail.available && avail.reason !== 'Check-out date must be after check-in date') {
        throw new StayError(`This room is booked by another guest for these dates: ${avail.reason || ''}`.trim());
      }

      let stayId = reservationId as string | undefined;
      if (!stayId) {
        // Walk-in reservation. With no typed rate the room's own price applies.
        const isComplimentary = Boolean(walkInData?.isComplimentary);
        const rate = isComplimentary ? 0 : Number(walkInData?.ratePerNight || room.customRate || room.roomType?.baseRate || 0);
        const walkInAdvance = Number(walkInData?.advanceAmount || 0);
        if (!isComplimentary && !(rate > 0)) {
          throw new StayError('Room tariff must be greater than ₹0 (unless marked complimentary).', 400);
        }
        if (!(walkInAdvance >= 0)) throw new StayError('Advance cannot be negative.', 400);
        const nights = Math.max(1, Math.round((new Date(expectedCheckoutAt).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)));
        const rent = rate * nights;
        const walkInRes = await tx.reservation.create({
          data: {
            propertyId,
            guestId,
            bookingNo: `WALK-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`,
            arrivalDate: new Date(),
            departureDate: new Date(expectedCheckoutAt),
            adults: Number(walkInData?.adults || 1),
            children: Number(walkInData?.children || 0),
            roomTypeId: room.roomTypeId,
            assignedRoomId: roomId,
            status: 'CONFIRMED',
            totalAmount: rent,
            advanceAmount: walkInAdvance,
            dueAmount: Math.max(0, rent - walkInAdvance),
            waiveBill: isComplimentary,
            rooms: {
              create: {
                roomId,
                ratePerNight: rate,
                adults: Number(walkInData?.adults || 1),
                children: Number(walkInData?.children || 0),
              },
            },
          },
        });
        stayId = walkInRes.id as string;
      }

      const stay = await checkInRooms(tx, {
        reservationId: stayId,
        guestId,
        roomIds: [roomId],
        expectedCheckoutAt: new Date(expectedCheckoutAt),
        wifiPassword,
        advanceMode: walkInData?.advancePaymentMode,
      });
      return { finalReservationId: stayId, checkIn: stay.checkIns[0], folio: stay.folio, roomRentTotal: Number(stay.folio?.totalCharges || 0) };
    }, LOCK_TX);

    const propInfo = await prisma.property.findUnique({
      where: { id: propertyId },
      select: { name: true, hotelWifiName: true, whatsAppEnabled: true },
    });

    // Send Confirmation Email with Allotted Room Number at Check-In
    const guestEmailToSend = (em ? String(em).trim() : '') || existingGuest?.email || '';
    if (guestEmailToSend && guestEmailToSend.includes('@')) {
      try {
        const resDetails = await prisma.reservation.findUnique({
          where: { id: finalReservationId },
          include: {
            roomType: { select: { name: true } },
            rooms: { include: { room: { select: { roomNumber: true } } } },
          },
        });
        const allottedNumbers = Array.from(
          new Set(
            [
              room.roomNumber,
              ...((resDetails?.rooms || []).map((r: any) => r.room?.roomNumber).filter(Boolean) as string[]),
            ].filter(Boolean)
          )
        );
        const gName = `${existingGuest?.firstName || ''} ${existingGuest?.lastName || ''}`.trim() || 'Guest';

        sendBookingConfirmationEmail({
          propertyId,
          propertyName: propInfo?.name || 'Hotel',
          to: guestEmailToSend,
          bookingNo: resDetails?.bookingNo || checkIn.id.slice(-8).toUpperCase(),
          guestName: gName,
          checkIn: resDetails?.arrivalDate ? new Date(resDetails.arrivalDate) : new Date(),
          checkOut: resDetails?.departureDate ? new Date(resDetails.departureDate) : new Date(expectedCheckoutAt),
          roomCategory: resDetails?.roomType?.name || 'Standard Room',
          roomNumbers: allottedNumbers,
          roomsCount: Math.max(1, allottedNumbers.length),
          adults: resDetails?.adults || 1,
          children: resDetails?.children || 0,
          mealPlan: resDetails?.mealPlan || 'RO',
          totalAmount: Number(resDetails?.totalAmount || roomRentTotal || 0),
          advanceAmount: Number(resDetails?.advanceAmount || 0),
          dueAmount: Number(resDetails?.dueAmount || 0),
          source: reservationId ? 'Check-In Room Allotment' : 'Walk-In Check-In',
          notes: resDetails?.addOnNotes || null,
        }).catch((err) => console.error('[Checkin Email BG Error]:', err));
      } catch (emailErr) {
        console.error('[Checkin Email Send Error]:', emailErr);
      }
    }

    // Send WhatsApp Guest Portal & Wi-Fi Access Template
    if (cleanMobile && cleanMobile.length >= 10) {
      try {
        const gName = `${existingGuest?.firstName || ''} ${existingGuest?.lastName || ''}`.trim() || 'Guest';
        const wifiNet = propInfo?.hotelWifiName || 'OrderMint_Guest_WiFi';
        const wifiPass = (walkInData as any)?.wifiPassword || wifiPassword;

        sendMetaWhatsAppTemplate({
          mobile: cleanMobile,
          templateName: 'guest_room_portal_access',
          parameters: [
            gName,
            propInfo?.name || 'OrderMint Hotel',
            room.roomNumber,
            wifiNet,
            wifiPass,
          ],
          propertyId,
        }).catch((err) => console.error('[Checkin WhatsApp BG Error]:', err));
      } catch (waErr) {
        console.error('[Checkin WhatsApp Send Error]:', waErr);
      }
    }

    return apiResponse({ checkIn, folio }, 'Guest checked in successfully', 201);
  } catch (error) {
    console.error('Checkin error:', error);
    return apiError(error);
  }
}
