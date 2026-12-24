import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { archiveRecords } from '@/server/services/archive.service';

// Archiving a financial record is a management action — see /api/hotel/archive.
const ARCHIVE_ROLES = [
  'SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'ADMIN', 'OWNER', 'HOTEL_MANAGER',
];

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getSession();
    if (!session) {
      return apiError(new Error('Unauthorized'), 401);
    }

    const invoice = await prisma.invoice.findFirst({
      where: { deletedAt: null, id },
      include: {
        items: {
          include: {
            product: { select: { name: true } }
          }
        },
        guest: true,
        property: { select: { name: true, organizationId: true } },
      },
    });

    if (!invoice) {
      return apiError(new Error('Invoice not found'), 404);
    }

    // Check ownership (same property, same organization, or SUPER_ADMIN)
    const sameProp = session.propertyId && invoice.propertyId === session.propertyId;
    const sameOrg = session.organizationId && invoice.property?.organizationId === session.organizationId;
    if (session.role !== 'SUPER_ADMIN' && !sameProp && !sameOrg) {
      return apiError(new Error('Forbidden'), 403);
    }

    // Fetch Settlements (Payment History), supporting both Invoice and POS Order sources
    const settlements = await prisma.settlement.findMany({
      where: {
        OR: [
          { sourceId: id, sourceType: 'INVOICE' },
          ...(invoice.posOrderId
            ? [
                { sourceId: invoice.posOrderId, sourceType: 'POS_ORDER' },
                { orderId: invoice.posOrderId },
              ]
            : []),
        ]
      },
      orderBy: { settlementDate: 'desc' }
    });

    const paymentModes = await prisma.paymentMode.findMany({
      where: { propertyId: invoice.propertyId }
    });
    const modeMap = new Map<string, any>(paymentModes.map((m: any) => [m.id, m]));

    const enhancedSettlements = settlements.map((s: any) => ({
      ...s,
      paymentModeName: s.paymentModeId ? (modeMap.get(s.paymentModeId)?.name || null) : null
    }));

    const paidAmount = enhancedSettlements.reduce((sum: any, s: any) => sum + s.paidAmount, 0);
    const dueAmount = invoice.totalAmount - paidAmount;

    let paymentMethod = 'Pay Later';
    if (invoice.paymentStatus === 'PAID' || paidAmount > 0) {
      const modesUsed = enhancedSettlements
        .map((s: any) => s.paymentModeName)
        .filter(Boolean);
      
      if (modesUsed.length > 0) {
        paymentMethod = Array.from(new Set(modesUsed)).join(', ');
      } else {
        paymentMethod = invoice.paymentStatus === 'PAID' ? 'Cash' : 'Pay Later';
      }
    } else if (invoice.paymentStatus === 'UNPAID' || invoice.paymentStatus === 'PARTIAL') {
      paymentMethod = 'Pay Later';
    }

    return apiResponse({ 
      ...invoice, 
      settlements: enhancedSettlements,
      paidAmount,
      dueAmount,
      paymentMethod
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getSession();
    if (!session || !session.propertyId) {
      return apiError(new Error('Unauthorized'), 401);
    }

    if (!ARCHIVE_ROLES.includes((session as { role?: string }).role || '')) {
      return apiError(new Error('Only a hotel owner, admin or manager can archive invoices'), 403);
    }

    const body = await request.json().catch(() => ({}));
    const { reason } = body;

    // Archive rather than delete. This used to remove the invoice along with its
    // items and settlements and then renumber the property's remaining invoices,
    // which rewrote numbers already issued to guests and could not be undone.
    // The invoice now keeps its number and can be restored from Deleted Records.
    const result = await archiveRecords(
      'invoice',
      [id as string],
      session.propertyId as string,
      session.id,
      String(reason || '').trim() || 'Archived from Invoices',
    );

    if (!result.archived) {
      return apiError(new Error('Invoice not found, or it is already archived'), 404);
    }

    return apiResponse(result, 'Invoice archived. Its number is unchanged and it can be restored from Deleted Records.');
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getSession();
    if (!session || !session.propertyId) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { paymentStatus, invoiceStatus } = body;

    const result = await prisma.$transaction(async (tx: any) => {
      const invoice = await tx.invoice.findFirst({
        where: { deletedAt: null, id, propertyId: session.propertyId! }
      });
      if (!invoice) throw new Error('Invoice not found');

      // 1. Update Invoice
      const updatedInvoice = await tx.invoice.update({
        where: { id },
        data: {
          ...(paymentStatus && { paymentStatus }),
          ...(invoiceStatus && { invoiceStatus }),
        }
      });

      // 2. If paymentStatus changed, sync settlements
      if (paymentStatus === 'PAID') {
          // Mark all settlements as PAID and ensure total matches
          await tx.settlement.deleteMany({ where: { sourceId: id, sourceType: 'INVOICE' } });
          
          const cashMode = await tx.paymentMode.findFirst({
            where: { propertyId: session.propertyId!, name: { contains: 'Cash' } }
          });

          await tx.settlement.create({
            data: {
              settlementNo: `SET-${Date.now()}`,
              propertyId: session.propertyId!,
              sourceId: id,
              sourceType: 'INVOICE',
              paymentModeId: cashMode?.id,
              grossAmount: invoice.totalAmount,
              paidAmount: invoice.totalAmount,
              balanceAmount: 0,
              status: 'PAID'
            }
          });
      } else if (paymentStatus === 'UNPAID') {
          // Remove all payment records
          await tx.settlement.deleteMany({ where: { sourceId: id, sourceType: 'INVOICE' } });
          await tx.payment.deleteMany({ where: { sourceRefId: id, sourceModule: 'INVOICE_REFUND' } });
      } else if (paymentStatus === 'REFUNDED') {
          await tx.settlement.updateMany({
            where: { sourceId: id, sourceType: 'INVOICE' },
            data: { status: 'REFUNDED' }
          });
      }

      return updatedInvoice;
    });

    return apiResponse(result, 'Invoice updated successfully');
  } catch (error) {
    return apiError(error);
  }
}
