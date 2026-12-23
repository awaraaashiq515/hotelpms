import { NextRequest } from 'next/server';
import { ensureCreditNoteTable, issueCreditNote, creditedSoFar } from '@/lib/hotel/credit-note-service';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { guardSession, MANAGER_ROLES } from '@/lib/api-guard';
import { LOCK_TX, lockInTx } from '@/lib/db-lock';
import { accountForMode, BillInputError } from '@/lib/pos/billing';
import { createNotification } from '@/lib/notificationService';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    if (!MANAGER_ROLES.includes(String(session.role))) return apiError(new Error('Only a manager can refund an invoice.'), 403);

    const { id } = await params;
    const body = await request.json();
    const { reason } = body;
    const target = await prisma.invoice.findFirst({ where: { deletedAt: null, id }, select: { propertyId: true } });
    if (!target) return apiError(new Error('Invoice not found'), 404);
    const guard = await guardSession({ propertyId: target.propertyId });
    if (guard.denied) return guard.denied;
    const propertyId = target.propertyId;

    await ensureCreditNoteTable();
    const result = await prisma.$transaction(async (tx: any) => {
      // Pressing Refund twice must give the money back once
      await lockInTx(tx, 'invoice', id);
      const invoice = await tx.invoice.findFirst({
        where: { deletedAt: null, id, propertyId: propertyId }
      });

      if (!invoice) throw new BillInputError('Invoice not found', 404);
      if (invoice.invoiceStatus === 'REFUNDED') throw new BillInputError('Invoice already refunded', 409);

      // 1. What was really received for this bill, and how
      const settlements = await tx.settlement.findMany({
        where: {
          status: { not: 'REFUNDED' },
          OR: [
            { sourceId: id, sourceType: 'INVOICE' },
            ...(invoice.posOrderId ? [{ sourceId: invoice.posOrderId, sourceType: 'POS_ORDER' }] : []),
          ],
        },
      });
      const received: { amount: number; paymentModeId: string | null }[] = settlements
        .map((s: any) => ({ amount: Number(s.paidAmount) || 0, paymentModeId: s.paymentModeId }))
        .filter((s: any) => s.amount > 0);
      const settledTotal = received.reduce((t, r) => t + r.amount, 0);
      if (!received.length && invoice.paymentStatus === 'PAID') {
        // Room bills are paid on the folio, older bills have no settlement: the whole bill was received
        received.push({ amount: invoice.totalAmount, paymentModeId: null });
      }

      // 2. Update Invoice Status
      const updatedInvoice = await tx.invoice.update({
        where: { id },
        data: {
          invoiceStatus: 'REFUNDED',
          paymentStatus: 'REFUNDED',
          cancelReason: reason || 'Refund requested by customer'
        }
      });
      await tx.settlement.updateMany({ where: { id: { in: settlements.map((s: any) => s.id) } }, data: { status: 'REFUNDED' } });

      // 3. Give back what was received, from the account it went into. An unpaid bill is
      // cancelled with a credit note but no money leaves the till.
      let left = settledTotal > 0 ? Math.min(settledTotal, invoice.totalAmount) : invoice.totalAmount;
      let refundedAmount = 0;
      for (const [i, r] of received.entries()) {
        const amount = Math.round(Math.min(r.amount, left) * 100) / 100;
        if (amount <= 0) continue;
        left -= amount;
        const mode = (r.paymentModeId && await tx.paymentMode.findUnique({ where: { id: r.paymentModeId } }))
          || await tx.paymentMode.findFirst({ where: { propertyId, name: { contains: 'Cash', mode: 'insensitive' } } });
        if (!mode) throw new BillInputError('No cash payment method is set up, so the refund cannot be recorded.');
        const account = await accountForMode(tx, propertyId, mode);
        await tx.payment.create({
          data: {
            paymentNo: `REF-${id}-${i + 1}`, propertyId, amount: -amount, paymentModeId: mode.id, paidToAccountId: account.id,
            sourceModule: 'INVOICE_REFUND', sourceRefId: id,
          },
        });
        refundedAmount = Math.round((refundedAmount + amount) * 100) / 100;
      }

      // 3b. GST: a full refund reverses the supply, so the tax declared on this invoice is
      // reduced by a credit note for what has not been credited yet (G-14).
      let creditNote: any = null;
      const already = await creditedSoFar(tx, id);
      if (invoice.totalAmount - already > 0.009) {
        try {
          creditNote = await issueCreditNote(tx, {
            propertyId: propertyId, invoiceId: id,
            reason: `Refund: ${reason || 'Refund requested by customer'}`,
          });
        } catch (e: any) {
          // Past the s.34 time limit the money can still be refunded, but the tax cannot be reduced
          if (!/time limit|only be issued/i.test(String(e?.message))) throw e;
          creditNote = { skipped: e.message };
        }
      }

      // 4. Record as Waste
      const invoiceItems = await tx.invoiceItem.findMany({
        where: { invoiceId: id },
        include: { product: true }
      });

      for (const item of invoiceItems) {
        await tx.waste.create({
          data: {
            propertyId: propertyId,
            productId: item.productId,
            productName: item.description || item.product?.name || 'Unknown Item',
            quantity: item.qty,
            reason: 'Refunded',
            orderNo: invoice.invoiceNo,
            tableNo: invoice.tableNo,
            staffName: (session as any).user?.name || 'Staff',
            costPrice: item.product?.costPrice || 0,
            totalCost: (item.product?.costPrice || 0) * item.qty,
            notes: `Refunded from Invoice ${invoice.invoiceNo}. Reason: ${reason || 'Not specified'}`,
            status: 'RECORDED'
          }
        });
      }

      // Notify management about refund
      try {
        await createNotification({
          propertyId: propertyId,
          title: 'Invoice Refunded',
          message: `Invoice ${invoice.invoiceNo} has been refunded. Amount returned: ₹${refundedAmount}. Reason: ${reason || 'Not specified'}`,
          type: 'REFUND',
          priority: 'URGENT',
          metadata: {
            invoiceId: id,
            amount: refundedAmount,
            reason,
            link: `/invoices?invoiceId=${id}`
          }
        });
      } catch (e) {}

      return { ...updatedInvoice, creditNote, refundedAmount };
    }, LOCK_TX);

    return apiResponse(result, 'Invoice refunded successfully');
  } catch (error: any) {
    console.error('Refund Error:', error);
    return apiError(error, 400);
  }
}
