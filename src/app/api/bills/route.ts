import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, getMultiTenantWhere } from '@/lib/api-utils';
import { getSession } from '@/lib/session';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const date = searchParams.get('date'); // YYYY-MM-DD
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const propertyId = searchParams.get('propertyId');
    const includeAllStatuses = searchParams.get('includeAllStatuses') === 'true' || searchParams.get('status') === 'all';
    const orderType = searchParams.get('orderType');
    const scope = searchParams.get('scope');

    const multiTenantWhere =
      scope === 'org' && session.organizationId
        ? { property: { organizationId: session.organizationId } }
        : getMultiTenantWhere(session);

    // Build date filter
    let dateFilter: any = {};
    if (date) {
      const dayStart = new Date(date + 'T00:00:00');
      const dayEnd = new Date(date + 'T23:59:59.999');
      dateFilter = { createdAt: { gte: dayStart, lte: dayEnd } };
    } else if (startDate && endDate) {
      dateFilter = {
        createdAt: {
          gte: new Date(startDate + 'T00:00:00'),
          lte: new Date(endDate + 'T23:59:59.999'),
        },
      };
    }

    // Build final where clause
    const where: any = {
      ...multiTenantWhere,
      ...(includeAllStatuses ? {} : { status: { in: ['SETTLED', 'COMPLETED'] } }),
      ...(orderType && orderType !== 'ALL' ? { orderType } : {}),
      ...dateFilter,
    };

    if (propertyId && propertyId !== 'all') {
      where.propertyId = propertyId;
    }

    const rawOrders = await prisma.posOrder.findMany({
      where: { ...where, deletedAt: null },
      include: {
        property: { select: { name: true, city: true } },
        items: {
          include: { product: { select: { id: true, name: true, sku: true } } },
        },
        staffMember: true,
        driver: true,
        table: { select: { id: true, name: true } },
        guest: { select: { id: true, firstName: true, lastName: true, mobile: true } },
        folio: {
          select: {
            reservation: {
              select: {
                rooms: {
                  select: {
                    room: { select: { id: true, roomNumber: true } },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Resolve roomNumber for orders that have roomId without folio.reservation.rooms
    const roomIdsToResolve = Array.from(
      new Set(
        rawOrders
          .filter((o: any) => o.roomId && !o.folio?.reservation?.rooms?.[0]?.room?.roomNumber)
          .map((o: any) => o.roomId as string)
      )
    );
    const resolvedRooms = roomIdsToResolve.length > 0
      ? await prisma.room.findMany({
          where: { id: { in: roomIdsToResolve } },
          select: { id: true, roomNumber: true },
        })
      : [];
    const roomMap = new Map(resolvedRooms.map((r) => [r.id, r.roomNumber]));

    const orders = rawOrders.map((o: any) => {
      const roomNumber =
        o.folio?.reservation?.rooms?.[0]?.room?.roomNumber ||
        (o.roomId ? roomMap.get(o.roomId) || o.roomId : null);
      return {
        ...o,
        roomNumber,
        tableNo: o.tableNo || o.table?.name || null,
      };
    });

    // Compute aggregates
    const totalOrders = orders.length;
    const totalSubtotal = orders.reduce((s: any, o: any) => s + (o.subtotal || 0), 0);
    const totalTax = orders.reduce((s: any, o: any) => s + (o.taxAmount || 0), 0);
    const totalDiscount = orders.reduce((s: any, o: any) => s + (o.discountAmount || 0), 0);
    const totalGrand = orders.reduce((s: any, o: any) => s + (o.grandTotal || 0), 0);

    return apiResponse({
      orders,
      summary: {
        totalOrders,
        totalSubtotal,
        totalTax,
        totalDiscount,
        totalGrand,
        averageOrder: totalOrders > 0 ? totalGrand / totalOrders : 0,
      },
    }, 'Bills fetched successfully');
  } catch (error) {
    return apiError(error);
  }
}
