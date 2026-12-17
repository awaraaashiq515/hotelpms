import bcrypt from 'bcryptjs';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isComplimentaryStay } from '@/lib/hotel/folio-ledger';
import { canAccessProperty } from '@/lib/property-access';
import { validateGstin } from '@/lib/hotel/gst-validation';
import { apiResponse, apiError, getMultiTenantWhere, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { sendAuthKeyWhatsAppTemplate, sendWhatsAppMessage, sendMetaWhatsAppTemplate } from '@/lib/whatsapp';
import { sendBookingConfirmationEmail } from '@/lib/mail';
import { maskAadhaar } from '@/lib/hotel/security-utils';
import { checkRoomAvailability } from '@/server/services/availability.service';
import { isWhatsAppBillHidden } from '@/lib/bill-visibility';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const propertyIdParam = searchParams.get('propertyId');

    const propertyId = propertyIdParam || session.propertyId;
    let targetPropertyId = propertyId;

    if (propertyId && propertyId !== 'all' && propertyId !== 'null' && propertyId !== 'undefined') {
      const prop = await prisma.property.findUnique({
        where: { id: propertyId },
        select: { hmsEnabled: true, type: true, organizationId: true }
      });
      if (prop && !prop.hmsEnabled && prop.type !== 'HOTEL') {
        const hotelProp = await prisma.property.findFirst({
          where: {
            organizationId: prop.organizationId || session.organizationId,
            OR: [
              { hmsEnabled: true },
              { type: 'HOTEL' }
            ]
          },
          select: { id: true }
        });
        if (hotelProp) {
          targetPropertyId = hotelProp.id;
        }
      }
    } else if (session.organizationId) {
      const hotelProp = await prisma.property.findFirst({
        where: {
          organizationId: session.organizationId,
          OR: [
            { hmsEnabled: true },
            { type: 'HOTEL' }
          ]
        },
        select: { id: true }
      });
      if (hotelProp) {
        targetPropertyId = hotelProp.id;
      }
    }

    // Security (N1/N3): the hotel id from the address is only a request
    if (targetPropertyId && ['all', 'null', 'undefined'].includes(targetPropertyId)) targetPropertyId = null;
    if (targetPropertyId && !(await canAccessProperty(session, targetPropertyId, prisma))) {
      return apiError(new Error('You do not have access to this hotel.'), 403);
    }

    const reservations = await prisma.reservation.findMany({
      where: { ...(targetPropertyId ? { propertyId: targetPropertyId } : getMultiTenantWhere(session, propertyIdParam)), deletedAt: null },
      include: {
        guest: {
          include: {
            documents: true,
          }
        },
        roomType: true,
        rooms: {
          include: {
            room: true,
          }
        },
        checkIns: {
          include: {
            room: true,
          }
        },
        folios: true
      },
      orderBy: { createdAt: 'desc' },
    });

    // Fetch linked agent bookings if any
    const resIds = reservations.map((r) => r.id);
    const linkedAgentBookings = resIds.length > 0
      ? await prisma.agentBooking.findMany({
          where: { reservationId: { in: resIds } },
          include: { agent: true },
        })
      : [];

    const agentBookingByResId: Record<string, any> = {};
    for (const ab of linkedAgentBookings) {
      if (ab.reservationId) {
        agentBookingByResId[ab.reservationId] = ab;
      }
    }

    const sanitized = reservations.map((r) => {
      const isComplimentary = isComplimentaryStay(r);
      const openFolio = r.folios?.find((f) => f.status === 'OPEN');
      const realDue = isComplimentary ? 0 : (openFolio?.closingBalance !== undefined ? openFolio.closingBalance : r.dueAmount);
      const linkedAb = agentBookingByResId[r.id];

      // The admin bookings table has always shown every reservation as
      // "PENDING" because this field was never set here, regardless of how
      // much of the folio was actually paid — a fully-settled folio and an
      // untouched one looked identical. Derive it from the same balance the
      // table already displays, so a guest who has paid in full (or partly)
      // shows that way instead of PENDING.
      let paymentStatus: 'PAID' | 'PARTIAL' | 'PENDING' = 'PENDING';
      if (isComplimentary || realDue <= 0) {
        paymentStatus = 'PAID';
      } else if (r.totalAmount > 0 && realDue < r.totalAmount) {
        paymentStatus = 'PARTIAL';
      }

      return {
        ...r,
        ownerVipCode: r.ownerVipCode ? '••••' : null,
        dueAmount: realDue,
        paymentStatus,
        guest: r.guest
          ? {
              ...r.guest,
              idNumber: maskAadhaar(r.guest.idNumber),
            }
          : null,
        agentBooking: linkedAb || null,
        agent: linkedAb?.agent || null,
      };
    });

    console.log("GET /api/hotel/bookings reservations count:", sanitized.length);
    return apiResponse(sanitized);
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    let propertyId = body.propertyId || await resolveAdminProperty(session, prisma);

    if (propertyId) {
      const prop = await prisma.property.findUnique({
        where: { id: propertyId },
        select: { hmsEnabled: true, type: true, organizationId: true }
      });
      if (prop && !prop.hmsEnabled && prop.type !== 'HOTEL') {
        const hotelProp = await prisma.property.findFirst({
          where: {
            organizationId: prop.organizationId || session.organizationId,
            OR: [
              { hmsEnabled: true },
              { type: 'HOTEL' }
            ]
          },
          select: { id: true }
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
    // N12: amounts can never be negative
    for (const [label, v] of [['Total amount', body.totalAmount], ['Advance', body.advanceAmount], ['Pool pass', body.poolPassCost], ['Spa package', body.spaPackageCost]] as const) {
      if (v !== undefined && v !== null && v !== '' && (!Number.isFinite(Number(v)) || Number(v) < 0)) {
        return apiError(new Error(`${label} cannot be negative.`), 400);
      }
    }

    const {
      guestId,
      guestData, // if guestId is null, we create guest
      arrivalDate,
      departureDate,
      adults,
      children,
      roomTypeId,
      assignedRoomId,
      linkedRoomId,
      totalAmount,
      advanceAmount = 0,
      wifiPassword,
      wifiStatus = 'ACTIVE',
      mealPlan = 'EP',
      poolAccess = false,
      poolPackage = 'NONE',
      poolPassCost = 0,
      spaPackage = 'NONE',
      spaPackageCost = 0,
      addOnNotes = '',
      gstNumber,
      companyName,
      billingAddress,
      isOwnerGuest = false,
      ownerVipCode = null,
      ownerName = null,
      ownerBillingType = null,
      waiveBill = false,
      checkInImmediately = false,
      rooms: requestedRooms,
      agentData,
    } = body;

    // Extract GST fields from guestData or root body
    const resolvedGstNumber = (gstNumber || guestData?.gstNumber || body.guestGstNumber || '').trim().toUpperCase() || null;
    if (resolvedGstNumber) {
      const gstCheck = validateGstin(resolvedGstNumber);
      if (!gstCheck.valid) {
        return apiError(new Error(gstCheck.error || 'Invalid Recipient GSTIN'), 400);
      }
    }
    const resolvedCompanyName = (companyName || guestData?.companyName || body.guestCompanyName || '').trim() || null;
    const resolvedBillingAddress = (billingAddress || guestData?.billingAddress || body.guestBillingAddress || '').trim() || null;

    // Resolve comprehensive guest fields from either guestData, prefixed or raw body fields
    const resolvedFirstName = (guestData?.firstName || body.guestFirstName || body.firstName || '').trim();
    const resolvedLastName = (guestData?.lastName || body.guestLastName || body.lastName || '').trim();
    const resolvedMobile = (guestData?.mobile || body.guestMobile || body.mobile || body.phone || '').trim();
    const resolvedEmail = (guestData?.email || body.guestEmail || body.email || '').trim();
    const resolvedIdType = (guestData?.idType || body.idType || '').trim();
    const resolvedIdNumber = (guestData?.idNumber || body.idNumber || '').trim();
    const resolvedAddress = (guestData?.address || body.guestAddress || body.address || '').trim();
    const resolvedNationality = (guestData?.nationality || body.guestNationality || body.nationality || 'Indian').trim();
    const resolvedDocumentUrl = guestData?.documentUrl || body.documentUrl || '';

    // Load property settings for guest portal
    const property = await prisma.property.findUnique({
      where: { id: propertyId },
      select: {
        id: true,
        name: true,
        guestPortalEnabled: true,
        guestPortalPasswordMode: true,
        guestPortalDefaultPassword: true,
        whatsAppEnabled: true,
        whatsAppApiKey: true,
        whatsAppProvider: true,
        whatsAppInstanceId: true,
        whatsAppTemplate: true,  // this stores the wid (template ID)
        metaAccessToken: true,
        metaPhoneId: true,
      }
    });

    let finalGuestId = guestId || null;
    let guestMobile = resolvedMobile;
    let guestEmail = resolvedEmail;
    let guestFirstName = resolvedFirstName;

    if (finalGuestId) {
      // Guest was explicitly selected by ID. Only update contact fields if provided.
      const existingGuest = await prisma.guest.findUnique({
        where: { id: finalGuestId }
      });

      if (existingGuest) {
        guestMobile = resolvedMobile || existingGuest.mobile || '';
        guestEmail = resolvedEmail || existingGuest.email || '';
        guestFirstName = resolvedFirstName || existingGuest.firstName || '';
      }
    } else if (resolvedFirstName || resolvedMobile || resolvedEmail || resolvedIdNumber) {
      // Find guest by mobile or email
      let existingGuest: any = null;
      if (resolvedMobile) {
        existingGuest = await prisma.guest.findFirst({
          where: {
            organizationId: session.organizationId,
            mobile: resolvedMobile,
          }
        });
      }
      if (!existingGuest && resolvedEmail) {
        existingGuest = await prisma.guest.findFirst({
          where: {
            organizationId: session.organizationId,
            email: resolvedEmail,
          }
        });
      }

      // C13: Never silently overwrite an existing guest's name or identity from the booking form.
      // If the phone matches a different person, create a new guest profile rather than renaming historical records.
      const isSamePerson = existingGuest && (
        !resolvedFirstName ||
        !existingGuest.firstName ||
        existingGuest.firstName.trim().toLowerCase() === resolvedFirstName.trim().toLowerCase()
      );

      if (existingGuest && isSamePerson) {
        finalGuestId = existingGuest.id;
        guestMobile = existingGuest.mobile || resolvedMobile || '';
        guestEmail = existingGuest.email || resolvedEmail || '';
        guestFirstName = existingGuest.firstName || resolvedFirstName || '';
      } else {
        // Create a new guest profile (protects historical bookings from silent renaming)
        const newGuest = await prisma.guest.create({
          data: {
            organizationId: session.organizationId,
            firstName: resolvedFirstName || 'Guest',
            lastName: resolvedLastName || '',
            mobile: resolvedMobile || '',
            email: resolvedEmail || '',
            idType: resolvedIdType || '',
            idNumber: resolvedIdNumber || '',
            address: resolvedAddress || '',
            nationality: resolvedNationality || 'Indian',
            gstNumber: resolvedGstNumber,
            companyName: resolvedCompanyName,
            billingAddress: resolvedBillingAddress,
            documents: resolvedDocumentUrl ? {
              create: {
                documentType: resolvedIdType || 'ID_PROOF',
                documentUrl: resolvedDocumentUrl,
                verified: true,
              }
            } : undefined
          }
        });
        finalGuestId = newGuest.id;
        guestMobile = newGuest.mobile || '';
        guestEmail = newGuest.email || '';
        guestFirstName = newGuest.firstName || '';
      }
    }

    if (!finalGuestId) {
      return apiError(new Error('Guest information (name, mobile or email) is required.'), 400);
    }

    // C11: Date validation — departure must be strictly after arrival
    const arrDateObj = new Date(arrivalDate);
    const depDateObj = new Date(departureDate);
    if (isNaN(arrDateObj.getTime()) || isNaN(depDateObj.getTime())) {
      return apiError(new Error('Valid arrival and departure dates are required.'), 400);
    }
    if (depDateObj <= arrDateObj) {
      return apiError(new Error('Check-out date must be strictly after check-in date.'), 400);
    }

    // Normalize multi-room selection (supports new `rooms` array + legacy `assignedRoomId` / `linkedRoomId`)
    const stayNights = Math.max(1, Math.round((depDateObj.getTime() - arrDateObj.getTime()) / (1000 * 60 * 60 * 24)));
    const rawRooms: Array<{ roomId?: string | null; roomTypeId?: string; ratePerNight?: number; adults?: number; children?: number }> =
      Array.isArray(requestedRooms) && requestedRooms.length > 0
        ? requestedRooms
        : [
            {
              roomId: assignedRoomId || null,
              roomTypeId,
              ratePerNight: Number(body.ratePerNight) || 0,
              adults: Number(adults || 1),
              children: Number(children || 0),
            },
            ...(linkedRoomId && linkedRoomId !== assignedRoomId
              ? [
                  {
                    roomId: linkedRoomId,
                    ratePerNight: Number(body.linkedRoomRatePerNight || body.ratePerNight || 0),
                    adults: 1,
                    children: 0,
                  },
                ]
              : []),
          ];

    // Deduplicate physical roomIds while keeping unassigned room rows
    const seenRoomIds = new Set<string>();
    const normalizedRooms = rawRooms.filter((r) => {
      if (!r.roomId) return true;
      if (seenRoomIds.has(r.roomId)) return false;
      seenRoomIds.add(r.roomId);
      return true;
    });

    const primaryAssignedRoomId = normalizedRooms.find((r) => r.roomId)?.roomId || assignedRoomId || null;

    // Validate Travel Agent if provided
    let verifiedAgent: any = null;
    if (agentData?.agentId) {
      verifiedAgent = await prisma.travelAgent.findUnique({
        where: { id: String(agentData.agentId) },
        include: {
          hotelRelations: {
            where: { propertyId },
          },
        },
      });
      if (!verifiedAgent) {
        return apiError(new Error('Selected travel agent was not found.'), 404);
      }
      if (verifiedAgent.hotelRelations?.[0]?.isBlocked) {
        return apiError(new Error(`Travel agent "${verifiedAgent.name}" is blocked for this property.`), 400);
      }
    }

    // C14: Block double booking on all assigned rooms (WP-0.2 / BKG-07)
    for (const rItem of normalizedRooms) {
      if (!rItem.roomId) continue;
      const rm = await prisma.room.findUnique({ where: { id: rItem.roomId }, select: { propertyId: true, roomNumber: true } });
      if (!rm || rm.propertyId !== propertyId) return apiError(new Error('Room not found in this hotel.'), 404);
      const avail = await checkRoomAvailability({
        propertyId,
        roomId: rItem.roomId,
        checkIn: arrDateObj,
        checkOut: depDateObj,
      });
      if (!avail.available) {
        return apiError(
          new Error(`Double booking blocked for Room ${rm.roomNumber}: ${avail.reason || 'Room is already booked for overlapping stay.'}`),
          409
        );
      }
    }

    // Generate unique Booking No
    const bookingNo = `RES-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const effectiveWaiveBill = Boolean(waiveBill || (isOwnerGuest && ownerBillingType === 'COMPLIMENTARY'));
    const total = effectiveWaiveBill ? 0 : Number(totalAmount || 0);
    const advance = effectiveWaiveBill ? 0 : Number(advanceAmount || 0);
    const due = effectiveWaiveBill ? 0 : Math.max(0, total - advance);
    const initialStatus = (checkInImmediately || body.status === 'CHECKED_IN') ? 'CHECKED_IN' : (body.status || 'CONFIRMED');

    if (initialStatus === 'CHECKED_IN') {
      if (!primaryAssignedRoomId) {
        return apiError(new Error('Cannot check-in without an assigned room. Please assign a room first.'), 400);
      }
      const existingOcc = await prisma.checkIn.findFirst({
        where: { roomId: primaryAssignedRoomId, status: 'ACTIVE' },
      });
      if (existingOcc) {
        return apiError(new Error('The assigned room is currently occupied by an active guest.'), 400);
      }
      const cleanPhone = (guestMobile || '').replace(/[^0-9]/g, '');
      if (!cleanPhone || cleanPhone === '0000000000' || cleanPhone.length < 10) {
        return apiError(new Error('A valid 10-digit phone number is required to complete check-in.'), 400);
      }
      if (!resolvedIdNumber || resolvedIdNumber.length < 4) {
        return apiError(new Error('Guest KYC (ID Type & ID Number) is required to complete check-in.'), 400);
      }
    }

    let targetRoomTypeId = roomTypeId;
    if (primaryAssignedRoomId && (!targetRoomTypeId || targetRoomTypeId === 'default')) {
      const rm = await prisma.room.findUnique({
        where: { id: primaryAssignedRoomId },
        select: { roomTypeId: true },
      });
      if (rm?.roomTypeId) targetRoomTypeId = rm.roomTypeId;
    }
    if (!targetRoomTypeId || targetRoomTypeId === 'default') {
      const anyType = await prisma.roomType.findFirst({
        where: propertyId ? { propertyId } : {},
        select: { id: true },
      });
      if (anyType) targetRoomTypeId = anyType.id;
    }

    // Live inventory check for room type (C11)
    if (targetRoomTypeId) {
      const totalRoomsOfType = await prisma.room.count({
        where: {
          propertyId,
          roomTypeId: targetRoomTypeId,
          status: { notIn: ['OUT_OF_ORDER', 'MAINTENANCE'] },
        },
      });
      if (totalRoomsOfType > 0) {
        const overlappingCount = await prisma.reservation.count({
          where: {
            deletedAt: null,
            propertyId,
            roomTypeId: targetRoomTypeId,
            status: { notIn: ['CANCELLED', 'CHECKED_OUT'] },
            AND: [
              { arrivalDate: { lt: depDateObj } },
              { departureDate: { gt: arrDateObj } },
            ],
          },
        });
        if (overlappingCount >= totalRoomsOfType) {
          const typeRecord = await prisma.roomType.findUnique({ where: { id: targetRoomTypeId }, select: { name: true } });
          return apiError(new Error(`No rooms available for ${typeRecord?.name || 'this room type'} on selected dates (${overlappingCount}/${totalRoomsOfType} already booked).`), 400);
        }
      }
    }

    const reservation = await prisma.reservation.create({
      data: {
        propertyId,
        guestId: finalGuestId,
        bookingNo,
        arrivalDate: new Date(arrivalDate),
        departureDate: new Date(departureDate),
        adults: Number(adults || 1),
        children: Number(children || 0),
        roomTypeId: targetRoomTypeId,
        assignedRoomId: primaryAssignedRoomId,
        status: initialStatus,
        totalAmount: total,
        advanceAmount: effectiveWaiveBill ? total : advance,
        dueAmount: due,
        isOwnerGuest: Boolean(isOwnerGuest),
        ownerVipCode: ownerVipCode ? String(ownerVipCode).trim() : null,
        ownerName: ownerName ? String(ownerName).trim() : null,
        ownerBillingType: isOwnerGuest ? (ownerBillingType || 'COMPLIMENTARY') : null,
        waiveBill: effectiveWaiveBill,
        wifiPassword: wifiPassword || null,
        wifiStatus: wifiStatus || 'ACTIVE',
        mealPlan: (mealPlan === 'RO' ? 'EP' : mealPlan) || 'EP',
        poolAccess: Boolean(poolAccess),
        poolPackage: poolPackage || 'NONE',
        poolPassCost: Number(poolPassCost || 0),
        spaPackage: spaPackage || 'NONE',
        spaPackageCost: Number(spaPackageCost || 0),
        addOnNotes: addOnNotes || null,
        specialOffer: body.specialOffer || null,
        offerCode: body.offerCode || null,
        extraAdults: Number(body.extraAdults || 0),
        extraAdultCharge: Number(body.extraAdultCharge || 0),
        extraChildren: Number(body.extraChildren || 0),
        extraChildCharge: Number(body.extraChildCharge || 0),
        extraBed: Boolean(body.extraBed),
        extraBedCharge: Number(body.extraBedCharge || 0),
        gstNumber: resolvedGstNumber,
        companyName: resolvedCompanyName,
        billingAddress: resolvedBillingAddress,
        // Create matching ReservationRoom details for all selected rooms
        rooms: {
          create: normalizedRooms.map((rItem, idx) => ({
            roomId: rItem.roomId || null,
            ratePerNight:
              Number(rItem.ratePerNight) > 0
                ? Number(rItem.ratePerNight)
                : Math.round(total / Math.max(1, stayNights * normalizedRooms.length)),
            adults: idx === 0 ? Number(adults || rItem.adults || 1) : Number(rItem.adults || 1),
            children: idx === 0 ? Number(children || rItem.children || 0) : Number(rItem.children || 0),
          })),
        }
      },
      include: {
        guest: {
          include: {
            documents: true,
          }
        },
        roomType: true,
        rooms: {
          include: {
            room: true,
          }
        },
      }
    });

    // ── Create linked AgentBooking if Travel Agent was selected ─────────────
    let createdAgentBooking: any = null;
    if (verifiedAgent) {
      const relRate = verifiedAgent.hotelRelations?.[0]?.commissionRate ?? verifiedAgent.commissionRate ?? 10;
      const effectiveCommRate =
        agentData?.commissionRate !== undefined && agentData?.commissionRate !== null && Number.isFinite(Number(agentData.commissionRate))
          ? Number(agentData.commissionRate)
          : relRate;
      const computedCommission =
        agentData?.commissionAmount !== undefined && agentData?.commissionAmount !== null && Number.isFinite(Number(agentData.commissionAmount))
          ? Math.max(0, Number(agentData.commissionAmount))
          : Math.round((total * effectiveCommRate) / 100);

      const agentNoteParts = [
        agentData?.voucherNo ? `Voucher: ${String(agentData.voucherNo).trim()}` : '',
        agentData?.billingMode === 'BILL_TO_AGENT' ? 'Billing: Bill to Agent' : 'Billing: Guest Pays at Hotel',
        agentData?.notes ? String(agentData.notes).trim() : '',
      ].filter(Boolean);

      createdAgentBooking = await prisma.agentBooking.create({
        data: {
          propertyId,
          agentId: verifiedAgent.id,
          guestName: `${resolvedFirstName} ${resolvedLastName}`.trim() || 'Guest',
          guestPhone: resolvedMobile || null,
          guestEmail: resolvedEmail || null,
          guestNationality: resolvedNationality || 'Indian',
          adults: Number(adults || 1),
          children: Number(children || 0),
          checkIn: new Date(arrivalDate),
          checkOut: new Date(departureDate),
          roomType: reservation.roomType?.name || 'Standard',
          totalAmount: total,
          commission: computedCommission,
          commissionPaid: false,
          status: initialStatus === 'CHECKED_IN' ? 'CHECKED_IN' : 'CONFIRMED',
          reservationId: reservation.id,
          notes: agentNoteParts.join(' | ') || null,
          includePoolAccess: Boolean(poolAccess),
          includeSpaPackage: Boolean(spaPackage && spaPackage !== 'NONE'),
          spaServiceType: spaPackage && spaPackage !== 'NONE' ? spaPackage : null,
        },
        include: { agent: true },
      });
    }

    // ── Instant Check-in & Folio for VIP / Direct Check-in ───────────────────
    if (initialStatus === 'CHECKED_IN' && primaryAssignedRoomId) {
      const roomIdsToOccupy = normalizedRooms.map((r) => r.roomId).filter(Boolean) as string[];
      if (roomIdsToOccupy.length > 0) {
        await prisma.room.updateMany({
          where: { id: { in: roomIdsToOccupy } },
          data: { status: 'OCCUPIED' },
        }).catch(() => null);
      }

      const checkInRoomIds = roomIdsToOccupy.length > 0
        ? roomIdsToOccupy
        : (primaryAssignedRoomId ? [primaryAssignedRoomId] : []);
      for (const rmId of checkInRoomIds) {
        await prisma.checkIn.create({
          data: {
            reservationId: reservation.id,
            guestId: finalGuestId,
            roomId: rmId,
            checkedInAt: new Date(),
            expectedCheckoutAt: new Date(departureDate),
            status: 'ACTIVE',
          },
        }).catch((err) => {
          // Was silently ignored: the booking became "In-House" with no check-in record, so the
          // night audit never posted its room rent. Log it; the night audit now repairs it.
          console.error(`[bookings] check-in record could not be created for ${reservation.id} / room ${rmId}:`, err);
          return null;
        });
      }

      const folioNo = `FOL-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
      await prisma.folio.create({
        data: {
          reservationId: reservation.id,
          guestId: finalGuestId,
          folioNo,
          openingBalance: 0,
          totalCharges: total,
          totalPayments: effectiveWaiveBill ? total : advance,
          closingBalance: effectiveWaiveBill ? 0 : due,
          status: 'OPEN',
        },
      }).catch(() => null);
    }

    if (isOwnerGuest && finalGuestId) {
      await prisma.guest.update({
        where: { id: finalGuestId },
        data: { segment: 'VIP' },
      }).catch(() => null);
    }

    // ── Guest Portal: Auto-set credentials ──────────────────────────────────
    if (property?.guestPortalEnabled && finalGuestId) {
      // SEC-08: no built-in shared fallback password. An unset custom password falls back to
      // the guest's mobile (the PHONE mode); with neither, no portal password is set.
      const customPw = String(property.guestPortalDefaultPassword || '').trim();
      const customOk = customPw.length >= 8 && customPw.toLowerCase() !== 'welcome@123'; // old schema default
      const portalPassword = property.guestPortalPasswordMode === 'CUSTOM' && customOk
        ? customPw
        : (guestMobile ? String(guestMobile).trim() : '');

      // Save portal password to guest record (if not already set)
      const currentGuest = await prisma.guest.findUnique({ where: { id: finalGuestId } });
      if (portalPassword && currentGuest && !currentGuest.guestPortalPassword) {
        await prisma.guest.update({
          where: { id: finalGuestId },
          // N16: stored hashed, never as plain text (the message below still uses the local value)
          data: { guestPortalPassword: await bcrypt.hash(String(portalPassword), 10) }
        });
      }

      // ── Fetch room + floor details for the message ────────────────────────
      let roomNumber = 'N/A';
      let floorName = 'N/A';
      let roomPriceStr = `₹${total.toLocaleString('en-IN')}`;

      if (assignedRoomId) {
        const assignedRoom = await prisma.room.findUnique({
          where: { id: assignedRoomId },
        });
        if (assignedRoom) {
          roomNumber = assignedRoom.roomNumber || 'N/A';
          floorName = assignedRoom.floor ? `Floor ${assignedRoom.floor}` : 'N/A';
          const nights = Math.max(1, Math.round((new Date(departureDate).getTime() - new Date(arrivalDate).getTime()) / (1000 * 60 * 60 * 24)));
          const ratePerNight = total / nights;
          roomPriceStr = `₹${ratePerNight.toLocaleString('en-IN', { maximumFractionDigits: 0 })}/night`;
        }
      }

      // ── Build proper English WhatsApp message ────────────────────────────
      const arrStr = new Date(arrivalDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
      const depStr = new Date(departureDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
      const nights = Math.max(1, Math.round((new Date(departureDate).getTime() - new Date(arrivalDate).getTime()) / (1000 * 60 * 60 * 24)));
      const portalUrl = `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/guest-portal`;
      const guestName = `${guestFirstName || 'Guest'}${guestData?.lastName ? ' ' + guestData.lastName : ''}`;

      const message = [
        `🏨 *${property.name}* — Booking Confirmed! ✅`,
        ``,
        `Dear ${guestFirstName || 'Guest'},`,
        ``,
        `Your reservation has been successfully confirmed. Here are your stay details:`,
        ``,
        `📋 *Booking No:* ${bookingNo}`,
        `📅 *Check-In:* ${arrStr}`,
        `📅 *Check-Out:* ${depStr}`,
        `🌙 *Duration:* ${nights} Night${nights > 1 ? 's' : ''}`,
        `🛏️ *Room No:* ${roomNumber}`,
        `🏢 *Floor:* ${floorName}`,
        ...(Number(body.extraAdults || 0) > 0 ? [`👥 *Extra Guests:* ${body.extraAdults} Extra Guest${body.extraAdults > 1 ? 's' : ''}`] : []),
        ...(body.extraBed ? [`🛏️ *Extra Bed / Rollaway:* Included`] : []),
        ``,
        `🌐 *Guest Portal Access*`,
        `Link: ${portalUrl}`,
        `👤 Username: ${guestName}`,
        `🔑 Password: ${portalPassword}`,
        ``,
        `You can view your booking, request services, and manage your stay anytime through the Guest Portal.`,
        ``,
        `We look forward to welcoming you!`,
        ``,
        `— ${property.name} Team 🙏`,
      ].join('\n');

      // ── Send WhatsApp ────────────────────────────────────────────────────
      if (guestMobile) {
        try {
          const billsHidden = await isWhatsAppBillHidden(property.id);
          const authKey = property.whatsAppApiKey || process.env.AUTHKEY_API_KEY;
          if (property.whatsAppProvider === 'AUTHKEY' && authKey) {
            await sendAuthKeyWhatsAppTemplate({
              mobile: guestMobile,
              templateId: property.whatsAppTemplate || undefined,  // wid from authkey.io
              guestName,
              hotelName: property.name || 'Hotel',
              portalUrl,
              username: guestName,
              password: portalPassword,
              authKey: authKey || undefined,
              roomNumber,
              floor: floorName,
              roomPrice: billsHidden ? '' : roomPriceStr,
              propertyId: property.id,
              trigger: 'bookingConfirmation',
            });
          } else {
            // Send Official Meta Cloud API Approved Template: hotel_booking_confirmation
            const resWa = await sendMetaWhatsAppTemplate({
              mobile: guestMobile,
              templateName: 'hotel_booking_confirmation',
              parameters: [
                guestName,
                property.name || 'OrderMint Hotel',
                reservation.bookingNo,
                reservation.roomType?.name || 'Standard Room',
                new Date(reservation.arrivalDate).toLocaleDateString('en-GB'),
                new Date(reservation.departureDate).toLocaleDateString('en-GB'),
              ],
              propertyId: property.id,
              trigger: 'bookingConfirmation',
            });

            // Fallback to text message if template fails or not yet approved
            if (!resWa.success && !resWa.disabledByHotel) {
              await sendWhatsAppMessage({
                mobile: guestMobile,
                message,
                propertyId: property.id,
                trigger: 'bookingConfirmation',
              });
            }
          }
        } catch (waErr) {
          console.error('[WhatsApp Send Error]:', waErr);
          // Non-fatal: booking is still created
        }
      }
    }


    // ── Auto-send Booking Confirmation Email to Guest ONLY when room number(s) are allotted ──
    // If no room number was selected at booking time, the email is sent at Check-In once the room is allotted.
    const allottedRooms = (reservation.rooms || [])
      .map((r: any) => r.room?.roomNumber)
      .filter(Boolean) as string[];
    if (guestEmail && guestEmail.includes('@') && property?.id && allottedRooms.length > 0) {
      sendBookingConfirmationEmail({
        propertyId: property.id,
        propertyName: property.name || 'Hotel',
        to: guestEmail,
        bookingNo: reservation.bookingNo,
        guestName: guestFirstName || 'Guest',
        checkIn: new Date(reservation.arrivalDate),
        checkOut: new Date(reservation.departureDate),
        roomCategory: reservation.roomType?.name || 'Standard Room',
        roomNumbers: allottedRooms,
        roomsCount: Math.max(1, allottedRooms.length),
        adults: reservation.adults,
        children: reservation.children,
        mealPlan: reservation.mealPlan || 'RO',
        totalAmount: Number(reservation.totalAmount || 0),
        advanceAmount: Number(reservation.advanceAmount || 0),
        dueAmount: Number(reservation.dueAmount || 0),
        source: verifiedAgent
          ? `Travel Agent (${verifiedAgent.companyName || verifiedAgent.name})`
          : 'Direct Reservation',
        notes: reservation.addOnNotes || null,
      }).catch((err) => console.error('[Direct Booking Email Error]:', err));
    }

    return apiResponse(
      {
        ...reservation,
        agentBooking: createdAgentBooking,
        agent: createdAgentBooking?.agent || null,
      },
      'Booking created successfully',
      201
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { 
      id, 
      status,
      assignedRoomId,
      roomTypeId,
      upgradeCharge,
      upgradedBy,
      upgradeReason,
      refundData,
      arrivalDate,
      departureDate, 
      extraCharge, 
      expectedCheckoutAt,
      wifiPassword, 
      wifiStatus, 
      mealPlan, 
      poolAccess,
      poolPackage,
      poolPassCost,
      spaPackage,
      spaPackageCost,
      addOnNotes,
      specialOffer,
      offerCode,
      gstNumber,
      companyName,
      billingAddress,
      guestData,
      guestEmail,
      email,
      guestMobile,
      mobile,
      guestFirstName,
      firstName,
      guestLastName,
      lastName,
      guestAddress,
      address,
      idType,
      idNumber,
    } = body;

    if (!id) {
      return apiError(new Error('Reservation ID is required'), 400);
    }

    // Fetch existing reservation for reference & auditing
    const existingRes = await prisma.reservation.findFirst({
      where: { deletedAt: null, id },
      include: {
        rooms: { include: { room: true } },
        roomType: true,
        folios: { where: { status: 'OPEN' } },
      }
    });
    if (!existingRes || !(await canAccessProperty(session, existingRes.propertyId, prisma))) {
      return apiError(new Error('Reservation not found'), 404);
    }

    // A checked-in guest must leave through Checkout (bill, payment, GST invoice).
    // Before: screens fell back to this PATCH and closed stays with money due and no invoice (N5).
    if (status === 'CHECKED_OUT' && existingRes.status !== 'CHECKED_OUT') {
      const active = await prisma.checkIn.findFirst({ where: { reservationId: id, status: 'ACTIVE' }, select: { id: true } });
      if (active) {
        return Response.json({
          success: false,
          message: 'This guest is checked in. Please use Check-out so the bill is settled and the GST invoice is made.',
          checkInId: active.id,
          useCheckout: true,
        }, { status: 409 });
      }
    }

    // Build update data — only update fields that are provided
    const updateData: any = {};
    if (status !== undefined) {
      if (status === 'CANCELLED' && existingRes.status === 'CHECKED_IN') {
        const active = await prisma.checkIn.findFirst({ where: { reservationId: id, status: 'ACTIVE' }, select: { id: true } });
        if (active) {
          return apiError(new Error('Guest is currently checked in. Please check out first before cancelling this booking.'), 409);
        }
      }
      updateData.status = status;
      if (status === 'CHECKED_OUT' && wifiStatus === undefined) {
        updateData.wifiStatus = 'EXPIRED';
      } else if (status === 'CANCELLED' && wifiStatus === undefined) {
        updateData.wifiStatus = 'EXPIRED';
      } else if (status === 'CHECKED_IN' && wifiStatus === undefined) {
        updateData.wifiStatus = 'ACTIVE';
      }
      if (status === 'CANCELLED' && body.cancelReason) {
        const reasonStr = String(body.cancelReason).trim();
        if (reasonStr) {
          const baseNotes = addOnNotes !== undefined ? addOnNotes : (existingRes.addOnNotes || '');
          updateData.addOnNotes = `${baseNotes ? baseNotes + '\n' : ''}[CANCELLED: ${reasonStr} on ${new Date().toLocaleString('en-IN')}]`;
        }
      }
    }
    if (wifiPassword !== undefined) updateData.wifiPassword = wifiPassword;
    if (wifiStatus !== undefined) updateData.wifiStatus = wifiStatus;
    if (mealPlan !== undefined) updateData.mealPlan = mealPlan === 'RO' ? 'EP' : mealPlan;
    if (poolAccess !== undefined) updateData.poolAccess = Boolean(poolAccess);
    if (poolPackage !== undefined) updateData.poolPackage = poolPackage;
    if (poolPassCost !== undefined) updateData.poolPassCost = Number(poolPassCost);
    if (spaPackage !== undefined) updateData.spaPackage = spaPackage;
    if (spaPackageCost !== undefined) updateData.spaPackageCost = Number(spaPackageCost);
    if (addOnNotes !== undefined) updateData.addOnNotes = addOnNotes;
    if (specialOffer !== undefined) updateData.specialOffer = specialOffer;
    if (offerCode !== undefined) updateData.offerCode = offerCode;
    if (gstNumber !== undefined) updateData.gstNumber = gstNumber ? String(gstNumber).trim().toUpperCase() : null;
    if (companyName !== undefined) updateData.companyName = companyName ? String(companyName).trim() : null;
    if (billingAddress !== undefined) updateData.billingAddress = billingAddress ? String(billingAddress).trim() : null;
    if (body.adults !== undefined) updateData.adults = Number(body.adults);
    if (body.children !== undefined) updateData.children = Number(body.children);
    if (body.extraAdults !== undefined) updateData.extraAdults = Number(body.extraAdults) || 0;
    if (body.extraAdultCharge !== undefined) updateData.extraAdultCharge = Number(body.extraAdultCharge) || 0;
    if (body.extraChildren !== undefined) updateData.extraChildren = Number(body.extraChildren) || 0;
    if (body.extraChildCharge !== undefined) updateData.extraChildCharge = Number(body.extraChildCharge) || 0;
    if (body.extraBed !== undefined) updateData.extraBed = Boolean(body.extraBed);
    if (body.extraBedCharge !== undefined) updateData.extraBedCharge = Number(body.extraBedCharge) || 0;
    if (body.isOwnerGuest !== undefined) updateData.isOwnerGuest = Boolean(body.isOwnerGuest);
    if (body.ownerVipCode !== undefined) updateData.ownerVipCode = body.ownerVipCode ? String(body.ownerVipCode).trim() : null;
    if (body.ownerName !== undefined) updateData.ownerName = body.ownerName ? String(body.ownerName).trim() : null;
    if (body.ownerBillingType !== undefined) updateData.ownerBillingType = body.ownerBillingType;
    if (body.waiveBill !== undefined) {
      updateData.waiveBill = Boolean(body.waiveBill);
      if (body.waiveBill) updateData.dueAmount = 0;
    }
    if (body.totalAmount !== undefined || body.advanceAmount !== undefined) {
      const nextTotal = body.totalAmount !== undefined ? Math.max(0, Number(body.totalAmount) || 0) : (existingRes.totalAmount || 0);
      const nextAdvance = body.advanceAmount !== undefined ? Math.max(0, Number(body.advanceAmount) || 0) : (existingRes.advanceAmount || 0);
      updateData.totalAmount = nextTotal;
      updateData.advanceAmount = nextAdvance;
      if (!updateData.waiveBill && !existingRes.waiveBill) {
        updateData.dueAmount = body.dueAmount !== undefined ? Math.max(0, Number(body.dueAmount) || 0) : Math.max(0, nextTotal - nextAdvance);
      }
    } else if (body.dueAmount !== undefined && !updateData.waiveBill && !existingRes.waiveBill) {
      updateData.dueAmount = Math.max(0, Number(body.dueAmount) || 0);
    }

    // Handle arrival date modification
    if (arrivalDate) {
      updateData.arrivalDate = new Date(arrivalDate);
    }

    // Handle room assignment / upgrade
    if (assignedRoomId) {
      updateData.assignedRoomId = assignedRoomId;
      const targetRoom = await prisma.room.findUnique({
        where: { id: assignedRoomId },
        include: { roomType: true }
      });
      if (targetRoom) {
        updateData.roomTypeId = targetRoom.roomTypeId;
      }

      // Record room upgrade audit log with staff name and reason
      const oldRoomNumber = existingRes.rooms?.[0]?.room?.roomNumber || existingRes.assignedRoomId || 'Unassigned';
      const newRoomNumber = targetRoom?.roomNumber || assignedRoomId;
      const staffWhoUpgraded = upgradedBy ? String(upgradedBy).trim() : null;
      const reasonText = upgradeReason ? String(upgradeReason).trim() : null;
      const surchargeText = Number(upgradeCharge) > 0 ? `₹${Number(upgradeCharge).toLocaleString('en-IN')}` : 'Complimentary (₹0)';

      if (staffWhoUpgraded || oldRoomNumber !== newRoomNumber) {
        const upgradeAuditEntry = `[ROOM UPGRADE: Room ${oldRoomNumber} ➔ Room ${newRoomNumber}${staffWhoUpgraded ? ` by ${staffWhoUpgraded}` : ''}${reasonText ? ` | Reason: ${reasonText}` : ''} | Surcharge: ${surchargeText} on ${new Date().toLocaleString('en-IN')}]`;
        const baseNotes = updateData.addOnNotes !== undefined ? updateData.addOnNotes : (existingRes.addOnNotes || '');
        updateData.addOnNotes = (baseNotes ? baseNotes + '\n' : '') + upgradeAuditEntry;
      }
    } else if (roomTypeId) {
      updateData.roomTypeId = roomTypeId;
    }

    // Handle room upgrade extra charge
    if (upgradeCharge && Number(upgradeCharge) > 0) {
      const curTotal = updateData.totalAmount !== undefined ? updateData.totalAmount : (existingRes.totalAmount || 0);
      const curDue = updateData.dueAmount !== undefined ? updateData.dueAmount : (existingRes.dueAmount || 0);
      updateData.totalAmount = curTotal + Number(upgradeCharge);
      updateData.dueAmount = Math.max(0, curDue + Number(upgradeCharge));
    }

    // Handle refund processing
    if (refundData && Number(refundData.amount) > 0) {
      const refundAmt = Math.round(Number(refundData.amount));
      const curAdvance = existingRes.advanceAmount || 0;
      const newAdvance = Math.max(0, curAdvance - refundAmt);
      const curTotal = updateData.totalAmount !== undefined ? updateData.totalAmount : (existingRes.totalAmount || 0);
      const newDue = Math.max(0, curTotal - newAdvance);

      updateData.advanceAmount = newAdvance;
      updateData.dueAmount = newDue;

      const staffName = refundData.processedBy ? String(refundData.processedBy).trim() : 'Staff';
      const method = refundData.paymentMode || 'CASH';
      const reason = refundData.reason || 'Guest Refund';
      const refNo = refundData.referenceNo ? ` | Ref: ${refundData.referenceNo}` : '';
      const refundAudit = `[REFUND PROCESSED: ₹${refundAmt.toLocaleString('en-IN')} via ${method} by ${staffName} on ${new Date().toLocaleString('en-IN')}. Reason: ${reason}${refNo}]`;

      const curNotes = updateData.addOnNotes !== undefined ? updateData.addOnNotes : (existingRes.addOnNotes || '');
      updateData.addOnNotes = (curNotes ? curNotes + '\n' : '') + refundAudit;

      // Record in Folio
      const openFolio = existingRes.folios?.[0] || await prisma.folio.findFirst({
        where: { deletedAt: null, reservationId: id }
      });

      if (openFolio) {
        await prisma.folioTransaction.create({
          data: {
            folioId: openFolio.id,
            txnType: 'DEBIT',
            sourceModule: 'HMS',
            description: `Refund: ₹${refundAmt} via ${method} (Processed by: ${staffName}, Reason: ${reason})`,
            debitAmount: refundAmt,
            creditAmount: 0,
            netAmount: refundAmt,
          }
        }).catch((err) => console.error('Error creating folio refund transaction:', err));

        await prisma.folio.update({
          where: { id: openFolio.id },
          data: {
            totalPayments: { decrement: refundAmt },
            closingBalance: { increment: refundAmt },
          }
        }).catch((err) => console.error('Error updating folio for refund:', err));
      }
    }

    // Handle extra items/charges added to an existing booking
    const rawExtraItems = Array.isArray(body.extraItems) ? body.extraItems : [];
    const validExtraItems: Array<{ name: string; qty: number; unitPrice: number; lineTotal: number }> = rawExtraItems
      .map((item: any) => {
        const name = String(item?.name || '').trim();
        const qty = Math.max(1, Number(item?.qty || 1));
        const unitPrice = Math.max(0, Number(item?.unitPrice || 0));
        const lineTotal = Math.round(qty * unitPrice * 100) / 100;
        return { name, qty, unitPrice, lineTotal };
      })
      .filter((i: any) => i.name.length > 0 && i.lineTotal > 0);

    const addedExtraTotal = Math.round(validExtraItems.reduce((s, i) => s + i.lineTotal, 0) * 100) / 100;
    if (addedExtraTotal > 0) {
      const curTot = updateData.totalAmount !== undefined ? updateData.totalAmount : (existingRes.totalAmount || 0);
      const curDue = updateData.dueAmount !== undefined ? updateData.dueAmount : (existingRes.dueAmount || 0);
      updateData.totalAmount = curTot + addedExtraTotal;
      if (!updateData.waiveBill && !existingRes.waiveBill) {
        updateData.dueAmount = Math.max(0, curDue + addedExtraTotal);
      }
      if (validExtraItems.some((i) => /extra\s*bed|mattress|rollaway/i.test(i.name))) {
        updateData.extraBed = true;
        updateData.extraBedCharge = (existingRes.extraBedCharge || 0) + validExtraItems
          .filter((i) => /extra\s*bed|mattress|rollaway/i.test(i.name))
          .reduce((s, i) => s + i.lineTotal, 0);
      }
      const extraLines = validExtraItems
        .map((i) => `[EXTRA ADDED: ${i.name} x${i.qty} = ₹${i.lineTotal.toLocaleString('en-IN')} on ${new Date().toLocaleString('en-IN')}]`)
        .join('\n');
      const curNotes = updateData.addOnNotes !== undefined ? updateData.addOnNotes : (existingRes.addOnNotes || '');
      updateData.addOnNotes = (curNotes ? curNotes + '\n' : '') + extraLines;
    }

    // Handle stay extension: update departure date + recalc amounts
    if (departureDate) {
      updateData.departureDate = new Date(departureDate);

      // Add extra charge to total & due amounts
      if (extraCharge && Number(extraCharge) > 0) {
        const curTot = updateData.totalAmount !== undefined ? updateData.totalAmount : (existingRes.totalAmount || 0);
        const curDue = updateData.dueAmount !== undefined ? updateData.dueAmount : (existingRes.dueAmount || 0);
        updateData.totalAmount = curTot + Number(extraCharge);
        updateData.dueAmount = Math.max(0, curDue + Number(extraCharge));
      }
    }

    // Also update guest details if provided in PATCH
    const targetRes = await prisma.reservation.findFirst({
      where: { deletedAt: null, id },
      select: { guestId: true }
    });

    if (targetRes?.guestId) {
      const gUpdate: any = {};
      const resEmail = guestEmail || email || guestData?.email;
      if (resEmail !== undefined) gUpdate.email = String(resEmail).trim();
      const resMobile = guestMobile || mobile || body.phone || guestData?.mobile;
      if (resMobile !== undefined) gUpdate.mobile = String(resMobile).trim();
      const resFn = guestFirstName || firstName || guestData?.firstName;
      if (resFn !== undefined) gUpdate.firstName = String(resFn).trim();
      const resLn = guestLastName || lastName || guestData?.lastName;
      if (resLn !== undefined) gUpdate.lastName = String(resLn).trim();
      const resAddr = guestAddress || address || guestData?.address;
      if (resAddr !== undefined) gUpdate.address = String(resAddr).trim();
      const resIdType = idType || guestData?.idType;
      if (resIdType !== undefined) gUpdate.idType = String(resIdType).trim();
      const resIdNum = idNumber || guestData?.idNumber;
      if (resIdNum !== undefined) gUpdate.idNumber = String(resIdNum).trim();
      const resNat = body.guestNationality ?? body.nationality ?? guestData?.nationality;
      if (resNat !== undefined) gUpdate.nationality = String(resNat).trim();
      const resGst = gstNumber ?? guestData?.gstNumber;
      if (resGst !== undefined) gUpdate.gstNumber = resGst ? String(resGst).trim().toUpperCase() : null;
      const resComp = companyName ?? guestData?.companyName;
      if (resComp !== undefined) gUpdate.companyName = resComp ? String(resComp).trim() : null;
      const resBillAddr = billingAddress ?? guestData?.billingAddress;
      if (resBillAddr !== undefined) gUpdate.billingAddress = resBillAddr ? String(resBillAddr).trim() : null;

      if (Object.keys(gUpdate).length > 0) {
        await prisma.guest.update({
          where: { id: targetRes.guestId },
          data: gUpdate,
        }).catch((err) => console.error('Failed to update guest in PATCH /api/hotel/bookings:', err));
      }
    }

    // C14: room change or new dates must not overlap another booking of the same room
    const incomingRooms: Array<{ roomId?: string | null; roomTypeId?: string; ratePerNight?: number; adults?: number; children?: number }> | null =
      Array.isArray(body.rooms) && body.rooms.length > 0 ? body.rooms : null;

    if (incomingRooms || assignedRoomId || arrivalDate || departureDate) {
      const roomIdsToCheck = incomingRooms
        ? Array.from(new Set(incomingRooms.map((r) => r.roomId).filter(Boolean) as string[]))
        : ([assignedRoomId || existingRes.assignedRoomId || existingRes.rooms?.[0]?.roomId].filter(Boolean) as string[]);

      for (const rmId of roomIdsToCheck) {
        const rm = await prisma.room.findUnique({ where: { id: rmId }, select: { propertyId: true } });
        if (!rm || rm.propertyId !== existingRes.propertyId) {
          return apiError(new Error('Room not found in this hotel.'), 404);
        }
        const avail = await checkRoomAvailability({
          propertyId: existingRes.propertyId,
          roomId: rmId,
          checkIn: updateData.arrivalDate || existingRes.arrivalDate,
          checkOut: updateData.departureDate || existingRes.departureDate,
          excludeReservationId: id,
        });
        if (!avail.available) {
          return apiError(new Error(`Double booking blocked: ${avail.reason || 'room already booked for these dates.'}`), 409);
        }
      }
    }

    const updated = await prisma.reservation.update({
      where: { id },
      data: updateData,
      include: {
        rooms: {
          include: {
            room: true
          }
        },
        roomType: true,
        guest: {
          include: {
            documents: true,
          }
        },
      }
    });

    // Handle full rooms array replacement (for Group Booking & multi-room edits)
    if (incomingRooms) {
      await prisma.reservationRoom.deleteMany({ where: { reservationId: String(id) } }).catch(() => null);
      for (const r of incomingRooms) {
        if (!r.roomId) continue;
        await prisma.reservationRoom.create({
          data: {
            reservationId: String(id),
            roomId: String(r.roomId),
            ratePerNight: Number(r.ratePerNight) || 0,
            adults: Number(r.adults || 1),
            children: Number(r.children || 0),
          },
        }).catch(() => null);
      }
    } else if (assignedRoomId) {
      const existingRoomsCount = existingRes.rooms?.length || 0;
      if (existingRoomsCount <= 1) {
        await prisma.reservationRoom.updateMany({
          where: { reservationId: id },
          data: { roomId: assignedRoomId }
        }).catch(() => null);
      } else {
        // Multi-room booking: only assign to unassigned slots; never overwrite other already-assigned rooms!
        const unassignedSlots = existingRes.rooms.filter((r: any) => !r.roomId);
        if (unassignedSlots.length > 0) {
          await prisma.reservationRoom.update({
            where: { id: unassignedSlots[0].id },
            data: { roomId: assignedRoomId }
          }).catch(() => null);
        }
      }

      const activeCheckIn = await prisma.checkIn.findFirst({
        where: { reservationId: id, status: 'ACTIVE' }
      });
      if (activeCheckIn) {
        const oldRoomId = activeCheckIn.roomId;
        if (oldRoomId && oldRoomId !== assignedRoomId) {
          await prisma.room.update({
            where: { id: oldRoomId },
            data: { status: 'AVAILABLE', housekeepingStatus: 'DIRTY' }
          }).catch(() => null);
        }
        await prisma.room.update({
          where: { id: assignedRoomId },
          data: { status: 'OCCUPIED' }
        }).catch(() => null);
        await prisma.checkIn.update({
          where: { id: activeCheckIn.id },
          data: { roomId: assignedRoomId }
        }).catch(() => null);

        if (upgradeCharge && Number(upgradeCharge) > 0) {
          const openFolio = await prisma.folio.findFirst({
            where: { deletedAt: null, reservationId: id, status: 'OPEN' }
          });
          if (openFolio) {
            const upgradeStaffTag = upgradedBy ? ` (By: ${upgradedBy})` : '';
            const upgradeReasonTag = upgradeReason ? ` - ${upgradeReason}` : '';
            await prisma.folioTransaction.create({
              data: {
                folioId: openFolio.id,
                txnType: 'DEBIT',
                sourceModule: 'HMS',
                description: `Room Upgrade Surcharge${upgradeStaffTag}${upgradeReasonTag}`,
                debitAmount: Number(upgradeCharge),
                creditAmount: 0,
                netAmount: Number(upgradeCharge),
              }
            }).catch(() => null);
            await prisma.folio.update({
              where: { id: openFolio.id },
              data: {
                totalCharges: { increment: Number(upgradeCharge) },
                closingBalance: { increment: Number(upgradeCharge) },
              }
            }).catch(() => null);
          }
        }
      }
    }

    // Handle CHECKED_IN status side effects
    if (status === 'CHECKED_IN') {
      const allAssignedRoomIds = Array.from(new Set([
        ...(updated.rooms || []).map((r: any) => r.roomId).filter(Boolean),
        ...(updated.assignedRoomId ? [updated.assignedRoomId] : []),
      ])) as string[];
      const targetRoomId = allAssignedRoomIds[0];
      if (!targetRoomId) {
        return apiError(new Error('Cannot check in without an assigned room. Please assign a room first.'), 400);
      }

      await prisma.room.updateMany({
        where: { id: { in: allAssignedRoomIds } },
        data: { status: 'OCCUPIED' }
      }).catch(() => null);

      // Ensure active CheckIn exists for every assigned room
      const existingCheckIns = await prisma.checkIn.findMany({
        where: { reservationId: id, status: 'ACTIVE' },
        select: { roomId: true }
      });
      const alreadyCheckedInRoomIds = new Set(existingCheckIns.map((c: any) => c.roomId));

      for (const rmId of allAssignedRoomIds) {
        if (!alreadyCheckedInRoomIds.has(rmId)) {
          await prisma.checkIn.create({
            data: {
              reservationId: id,
              guestId: updated.guestId,
              roomId: rmId,
              checkedInAt: new Date(),
              expectedCheckoutAt: updated.departureDate || new Date(Date.now() + 86400000),
              status: 'ACTIVE',
            }
          }).catch((err) => {
            console.error(`[bookings] check-in record could not be created for ${id} / room ${rmId}:`, err);
            return null;
          });
        }
      }

      if (existingCheckIns.length === 0) {
        // Create open Folio if not exists
        const existingFolio = await prisma.folio.findFirst({
          where: { deletedAt: null, reservationId: id, status: 'OPEN' }
        });
        if (!existingFolio) {
          const folioNo = `FOL-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
          await prisma.folio.create({
            data: {
              reservationId: id,
              guestId: updated.guestId,
              folioNo,
              openingBalance: 0,
              totalCharges: updated.totalAmount || 0,
              totalPayments: updated.advanceAmount || 0,
              closingBalance: (updated.totalAmount || 0) - (updated.advanceAmount || 0),
              status: 'OPEN',
            }
          }).catch(() => null);
        }
      }
    } else if (status === 'CHECKED_OUT') {
      const allAssignedRoomIds = Array.from(new Set([
        ...(updated.rooms || []).map((r: any) => r.roomId).filter(Boolean),
        ...(updated.assignedRoomId ? [updated.assignedRoomId] : []),
      ])) as string[];
      if (allAssignedRoomIds.length > 0) {
        await prisma.room.updateMany({
          where: { id: { in: allAssignedRoomIds } },
          data: { status: 'AVAILABLE', housekeepingStatus: 'DIRTY' }
        }).catch(() => null);
      }
      await prisma.checkIn.updateMany({
        where: { reservationId: id, status: 'ACTIVE' },
        data: { status: 'COMPLETED' }
      }).catch(() => null);
      // Invalidate any active Room Portal sessions for this checked-out booking
      await prisma.roomPortalSession.updateMany({
        where: { reservationId: id, isActive: true },
        data: { isActive: false, logoutAt: new Date() },
      }).catch(() => null);
    } else if (status === 'CANCELLED') {
      await prisma.roomPortalSession.updateMany({
        where: { reservationId: id, isActive: true },
        data: { isActive: false, logoutAt: new Date() },
      }).catch(() => null);
      const allAssignedRoomIds = Array.from(new Set([
        ...(updated.rooms || []).map((r: any) => r.roomId).filter(Boolean),
        ...(updated.assignedRoomId ? [updated.assignedRoomId] : []),
      ])) as string[];
      if (allAssignedRoomIds.length > 0) {
        await prisma.room.updateMany({
          where: { id: { in: allAssignedRoomIds }, status: 'RESERVED' },
          data: { status: 'AVAILABLE' },
        }).catch(() => null);
      }
      await prisma.agentBooking.updateMany({
        where: { reservationId: id },
        data: { status: 'CANCELLED' },
      }).catch(() => null);
    } else if (status === 'CONFIRMED' || status === 'PENDING') {
      await prisma.agentBooking.updateMany({
        where: { reservationId: id, status: 'CANCELLED' },
        data: { status },
      }).catch(() => null);
    }

    // If guest is checked in, also extend the checkIn expected checkout & post to folio
    if (departureDate) {
      const activeCheckIn = await prisma.checkIn.findFirst({
        where: { reservationId: id, status: 'ACTIVE' },
        include: {
          reservation: { include: { folios: { where: { status: 'OPEN' } } } }
        }
      });

      if (activeCheckIn) {
        // Update expected checkout on the checkIn record
        await prisma.checkIn.update({
          where: { id: activeCheckIn.id },
          data: { expectedCheckoutAt: new Date(departureDate) }
        });

        // Post extra charge to open folio if applicable
        if (extraCharge && Number(extraCharge) > 0) {
          const openFolio = activeCheckIn.reservation?.folios?.[0];
          if (openFolio) {
            await prisma.folioTransaction.create({
              data: {
                folioId: openFolio.id,
                txnType: 'DEBIT',
                sourceModule: 'HMS',
                description: `Stay Extension — Additional Night(s)`,
                debitAmount: Number(extraCharge),
                creditAmount: 0,
                netAmount: Number(extraCharge),
              }
            });
            // Update folio totals
            await prisma.folio.update({
              where: { id: openFolio.id },
              data: {
                totalCharges: { increment: Number(extraCharge) },
                closingBalance: { increment: Number(extraCharge) },
              }
            });
          }
        }
      }
    }

    // Post added extra items to open folio (if guest already has an open folio / is checked in)
    if (addedExtraTotal > 0) {
      const openFolio = existingRes.folios?.[0] || await prisma.folio.findFirst({
        where: { deletedAt: null, reservationId: id, status: 'OPEN' },
      });
      if (openFolio) {
        for (const item of validExtraItems) {
          await prisma.folioTransaction.create({
            data: {
              folioId: openFolio.id,
              txnType: 'DEBIT',
              sourceModule: 'HMS',
              description: `Extra: ${item.name}${item.qty > 1 ? ` (x${item.qty})` : ''}`,
              debitAmount: item.lineTotal,
              creditAmount: 0,
              netAmount: item.lineTotal,
            },
          }).catch((err) => console.error('Error posting extra item to folio:', err));
        }
        await prisma.folio.update({
          where: { id: openFolio.id },
          data: {
            totalCharges: { increment: addedExtraTotal },
            closingBalance: { increment: addedExtraTotal },
          },
        }).catch((err) => console.error('Error updating folio totals for extra items:', err));
      }
    }

    return apiResponse(updated, 'Reservation updated successfully');
  } catch (error) {
    return apiError(error);
  }
}

