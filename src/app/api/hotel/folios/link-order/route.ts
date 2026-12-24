import { NextRequest } from 'next/server';
import { assertOwnsRecord } from '@/lib/record-access';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';

/**
 * POST /api/hotel/folios/link-order
 * Links a POS order to a hotel folio and posts a DEBIT transaction for the order amount.
 * Body: { folioId: string, posOrderId: string }
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { folioId, posOrderId, roomId, alreadyPaid, paymentMethod } = body;

    if (!folioId || !posOrderId) {
      return apiError(new Error('Folio ID and POS Order ID are required.'), 400);
    }

    await assertOwnsRecord(session, 'folio', folioId, 'Folio not found.');
    await assertOwnsRecord(session, 'posOrder', posOrderId, 'POS Order not found.');
    const folio = await prisma.folio.findFirst({
      where: { deletedAt: null, id: folioId },
      include: {
        reservation: {
          select: {
            assignedRoomId: true,
            rooms: { select: { roomId: true } },
          },
        },
      },
    });
    if (!folio) return apiError(new Error('Folio not found.'), 404);
    if (folio.status !== 'OPEN') return apiError(new Error('Folio is already closed.'), 400);

    const order = await prisma.posOrder.findFirst({
      where: { deletedAt: null, id: posOrderId },
      include: {
        outlet: { select: { name: true, type: true } },
        items: { select: { quantity: true, unitPrice: true, totalAmount: true, product: { select: { name: true } } } }
      }
    });
    if (!order) return apiError(new Error('POS Order not found.'), 404);
    if (order.folioId) return apiError(new Error('This order is already linked to a folio.'), 400);

    const chargeAmount = order.grandTotal;
    const description = `${order.outlet?.name || 'Restaurant'} – Order #${order.orderNo}`;
    const isAlreadyPaid = Boolean(alreadyPaid) || ['SETTLED', 'COMPLETED', 'PAID'].includes(order.status);
    const payLabel = paymentMethod || 'CASH';
    const resolvedRoomId =
      roomId ||
      folio.reservation?.assignedRoomId ||
      folio.reservation?.rooms?.[0]?.roomId ||
      order.roomId ||
      null;

    await prisma.$transaction(async (tx) => {
      await tx.posOrder.update({
        where: { id: posOrderId },
        data: {
          folioId,
          ...(resolvedRoomId ? { roomId: resolvedRoomId } : {}),
          ...(isAlreadyPaid && order.status !== 'SETTLED' ? { status: 'SETTLED', paymentRequested: false } : {}),
        },
      });

      // Free the restaurant table if this was a Dine-In table order with no other open orders
      if (order.restaurantTableId) {
        const otherOpen = await tx.posOrder.count({
          where: {
            deletedAt: null,
            restaurantTableId: order.restaurantTableId,
            id: { not: posOrderId },
            folioId: null,
            status: { notIn: ['SETTLED', 'COMPLETED', 'PAID', 'CANCELLED'] },
          },
        });
        if (otherOpen === 0) {
          await tx.table.update({
            where: { id: order.restaurantTableId },
            data: { status: 'VACANT' },
          });
        }
      }

      await tx.folioTransaction.create({
        data: {
          folioId,
          txnType: 'DEBIT',
          sourceModule: 'POS',
          sourceRefId: posOrderId,
          description,
          debitAmount: chargeAmount,
          creditAmount: 0,
          taxAmount: order.taxAmount,
          netAmount: chargeAmount,
        }
      });

      if (isAlreadyPaid && chargeAmount > 0) {
        await tx.folioTransaction.create({
          data: {
            folioId,
            txnType: 'CREDIT',
            sourceModule: 'POS',
            sourceRefId: posOrderId,
            description: `Food Paid (${payLabel}) – Order #${order.orderNo}`,
            debitAmount: 0,
            creditAmount: chargeAmount,
            taxAmount: 0,
            netAmount: -chargeAmount,
          }
        });
      }

      const allTxns = await tx.folioTransaction.findMany({ where: { folioId } });
      const totalCharges = allTxns.reduce((s: number, t: any) => s + t.debitAmount, 0);
      const totalPayments = allTxns.reduce((s: number, t: any) => s + t.creditAmount, 0);
      await tx.folio.update({
        where: { id: folioId },
        data: { totalCharges, totalPayments, closingBalance: totalCharges - totalPayments }
      });
    });

    return apiResponse(
      {},
      isAlreadyPaid
        ? `Order #${order.orderNo} linked to room bill as Paid (${payLabel})`
        : `Order #${order.orderNo} added to room bill (Pay at Checkout)`
    );
  } catch (error) {
    return apiError(error);
  }
}

/**
 * GET /api/hotel/folios/link-order?guestId=xxx
 * Returns unlinked POS orders for a guest
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const guestId = searchParams.get('guestId');
    if (!guestId) return apiError(new Error('Guest ID is required.'), 400);

    const unlinkedOrders = await prisma.posOrder.findMany({
      where: { deletedAt: null, guestId, folioId: null, status: { in: ['PAID', 'COMPLETED', 'CLOSED'] } },
      include: {
        outlet: { select: { name: true, type: true } },
        items: { select: { quantity: true, unitPrice: true, totalAmount: true, product: { select: { name: true } } } }
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return apiResponse(unlinkedOrders);
  } catch (error) {
    return apiError(error);
  }
}
