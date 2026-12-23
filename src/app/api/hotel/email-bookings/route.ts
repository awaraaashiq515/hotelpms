import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { guardRecord, guardRequest } from '@/lib/api-guard';
import { sendBookingConfirmationEmail } from '@/lib/mail';
import { checkRoomsAvailability } from '@/server/services/availability.service';
import { parseGmailAccounts } from '@/lib/gmail-imap-syncer';

export async function GET(request: NextRequest) {
  try {
    const guard = await guardRequest(request);
    if (guard.denied) return guard.denied;
    const session = guard.session;

    const { searchParams } = new URL(request.url);
    const propertyQuery = searchParams.get('propertyId') || session.propertyId;

    let property = null;
    if (propertyQuery) {
      property = await prisma.property.findFirst({
        where: { OR: [{ id: propertyQuery }, { code: propertyQuery }] },
        select: {
          id: true,
          code: true,
          name: true,
          bookingEmail: true,
          gmailAppPassword: true,
        }
      });
    } else if (session.organizationId) {
      property = await prisma.property.findFirst({
        where: { organizationId: session.organizationId },
        select: {
          id: true,
          code: true,
          name: true,
          bookingEmail: true,
          gmailAppPassword: true,
        },
        orderBy: { createdAt: 'asc' }
      });
    }

    if (!property) {
      return apiError(new Error('Property not found'), 404);
    }

    const emailBookings = await prisma.emailBooking.findMany({
      where: { propertyId: property.id },
      orderBy: { createdAt: 'desc' }
    });

    const summary = {
      total: emailBookings.length,
      pending: emailBookings.filter(b => b.status === 'PENDING').length,
      imported: emailBookings.filter(b => b.status === 'IMPORTED').length,
      rejected: emailBookings.filter(b => b.status === 'REJECTED').length,
    };

    const parsedAccounts = parseGmailAccounts(property.bookingEmail, property.gmailAppPassword);

    const propertyConfig = {
      propertyId: property.id,
      propertyCode: property.code,
      propertyName: property.name,
      bookingEmail: property.bookingEmail || '',
      hasAppPassword: !!property.gmailAppPassword,
      isConfigured: parsedAccounts.length > 0,
      gmailAccounts: parsedAccounts.map(a => ({ email: a.email, hasPassword: true })),
    };

    return NextResponse.json({
      success: true,
      data: emailBookings,
      summary,
      propertyConfig,
      message: 'Email bookings fetched successfully'
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const guard = await guardRequest(request, { body });
    if (guard.denied) return guard.denied;
    const session = guard.session;
    const { action } = body;

    // 1. Save Gmail / Email settings for property (supports 1 or multiple Gmail accounts)
    if (action === 'SAVE_EMAIL_CONFIG') {
      const { propertyId: propQuery, bookingEmail, gmailAppPassword, gmailAccounts } = body;
      const targetQuery = propQuery || session.propertyId;
      let targetProp = null;
      if (targetQuery) {
        targetProp = await prisma.property.findFirst({
          where: { OR: [{ id: targetQuery }, { code: targetQuery }] }
        });
      } else if (session.organizationId) {
        targetProp = await prisma.property.findFirst({
          where: { organizationId: session.organizationId },
          orderBy: { createdAt: 'asc' }
        });
      }
      if (!targetProp) return apiError(new Error('Property not found'), 404);

      const updateData: any = {};

      if (Array.isArray(gmailAccounts)) {
        const existingCreds = parseGmailAccounts(targetProp.bookingEmail, targetProp.gmailAppPassword);
        const existingMap = new Map(existingCreds.map(c => [c.email.toLowerCase(), c.appPassword]));

        const cleanedAccounts = gmailAccounts
          .map((item: any) => {
            const em = String(item?.email || '').trim();
            const passInput = item?.appPassword ? String(item.appPassword).replace(/\s+/g, '') : '';
            const resolvedPass = passInput || existingMap.get(em.toLowerCase()) || '';
            return { email: em, appPassword: resolvedPass };
          })
          .filter(a => a.email && a.appPassword);

        if (cleanedAccounts.length === 0) {
          updateData.bookingEmail = null;
          updateData.gmailAppPassword = null;
        } else if (cleanedAccounts.length === 1) {
          updateData.bookingEmail = cleanedAccounts[0].email;
          updateData.gmailAppPassword = cleanedAccounts[0].appPassword;
        } else {
          updateData.bookingEmail = cleanedAccounts.map(a => a.email).join(', ');
          updateData.gmailAppPassword = JSON.stringify(cleanedAccounts);
        }
      } else {
        const cleanEmail = bookingEmail ? String(bookingEmail).trim() : null;
        updateData.bookingEmail = cleanEmail;
        if (gmailAppPassword !== undefined) {
          updateData.gmailAppPassword = gmailAppPassword ? String(gmailAppPassword).replace(/\s+/g, '') : null;
        }
      }

      const updated = await prisma.property.update({
        where: { id: targetProp.id },
        data: updateData,
        select: { id: true, code: true, name: true, bookingEmail: true }
      });
      return apiResponse(updated, 'Email settings saved successfully');
    }

    // 2. Simulate Inbound Booking Email (Booking.com, Agoda, MakeMyTrip, Airbnb, etc.)
    if (action === 'SIMULATE') {
      const { propertyId: propQuery, source, guestName, guestEmail, guestPhone, checkIn, checkOut, amount } = body;
      const targetQuery = propQuery || session.propertyId;
      let targetProp = null;
      if (targetQuery) {
        targetProp = await prisma.property.findFirst({
          where: { OR: [{ id: targetQuery }, { code: targetQuery }] }
        });
      } else if (session.organizationId) {
        targetProp = await prisma.property.findFirst({
          where: { organizationId: session.organizationId },
          orderBy: { createdAt: 'asc' }
        });
      }
      if (!targetProp) return apiError(new Error('Property not found'), 404);

      const simSource = source || 'Booking.com';
      const simGuest = guestName || 'Rahul Sharma';
      const simEmail = guestEmail || 'guest@example.com';
      const simPhone = guestPhone || '+91 98765 43210';
      const simAmount = Number(amount) || 4500;
      const simCheckIn = checkIn ? new Date(checkIn) : new Date();
      const simCheckOut = checkOut ? new Date(checkOut) : new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
      const refCode = `BK-${Date.now().toString().slice(-6)}`;

      const simBooking = await prisma.emailBooking.create({
        data: {
          propertyId: targetProp.id,
          sender: `reservations@${simSource.toLowerCase().replace(/[^a-z0-9]/g, '')}.com`,
          subject: `New Reservation Confirmed #${refCode} - ${simGuest} (${simSource})`,
          body: `Booking Confirmation #${refCode}\nSource: ${simSource}\nGuest: ${simGuest}\nContact: ${simPhone} | ${simEmail}\nCheck-in: ${simCheckIn.toDateString()}\nCheck-out: ${simCheckOut.toDateString()}\nTotal Amount: ₹${simAmount}\nChannel: ${simSource}`,
          guestName: simGuest,
          guestEmail: simEmail,
          guestPhone: simPhone,
          checkIn: simCheckIn,
          checkOut: simCheckOut,
          amount: simAmount,
          source: simSource,
          status: 'PENDING'
        }
      });
      return apiResponse(simBooking, `Simulated email booking from ${simSource} received!`);
    }

    const { emailBookingId } = body;
    if (!emailBookingId) {
      return apiError(new Error('Missing emailBookingId parameter'), 400);
    }

    const emailBooking = await prisma.emailBooking.findUnique({
      where: { id: emailBookingId },
      include: { property: true }
    });

    if (!emailBooking) {
      return apiError(new Error('Email booking record not found'), 404);
    }

    if (action === 'REJECT') {
      const updated = await prisma.emailBooking.update({
        where: { id: emailBookingId },
        data: { status: 'REJECTED' }
      });
      return apiResponse(updated, 'Email booking marked as rejected');
    }

    if (action === 'IMPORT') {
      const property = emailBooking.property;

      const {
        guestName,
        guestEmail,
        guestPhone,
        checkIn,
        checkOut,
        amount,
        roomTypeId,
        adults,
        children,
        assignedRoomId,
        assignedRoomIds,
        // Add-Ons
        mealPlan,
        poolAccess,
        poolPackage,
        poolPassCost,
        spaPackage,
        spaPackageCost,
        addOnNotes,
        // GST / Corporate Billing
        gstNumber,
        companyName,
        billingAddress,
        // Discount
        discountType,
        discountValue,
        advanceAmount,
      } = body;

      const finalGuestEmail = (guestEmail && String(guestEmail).trim()) || emailBooking.guestEmail || null;
      const finalGuestPhone = (guestPhone && String(guestPhone).trim()) || emailBooking.guestPhone || null;
      const finalGuestName = guestName || emailBooking.guestName || 'Guest';
      const baseAmount = amount !== undefined ? Number(amount) : (emailBooking.amount || 0);

      // Compute add-on costs
      const finalPoolPassCost = poolAccess ? (Number(poolPassCost) || 0) : 0;
      const finalSpaPackageCost = spaPackage && spaPackage !== 'NONE' ? (Number(spaPackageCost) || 0) : 0;
      const subTotal = baseAmount + finalPoolPassCost + finalSpaPackageCost;

      // Apply discount
      let discountAmount = 0;
      if (discountValue && Number(discountValue) > 0) {
        if (discountType === 'PERCENTAGE') {
          discountAmount = Math.round((subTotal * Number(discountValue)) / 100);
        } else {
          discountAmount = Number(discountValue);
        }
      }
      const finalTotal = Math.max(0, subTotal - discountAmount);
      const finalAdvance = advanceAmount ? Number(advanceAmount) : 0;
      const finalDue = Math.max(0, finalTotal - finalAdvance);

      // 1. Find or create Guest
      let guest = null;
      if (finalGuestEmail || finalGuestPhone) {
        guest = await prisma.guest.findFirst({
          where: {
            organizationId: property.organizationId,
            OR: [
              finalGuestEmail ? { email: finalGuestEmail } : {},
              finalGuestPhone ? { mobile: finalGuestPhone } : {}
            ].filter(cond => Object.keys(cond).length > 0)
          }
        });
      }

      if (!guest) {
        guest = await prisma.guest.create({
          data: {
            organizationId: property.organizationId,
            firstName: finalGuestName,
            lastName: '',
            email: finalGuestEmail,
            mobile: finalGuestPhone
          }
        });
      }

      // 2. Resolve Room Type & Selected Rooms (supports 1 or multiple rooms)
      let finalRoomTypeId = roomTypeId;
      let resolvedRoomTypeName = 'Standard Room';
      if (!finalRoomTypeId) {
        const roomType = await prisma.roomType.findFirst({
          where: { propertyId: property.id }
        });
        if (!roomType) {
          return apiError(new Error('No Room Types are configured for this property. Please add room types first.'), 400);
        }
        finalRoomTypeId = roomType.id;
        resolvedRoomTypeName = roomType.name;
      } else {
        const rt = await prisma.roomType.findUnique({
          where: { id: finalRoomTypeId },
          select: { name: true },
        });
        if (rt?.name) resolvedRoomTypeName = rt.name;
      }

      const selectedRoomIds: string[] = Array.isArray(assignedRoomIds) && assignedRoomIds.length > 0
        ? Array.from(new Set(assignedRoomIds.filter(Boolean)))
        : assignedRoomId
          ? [assignedRoomId]
          : [];

      const allottedRoomsList = selectedRoomIds.length > 0
        ? await prisma.room.findMany({
            where: { id: { in: selectedRoomIds } },
            select: { id: true, roomNumber: true },
          })
        : [];

      // 3. Create Reservation record
      const bookingNo = `EB-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const parsedCheckIn = checkIn ? new Date(checkIn) : (emailBooking.checkIn || new Date());
      const parsedCheckOut = checkOut ? new Date(checkOut) : (emailBooking.checkOut || new Date(Date.now() + 24 * 60 * 60 * 1000));

      // C14: never put a room on two overlapping bookings; rooms must belong to this hotel
      if (allottedRoomsList.length !== selectedRoomIds.length) {
        return apiError(new Error('One of the selected rooms was not found.'), 404);
      }
      const roomsOfHotel = await prisma.room.count({ where: { id: { in: selectedRoomIds }, propertyId: property.id } });
      if (roomsOfHotel !== selectedRoomIds.length) return apiError(new Error('Selected rooms do not belong to this hotel.'), 403);
      if (selectedRoomIds.length) {
        const avail = await checkRoomsAvailability({ propertyId: property.id, roomIds: selectedRoomIds, checkIn: parsedCheckIn, checkOut: parsedCheckOut });
        if (!avail.available) return apiError(new Error(`Double booking blocked: ${avail.reason || 'room already booked for these dates.'}`), 409);
      }
      const nights = Math.max(1, Math.round((parsedCheckOut.getTime() - parsedCheckIn.getTime()) / (1000 * 60 * 60 * 24)));
      const totalAdults = adults ? Number(adults) : 2;
      const totalChildren = children ? Number(children) : 0;
      const roomSlots = allottedRoomsList.length > 0 ? allottedRoomsList : [{ id: null as string | null, roomNumber: '' }];
      const ratePerRoomPerNight = (baseAmount / nights) / roomSlots.length;

      const reservation = await prisma.reservation.create({
        data: {
          propertyId: property.id,
          guestId: guest.id,
          bookingNo,
          arrivalDate: parsedCheckIn,
          departureDate: parsedCheckOut,
          adults: totalAdults,
          children: totalChildren,
          roomTypeId: finalRoomTypeId,
          assignedRoomId: allottedRoomsList[0]?.id || null,
          status: 'CONFIRMED',
          totalAmount: finalTotal,
          advanceAmount: finalAdvance,
          dueAmount: finalDue,
          // Add-Ons
          mealPlan: mealPlan || 'RO',
          poolAccess: !!poolAccess,
          poolPackage: poolAccess ? (poolPackage || 'DAY_PASS') : 'NONE',
          poolPassCost: finalPoolPassCost,
          spaPackage: spaPackage || 'NONE',
          spaPackageCost: finalSpaPackageCost,
          addOnNotes: addOnNotes ? String(addOnNotes).trim() : null,
          // GST / Corporate Billing
          gstNumber: gstNumber ? String(gstNumber).trim().toUpperCase() : null,
          companyName: companyName ? String(companyName).trim() : null,
          billingAddress: billingAddress ? String(billingAddress).trim() : null,
          rooms: {
            create: roomSlots.map((rm) => ({
              roomId: rm.id,
              ratePerNight: ratePerRoomPerNight,
              adults: Math.max(1, Math.floor(totalAdults / roomSlots.length)),
              children: Math.floor(totalChildren / roomSlots.length),
            })),
          }
        }
      });

      // 4. Update status to IMPORTED
      await prisma.emailBooking.update({
        where: { id: emailBookingId },
        data: { status: 'IMPORTED' }
      });

      // 5. Auto-send confirmation email to the guest (if email is available)
      let emailSent = false;
      if (finalGuestEmail) {
        emailSent = await sendBookingConfirmationEmail({
          propertyId: property.id,
          propertyName: property.name,
          to: finalGuestEmail,
          bookingNo,
          guestName: finalGuestName,
          checkIn: parsedCheckIn,
          checkOut: parsedCheckOut,
          roomCategory: resolvedRoomTypeName,
          roomNumbers: allottedRoomsList.map((r) => r.roomNumber),
          roomsCount: roomSlots.length,
          adults: totalAdults,
          children: totalChildren,
          mealPlan: mealPlan || 'RO',
          totalAmount: finalTotal,
          advanceAmount: finalAdvance,
          dueAmount: finalDue,
          source: emailBooking.source,
          notes: addOnNotes ? String(addOnNotes).trim() : null,
        });
      }

      return apiResponse(
        { ...reservation, emailSent },
        emailSent
          ? `Confirmed & confirmation email sent to ${finalGuestEmail}`
          : 'Email booking successfully imported to reservations'
      );
    }

    return apiError(new Error('Invalid action parameter'), 400);
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return apiError(new Error('Missing id parameter'), 400);
    }

    const record = await prisma.emailBooking.findUnique({ where: { id }, select: { propertyId: true } });
    const guard = await guardRecord(record, { notFound: 'Email booking not found' });
    if (guard.denied) return guard.denied;

    const deleted = await prisma.emailBooking.delete({
      where: { id }
    });

    return apiResponse(deleted, 'Email booking deleted successfully');
  } catch (error) {
    return apiError(error);
  }
}
