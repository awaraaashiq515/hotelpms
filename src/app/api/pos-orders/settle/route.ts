import { NextRequest } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { apiError, apiResponse, getMultiTenantWhere } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { guardSession } from '@/lib/api-guard';
import { posSettleTotals } from '@/lib/pos-settle';
import { specifiedPremisesFor } from '@/lib/hotel/fnb-tax-server';
import { LOCK_TX, lockInTx } from '@/lib/db-lock';
import { BillInputError, computeBill, invoiceSettledOrder, OPEN_ORDER_STATUSES, resolveBillLines, resolvePaymentTarget } from '@/lib/pos/billing';
import { assertDiscountAllowed } from '@/lib/discount-guard';

// Reuse the same order schema as the create endpoint
const orderItemSchema = z.object({
  productId: z.string().min(1, 'Product is required'),
  quantity: z.number().int().min(1, 'Quantity must be > 0'),
  unitPrice: z.number().min(0),
  variantId: z.string().nullable().optional(),
  variantName: z.string().nullable().optional(),
  portion: z.string().nullable().optional(),
  discountAmount: z.number().min(0).default(0),
  taxAmount: z.number().default(0),
});

const settleOrderSchema = z.object({
  propertyId: z.string().optional(),
  outletId: z.string().optional(),
  orderType: z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY']).optional().default('DINE_IN'),
  restaurantTableId: z.string().optional(),
  driverId: z.string().nullable().optional(),
  guestId: z.string().nullable().optional(),
  guestCount: z.number().int().optional().default(1),
  paymentModeId: z.string(),
  items: z.array(orderItemSchema).min(1, 'Order must contain at least 1 item'),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    // Map PICKUP to TAKEAWAY for compatibility
    if (body.orderType === 'PICKUP') body.orderType = 'TAKEAWAY';
    const parsed = settleOrderSchema.parse(body);
    const { items, paymentModeId, ...orderData } = parsed;

    // Resolve property & outlet like the create endpoint
    // POS-03: only a hotel this user may act for
    const guard = await guardSession({ propertyId: orderData.propertyId || session.propertyId });
    if (guard.denied) return guard.denied;
    const propertyId = guard.propertyId;
    if (!propertyId) return apiError(new Error('Property ID missing'), 400);

    const { order: settledOrder, settlement, invoice } = await prisma.$transaction(async (tx: any) => {
      const tableId = orderData.restaurantTableId;
      await lockInTx(tx, 'pos-bill', propertyId, tableId);
      const existingOrder = tableId
        ? await tx.posOrder.findFirst({
            where: { deletedAt: null, propertyId, restaurantTableId: tableId, status: { in: OPEN_ORDER_STATUSES } },
            include: { items: true },
          })
        : null;
      if (!existingOrder) throw new BillInputError('No active order found for this table. Please click SAVE or KOT before settling.');
      const { account } = await resolvePaymentTarget(tx, propertyId, paymentModeId);

      // The items sent are the full bill. They replace the saved quantities (they used to be
      // added on top of them, which doubled the bill).
      const billLines = await resolveBillLines(tx, { propertyId, items, orderLines: existingOrder.items, role: session.role });
      const discount = items.reduce((s, i) => s + i.discountAmount, 0);
      const bill = computeBill(billLines, discount, await specifiedPremisesFor(propertyId, tx));
      await assertDiscountAllowed(tx, { session, propertyId, amount: bill.discount + bill.freeValue, base: bill.subtotal + bill.freeValue, approvalId: body.discountApprovalId });
      const used = new Set<string>();
      for (const l of bill.lines) {
        const match = existingOrder.items.find((i: any) => !used.has(i.id) && i.productId === l.id
          && (!l.variantId || i.variantId === l.variantId) && (!l.portion || (i.portion || 'FULL') === l.portion));
        const data = { quantity: l.qty, unitPrice: l.unitPrice, discountAmount: l.lineDiscount, taxAmount: l.lineTax, totalAmount: Math.round(l.qty * l.unitPrice * 100) / 100 };
        if (match) {
          used.add(match.id);
          await tx.posOrderItem.update({ where: { id: match.id }, data });
        } else {
          await tx.posOrderItem.create({ data: { ...data, productId: l.id, variantId: l.variantId, variantName: l.variantName, portion: l.portion, posOrderId: existingOrder.id } });
        }
      }

      // G-49: each line keeps its own GST (5% or 18%). Inclusive prices already contain it.
      const { subtotal, taxAmount, discountAmount, grandTotal } = await settleTotals(tx, propertyId, existingOrder.id);

      const order = await tx.posOrder.update({
        where: { id: existingOrder.id },
        data: {
          status: 'SETTLED', subtotal, taxAmount, discountAmount, grandTotal,
          guestId: orderData.guestId || undefined,
          guestCount: orderData.guestCount,
          driverId: orderData.driverId || undefined,
        },
        include: { items: { include: { product: true } } },
      });
      if (order.restaurantTableId) await tx.table.update({ where: { id: order.restaurantTableId }, data: { status: 'VACANT' } });
      const inv = await invoiceSettledOrder(tx, order, { paid: true });

      const settled = await tx.settlement.create({
        data: {
          propertyId, settlementNo: `SET-ORD-${order.id}`, settlementDate: new Date(), sourceType: 'POS_ORDER', sourceId: order.id, orderId: order.id,
          paymentModeId, guestId: orderData.guestId || undefined, grossAmount: grandTotal, paidAmount: grandTotal, balanceAmount: 0, status: 'SETTLED',
        },
      });
      await tx.payment.create({
        data: { paymentNo: `PAY-ORD-${order.id}`, propertyId, amount: grandTotal, paymentModeId, paidToAccountId: account.id, sourceModule: 'INVOICE', sourceRefId: inv.id },
      });
      return { order, settlement: settled, invoice: inv };
    }, LOCK_TX);

    // Return the settled order together with settlement info
    return apiResponse({ order: settledOrder, settlement, invoice }, 'Order settled successfully', 200);
  } catch (error) {
    console.error('[SETTLE] error', error);
    return apiError(error);
  }
}

async function settleTotals(tx: any, propertyId: string, orderId: string) {
  const saved = await tx.posOrderItem.findMany({ where: { posOrderId: orderId }, include: { product: { select: { taxType: true } } } });
  const totals = posSettleTotals(saved);
  // GST that is already inside the price must not be added a second time
  const inside = saved.filter((i: any) => String(i.product?.taxType || '').toUpperCase() === 'INCLUSIVE').reduce((s: number, i: any) => s + (Number(i.taxAmount) || 0), 0);
  return { ...totals, grandTotal: Math.round((totals.grandTotal - inside) * 100) / 100 };
}
