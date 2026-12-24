import { NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { apiError, apiResponse, getMultiTenantWhere } from '@/lib/api-utils'
import { getSession } from '@/lib/session'
import { guardSession, MANAGER_ROLES } from '@/lib/api-guard'
import { LOCK_TX } from '@/lib/db-lock'
import { getNextInvoiceNumber } from '@/lib/hotel/invoice-sequence'
import { invoiceLineTax } from '@/lib/hotel/fnb-tax'

const invoiceItemSchema = z.object({
  productId: z.string().optional(),
  description: z.string().optional(),
  hsnCode: z.string().optional(),
  qty: z.number().min(1, 'Quantity must be > 0'),
  unitPrice: z.number().min(0),
  taxAmount: z.number().min(0).default(0),
})

const invoiceSchema = z.object({
  propertyId: z.string().min(1, 'Property ID is required'),
  guestId: z.string().optional(),
  folioId: z.string().optional(),
  paymentStatus: z.enum(['PAID', 'UNPAID', 'PARTIAL']).default('UNPAID'),
  items: z.array(invoiceItemSchema).min(1, 'Invoice must contain at least 1 item'),
})

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { items, ...invoiceData } = invoiceSchema.parse(body)
    // A tax invoice is a legal document: only signed-in staff of that hotel may issue one
    const guard = await guardSession({ propertyId: invoiceData.propertyId, roles: [...MANAGER_ROLES, 'HOTEL_RECEPTIONIST', 'POSSYSTEM', 'ACCOUNTANT', 'CASHIER'] })
    if (guard.denied) return guard.denied
    invoiceData.propertyId = guard.propertyId || invoiceData.propertyId
    if (invoiceData.folioId) {
      const own = await prisma.folio.findFirst({ where: { id: invoiceData.folioId, reservation: { propertyId: invoiceData.propertyId } }, select: { id: true } })
      if (!own) return apiError(new Error('Room bill not found.'), 404)
    }

    let subtotal = 0
    let taxAmount = 0
    const discountAmount = 0 // In full version, extracted from body if applied to invoice level

    const sanitizedItems = items.map((item: any) => {
      const lineTotal = (item.qty * item.unitPrice) + item.taxAmount
      subtotal += (item.qty * item.unitPrice)
      taxAmount += item.taxAmount

      return {
        productId: item.productId,
        description: item.description,
        qty: item.qty,
        unitPrice: item.unitPrice,
        taxAmount: item.taxAmount,
        totalAmount: lineTotal,
        hsnCode: item.hsnCode || null,
        ...invoiceLineTax({ lineTax: item.taxAmount, lineNetAfterDiscount: item.qty * item.unitPrice, taxRate: item.taxAmount > 0 ? 1 : 0, hsnCode: item.hsnCode }),
      }
    })

    const totalAmount = subtotal - discountAmount + taxAmount

    const newInvoice = await prisma.$transaction(async (tx: any) => {
      // Create Header
      const invoice = await tx.invoice.create({
        data: {
          ...invoiceData,
          invoiceNo: await getNextInvoiceNumber(invoiceData.propertyId, tx),
          invoiceStatus: 'ACTIVE',
          subtotal,
          taxAmount,
          discountAmount,
          totalAmount,
        }
      })

      // Create Lines
      await tx.invoiceItem.createMany({
        data: sanitizedItems.map((item: any) => ({ ...item, invoiceId: invoice.id }))
      })

      return await tx.invoice.findFirst({
        where: { deletedAt: null, id: invoice.id },
        include: { items: { include: { product: true } }, guest: true }
      })
    }, LOCK_TX)

    return apiResponse(newInvoice, 'Invoice generated successfully', 201)
  } catch (error) {
    return apiError(error)
  }
}


