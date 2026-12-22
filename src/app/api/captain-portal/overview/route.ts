import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiError, apiResponse } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { sameOrganization } from '@/lib/staff-scope';
import { getBillVisibilityConfig } from '@/lib/bill-visibility';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !session.id) {
      return apiError(new Error('Unauthorized'), 401);
    }

    const { searchParams } = new URL(request.url);
    const propertyCodeParam = searchParams.get('propertyCode');

    const user = await prisma.user.findUnique({
      where: { id: session.id },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        avatarUrl: true,
        propertyId: true,
        designation: true,
        role: { select: { name: true } },
        staffMember: { select: { id: true, designation: true, name: true } },
      },
    });

    if (!user) return apiError(new Error('User not found'), 404);

    let propertyId = user.propertyId || session.propertyId || null;
    if (propertyCodeParam) {
      const propByCode = await prisma.property.findFirst({
        where: { code: { equals: propertyCodeParam } },
        select: { id: true },
      });
      if (propByCode) {
        if (!(await sameOrganization(session, propByCode.id))) return apiError(new Error('You do not have access to this hotel.'), 403);
        propertyId = propByCode.id;
      }
    }

    if (!propertyId) {
      return apiError(new Error('Property not found'), 400);
    }

    const property = await prisma.property.findUnique({
      where: { id: propertyId },
      select: {
        id: true,
        name: true,
        code: true,
        organizationId: true,
        restaurantRoomChargingEnabled: true,
      },
    });

    if (!property) return apiError(new Error('Property not found'), 404);

    const orgProperties = property.organizationId
      ? await prisma.property.findMany({
          where: { organizationId: property.organizationId },
          select: { id: true, name: true },
        })
      : [{ id: property.id, name: property.name }];
    const orgPropertyIds = orgProperties.map((p) => p.id);
    const propNameById = new Map(orgProperties.map((p) => [p.id, p.name]));

    const desigUpper = `${user.role?.name || ''} ${user.designation || ''} ${user.staffMember?.designation || ''}`.toUpperCase();
    const hasRoomCap = desigUpper.includes('ROOM');
    const hasRestCap = desigUpper.includes('RESTAURANT');
    const captainScope: 'RESTAURANT' | 'ROOM_SERVICE' | 'BOTH' =
      hasRoomCap && hasRestCap
        ? 'BOTH'
        : hasRoomCap
        ? 'ROOM_SERVICE'
        : 'RESTAURANT';
    const defaultMode: 'ROOM_SERVICE' | 'RESTAURANT' =
      captainScope === 'ROOM_SERVICE' ? 'ROOM_SERVICE' : 'RESTAURANT';

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const [
      floors,
      tables,
      activeDineInOrders,
      roomServiceOrders,
      activeCheckIns,
      activeKots,
      staffUsers,
      staffMembers,
      todayAttendances,
      recentNotifications,
      categories,
      billConfig,
    ] = await Promise.all([
      prisma.floor.findMany({
        where: { propertyId },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
      prisma.table.findMany({
        where: { propertyId },
        orderBy: [{ floorId: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          capacity: true,
          status: true,
          floorId: true,
          tableAssignments: {
            select: {
              userId: true,
              user: { select: { id: true, fullName: true } },
            },
          },
        },
      }),
      prisma.posOrder.findMany({
        where: {
          propertyId,
          deletedAt: null,
          orderType: 'DINE_IN',
          status: { notIn: ['SETTLED', 'COMPLETED', 'CANCELLED', 'VOID'] },
        },
        orderBy: { createdAt: 'desc' },
        include: {
          items: {
            include: {
              product: { select: { id: true, name: true, isVeg: true } },
            },
          },
          servedBy: { select: { id: true, fullName: true } },
          staffMember: { select: { id: true, name: true } },
          kotTickets: {
            select: { id: true, kotNo: true, status: true, createdAt: true },
            orderBy: { createdAt: 'desc' },
          },
        },
      }),
      prisma.posOrder.findMany({
        where: {
          propertyId,
          deletedAt: null,
          orderType: 'ROOM_SERVICE',
          OR: [
            { status: { notIn: ['SETTLED', 'COMPLETED', 'CANCELLED', 'VOID', 'TRAY_CLEARED'] } },
            { createdAt: { gte: todayStart } },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 40,
        include: {
          items: {
            include: {
              product: { select: { id: true, name: true, isVeg: true } },
            },
          },
          guest: { select: { id: true, firstName: true, lastName: true, mobile: true } },
          servedBy: { select: { id: true, fullName: true } },
          staffMember: { select: { id: true, name: true } },
          kotTickets: {
            select: { id: true, kotNo: true, status: true, createdAt: true },
            orderBy: { createdAt: 'desc' },
          },
        },
      }),
      prisma.checkIn.findMany({
        where: {
          status: 'CHECKED_IN',
          room: { propertyId },
        },
        include: {
          room: { select: { id: true, roomNumber: true, floor: true, housekeepingStatus: true } },
          guest: { select: { id: true, firstName: true, lastName: true, mobile: true, segment: true } },
          reservation: {
            select: {
              id: true,
              bookingNo: true,
              mealPlan: true,
              isOwnerGuest: true,
              folios: {
                where: { status: 'OPEN' },
                select: { id: true, folioNo: true },
                take: 1,
              },
            },
          },
        },
        orderBy: { room: { roomNumber: 'asc' } },
      }),
      prisma.kotTicket.findMany({
        where: {
          propertyId,
          status: { in: ['NEW', 'PENDING', 'PREPARING', 'READY'] },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: {
          items: {
            include: {
              posOrderItem: {
                select: {
                  quantity: true,
                  variantName: true,
                  portion: true,
                  product: { select: { name: true, isVeg: true } },
                },
              },
            },
          },
          order: {
            select: {
              id: true,
              orderNo: true,
              orderType: true,
              tableNo: true,
              roomId: true,
            },
          },
        },
      }),
      prisma.user.findMany({
        where: { propertyId: { in: orgPropertyIds }, isActive: true },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          propertyId: true,
          designation: true,
          role: { select: { name: true } },
          staffMember: { select: { designation: true, phone: true } },
        },
        orderBy: { fullName: 'asc' },
      }),
      prisma.staffMember.findMany({
        where: { propertyId: { in: orgPropertyIds }, isActive: true },
        select: { id: true, name: true, designation: true, phone: true, userId: true },
        orderBy: { name: 'asc' },
      }),
      prisma.attendance.findMany({
        where: {
          propertyId: { in: orgPropertyIds },
          clockIn: { gte: todayStart },
        },
        orderBy: { clockIn: 'desc' },
        select: {
          userId: true,
          staffMemberId: true,
          clockIn: true,
          clockOut: true,
        },
      }),
      prisma.notification.findMany({
        where: {
          propertyId,
          createdAt: { gte: todayStart },
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
        select: {
          id: true,
          title: true,
          message: true,
          type: true,
          priority: true,
          createdAt: true,
        },
      }),
      prisma.category.findMany({
        where: { propertyId },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          products: {
            where: { availabilityStatus: true },
            orderBy: { name: 'asc' },
            select: {
              id: true,
              name: true,
              sellingPrice: true,
              halfPrice: true,
              isVeg: true,
              taxRate: true,
              variants: {
                select: { id: true, name: true, price: true },
              },
            },
          },
        },
      }),
      getBillVisibilityConfig(propertyId),
    ]);

    const roomMap = new Map<string, { roomNumber: string; guestName: string }>();
    const occupiedRooms = activeCheckIns.map((ci) => {
      const guestName = `${ci.guest?.firstName || ''} ${ci.guest?.lastName || ''}`.trim() || 'Guest';
      if (ci.room?.id) {
        roomMap.set(ci.room.id, { roomNumber: ci.room.roomNumber, guestName });
      }
      return {
        checkInId: ci.id,
        roomId: ci.room?.id || '',
        roomNumber: ci.room?.roomNumber || '—',
        floor: ci.room?.floor || 1,
        housekeepingStatus: ci.room?.housekeepingStatus || 'CLEAN',
        guestId: ci.guest?.id || null,
        guestName,
        guestMobile: ci.guest?.mobile || null,
        bookingNo: ci.reservation?.bookingNo || null,
        mealPlan: ci.reservation?.mealPlan || 'RO',
        isVip: Boolean(ci.reservation?.isOwnerGuest || ci.guest?.segment === 'VIP'),
        folioId: ci.reservation?.folios?.[0]?.id || null,
      };
    });

    const ordersByTableId = new Map<string, (typeof activeDineInOrders)[number]>();
    for (const o of activeDineInOrders) {
      if (o.restaurantTableId && !ordersByTableId.has(o.restaurantTableId)) {
        ordersByTableId.set(o.restaurantTableId, o);
      }
    }

    const isVirtualTable = (t: { name: string; capacity: number }) =>
      t.capacity >= 999 ||
      /^(home\s*delivery|delivery|takeaway|parcel|online)$/i.test(t.name.trim());

    const enrichedTables = tables
      .filter((t) => !isVirtualTable(t))
      .map((t) => {
      const order = ordersByTableId.get(t.id) || null;
      return {
        id: t.id,
        name: t.name,
        capacity: t.capacity,
        status: order ? 'OCCUPIED' : t.status,
        floorId: t.floorId,
        assignedWaiters: t.tableAssignments.map((sa) => sa.user),
        activeOrder: order
          ? {
              id: order.id,
              orderNo: order.orderNo,
              status: order.status,
              guestCount: order.guestCount,
              grandTotal: billConfig.roomPortalBill || billConfig.whatsappBills ? order.grandTotal : 0,
              paymentRequested: order.paymentRequested,
              createdAt: order.createdAt,
              servedByName: order.servedBy?.fullName || order.staffMember?.name || null,
              latestKotStatus: order.kotTickets?.[0]?.status || null,
              items: order.items.map((it) => ({
                id: it.id,
                productId: it.productId,
                name: it.product?.name || 'Item',
                isVeg: it.product?.isVeg ?? true,
                quantity: it.quantity,
                unitPrice: it.unitPrice,
                variantName: it.variantName,
                portion: it.portion,
              })),
            }
          : null,
      };
    });

    const enrichedRoomOrders = roomServiceOrders.map((o) => {
      const rm = o.roomId ? roomMap.get(o.roomId) : undefined;
      return {
        id: o.id,
        orderNo: o.orderNo,
        status: o.status,
        roomId: o.roomId,
        roomNumber: rm?.roomNumber || o.tableNo?.replace(/^Room\s+/i, '') || 'Room',
        guestName:
          rm?.guestName ||
          (o.guest ? `${o.guest.firstName} ${o.guest.lastName || ''}`.trim() : 'In-Room Guest'),
        guestMobile: o.guest?.mobile || null,
        grandTotal: billConfig.roomPortalBill ? o.grandTotal : 0,
        createdAt: o.createdAt,
        deliveryInstructions: o.deliveryInstructions || null,
        assignedRunnerId: o.servedById || o.staffMemberId || null,
        assignedRunnerName: o.servedBy?.fullName || o.staffMember?.name || null,
        latestKotStatus: o.kotTickets?.[0]?.status || null,
        items: o.items.map((it) => ({
          id: it.id,
          name: it.product?.name || 'Item',
          isVeg: it.product?.isVeg ?? true,
          quantity: it.quantity,
          variantName: it.variantName,
          portion: it.portion,
        })),
      };
    });

    const enrichedKots = activeKots
      .filter((k) => {
        if (captainScope === 'ROOM_SERVICE') return k.order?.orderType === 'ROOM_SERVICE';
        if (captainScope === 'RESTAURANT') return k.order?.orderType !== 'ROOM_SERVICE';
        return true;
      })
      .map((k) => ({
      id: k.id,
      kotNo: k.kotNo,
      status: k.status,
      kitchenStation: k.kitchenStation || 'MAIN',
      orderId: k.orderId,
      orderNo: k.order?.orderNo || '',
      orderType: k.order?.orderType || 'DINE_IN',
      tableNo: k.tableNo || k.order?.tableNo || (k.roomId ? `Room ${roomMap.get(k.roomId)?.roomNumber || ''}` : 'Walk-in'),
      createdAt: k.createdAt,
      items: k.items.map((ki) => ({
        id: ki.id,
        name: ki.posOrderItem?.product?.name || 'Item',
        isVeg: ki.posOrderItem?.product?.isVeg ?? true,
        quantity: ki.posOrderItem?.quantity || ki.quantity,
        variantName: ki.posOrderItem?.variantName,
        portion: ki.posOrderItem?.portion,
        notes: ki.notes,
      })),
    }));

    const nonServicePattern =
      /ADMIN|OWNER|RECEPTION|TABLET|ROOM_PORTAL|ROOM_DEVICE|SECURITY|GUARD|DISPLAY_USER|SINGER|ARTIST|DRIVER|RIDER|KITCHEN|CHEF|COOK|CASHIER|RESTAURANT\s*POS/i;

    const restaurantStaffPattern = /WAITER|RESTAURANT\s*CAPTAIN|STEWARD|HEAD\s*WAITER|HELPER|^CAPTAIN$/i;
    const roomServiceStaffPattern = /ROOM\s*SERVICE|BELLBOY|RUNNER|HOUSEKEEP/i;

    const attendanceByUserId = new Map<
      string,
      { clockIn: Date; clockOut: Date | null }
    >();
    for (const att of todayAttendances) {
      if (att.userId && !attendanceByUserId.has(att.userId)) {
        attendanceByUserId.set(att.userId, { clockIn: att.clockIn, clockOut: att.clockOut });
      }
    }

    const serviceWaiters = staffUsers
      .filter((u) => {
        const roleName = u.role?.name || '';
        const desig = u.staffMember?.designation || u.designation || '';
        const combined = `${roleName} ${desig}`.trim();
        if (nonServicePattern.test(combined)) return false;

        if (defaultMode === 'ROOM_SERVICE') {
          return roomServiceStaffPattern.test(combined);
        }
        return restaurantStaffPattern.test(desig || roleName);
      })
      .map((u) => {
        const att = attendanceByUserId.get(u.id);
        return {
          id: u.id,
          name: u.fullName,
          role: u.staffMember?.designation || u.designation || u.role?.name || 'Waiter',
          phone: u.phone || u.staffMember?.phone || null,
          email: u.email || null,
          propertyName: u.propertyId ? propNameById.get(u.propertyId) || null : null,
          type: 'USER' as const,
          isOnDuty: Boolean(att && !att.clockOut),
          clockInTime: att?.clockIn ? att.clockIn.toISOString() : null,
          clockOutTime: att?.clockOut ? att.clockOut.toISOString() : null,
        };
      });

    return apiResponse({
      property,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        avatarUrl: user.avatarUrl,
        role: user.role?.name || session.role,
        designation: user.staffMember?.designation || user.designation || 'Captain',
        defaultMode,
        captainScope,
      },
      floors: floors.filter((f) => enrichedTables.some((t) => t.floorId === f.id)),
      tables: enrichedTables,
      roomOrders: enrichedRoomOrders,
      occupiedRooms,
      kots: enrichedKots,
      waiters: serviceWaiters,
      notifications: recentNotifications.map((n) => ({
        ...n,
        createdAt: n.createdAt.toISOString(),
      })),
      staffMembers: staffMembers.map((sm) => ({
        id: sm.id,
        name: sm.name,
        role: sm.designation || 'Staff',
        type: 'STAFF' as const,
      })),
      categories: categories.filter((c) => c.products.length > 0),
      showRoomBillAmount: billConfig.roomPortalBill,
    });
  } catch (error) {
    console.error('[Captain Portal Overview Error]:', error);
    return apiError(error);
  }
}
