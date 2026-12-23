import { NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { apiError, apiResponse, getMultiTenantWhere } from '@/lib/api-utils'
import { getSession } from '@/lib/session'
import { guardSession } from '@/lib/api-guard'
import { LOCK_TX, lockInTx } from '@/lib/db-lock'
import { BillInputError } from '@/lib/pos/billing'
import { createNotification } from '@/lib/notificationService'

const settlementSchema = z.object({
  propertyId: z.string().optional(),
  sourceType: z.enum(['INVOICE', 'FOLIO']),
  sourceId: z.string().min(1, 'Source ID (Invoice or Folio) is required'),
  grossAmount: z.number().optional(),
  paidAmount: z.number().positive('Paid amount must be more than 0'),
  accountId: z.string().min(1, 'Receiving Account (e.g. Cash Ledger) is required'),
  paymentModeId: z.string().min(1, 'Payment Mode ID is required'),
  referenceNo: z.string().optional(),
})

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return apiError(new Error('Unauthorized'), 401);
    }

    const body = await request.json()
    const parsedData = settlementSchema.parse(body)

    if (parsedData.sourceType === 'FOLIO') return apiError(new Error('Record a room bill payment on the room bill itself.'), 400);
    const target = await prisma.invoice.findFirst({ where: { deletedAt: null, id: parsedData.sourceId }, select: { propertyId: true } });
    if (!target) return apiError(new Error('Invoice not found'), 404);
    const guard = await guardSession({ propertyId: target.propertyId });
    if (guard.denied) return guard.denied;
    const propertyId = target.propertyId;

    const result = await prisma.$transaction(async (tx: any) => {
      // Two people taking the last payment together must not collect it twice
      await lockInTx(tx, 'invoice', parsedData.sourceId);
      // 1. Fetch Invoice to verify amounts
      const invoice = await tx.invoice.findFirst({
        where: { deletedAt: null, id: parsedData.sourceId },
        include: { guest: true }
      });

      if (!invoice) throw new BillInputError('Invoice not found', 404);
      if (['REFUNDED', 'CANCELLED', 'CANCELED', 'VOID'].includes(invoice.invoiceStatus) || invoice.paymentStatus === 'REFUNDED') {
        throw new BillInputError('This invoice is refunded or cancelled. No payment can be taken for it.', 409);
      }
      if (invoice.paymentStatus === 'PAID') throw new BillInputError('This invoice is already paid.', 409);
      const mode = await tx.paymentMode.findFirst({ where: { id: parsedData.paymentModeId, propertyId } });
      const account = await tx.account.findFirst({ where: { id: parsedData.accountId, propertyId } });
      if (!mode || !account) throw new BillInputError('Choose a payment method and account of this hotel.');

      // 2. Sum existing settlements
      const existingSettlements = await tx.settlement.findMany({
        where: {
          OR: [
            { sourceId: invoice.id, sourceType: 'INVOICE' },
            ...(invoice.posOrderId ? [{ sourceId: invoice.posOrderId, sourceType: 'POS_ORDER' }] : []),
          ],
        }
      });
      const alreadyPaid = existingSettlements.reduce((sum: any, s: any) => sum + s.paidAmount, 0);
      
      const totalAmount = invoice.totalAmount;
      const remainingBeforeThis = totalAmount - alreadyPaid;
      
      if (parsedData.paidAmount > remainingBeforeThis + 0.01) {
        throw new BillInputError(`Payment amount (₹${parsedData.paidAmount}) exceeds remaining balance (₹${remainingBeforeThis.toFixed(2)})`);
      }

      const balanceAfter = Math.max(0, Math.round((remainingBeforeThis - parsedData.paidAmount) * 100) / 100);
      const status = balanceAfter <= 0 ? 'SETTLED' : 'PARTIAL';

      // 3. Create Settlement
      const settlement = await tx.settlement.create({
        data: {
          settlementNo: `STL-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          propertyId: propertyId,
          sourceType: 'INVOICE',
          sourceId: invoice.id,
          grossAmount: totalAmount,
          paidAmount: parsedData.paidAmount,
          balanceAmount: balanceAfter,
          status: status,
          settlementDate: new Date(),
          paymentModeId: parsedData.paymentModeId,
        }
      });

      // 4. Create Accounting Receipt
      await tx.receipt.create({
        data: {
          propertyId: propertyId,
          receiptNo: `REC-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          receivedFromAccountId: parsedData.accountId,
          amount: parsedData.paidAmount,
          paymentModeId: parsedData.paymentModeId,
          referenceNo: parsedData.referenceNo,
          sourceModule: 'INVOICE',
          sourceRefId: invoice.id,
        }
      });

      // 5. Update Invoice Payment Status
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { 
          paymentStatus: balanceAfter <= 0 ? 'PAID' : 'PARTIAL'
        }
      });

      // 6. Create Notification for Payment
      try {
        await createNotification({
          propertyId: propertyId,
          title: 'Payment Received',
          message: `Amount ₹${parsedData.paidAmount} received for ${invoice.invoiceNo}`,
          type: 'PAYMENT',
          priority: 'MEDIUM',
          metadata: {
            settlementId: settlement.id,
            invoiceId: invoice.id,
            amount: parsedData.paidAmount,
            link: `/invoices?invoiceId=${invoice.id}`
          }
        });
      } catch (notifError) {
        console.error('[Payment Notification] error:', notifError);
      }

      return settlement;
    }, LOCK_TX);

    return apiResponse(result, 'Payment recorded successfully', 201)
  } catch (error: any) {
    return apiError(error)
  }
}

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return apiError(new Error('Unauthorized'), 401);
    }

    const { searchParams } = new URL(request.url)
    const propertyIdParam = searchParams.get('propertyId')
    const sourceId = searchParams.get('sourceId')

    const settlements = await prisma.settlement.findMany({
      where: {
        ...getMultiTenantWhere(session, propertyIdParam),
        ...(sourceId ? { sourceId } : {})
      },
      include: {
        property: { select: { name: true, city: true } }
      },
      orderBy: { settlementDate: 'desc' },
      take: 100
    })

    // Enhance with Source details (Invoice, Order, or Folio)
    const enhancedSettlements = await Promise.all(settlements.map(async (s: any) => {
      if (s.sourceType === 'INVOICE') {
        const invoice = await prisma.invoice.findFirst({
          where: { deletedAt: null, id: s.sourceId },
          select: { 
            invoiceNo: true, 
            guest: { select: { firstName: true, lastName: true } } 
          }
        });
        return {
          ...s,
          invoiceNo: invoice?.invoiceNo,
          guestName: invoice?.guest ? `${invoice.guest.firstName} ${invoice.guest.lastName || ''}` : 'Walk-in'
        }
      }

      if (s.sourceType === 'POS_ORDER') {
        const order = await prisma.posOrder.findFirst({
          where: { deletedAt: null, id: s.sourceId },
          include: { guest: true, table: true }
        });
        return {
          ...s,
          invoiceNo: order?.orderNo,
          guestName: order?.guest ? `${order.guest.firstName} ${order.guest.lastName || ''}` : 
                     (order?.table ? `Table ${order.table.name}` : 'Walk-in')
        }
      }

      if (s.sourceType === 'FOLIO') {
        const folio = await prisma.folio.findFirst({
          where: { deletedAt: null, id: s.sourceId },
          include: { guest: true }
        });
        return {
          ...s,
          invoiceNo: folio?.folioNo,
          guestName: folio?.guest ? `${folio.guest.firstName} ${folio.guest.lastName || ''}` : 'Room Guest'
        }
      }

      return s;
    }));

    return apiResponse(enhancedSettlements, 'Settlements fetched successfully')
  } catch (error) {
    return apiError(error)
  }
}
