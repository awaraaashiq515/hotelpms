import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, getMultiTenantWhere, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const thresholdHours = searchParams.get('thresholdHours');
    const propertyIdParam = searchParams.get('propertyId');
    const scope = searchParams.get('scope');
    
    const where =
      scope === 'org' && session.organizationId
        ? { property: { organizationId: session.organizationId } }
        : getMultiTenantWhere(session, propertyIdParam);

    // Apply auto-clear threshold if provided
    const thresholdDate = thresholdHours 
      ? new Date(Date.now() - parseInt(thresholdHours) * 60 * 60 * 1000)
      : new Date(Date.now() - 7 * 24 * 60 * 60 * 1000); // 7 days safety limit if disabled

    console.log('[Counter API] Session:', { role: session.role, org: session.organizationId });
    console.log('[Counter API] Threshold:', thresholdDate.toISOString());

    const orders = await prisma.posOrder.findMany({
      where: {
        ...where,
        createdAt: { gte: thresholdDate },
        OR: [
          { status: { in: ['OPEN', 'PENDING', 'PLACED', 'IN_KITCHEN', 'PREPARING', 'READY', 'SERVED', 'BILL_PRINTED', 'KOT_RUNNING', 'PAYMENT_AWAITING_APPROVAL'] } },
          { paymentRequested: true }
        ],
        status: { not: 'SETTLED' },
        deletedAt: null
      },
      include: {
        items: { 
          include: { 
            product: { select: { name: true, image: true } } 
          } 
        },
        guest: { select: { id: true, firstName: true, lastName: true, mobile: true } },
        table: { select: { id: true, name: true } },
        parkingSlot: { select: { id: true, name: true } },
        servedBy: { select: { id: true, fullName: true, role: { select: { name: true } } } },
        staffMember: { select: { id: true, name: true } },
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
      take: 100,
    });

    const roomIdsToResolve = Array.from(
      new Set(
        orders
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

    const enrichedOrders = orders.map((o: any) => {
      const roomNumber =
        o.folio?.reservation?.rooms?.[0]?.room?.roomNumber ||
        (o.roomId ? roomMap.get(o.roomId) || null : null);
      return {
        ...o,
        roomNumber,
      };
    });

    console.log(`[Counter API] Found ${enrichedOrders.length} orders`);

    return apiResponse(enrichedOrders, 'Counter pending orders fetched');
  } catch (error) {
    return apiError(error);
  }
}
