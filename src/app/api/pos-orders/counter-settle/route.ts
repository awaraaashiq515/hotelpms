import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { guardSession } from '@/lib/api-guard';
import { LOCK_TX, lockInTx } from '@/lib/db-lock';
import { accountForMode, BillInputError, FINAL_ORDER_STATUSES, invoiceSettledOrder } from '@/lib/pos/billing';

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { orderId, paymentMethod, tipAmount, allowFolioSettle } = body;

    if (!orderId) return apiError(new Error('orderId is required'), 400);

    // SEC-22: the order must belong to a hotel this user may act for
    const target = await prisma.posOrder.findFirst({
      where: { deletedAt: null, id: orderId },
      select: { propertyId: true },
    });
    if (!target) return apiError(new Error('Order not found'), 404);
    const guard = await guardSession({ propertyId: target.propertyId });
    if (guard.denied) return guard.denied;

    const result = await prisma.$transaction(async (tx: any) => {
      await lockInTx(tx, 'pos-bill', target.propertyId, orderId);
      const order = await tx.posOrder.findFirst({
        where: { deletedAt: null, id: orderId, propertyId: target.propertyId },
        include: { guest: true },
      });

      if (!order) throw new Error('Order not found');
      if (order.status === 'SETTLED') return { success: true, message: 'Already settled' };

      if (FINAL_ORDER_STATUSES.includes(order.status)) throw new BillInputError(`Order ${order.orderNo} is already ${String(order.status).toLowerCase()}.`, 409);
      if (order.folioId && !allowFolioSettle) throw new BillInputError('This order is on the guest\'s room bill. Collect it at checkout.', 409);

      // POS-02: claim the order before any money is recorded, so a double press settles once
      const claimed = await tx.posOrder.updateMany({
        where: { id: order.id, status: { not: 'SETTLED' } },
        data: { status: 'SETTLED', paymentRequested: false },
      });
      if (claimed.count === 0) return { success: true, message: 'Already settled' };

      const tip = Math.max(0, parseFloat(tipAmount) || 0);
      const totalPaid = order.grandTotal + tip;

      // Find payment mode
      const payMode = paymentMethod === 'CASH'
        ? await tx.paymentMode.findFirst({ where: { propertyId: order.propertyId, name: { contains: 'Cash' } } })
          || await tx.paymentMode.findFirst({ where: { propertyId: order.propertyId } })
        : paymentMethod === 'CARD'
        ? await tx.paymentMode.findFirst({ where: { propertyId: order.propertyId, name: { contains: 'Card' } } })
          || await tx.paymentMode.findFirst({ where: { propertyId: order.propertyId } })
        : await tx.paymentMode.findFirst({ where: { propertyId: order.propertyId, name: { contains: 'UPI' } } })
          || await tx.paymentMode.findFirst({ where: { propertyId: order.propertyId } });

      if (!payMode) throw new BillInputError('No payment method is set up for this outlet.');
      const account = await accountForMode(tx, order.propertyId, payMode);

      // Create receipt
      await tx.receipt.create({
        data: {
          propertyId: order.propertyId,
          receiptNo: `REC-CTR-${order.id}`,
          receivedFromAccountId: account.id,
          amount: totalPaid,
          paymentModeId: payMode.id,
          sourceModule: 'POS_ORDER',
          sourceRefId: order.id,
        },
      });

      // Every sale needs a GST bill with its own number, also when it is paid at the counter
      const invoice = await invoiceSettledOrder(tx, order, { paid: true });

      // Create settlement
      await tx.settlement.create({
        data: {
          propertyId: order.propertyId,
          settlementNo: `SET-CTR-${order.id}`,
          sourceId: order.id,
          sourceType: 'POS_ORDER',
          orderId: order.id,
          guestId: order.guestId,
          grossAmount: order.grandTotal,
          paidAmount: totalPaid,
          balanceAmount: 0,
          status: 'COMPLETED',
          settlementDate: new Date(),
          paymentModeId: payMode?.id || null,
        },
      });

      // Vacate table
      if (order.restaurantTableId) {
        await tx.table.update({
          where: { id: order.restaurantTableId },
          data: { status: 'VACANT' },
        });
      }

      // Vacate parking slot
      if (order.parkingSlotId) {
        await tx.parkingSlot.update({
          where: { id: order.parkingSlotId },
          data: { status: 'VACANT' },
        });
      }

      // If this order was already posted to an open room folio, record a matching CREDIT so checkout won't double-charge
      if (order.folioId && allowFolioSettle && order.grandTotal > 0) {
        const folio = await tx.folio.findFirst({ where: { id: order.folioId, deletedAt: null } });
        if (folio && folio.status === 'OPEN') {
          await tx.folioTransaction.create({
            data: {
              folioId: folio.id,
              txnType: 'CREDIT',
              sourceModule: 'POS',
              sourceRefId: order.id,
              description: `Food Paid (${paymentMethod || 'CASH'}) – Order #${order.orderNo}`,
              debitAmount: 0,
              creditAmount: order.grandTotal,
              taxAmount: 0,
              netAmount: -order.grandTotal,
            },
          });
          await tx.folio.update({
            where: { id: folio.id },
            data: {
              totalPayments: { increment: order.grandTotal },
              closingBalance: { decrement: order.grandTotal },
            },
          });
        }
      }

      return { success: true, orderNo: order.orderNo, invoiceId: invoice.id, invoiceNo: invoice.invoiceNo };
    }, LOCK_TX);

    return apiResponse(result, 'Counter payment settled successfully');
  } catch (error) {
    console.error('Counter settle error:', error);
    return apiError(error);
  }
}
