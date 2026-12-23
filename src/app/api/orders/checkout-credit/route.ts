import { NextRequest } from 'next/server';
import { invoiceLineTax } from '@/lib/hotel/fnb-tax';
import { specifiedPremisesFor } from '@/lib/hotel/fnb-tax-server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { createNotification } from '@/lib/notificationService';
import { LOCK_TX, lockInTx } from '@/lib/db-lock';
import { getNextPosInvoiceNumber } from '@/lib/hotel/invoice-sequence';
import { BillInputError, computeBill, OPEN_ORDER_STATUSES, resolveBillLines } from '@/lib/pos/billing';

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { items, guestId, restaurantTableId } = body;
    const propertyId = session.propertyId;
    if (!propertyId) return apiError(new Error('Property ID missing'), 400);

    if (!guestId) {
      return apiResponse(null, 'Customer is required for credit sales', 400);
    }

    const result = await prisma.$transaction(async (tx: any) => {
      // 1. Verify guest exists
      const guest = await (tx as any).guest.findUnique({ where: { id: guestId } });
      if (!guest || (guest.organizationId && guest.organizationId !== session.organizationId)) throw new BillInputError('Customer not found', 404);
      await lockInTx(tx, 'pos-bill', propertyId, restaurantTableId || guestId);

      // 1.5 Handle PosOrder lifecycle
      let posOrder: any = null;
      if (restaurantTableId) {
        posOrder = await (tx as any).posOrder.findFirst({
          where: { deletedAt: null, propertyId, restaurantTableId, status: { in: OPEN_ORDER_STATUSES } }
        });
      }

      const orderLines = posOrder ? await tx.posOrderItem.findMany({ where: { posOrderId: posOrder.id } }) : [];
      const billLines = await resolveBillLines(tx, { propertyId, items, orderLines, role: session.role });
      const bill = computeBill(billLines, 0, await specifiedPremisesFor(propertyId, tx));
      const { subtotal, taxAmount, grandTotal, lines: itemsWithTax } = bill;

      if (posOrder) {
        // Update existing order
        posOrder = await (tx as any).posOrder.update({
          where: { id: posOrder.id },
          data: {
            status: 'SETTLED',
            subtotal: subtotal,
            taxAmount: taxAmount,
            grandTotal: grandTotal,
            guestId: guestId,
          }
        });
      }

      // 2. Calculate totals (already done above)

      // 3. Generate Invoice Number
      const invoiceNo = await getNextPosInvoiceNumber(propertyId, tx);

      // 4. Create Invoice as UNPAID
      const invoice = await (tx as any).invoice.create({
        data: {
          invoiceNo,
          propertyId: propertyId,
          guestId: guestId,
          subtotal: subtotal,
          taxAmount: taxAmount,
          totalAmount: grandTotal,
          paymentStatus: 'UNPAID',
          invoiceStatus: 'ACTIVE',
          posOrderId: posOrder?.id || null,
          tableNo: posOrder?.tableNo || null,
          orderType: posOrder?.orderType || 'DINE_IN',
        },
      });

      await createNotification({
        propertyId: propertyId,
        title: 'Credit Invoice Created',
        message: `Invoice ${invoice.invoiceNo} created for Guest. Amount: ₹${grandTotal.toFixed(2)}`,
        type: 'PAYMENT',
        priority: 'MEDIUM',
        tableId: restaurantTableId || null,
        metadata: {
          invoiceId: invoice.id,
          invoiceNo: invoice.invoiceNo,
          amount: grandTotal,
          tableId: restaurantTableId || null,
          link: `/invoices`
        }
      }, tx);

      // 5. Create Invoice Items
      await (tx as any).invoiceItem.createMany({
        data: itemsWithTax.map((item: any) => {
          return {
            invoiceId: invoice.id,
            productId: item.id,
            hsnCode: item.hsnCode || null,
            qty: item.qty,
            unitPrice: item.unitPrice,
            taxAmount: item.lineTax,
            totalAmount: item.qty * item.unitPrice,
            ...invoiceLineTax(item), // G-27
          };
        }),
      });

      // 6. Update Table Status to VACANT
      if (restaurantTableId) {
        await (tx as any).table.update({
          where: { id: restaurantTableId, propertyId },
          data: { status: 'VACANT' }
        });
      }

      return { invoice, orderNo: posOrder?.orderNo };
    }, LOCK_TX);

    return apiResponse(result, 'Credit bill created. Due amount added to customer outstanding.', 201);
  } catch (error: any) {
    console.error('Credit Checkout Error:', error);
    return apiError(error, 400);
  }
}
