import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { jwtVerify } from 'jose';
import { getJwtKey } from '@/lib/jwt-secret';
import { isRoomPortalBillHidden } from '@/lib/bill-visibility';


export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get('Authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

    if (!token) {
      return NextResponse.json({ success: false, message: 'No token provided.' }, { status: 401 });
    }

    // Verify JWT
    let payload: any;
    try {
      const { payload: p } = await jwtVerify(token, getJwtKey(), { algorithms: ['HS256'] });
      payload = p;
    } catch {
      return NextResponse.json({ success: false, message: 'Invalid or expired session.' }, { status: 401 });
    }

    if (payload.type !== 'ROOM_PORTAL') {
      return NextResponse.json({ success: false, message: 'Invalid token type.' }, { status: 401 });
    }

    const { guestId, roomId, reservationId, propertyId } = payload;

    // Check if session is still active in DB
    let session = await prisma.roomPortalSession.findFirst({
      where: { token, isActive: true },
    });

    if (!session) {
      // Check if session exists but was marked inactive by idle timeout
      const inactiveSession = await prisma.roomPortalSession.findFirst({
        where: { token },
      });
      if (inactiveSession && reservationId) {
        const resv = await prisma.reservation.findFirst({
          where: { deletedAt: null, id: reservationId },
          select: { status: true },
        });
        if (resv && ['CHECKED_IN', 'CONFIRMED'].includes(resv.status)) {
          // Auto-reactivate session since guest is still checked-in!
          session = await prisma.roomPortalSession.update({
            where: { id: inactiveSession.id },
            data: { isActive: true, lastActivity: new Date(), logoutAt: null },
          });
        }
      }
    }

    if (!session) {
      return NextResponse.json(
        { success: false, message: 'Session expired or logged out.' },
        { status: 401 }
      );
    }

    // Immediately invalidate session if the guest has checked out, been cancelled, or booking removed
    if (reservationId) {
      const currentResv = await prisma.reservation.findFirst({
        where: { id: reservationId, deletedAt: null },
        select: { status: true },
      });
      if (!currentResv || currentResv.status === 'CHECKED_OUT' || currentResv.status === 'CANCELLED') {
        await prisma.roomPortalSession.updateMany({
          where: { reservationId, isActive: true },
          data: { isActive: false, logoutAt: new Date() },
        });
        return NextResponse.json(
          { success: false, message: 'Guest has checked out. Session reset.' },
          { status: 401 }
        );
      }
    }

    // Check session timeout (inactivity)
    const config = await prisma.roomPortalConfig.findFirst({ where: { propertyId } });
    const timeoutMin = config?.sessionTimeoutMin ?? 30;
    const lastActivity = new Date(session.lastActivity).getTime();
    const now = Date.now();
    if (now - lastActivity > timeoutMin * 60 * 1000) {
      // Check reservation status before expiring — don't kick out checked-in in-room tablets
      const resv = await prisma.reservation.findFirst({
        where: { deletedAt: null, id: reservationId },
        select: { status: true },
      });
      if (!resv || !['CHECKED_IN', 'CONFIRMED'].includes(resv.status)) {
        await prisma.roomPortalSession.update({
          where: { id: session.id },
          data: { isActive: false, logoutAt: new Date() },
        });
        return NextResponse.json(
          { success: false, message: 'Session timed out due to inactivity.' },
          { status: 401 }
        );
      }
    }

    // Update last activity
    await prisma.roomPortalSession.update({
      where: { id: session.id },
      data: { lastActivity: new Date() },
    });

    // Fetch guest, room, reservation data
    const [guest, room, reservation] = await Promise.all([
      prisma.guest.findUnique({
        where: { id: guestId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          mobile: true,
          email: true,
          avatarUrl: true,
          segment: true,
        },
      }),
      prisma.room.findUnique({
        where: { id: roomId },
        select: {
          id: true,
          roomNumber: true,
          floor: true,
          status: true,
          housekeepingStatus: true,
        },
      }),
      prisma.reservation.findFirst({
        where: { deletedAt: null, id: reservationId },
        select: {
          id: true,
          bookingNo: true,
          arrivalDate: true,
          departureDate: true,
          status: true,
          mealPlan: true,
          totalAmount: true,
          advanceAmount: true,
          dueAmount: true,
          checkoutRequested: true,
          wifiPassword: true,
          wifiStatus: true,
          specialOffer: true,
          offerCode: true,
          isOwnerGuest: true,
          ownerVipCode: true,
          ownerName: true,
          ownerBillingType: true,
          waiveBill: true,
          addOnNotes: true,
          property: {
            select: {
              id: true,
              name: true,
              brandName: true,
              logoUrl: true,
              phone: true,
              city: true,
              upiId: true,
              upiName: true,
            },
          },
        },
      }),
    ]);

    if (!guest || !room || !reservation) {
      return NextResponse.json({ success: false, message: 'Data not found.' }, { status: 404 });
    }

    // Check if reservation is still active
    if (!['CHECKED_IN', 'CONFIRMED'].includes(reservation.status)) {
      await prisma.roomPortalSession.update({
        where: { id: session.id },
        data: { isActive: false, logoutAt: new Date() },
      });
      return NextResponse.json(
        { success: false, message: 'Your check-in is no longer active.' },
        { status: 401 }
      );
    }

    // Fetch tablet kiosk status
    const tablet = await prisma.tablet.findFirst({
      where: { roomId: room.id, mode: 'ROOM' },
      select: { id: true, kioskLocked: true, name: true },
    });

    let effectiveWifiPassword = reservation.wifiPassword;
    if (!effectiveWifiPassword && room?.roomNumber) {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let randomPart = '';
      for (let i = 0; i < 4; i++) {
        randomPart += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      effectiveWifiPassword = `${room.roomNumber}-${randomPart}`;
      await prisma.reservation.update({
        where: { id: reservation.id },
        data: { wifiPassword: effectiveWifiPassword, wifiStatus: 'ACTIVE' },
      }).catch(() => null);
    }

    if (!effectiveWifiPassword) {
      effectiveWifiPassword = config?.wifiPassword || 'welcome123';
    }

    const effectiveWifiName = config?.wifiName || 'Hotel-Free-WiFi';

    const isGroupBooking = Boolean(
      (reservation as any).addOnNotes &&
        String((reservation as any).addOnNotes).includes('[GROUP BOOKING')
    );

    const billsHidden = await isRoomPortalBillHidden(reservation.property?.id || propertyId);

    return NextResponse.json({
      success: true,
      data: {
        guest,
        room,
        reservation: {
          ...reservation,
          totalAmount: billsHidden ? 0 : reservation.totalAmount,
          advanceAmount: billsHidden ? 0 : reservation.advanceAmount,
          dueAmount: billsHidden ? 0 : reservation.dueAmount,
          isGroupBooking,
          billsHidden,
        },
        isGroupBooking,
        billsHidden,
        sessionId: session.id,
        kioskLocked: tablet?.kioskLocked ?? false,
        wifiName: effectiveWifiName,
        wifiPassword: effectiveWifiPassword,
        wifiStatus: reservation.wifiStatus || 'ACTIVE',
        config: config
          ? {
              sessionTimeoutMin: config.sessionTimeoutMin,
              showRoomService: config.showRoomService,
              showHousekeeping: config.showHousekeeping,
              showWifi: config.showWifi,
              showAmenities: config.showAmenities,
              showBill: billsHidden ? false : config.showBill,
              showContact: config.showContact,
              showFeedback: config.showFeedback,
              showCheckout: config.showCheckout,
              welcomeTitle: config.welcomeTitle,
              welcomeSubtitle: config.welcomeSubtitle,
              frontDeskPhone: config.frontDeskPhone,
              emergencyPhone: config.emergencyPhone,
              wifiName: effectiveWifiName,
              wifiPassword: effectiveWifiPassword,
              breakfastTimings: config.breakfastTimings,
              restaurantTimings: config.restaurantTimings,
              dailyMealMenu: config.dailyMealMenu,
              googleReviewUrl: config.googleReviewUrl,
              googlePlaceId: config.googlePlaceId,
              promotionalOfferTitle: config.promotionalOfferTitle,
              promotionalOfferDesc: config.promotionalOfferDesc,
              promotionalOfferCode: config.promotionalOfferCode,
              showPromotionalOffer: config.showPromotionalOffer ?? true,
            }
          : billsHidden
          ? { showBill: false }
          : null,
      },
    }, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0',
      },
    });
  } catch (error: any) {
    console.error('[Room Portal Me Error]:', error);
    return NextResponse.json({ success: false, message: 'Failed to fetch data.' }, { status: 500 });
  }
}
