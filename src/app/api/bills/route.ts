import { parseBusinessDate } from '@/lib/time';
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

    const multiTenantWhere = getMultiTenantWhere(session);

    // Build date filter
    let dateFilter: any = {};
    if (date) {
      const dayStart = parseBusinessDate(date);
      const dayEnd = new Date(parseBusinessDate(date).getTime() + 86_400_000 - 1);
      dateFilter = { createdAt: { gte: dayStart, lte: dayEnd } };
    } else if (startDate && endDate) {
      dateFilter = {
        createdAt: {
          gte: parseBusinessDate(startDate),
          lte: new Date(parseBusinessDate(endDate).getTime() + 86_400_000 - 1),
        },
      };
    }

    // Build final where clause
    const where: any = {
      ...multiTenantWhere,
      status: { in: ['SETTLED', 'COMPLETED'] },
      ...dateFilter,
    };

    if (propertyId && propertyId !== 'all') {
      where.propertyId = propertyId;
    }

    const orders = await prisma.posOrder.findMany({
      where: { ...where, deletedAt: null },
      include: {
        property: { select: { name: true, city: true } },
        items: {
          include: { product: { select: { id: true, name: true, sku: true } } },
        },
        staffMember: true,
        driver: true,
      },
      orderBy: { createdAt: 'desc' },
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
