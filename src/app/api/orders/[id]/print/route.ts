import { getSession } from '@/lib/session';
import { assertOwnsRecord } from '@/lib/record-access';
import { PropertyAccessError } from '@/lib/property-access';
import { apiError } from '@/lib/api-utils';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(
  request: Request, 
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // SEC-11: sign-in required (was open to anyone on the internet)
    const __session = await getSession().catch(() => null);
    if (!__session) return NextResponse.json({ success: false, error: 'Unauthorized', message: 'Unauthorized' }, { status: 401 });
    const { id: orderId } = await params;
    await assertOwnsRecord(__session, 'posOrder', orderId, 'Order not found');
    const order = await prisma.posOrder.findFirst({
      where: { deletedAt: null, id: orderId },
      include: {
        items: {
          include: { product: true }
        },
        table: {
          include: { floor: true }
        },
        kotTickets: {
          include: { 
            items: true,
            table: {
              include: { floor: true }
            }
          }
        }
      }
    });

    if (!order) {
      return NextResponse.json({ success: false, message: 'Order not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: order });
  } catch (error: any) {
    if (error instanceof PropertyAccessError) return apiError(error);
    console.error('Error fetching order print details:', error);
    return NextResponse.json({ success: false, message: 'Internal server error', error: error.message || String(error) }, { status: 500 });
  }
}
