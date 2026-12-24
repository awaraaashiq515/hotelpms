import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, getMultiTenantWhere } from '@/lib/api-utils';
import { getSession } from '@/lib/session';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const propertyIdParam = searchParams.get('propertyId');
    const scope = searchParams.get('scope');
    const search = (searchParams.get('search') || '').trim().toLowerCase();

    const where =
      scope === 'org' && session.organizationId
        ? { property: { organizationId: session.organizationId } }
        : getMultiTenantWhere(session, propertyIdParam);

    const orders = await prisma.posOrder.findMany({
      where: {
        ...where,
        deletedAt: null,
        orderType: 'ROOM_SERVICE',
        isPrepaid: true,
      },
      include: {
        guest: { select: { id: true, firstName: true, lastName: true, mobile: true } },
        items: {
          include: {
            product: { select: { id: true, name: true } },
          },
        },
        property: { select: { id: true, name: true, code: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    // Fetch notifications containing paymentScreenshot for these orders
    const orderIds = orders.map((o) => o.id);
    const notifs = orderIds.length > 0
      ? await prisma.notification.findMany({
          where: {
            type: 'ROOM_SERVICE_ORDER',
            metadata: { not: null },
          },
          select: { metadata: true },
          orderBy: { createdAt: 'desc' },
          take: 400,
        })
      : [];

    const screenshotByOrderId = new Map<string, string>();
    for (const n of notifs) {
      if (!n.metadata) continue;
      try {
        const meta = JSON.parse(n.metadata);
        if (meta?.orderId && meta?.paymentScreenshot && !screenshotByOrderId.has(meta.orderId)) {
          screenshotByOrderId.set(meta.orderId, meta.paymentScreenshot);
        }
      } catch {
        // ignore invalid json
      }
    }

    const shaped = orders.map((o: any) => {
      const roomMatch = o.deliveryInstructions?.match(/ROOM:([^|]+)/);
      const roomNumber = roomMatch ? roomMatch[1] : (o.tableNo?.replace(/^Room\s+/i, '') || 'N/A');
      const guestName = o.guest
        ? `${o.guest.firstName || ''} ${o.guest.lastName || ''}`.trim()
        : 'In-House Guest';

      return {
        id: o.id,
        orderNo: o.orderNo,
        roomNumber,
        guestName,
        guestMobile: o.guest?.mobile || null,
        propertyName: o.property?.name || 'Hotel',
        status: o.status,
        subtotal: Number(o.subtotal || 0),
        taxAmount: Number(o.taxAmount || 0),
        grandTotal: Number(o.grandTotal || 0),
        paymentMethod: o.onlinePaymentMethod || 'UPI',
        paymentReference: o.onlinePaymentReference || '',
        paymentScreenshot: screenshotByOrderId.get(o.id) || null,
        items: (o.items || []).map((it: any) => ({
          id: it.id,
          name: it.product?.name || 'Item',
          qty: it.quantity,
          unitPrice: Number(it.unitPrice || 0),
          totalAmount: Number(it.totalAmount || 0),
        })),
        createdAt: o.createdAt,
      };
    });

    const filtered = search
      ? shaped.filter(
          (r) =>
            r.orderNo.toLowerCase().includes(search) ||
            r.roomNumber.toLowerCase().includes(search) ||
            r.guestName.toLowerCase().includes(search) ||
            r.paymentReference.toLowerCase().includes(search)
        )
      : shaped;

    return apiResponse(filtered, 'Prepaid room order payments fetched');
  } catch (error) {
    return apiError(error);
  }
}
