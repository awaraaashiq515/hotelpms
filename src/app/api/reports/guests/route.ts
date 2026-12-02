import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { canAccessProperty } from '@/lib/property-access';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const propertyIdParam = searchParams.get('propertyId');
    // A caller-supplied propertyId was previously used with no ownership
    // check at all, letting any authenticated session pass another
    // property's id and see that property's guest spend data. Validate it
    // against the caller's own access before using it.
    if (propertyIdParam && !(await canAccessProperty(session, propertyIdParam, prisma))) {
      return apiError(new Error('You do not have access to this property.'), 403);
    }
    const propertyId = propertyIdParam || session.propertyId;

    const where: any = {};
    if (propertyId) {
      where.OR = [
        { reservations: { some: { propertyId } } },
        { organization: { properties: { some: { id: propertyId } } } }
      ];
    } else if (session.organizationId) {
      where.organizationId = session.organizationId;
    }

    const guests = await prisma.guest.findMany({
      where,
      include: {
        _count: { select: { folios: true, checkIns: true, posOrders: true } },
        folios: { select: { totalCharges: true } },
        invoices: { select: { totalAmount: true } },
        posOrders: { 
          where: { status: 'SETTLED' },
          select: { grandTotal: true } 
        }
      },
      orderBy: { firstName: 'asc' }
    });

    const enriched = guests.map((g: any) => {
      const folioSpend = g.folios.reduce((s: number, f: any) => s + (f.totalCharges || 0), 0);
      const invoiceSpend = g.invoices.reduce((s: number, i: any) => s + (i.totalAmount || 0), 0);
      const posSpend = g.posOrders.reduce((s: number, p: any) => s + (p.grandTotal || 0), 0);
      
      const totalSpend = folioSpend + invoiceSpend + posSpend;
      const totalVisits = (g._count.checkIns || 0) + (g._count.posOrders || 0);

      return {
        id: g.id,
        name: `${g.firstName} ${g.lastName || ''}`,
        mobile: g.mobile,
        email: g.email,
        totalVisits,
        totalSpend
      };
    }).sort((a: any, b: any) => b.totalSpend - a.totalSpend);

    return apiResponse(enriched);
  } catch (error) {
    return apiError(error);
  }
}