// ... (schema stays same)

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return apiError(new Error('Unauthorized'), 401);
    }

    const { searchParams } = new URL(request.url)
    const propertyIdParam = searchParams.get('propertyId')
    const guestId = searchParams.get('guestId')
    const status = searchParams.get('status')
    const startDate = searchParams.get('startDate')
    const endDate = searchParams.get('endDate')
    const posOnly = searchParams.get('posOnly') === 'true'

    const where: any =
      posOnly && (!propertyIdParam || propertyIdParam === 'all') && session.organizationId
        ? { property: { organizationId: session.organizationId } }
        : getMultiTenantWhere(session, propertyIdParam);

    if (posOnly) where.posOrderId = { not: null };
    if (guestId) where.guestId = guestId;
    if (status && status !== 'ALL' && status !== 'undefined' && status !== 'null') {
      where.paymentStatus = status;
    }

    // Role-based filtering for CANCELLED invoices
    if (session.role === 'POSSYSTEM') {
      where.invoiceStatus = { not: 'CANCELLED' };
    }

    if (startDate || endDate) {
      where.invoiceDate = {};
      if (startDate) where.invoiceDate.gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        where.invoiceDate.lte = end;
      }
    }

    const invoices = await prisma.invoice.findMany({
      where: { ...where, deletedAt: null },
      include: {
        guest: { select: { firstName: true, lastName: true, mobile: true } },
        property: { select: { name: true, city: true } },
        folio: {
          select: {
            transactions: {
              where: { txnType: 'CREDIT' },
              select: { creditAmount: true, description: true, sourceModule: true },
            },
          },
        },
        _count: { select: { items: true } }
      },
      orderBy: { invoiceDate: 'desc' },
      take: 100
    })

    // Fetch payment modes across organization properties to map IDs to names
    const paymentModes = await prisma.paymentMode.findMany({
      where:
        posOnly && (!propertyIdParam || propertyIdParam === 'all') && session.organizationId
          ? { property: { organizationId: session.organizationId } }
          : getMultiTenantWhere(session, propertyIdParam)
    });
    const modeMap = new Map<string, any>(paymentModes.map((m: any) => [m.id, m]));

    const invoiceIds = invoices.map((i: any) => i.id);
    const posOrderIds = invoices.map((i: any) => i.posOrderId).filter(Boolean) as string[];

    const settlements = await prisma.settlement.findMany({
      where: {
        OR: [
          { sourceId: { in: invoiceIds }, sourceType: 'INVOICE' },
          ...(posOrderIds.length > 0
            ? [
                { sourceId: { in: posOrderIds }, sourceType: 'POS_ORDER' },
                { orderId: { in: posOrderIds } }
              ]
            : [])
        ]
      }
    });

    // Enhance with Paid/Due amounts and Payment Method from Settlements
    const enhancedInvoices = invoices.map((inv: any) => {
      const invSettlements = settlements.filter((s: any) => 
        (s.sourceId === inv.id && s.sourceType === 'INVOICE') ||
        (inv.posOrderId && (s.sourceId === inv.posOrderId || s.orderId === inv.posOrderId))
      );
      let paidAmount = invSettlements.reduce((sum: any, s: any) => sum + (s.paidAmount || 0), 0);
      const folioPayments = (inv.folio?.transactions || []).filter(
        (t: any) => (t.creditAmount || 0) > 0 && String(t.sourceModule || '').toUpperCase() !== 'DISCOUNT'
      );
      if (paidAmount === 0 && folioPayments.length > 0) {
        paidAmount = folioPayments.reduce((sum: number, t: any) => sum + (Number(t.creditAmount) || 0), 0);
      }
      if (paidAmount === 0 && inv.paymentStatus === 'PAID') {
        paidAmount = inv.totalAmount || 0;
      }

      let cashPaid = 0;
      let onlinePaid = 0;
      let paymentMethod = 'Pay Later';
      if (inv.paymentStatus === 'PAID' || paidAmount > 0) {
        const modesUsed = invSettlements
          .map((s: any) => s.paymentModeId ? modeMap.get(s.paymentModeId)?.name : null)
          .filter(Boolean);

        if (invSettlements.length > 0) {
          for (const s of invSettlements) {
            const mName = (s.paymentModeId ? modeMap.get(s.paymentModeId)?.name : '') || '';
            const amt = Number(s.paidAmount) || 0;
            if (/upi|card|online|bank|neft|rtgs|imps|razorpay|qr/i.test(mName)) {
              onlinePaid += amt;
            } else {
              cashPaid += amt;
            }
          }
        } else if (folioPayments.length > 0) {
          for (const t of folioPayments) {
            const desc = String(t.description || '');
            const amt = Number(t.creditAmount) || 0;
            if (/upi|card|online|bank|neft|rtgs|imps|razorpay|qr/i.test(desc)) {
              onlinePaid += amt;
              modesUsed.push('Online');
            } else {
              cashPaid += amt;
              modesUsed.push('Cash');
            }
          }
        }

        if (modesUsed.length > 0) {
          paymentMethod = Array.from(new Set(modesUsed)).join(', ');
        } else {
          paymentMethod = inv.paymentStatus === 'PAID' ? 'Cash' : 'Pay Later';
          if (inv.paymentStatus === 'PAID') cashPaid = paidAmount;
        }
      } else if (inv.paymentStatus === 'UNPAID' || inv.paymentStatus === 'PARTIAL') {
        paymentMethod = 'Pay Later';
      }

      return {
        ...inv,
        paidAmount,
        cashPaid: Math.round(cashPaid * 100) / 100,
        onlinePaid: Math.round(onlinePaid * 100) / 100,
        dueAmount: Math.max(0, (inv.totalAmount || 0) - paidAmount),
        paymentMethod
      };
    });

    return apiResponse(enhancedInvoices, 'Invoices fetched successfully')
  } catch (error) {
    return apiError(error)
  }
}
