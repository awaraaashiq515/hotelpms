import { NextRequest, NextResponse } from 'next/server';
import { businessDate } from '@/lib/time';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.propertyId && !session?.organizationId) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    // Allow RESTAURANTS_ADMIN, HOTEL_ADMIN and SUPER_ADMIN to pass a specific propertyId via query param
    // so they can switch between their properties
    const { searchParams } = new URL(request.url);
    const requestedPropertyId = searchParams.get('propertyId');

    let propertyId = session.propertyId;

    if (requestedPropertyId && ['RESTAURANTS_ADMIN', 'HOTEL_ADMIN', 'SUPER_ADMIN'].includes(session.role)) {
      // Security: Verify the requested property belongs to the admin's organization
      const propCheck = await prisma.property.findFirst({
        where: { id: requestedPropertyId, organizationId: session.organizationId ?? undefined },
        select: { id: true },
      });
      if (!propCheck) {
        return NextResponse.json({ message: 'Property not found or access denied' }, { status: 403 });
      }
      propertyId = requestedPropertyId;
    }

    if (!propertyId) {
      return NextResponse.json({ message: 'No property context available' }, { status: 400 });
    }

    // ── Date helpers ────────────────────────────────────────────────────────
    // HA-01: "today", "this month" and "this year" are IST calendar periods. The server runs
    // in UTC, so local-time boundaries split the hotel's day at 05:30 IST.
    const now = new Date();
    const todayIst = businessDate();
    const todayStart = new Date(`${todayIst}T00:00:00+05:30`);
    const todayEnd = new Date(`${todayIst}T23:59:59.999+05:30`);
    const monthStart = new Date(`${todayIst.slice(0, 7)}-01T00:00:00+05:30`);
    const yearStart = new Date(`${todayIst.slice(0, 4)}-01-01T00:00:00+05:30`);

    // ── Run all queries in parallel for speed ───────────────────────────────
    const [
      allTables,
      activeKotCount,
      inProgressOrderCount,
      paymentPendingCount,
      todayInvoices,
      todayOrders,
      todayOrdersByType,
      todayTopItems,
      recentSettled,
      allTimeCustomers,
      allTimeRevenue,
      monthInvoices,
      yearInvoices,
      // Staff attendance today
      todayAttendanceRaw,
      // All active staff (users + staffMembers) for the property
      activeUsers,
      activeStaffMembers,
      // Staff location pings
      staffLocationData,
      activeDeliveries,
      // Hotel & Property queries
      propDetails,
      hotelRooms,
      hotelReservations,
      hotelCheckInsToday,
      hotelCheckOutsToday,
      hotelFoliosToday,
    ] = await Promise.all([
      // 1. Tables (all, with active order if any)
      prisma.table.findMany({
        where: { propertyId },
        select: {
          id: true,
          name: true,
          status: true,
          capacity: true,
          posOrders: {
            where: { status: { notIn: ['SETTLED', 'CANCELLED', 'COMPLETED'] } },
            select: {
              id: true,
              orderNo: true,
              grandTotal: true,
              guestCount: true,
              status: true,
              createdAt: true,
              kotTickets: {
                select: { createdAt: true },
                orderBy: { createdAt: 'asc' },
                take: 1,
              },
            },
            take: 1,
          },
        },
        orderBy: { name: 'asc' },
      }),

      // 2. Active KOTs in kitchen (NEW or IN_PROGRESS)
      prisma.kotTicket.count({
        where: {
          propertyId,
          status: { in: ['NEW', 'IN_PROGRESS'] },
        },
      }),

      // 3. Orders currently in progress
      prisma.posOrder.count({
        where: {
          deletedAt: null,
          propertyId,
          status: { in: ['PENDING', 'PLACED', 'ACCEPTED', 'KOT_RUNNING', 'IN_KITCHEN', 'PREPARING', 'READY', 'READY_TO_SERVE', 'SERVED', 'BILL_PRINTED', 'HOLD'] },
        },
      }),

      // 4. Orders awaiting payment
      prisma.posOrder.count({
        where: {
          deletedAt: null,
          propertyId,
          status: 'PAYMENT_AWAITING_APPROVAL',
        },
      }),

      // 5. Today's settled invoices — revenue
      prisma.invoice.aggregate({
        where: {
          deletedAt: null,
          propertyId,
          invoiceDate: { gte: todayStart, lte: todayEnd },
          invoiceStatus: { not: 'CANCELLED' },
        },
        _sum: { totalAmount: true },
        _count: { id: true },
      }),

      // 6. Today's orders — count + guest count
      prisma.posOrder.aggregate({
        where: {
          deletedAt: null,
          propertyId,
          createdAt: { gte: todayStart, lte: todayEnd },
          status: { notIn: ['CANCELLED'] },
        },
        _count: { id: true },
        _sum: { guestCount: true, grandTotal: true },
      }),

      // 7. Today's orders grouped by type
      prisma.posOrder.groupBy({
        by: ['orderType'],
        where: {
          deletedAt: null,
          propertyId,
          createdAt: { gte: todayStart, lte: todayEnd },
          status: { notIn: ['CANCELLED'] },
        },
        _count: { id: true },
        _sum: { grandTotal: true },
      }),

      // 8. Today's top selling items
      prisma.posOrderItem.groupBy({
        by: ['productId'],
        where: {
          posOrder: {
            propertyId,
            createdAt: { gte: todayStart, lte: todayEnd },
            status: { notIn: ['CANCELLED'] },
          },
        },
        _sum: { quantity: true, totalAmount: true },
        orderBy: { _sum: { quantity: 'desc' } },
        take: 5,
      }),

      // 9. Recent settled orders (last 5)
      prisma.posOrder.findMany({
        where: {
          deletedAt: null,
          propertyId,
          status: { in: ['SETTLED', 'COMPLETED'] },
        },
        orderBy: { updatedAt: 'desc' },
        take: 5,
        select: {
          id: true,
          orderNo: true,
          grandTotal: true,
          orderType: true,
          tableNo: true,
          updatedAt: true,
          createdAt: true,
          status: true,
          deliveryCustomerName: true,
          deliveryAddress: true,
          deliveryPhone: true,
        },
      }),

      // 10. All-time customers (sum of guestCount for property)
      prisma.posOrder.aggregate({
        where: {
          deletedAt: null,
          propertyId,
          status: { notIn: ['CANCELLED'] },
        },
        _sum: { guestCount: true },
      }),

      // 11. All-time revenue
      prisma.invoice.aggregate({
        where: {
          deletedAt: null,
          propertyId,
          invoiceStatus: { not: 'CANCELLED' },
        },
        _sum: { totalAmount: true },
      }),

      // 12. This month's invoices
      prisma.invoice.aggregate({
        where: {
          deletedAt: null,
          propertyId,
          invoiceDate: { gte: monthStart, lte: todayEnd },
          invoiceStatus: { not: 'CANCELLED' },
        },
        _sum: { totalAmount: true },
        _count: { id: true },
      }),

      // 13. This year's invoices
      prisma.invoice.aggregate({
        where: {
          deletedAt: null,
          propertyId,
          invoiceDate: { gte: yearStart, lte: todayEnd },
          invoiceStatus: { not: 'CANCELLED' },
        },
        _sum: { totalAmount: true },
        _count: { id: true },
      }),

      // 12. Today's attendance records (both users & staff members)
      prisma.attendance.findMany({
        where: {
          propertyId,
          clockIn: { gte: todayStart, lte: todayEnd },
        },
        include: {
          user: { select: { id: true, fullName: true, designation: true } },
          staffMember: { select: { id: true, name: true, designation: true } },
        },
        orderBy: { clockIn: 'asc' },
      }),

      // 13. All active users for this property
      prisma.user.findMany({
        where: { propertyId, isActive: true },
        select: { id: true, fullName: true, designation: true, wtStatus: true },
      }),

      // 14. All active staff members
      prisma.staffMember.findMany({
        where: { propertyId, isActive: true },
        select: { id: true, name: true, designation: true, userId: true },
      }),

      // 15. Latest staff location pings (most recent per user)
      prisma.user.findMany({
        where: { propertyId, isActive: true },
        select: {
          id: true,
          fullName: true,
          designation: true,
          wtStatus: true,
          staffLocationPings: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: {
              lat: true,
              lng: true,
              distanceFromBase: true,
              isOutOfRange: true,
              createdAt: true,
            },
          },
        },
      }),

      // 16. Active delivery orders
      prisma.posOrder.findMany({
        where: {
          deletedAt: null,
          propertyId,
          orderType: 'DELIVERY',
          status: { notIn: ['SETTLED', 'CANCELLED', 'COMPLETED'] },
        },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          orderNo: true,
          grandTotal: true,
          orderType: true,
          tableNo: true,
          updatedAt: true,
          createdAt: true,
          status: true,
          deliveryCustomerName: true,
          deliveryAddress: true,
          deliveryPhone: true,
        },
      }),

      // 17. Current Property details
      prisma.property.findUnique({
        where: { id: propertyId },
        select: { id: true, name: true, code: true, type: true, hmsEnabled: true, city: true },
      }),

      // 18. Hotel rooms (if applicable)
      prisma.room.findMany({
        where: { propertyId },
        include: {
          roomType: { select: { name: true, baseRate: true } },
          checkIns: {
            where: { status: 'ACTIVE' },
            include: { guest: { select: { firstName: true, lastName: true, mobile: true } } },
            take: 1,
          },
        },
        orderBy: { roomNumber: 'asc' },
      }),

      // 19. Hotel active reservations
      prisma.reservation.findMany({
        where: {
          deletedAt: null,
          propertyId,
          status: { in: ['CONFIRMED', 'CHECKED_IN'] },
        },
        include: {
          guest: { select: { firstName: true, lastName: true, mobile: true } },
          roomType: { select: { name: true } },
        },
        orderBy: { arrivalDate: 'asc' },
        take: 15,
      }),

      // 20. Hotel check-ins today
      prisma.checkIn.count({
        where: {
          room: { propertyId },
          checkedInAt: { gte: todayStart, lte: todayEnd },
        },
      }),

      // 21. Hotel check-outs today
      prisma.checkOut.count({
        where: {
          checkIn: { room: { propertyId } },
          checkedOutAt: { gte: todayStart, lte: todayEnd },
        },
      }),

      // 22. Room revenue today (HA-01): room-rent lines posted today. This used to add up the
      // total charges of every folio ever, so "Today's Room Revenue" was really all-time billing.
      prisma.folioTransaction.aggregate({
        where: {
          txnType: 'DEBIT',
          txnDate: { gte: todayStart, lte: todayEnd },
          folio: { deletedAt: null, reservation: { propertyId } },
          OR: [
            { sourceModule: { in: ['ROOM_RENT', 'NIGHT_AUDIT', 'ROOM'] } },
            { description: { contains: 'Room Rent' } },
          ],
        },
        _sum: { debitAmount: true },
      }),
    ]);

    // ── Enrich top items with product names ─────────────────────────────────
    const topItemsEnriched = await Promise.all(
      todayTopItems.map(async (item: any) => {
        const product = await prisma.product.findUnique({
          where: { id: item.productId },
          select: { name: true },
        });
        return {
          productId: item.productId,
          name: product?.name || 'Unknown',
          qty: item._sum.quantity || 0,
          revenue: item._sum.totalAmount || 0,
        };
      })
    );

    // ── Table summary ────────────────────────────────────────────────────────
    const totalTables = allTables.length;
    const occupiedTables = allTables.filter(
      (t: any) => t.status !== 'VACANT'
    ).length;
    const vacantTables = totalTables - occupiedTables;

    // Enrich tables with elapsed time
    const tablesEnriched = (allTables as any[]).map((t: any) => {
      const activeOrder = t.posOrders[0] || null;
      let elapsedMinutes = 0;
      if (activeOrder) {
        const startTime = activeOrder.kotTickets[0]
          ? new Date(activeOrder.kotTickets[0].createdAt)
          : new Date(activeOrder.createdAt);
        elapsedMinutes = Math.floor((now.getTime() - startTime.getTime()) / 60000);
      }
      return {
        id: t.id,
        name: t.name,
        status: t.status,
        capacity: t.capacity,
        activeOrder: activeOrder
          ? {
              orderNo: activeOrder.orderNo,
              grandTotal: activeOrder.grandTotal,
              guestCount: activeOrder.guestCount,
              status: activeOrder.status,
              elapsedMinutes,
            }
          : null,
      };
    });

    // ── Staff attendance processing ──────────────────────────────────────────

    const attendanceToday = (todayAttendanceRaw as any[]).map((rec: any) => {
      const name = rec.user?.fullName || rec.staffMember?.name || 'Unknown';
      const designation = rec.user?.designation || rec.staffMember?.designation || '';
      const clockIn = new Date(rec.clockIn);
      const clockOut = rec.clockOut ? new Date(rec.clockOut) : null;
      const hoursWorked = clockOut
        ? Math.round(((clockOut.getTime() - clockIn.getTime()) / 3600000) * 10) / 10
        : Math.round(((now.getTime() - clockIn.getTime()) / 3600000) * 10) / 10;

      return {
        id: rec.id,
        name,
        designation,
        clockIn: rec.clockIn,
        clockOut: rec.clockOut,
        hoursWorked,
        stillPresent: !rec.clockOut,
        type: rec.userId ? 'USER' : 'STAFF',
      };
    });

    // IDs of staff who clocked in today
    const clockedInUserIds = new Set(
      (todayAttendanceRaw as any[])
        .filter((r: any) => r.userId)
        .map((r: any) => r.userId)
    );
    const clockedInStaffIds = new Set(
      (todayAttendanceRaw as any[])
        .filter((r: any) => r.staffMemberId)
        .map((r: any) => r.staffMemberId)
    );

    // Staff who haven't arrived yet
    const notArrivedUsers = (activeUsers as any[])
      .filter((u: any) => !clockedInUserIds.has(u.id))
      .map((u: any) => ({ id: u.id, name: u.fullName, designation: u.designation, type: 'USER' }));
    const notArrivedStaff = (activeStaffMembers as any[])
      .filter((s: any) => !clockedInStaffIds.has(s.id))
      .map((s: any) => ({ id: s.id, name: s.name, designation: s.designation, type: 'STAFF' }));
    const notArrivedToday = [...notArrivedUsers, ...notArrivedStaff];

    // HA-01: on duty = an open clock-in, whatever day it started (night shifts), as the Staff page counts
    const presentNow = await prisma.attendance.count({
      where: { propertyId, clockOut: null, clockIn: { gte: new Date(now.getTime() - 36 * 3600_000) } },
    });
    const totalActiveStaff = activeUsers.length + activeStaffMembers.length;

    // ── Staff location ───────────────────────────────────────────────────────
    const staffLocations = (staffLocationData as any[]).map((u: any) => {
      const ping = u.staffLocationPings[0] || null;
      return {
        userId: u.id,
        fullName: u.fullName,
        designation: u.designation,
        wtStatus: u.wtStatus,
        lastSeen: ping?.createdAt || null,
        isTracking: !!ping,
        isOutOfRange: ping?.isOutOfRange ?? false,
        distanceFromBase: ping?.distanceFromBase ?? null,
        lat: ping?.lat ?? null,
        lng: ping?.lng ?? null,
      };
    });

    // ── Order type breakdown ─────────────────────────────────────────────────
    const orderTypeMap: Record<string, { count: number; revenue: number }> = {
      DINE_IN: { count: 0, revenue: 0 },
      TAKEAWAY: { count: 0, revenue: 0 },
      DELIVERY: { count: 0, revenue: 0 },
      PARKING: { count: 0, revenue: 0 },
    };
    (todayOrdersByType as any[]).forEach((row: any) => {
      const key = row.orderType as string;
      orderTypeMap[key] = {
        count: row._count.id || 0,
        revenue: row._sum.grandTotal || 0,
      };
    });

    // ── Avg order value ──────────────────────────────────────────────────────
    const todayTotalSales = todayInvoices._sum.totalAmount || 0;
    const todayOrderCount = todayOrders._count.id || 0;
    const avgOrderValue = todayOrderCount > 0 ? todayTotalSales / todayOrderCount : 0;

    // ── Hotel Operations Processing ──────────────────────────────────────────
    const isHotel = propDetails?.type === 'HOTEL' || propDetails?.hmsEnabled === true;
    const totalRooms = hotelRooms.length;
    const occupiedRooms = hotelRooms.filter((r: any) => r.status === 'OCCUPIED').length;
    const availableRooms = hotelRooms.filter((r: any) => r.status === 'AVAILABLE' || r.status === 'VACANT').length;
    const dirtyRooms = hotelRooms.filter((r: any) => r.housekeepingStatus === 'DIRTY').length;
    const maintenanceRooms = hotelRooms.filter((r: any) => r.status === 'MAINTENANCE').length;
    const todayRoomRevenue = Math.round(((hotelFoliosToday as any)._sum?.debitAmount || 0) * 100) / 100;

    const enrichedRooms = hotelRooms.map((r: any) => {
      const activeCheckIn = r.checkIns?.[0];
      const guestName = activeCheckIn?.guest
        ? `${activeCheckIn.guest.firstName || ''} ${activeCheckIn.guest.lastName || ''}`.trim()
        : null;
      return {
        id: r.id,
        roomNumber: r.roomNumber,
        type: r.roomType?.name || 'Standard',
        price: r.customRate || r.roomType?.baseRate || 0,
        status: r.status,
        housekeepingStatus: r.housekeepingStatus,
        guestName,
      };
    });

    const enrichedReservations = hotelReservations.map((res: any) => ({
      id: res.id,
      bookingNo: res.bookingNo,
      guestName: res.guest ? `${res.guest.firstName || ''} ${res.guest.lastName || ''}`.trim() : 'Guest',
      phone: res.guest?.mobile,
      roomType: res.roomType?.name || 'Standard',
      status: res.status,
      arrivalDate: res.arrivalDate,
      departureDate: res.departureDate,
    }));

    return NextResponse.json({
      success: true,
      data: {
        property: propDetails,
        hotel: {
          isHotel,
          totalRooms,
          occupiedRooms,
          availableRooms,
          dirtyRooms,
          maintenanceRooms,
          todayCheckIns: hotelCheckInsToday,
          todayCheckOuts: hotelCheckOutsToday,
          todayDepartures: hotelCheckOutsToday,
          todayRoomRevenue,
          rooms: enrichedRooms,
          recentBookings: enrichedReservations,
        },
        // Live ops
        live: {
          totalTables,
          occupiedTables,
          vacantTables,
          activeKotCount,
          inProgressOrderCount,
          paymentPendingCount,
          tables: tablesEnriched,
          activeDeliveries,
        },
        // Today's business
        today: {
          totalSales: isHotel ? (todayTotalSales + todayRoomRevenue) : todayTotalSales,
          fnbSales: todayTotalSales,
          roomSales: todayRoomRevenue,
          invoiceCount: todayInvoices._count.id || 0,
          orderCount: todayOrderCount,
          totalCustomers: todayOrders._sum.guestCount || 0,
          avgOrderValue: Math.round(avgOrderValue),
          orderTypes: orderTypeMap,
          topItems: topItemsEnriched,
          recentSettled,
        },
        // All-time
        allTime: {
          totalCustomers: allTimeCustomers._sum.guestCount || 0,
          totalRevenue: allTimeRevenue._sum.totalAmount || 0,
        },
        // Period totals
        period: {
          monthSales: monthInvoices._sum.totalAmount || 0,
          monthInvoiceCount: monthInvoices._count.id || 0,
          yearSales: yearInvoices._sum.totalAmount || 0,
          yearInvoiceCount: yearInvoices._count.id || 0,
        },
        // Staff
        staff: {
          totalActive: totalActiveStaff,
          presentNow,
          notArrivedCount: notArrivedToday.length,
          attendanceToday,
          notArrivedToday,
          locations: staffLocations,
        },
      },
    });
  } catch (error: any) {
    console.error('[Restaurant Dashboard]', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Server error' },
      { status: 500 }
    );
  }
}
