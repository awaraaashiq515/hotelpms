import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { apiError, apiResponse, getMultiTenantWhere } from '@/lib/api-utils'
import { getSession } from '@/lib/session'

function isBarItem(product: any, itemName?: string): boolean {
  if (product?.menuType === 'BAR') return true;
  const cat = String(product?.category?.name || product?.category || '').toLowerCase();
  const name = String(product?.name || itemName || '').toLowerCase();
  const barKeywords = [
    'liquor', 'bar', 'alcohol', 'beer', 'wine', 'vodka', 'whiskey', 'whisky',
    'rum', 'gin', 'scotch', 'tequila', 'cocktail', 'mocktail', 'absolut', 'drinks', 'beverage'
  ];
  return barKeywords.some((kw) => cat.includes(kw) || name.includes(kw));
}

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return apiError(new Error('Unauthorized'), 401);
    }

    const { searchParams } = new URL(request.url)
    const propertyIdParam = searchParams.get('propertyId')
    const outletId = searchParams.get('outletId')
    const status = searchParams.get('status')
    const includeServed = searchParams.get('includeServed') === 'true'
    const date = searchParams.get('date') // Format: YYYY-MM-DD

    const where: any = getMultiTenantWhere(session, propertyIdParam);

    // Build date-range filter if date param provided
    let dateFilter = {}
    if (date) {
      const start = new Date(date)
      start.setHours(0, 0, 0, 0)
      const end = new Date(date)
      end.setHours(23, 59, 59, 999)
      dateFilter = { createdAt: { gte: start, lte: end } }
    }

    const statusList = status ? status.split(',').map((s) => s.trim()).filter(Boolean) : null;

    // H18: Exclude billed/paid orders from lingering on active kitchen screens
    const kots = await (prisma as any).kotTicket.findMany({
      where: {
        ...where,
        ...(outletId ? { outletId } : {}),
        ...(statusList && statusList.length > 0
          ? { status: statusList.length === 1 ? statusList[0] : { in: statusList } }
          : { status: { notIn: includeServed ? ['PRINTED_ONLY', 'CANCELLED'] : ['PRINTED_ONLY', 'SERVED', 'CANCELLED'] } }),
        ...(date ? dateFilter : {}),
        order: {
          status: { notIn: ['PAID', 'CLOSED', 'COMPLETED', 'CANCELLED'] },
        },
      },
      include: {
        order: {
          select: {
            orderNo: true,
            orderType: true,
            tableNo: true,
            roomId: true,
            preparationTime: true,
            createdAt: true,
            status: true,
          }
        },
        table: {
          include: { floor: true }
        },
        items: {
          include: {
            product: { select: { name: true, menuType: true, category: true } }
          }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: 200
    })

    const menuType = searchParams.get('menuType')
    const excludeMenuType = searchParams.get('excludeMenuType')

    let filteredKots = kots;

    // M12: Intelligent routing — drinks/liquor to Bar Display, food to Kitchen Display
    if (menuType === 'BAR') {
      filteredKots = kots.map((kot: any) => ({
        ...kot,
        items: (kot.items || []).filter((item: any) => isBarItem(item.product, item.itemName))
      })).filter((kot: any) => kot.items.length > 0);
    } else if (excludeMenuType === 'BAR') {
      filteredKots = kots.map((kot: any) => ({
        ...kot,
        items: (kot.items || []).filter((item: any) => !isBarItem(item.product, item.itemName))
      })).filter((kot: any) => kot.items.length > 0);
    } else if (menuType) {
      filteredKots = kots.map((kot: any) => ({
        ...kot,
        items: (kot.items || []).filter((item: any) => item.product?.menuType === menuType)
      })).filter((kot: any) => kot.items.length > 0);
    }

    // Lookup room numbers for any orders with roomId
    const roomIds = Array.from(
      new Set(
        filteredKots
          .map((k: any) => k.roomId || k.order?.roomId)
          .filter(Boolean) as string[]
      )
    );
    const roomMap = new Map<string, { roomNumber: string; floor?: string | null }>();
    if (roomIds.length > 0) {
      const rooms = await prisma.room.findMany({
        where: { id: { in: roomIds } },
        select: { id: true, roomNumber: true, floor: true },
      });
      rooms.forEach((r) => roomMap.set(r.id, { roomNumber: r.roomNumber, floor: r.floor }));
    }

    // N13: tickets left open for hours are flagged so the kitchen can clear them
    const staleMinutes = Math.max(15, parseInt(process.env.KOT_STALE_MINUTES || '120', 10) || 120)
    const now = Date.now()
    filteredKots = filteredKots.map((kot: any) => {
      const ageMinutes = Math.max(0, Math.floor((now - new Date(kot.createdAt).getTime()) / 60000))
      const rId = kot.roomId || kot.order?.roomId;
      const room = rId ? roomMap.get(rId) || null : null;
      return { ...kot, room, ageMinutes, isStale: ageMinutes >= staleMinutes }
    })

    return apiResponse(filteredKots, 'KOTs fetched successfully')
  } catch (error) {
    return apiError(error)
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return apiError(new Error('Unauthorized'), 401);
    }

    const { searchParams } = new URL(request.url);
    const propertyIdParam = searchParams.get('propertyId');
    const hours = searchParams.get('hours');
    const clearAll = searchParams.get('all') === 'true';

    const where: any = getMultiTenantWhere(session, propertyIdParam);

    if (clearAll) {
      // Delete all KOTs for the property
      await (prisma as any).kotTicket.deleteMany({
        where: where
      });
      return apiResponse(null, 'All KOTs cleared successfully');
    }

    if (hours) {
      const threshold = new Date();
      threshold.setHours(threshold.getHours() - parseInt(hours));

      await (prisma as any).kotTicket.deleteMany({
        where: {
          ...where,
          createdAt: { lt: threshold }
        }
      });
      return apiResponse(null, `KOTs older than ${hours} hours cleared successfully`);
    }

    return apiError(new Error('Invalid cleanup parameters'), 400);
  } catch (error) {
    return apiError(error);
  }
}
