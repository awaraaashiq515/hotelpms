import { NextRequest } from 'next/server';
import { ensureCreditNoteTable, issueCreditNote, creditedSoFar } from '@/lib/hotel/credit-note-service';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { createNotification } from '@/lib/notificationService';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { id } = await params;
    const body = await request.json();
    const { reason } = body;

    await ensureCreditNoteTable();
    const result = await prisma.$transaction(async (tx: any) => {
      const invoice = await tx.invoice.findFirst({
        where: { deletedAt: null, id, propertyId: session.propertyId! }
      });

      if (!invoice) throw new Error('Invoice not found');
      if (invoice.invoiceStatus === 'REFUNDED') throw new Error('Invoice already refunded');

      // 1. Update Invoice Status
      const updatedInvoice = await tx.invoice.update({
        where: { id },
        data: {
          invoiceStatus: 'REFUNDED',
          paymentStatus: 'REFUNDED',
          cancelReason: reason || 'Refund requested by customer'
        }
      });

      // 2. Handle Financials (Reverse Payments)
      // For simplicity, we create a negative settlement or just mark existing as refunded
      await tx.settlement.updateMany({
        where: { sourceId: id, sourceType: 'INVOICE' },
        data: { status: 'REFUNDED' }
      });

      // 3. Create a reversal payment record if it was paid
      const totalPaid = invoice.totalAmount;
      
      const settlements = await tx.settlement.findMany({
        where: { sourceId: id, sourceType: 'INVOICE' }
      });

      const cashAccount = await tx.account.findFirst({
        where: { propertyId: session.propertyId!, accountType: 'CASH' }
      });

      const cashMode = await tx.paymentMode.findFirst({
        where: { propertyId: session.propertyId!, name: { contains: 'Cash' } }
      });

      if (cashAccount && (settlements.length > 0 || cashMode)) {
         await tx.payment.create({
           data: {
             paymentNo: `REF-${Date.now()}`,
             propertyId: session.propertyId!,
             amount: -totalPaid,
             paymentModeId: (settlements[0]?.paymentModeId || cashMode?.id) as string,
             paidToAccountId: cashAccount.id,
             sourceModule: 'INVOICE_REFUND',
             sourceRefId: id
           }
         });
      }

      // 3b. GST: a full refund reverses the supply, so the tax declared on this invoice is
      // reduced by a credit note for what has not been credited yet (G-14).
      let creditNote: any = null;
      const already = await creditedSoFar(tx, id);
      if (invoice.totalAmount - already > 0.009) {
        try {
          creditNote = await issueCreditNote(tx, {
            propertyId: session.propertyId!, invoiceId: id,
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
            propertyId: session.propertyId!,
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
          propertyId: session.propertyId!,
          title: 'Invoice Refunded',
          message: `Invoice ${invoice.invoiceNo} has been fully refunded. Amount: ₹${invoice.totalAmount}. Reason: ${reason || 'Not specified'}`,
          type: 'REFUND',
          priority: 'URGENT',
          metadata: {
            invoiceId: id,
            amount: invoice.totalAmount,
            reason,
            link: `/invoices?invoiceId=${id}`
          }
        });
      } catch (e) {}

      return { ...updatedInvoice, creditNote };
    });

    return apiResponse(result, 'Invoice refunded successfully');
  } catch (error: any) {
    console.error('Refund Error:', error);
    return apiError(error, 400);
  }
}
