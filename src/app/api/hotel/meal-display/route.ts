import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiError, apiResponse, getMultiTenantWhere } from '@/lib/api-utils';
import { getSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

/**
 * GET /api/hotel/meal-display
 * Returns all active check-ins with room, guest, meal plan, and today's room-service orders.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const propertyIdParam = searchParams.get('propertyId');
    const where = getMultiTenantWhere(session, propertyIdParam);
    const propertyId = (where.propertyId || session.propertyId) as string;

    if (!propertyId) return apiError(new Error('Property ID not found'), 400);

    // If current property is a Restaurant outlet (not a Hotel), resolve the linked Hotel property in the same org
    let targetHotelPropertyId = propertyId;
    const currentProperty = await prisma.property
      .findUnique({
        where: { id: propertyId },
        include: { organization: { select: { businessType: true } } },
      })
      .catch(() => null);

    if (
      currentProperty &&
      !currentProperty.hmsEnabled &&
      currentProperty.type !== 'HOTEL' &&
      session.organizationId &&
      currentProperty.organization?.businessType !== 'BOTH_SEPARATE'
    ) {
      const orgHotels = await prisma.property.findMany({
        where: {
          organizationId: session.organizationId,
          OR: [{ hmsEnabled: true }, { type: 'HOTEL' }],
        },
        orderBy: { createdAt: 'asc' },
      });

      const matchedHotel =
        orgHotels.find(
          (h) =>
            currentProperty.city &&
            h.city &&
            h.city.toLowerCase() === currentProperty.city.toLowerCase()
        ) ||
        orgHotels.find(
          (h) =>
            currentProperty.code &&
            h.code &&
            currentProperty.code.toLowerCase().startsWith(h.code.toLowerCase())
        ) ||
        orgHotels[0];

      if (matchedHotel) {
        targetHotelPropertyId = matchedHotel.id;
      }
    }

    // 1. Get all active check-ins with room, guest and reservation (for meal plan)
    const activeCheckIns = await (prisma as any).checkIn.findMany({
      where: {
        status: 'ACTIVE',
        room: { propertyId: targetHotelPropertyId },
      },
      include: {
        room: {
          include: { roomType: { select: { name: true } } },
        },
        guest: {
          select: { id: true, firstName: true, lastName: true, mobile: true },
        },
        reservation: {
          select: {
            id: true,
            mealPlan: true,
            adults: true,
            children: true,
            arrivalDate: true,
            departureDate: true,
          },
        },
      },
      orderBy: { room: { roomNumber: 'asc' } },
    });

    // 2. Today's room-service POS orders for this property
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const roomIds: string[] = activeCheckIns.map((ci: any) => ci.roomId);

    const orderPropertyIds = Array.from(new Set([propertyId, targetHotelPropertyId]));

    const todayRoomOrders: any[] = roomIds.length
      ? await (prisma as any).posOrder.findMany({
          where: {
            deletedAt: null,
            propertyId: { in: orderPropertyIds },
            roomId: { in: roomIds },
            createdAt: { gte: todayStart, lte: todayEnd },
            status: { notIn: ['CANCELLED'] },
          },
          include: {
            items: {
              include: {
                product: {
                  select: {
                    id: true,
                    name: true,
                    category: { select: { name: true } },
                  },
                },
              },
            },
            outlet: { select: { name: true } },
          },
          orderBy: { createdAt: 'desc' },
        })
      : [];

    // 3. Map roomId → orders
    const ordersByRoom: Record<string, any[]> = {};
    for (const order of todayRoomOrders) {
      if (!order.roomId) continue;
      if (!ordersByRoom[order.roomId]) ordersByRoom[order.roomId] = [];
      ordersByRoom[order.roomId].push(order);
    }

    // 3b. Fetch meal consumption status & history from AuditLog
    const todayDateStr = new Date().toISOString().split('T')[0];
    const mealLogs = await prisma.auditLog.findMany({
      where: {
        propertyId: { in: orderPropertyIds },
        moduleName: 'MEAL_CONSUMPTION',
      },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });

    const latestByRecordKey = new Map<string, any>();
    for (const log of mealLogs) {
      if (!latestByRecordKey.has(log.recordId)) {
        try {
          const parsed = log.newData ? JSON.parse(log.newData) : {};
          latestByRecordKey.set(log.recordId, {
            id: log.id,
            ...parsed,
            markedAt: parsed.markedAt || log.createdAt,
          });
        } catch {}
      }
    }

    const mealStatusByCheckIn: Record<string, Record<string, { status: string; markedBy: string; markedAt: string }>> = {};
    const mealHistory: any[] = [];
    for (const [, entry] of latestByRecordKey.entries()) {
      if (entry.date === todayDateStr && entry.checkInId && entry.mealType) {
        if (!mealStatusByCheckIn[entry.checkInId]) mealStatusByCheckIn[entry.checkInId] = {};
        mealStatusByCheckIn[entry.checkInId][entry.mealType] = {
          status: entry.status,
          markedBy: entry.markedBy || 'Staff',
          markedAt: entry.markedAt,
        };
      }
      if (entry.status === 'SERVED') {
        mealHistory.push(entry);
      }
    }
    mealHistory.sort((a, b) => new Date(b.markedAt).getTime() - new Date(a.markedAt).getTime());

    const mealPlanLabels: Record<string, string> = {
      RO: 'Room Only',
      CP: 'Bed & Breakfast',
      MAP: 'Half Board',
      AP: 'Full Board',
      EP: 'European Plan',
    };

    const mealsForPlan: Record<string, string[]> = {
      RO: [],
      EP: [],
      CP: ['Breakfast'],
      MAP: ['Breakfast', 'Dinner'],
      AP: ['Breakfast', 'Lunch', 'Dinner'],
    };

    const data = activeCheckIns.map((ci: any) => {
      const orders: any[] = ordersByRoom[ci.roomId] || [];
      const mealPlanCode: string = ci.reservation?.mealPlan || 'RO';
      const orderedItems = orders.flatMap((o: any) =>
        o.items.map((item: any) => ({
          name: item.product?.name || 'Unknown',
          category: item.product?.category?.name || '',
          qty: item.quantity,
          unitPrice: item.unitPrice,
          totalAmount: item.totalAmount,
          orderNo: o.orderNo,
          orderStatus: o.status,
          orderedAt: o.createdAt,
          outlet: o.outlet?.name || 'Restaurant',
        }))
      );

      return {
        checkInId: ci.id,
        reservationId: ci.reservation?.id,
        roomId: ci.roomId,
        roomNumber: ci.room?.roomNumber || '',
        roomType: ci.room?.roomType?.name || '',
        floor: ci.room?.floor || '',
        guestName: [ci.guest?.firstName, ci.guest?.lastName].filter(Boolean).join(' '),
        guestMobile: ci.guest?.mobile || '',
        mealPlanCode,
        mealPlanLabel: mealPlanLabels[mealPlanCode] || mealPlanCode,
        mealsIncluded: mealsForPlan[mealPlanCode] || [],
        adults: ci.reservation?.adults || 1,
        children: ci.reservation?.children || 0,
        pax: (ci.reservation?.adults || 1) + (ci.reservation?.children || 0),
        checkedInAt: ci.checkedInAt,
        expectedCheckoutAt: ci.expectedCheckoutAt,
        orders: orders.map((o: any) => ({
          orderId: o.id,
          orderNo: o.orderNo,
          status: o.status,
          grandTotal: o.grandTotal,
          createdAt: o.createdAt,
          itemCount: o.items?.length || 0,
        })),
        orderedItems,
        totalOrderValue: orders.reduce((s: number, o: any) => s + o.grandTotal, 0),
        orderCount: orders.length,
        mealConsumption: mealStatusByCheckIn[ci.id] || {},
      };
    });

    const summary = {
      totalCheckIns: data.length,
      byMealPlan: data.reduce(
        (acc: Record<string, { count: number; label: string }>, ci: any) => {
          const code = ci.mealPlanCode;
          if (!acc[code]) acc[code] = { count: 0, label: ci.mealPlanLabel };
          acc[code].count++;
          return acc;
        },
        {} as Record<string, { count: number; label: string }>
      ),
      totalRoomServiceOrders: todayRoomOrders.length,
      totalRoomServiceRevenue: todayRoomOrders.reduce((s: number, o: any) => s + o.grandTotal, 0),
      totalPax: data.reduce((s: number, ci: any) => s + ci.pax, 0),
    };

    return apiResponse({ rooms: data, summary, mealHistory }, 'Meal display data fetched successfully');
  } catch (error) {
    return apiError(error);
  }
}

/**
 * POST /api/hotel/meal-display
 * Mark a guest's meal (Breakfast / Lunch / Dinner) as SERVED or PENDING for today.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { checkInId, roomNumber, guestName, mealPlanCode, mealType, status, pax } = body;

    if (!checkInId || !mealType || !['SERVED', 'PENDING'].includes(status)) {
      return apiError(new Error('checkInId, mealType, and valid status (SERVED | PENDING) are required'), 400);
    }

    const where = getMultiTenantWhere(session, null);
    const propertyId = (where.propertyId || session.propertyId) as string;
    if (!propertyId) return apiError(new Error('Property ID not found'), 400);

    const sessionUserId = (session as any)?.userId || (session as any)?.id || null;
    let markedBy =
      (session as any)?.fullName ||
      (session as any)?.name ||
      (session as any)?.email ||
      '';
    if (!markedBy && sessionUserId) {
      const userRec = await prisma.user.findUnique({
        where: { id: sessionUserId },
        select: { fullName: true, email: true },
      }).catch(() => null);
      markedBy = userRec?.fullName || userRec?.email || '';
    }
    if (!markedBy) markedBy = (session as any)?.role || 'Staff';

    const dateStr = new Date().toISOString().split('T')[0];
    const recordId = `${checkInId}_${dateStr}_${mealType}`;
    const markedAt = new Date().toISOString();

    await prisma.auditLog.create({
      data: {
        propertyId,
        userId: sessionUserId,
        moduleName: 'MEAL_CONSUMPTION',
        actionType: status === 'SERVED' ? 'MARK_SERVED' : 'MARK_PENDING',
        recordId,
        newData: JSON.stringify({
          checkInId,
          roomNumber: roomNumber || '',
          guestName: guestName || 'Guest',
          mealPlanCode: mealPlanCode || 'RO',
          mealType,
          date: dateStr,
          status,
          pax: Number(pax) || 1,
          markedBy,
          markedAt,
        }),
      },
    });

    return apiResponse(
      { checkInId, mealType, status, markedBy, markedAt },
      `Meal marked as ${status}`
    );
  } catch (error) {
    return apiError(error);
  }
}
