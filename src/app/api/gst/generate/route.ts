import { NextRequest } from 'next/server';
import { extractSupplierGstin } from '@/lib/hotel/gst-validation';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { buildGstr1, ExportDoc, hotelInvoiceLines, istPeriod, posOrderLines, splitIntraState } from '@/lib/hotel/gstr1-export';

// ────────────────────────────────────────────────────────────────────────────
// GSTN JSON Builder — GSTR-1 / GSTR-3B
// ────────────────────────────────────────────────────────────────────────────

/**
 * POST /api/gst/generate
 * Body: { month: "03", year: "2026", returnType: "GSTR-1", saveDraft: true }
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { month, year, date, returnType = 'GSTR-1', saveDraft = false } = body;

    const propertyId = await resolveAdminProperty(session, prisma);
    if (!propertyId) return apiError(new Error('No property found'), 404);

    // ── 1. Supplier GSTIN: this property's own GSTIN first (one org can hold several) ──
    const property = await prisma.property.findFirst({
      where: { id: propertyId },
      include: { organization: { select: { gstNumber: true, legalName: true, name: true } } }
    });
    if (!property) return apiError(new Error('Property not found'), 404);

    const gstin = extractSupplierGstin(property as any) || '';
    // State of the supplier: from the GSTIN, else Hotel Settings. No silent default State.
    const stateCode = (/^[0-9]{2}/.test(gstin) ? gstin.slice(0, 2) : String(property.stateCode || '').padStart(2, '0')).slice(0, 2);
    if (!gstin) {
      // G-24: the old export produced "gstin": "" and still called the file GSTN-ready
      return apiError(new Error('The hotel GSTIN is not set. Add it in GST Settings before generating GSTR-1.'), 400);
    }
    if (!/^[0-9]{2}$/.test(stateCode) || stateCode === '00') {
      return apiError(new Error('Set the hotel GSTIN (or State code) in GST Settings before generating GSTR-1.'), 400);
    }

    // ── 2. Period in IST (G-11) ───────────────────────────────────────────────
    if (!date && (!month || !year)) return apiError(new Error('Month and Year are required'), 400);
    const { start: startDate, end: endDate, fp: filingPeriod } = istPeriod({ month, year, date });

    // ── 3. POS bills not posted to a room (room-posted food is on the hotel invoice, G-07) ──
    const orders = await prisma.posOrder.findMany({
      where: {
        deletedAt: null,
        propertyId,
        folioId: null,
        status: { in: ['SETTLED', 'COMPLETED', 'BILL_PRINTED'] },
        createdAt: { gte: startDate, lte: endDate },
      },
      include: {
        guest: { select: { gstNumber: true } },
        items: { include: { product: { select: { hsnCode: true, name: true, taxType: true } } } },
      },
      orderBy: { createdAt: 'asc' },
    });
    const posInvoices = orders.length
      ? await prisma.invoice.findMany({
          where: { deletedAt: null, propertyId, posOrderId: { in: orders.map((o: any) => o.id) } },
          select: { posOrderId: true, invoiceNo: true, invoiceDate: true },
        })
      : [];
    const posInvoiceNo = new Map(posInvoices.map((i: any) => [i.posOrderId, i]));

    // ── 4. Hotel invoices: every issued invoice, paid or not (tax is due on issue, G-10) ──
    const invoices = await prisma.invoice.findMany({
      where: {
        deletedAt: null,
        propertyId,
        posOrderId: null,
        invoiceStatus: { notIn: ['VOID', 'CANCELLED', 'CANCELED', 'PROFORMA'] },
        paymentStatus: { not: 'COMPLIMENTARY' },
        invoiceDate: { gte: startDate, lte: endDate },
      },
      include: {
        items: true,
        guest: { select: { gstNumber: true } },
        folio: { select: { reservation: { select: { gstNumber: true } } } },
      },
      orderBy: { invoiceDate: 'asc' },
    });

    const docs: ExportDoc[] = [
      ...orders.map((o: any) => {
        const inv = posInvoiceNo.get(o.id) as any;
        return {
          docNo: inv?.invoiceNo || o.orderNo, date: inv?.invoiceDate || o.createdAt, source: 'POS' as const,
          recipientGstin: o.guest?.gstNumber || null, total: Number(o.grandTotal) || 0,
          lines: posOrderLines(o),
        };
      }),
      ...invoices.map((inv: any) => ({
        docNo: inv.invoiceNo, date: inv.invoiceDate, source: 'HOTEL' as const,
        recipientGstin: inv.folio?.reservation?.gstNumber || inv.guest?.gstNumber || null,
        total: Number(inv.totalAmount) || 0,
        lines: hotelInvoiceLines(inv.items),
      })),
    ];
    const totalInvoiceCount = docs.length;

    if (totalInvoiceCount === 0) {
      return apiResponse({
        json: null,
        summary: { totalInvoices: 0, totalTaxableValue: 0, totalCGST: 0, totalSGST: 0, totalIGST: 0, totalGrandTotal: 0, period: filingPeriod, gstin },
        detailedInvoices: [],
        message: 'No issued invoices or POS bills found for this period.',
      }, 'No orders found');
    }

    // Accommodation and restaurant service are taxed where the hotel is (IGST Act s.12(3)/(2)),
    // so these documents are intra-State.
    const { json: gstJson, totals } = buildGstr1(docs, { gstin, stateCode, fp: filingPeriod });
    const totalTaxable = totals.taxable, totalCgst = totals.cgst, totalSgst = totals.sgst, totalIgst = totals.igst, totalGrand = totals.total;

    const detailedInvoices = docs.map((d) => {
      const tax = d.lines.reduce((sum, l) => sum + l.tax, 0);
      const split = splitIntraState(tax);
      return {
        orderNo: d.docNo, date: d.date, source: d.source,
        recipientGstin: d.recipientGstin || 'URP',
        taxable: Math.round(d.lines.filter((l) => l.rate > 0).reduce((sum, l) => sum + l.taxable, 0) * 100) / 100,
        nonGst: Math.round(d.lines.filter((l) => l.rate === 0).reduce((sum, l) => sum + l.taxable, 0) * 100) / 100,
        rates: [...new Set(d.lines.filter((l) => l.rate > 0).map((l) => `${l.rate}%`))].join(' + ') || '—',
        cgst: split.camt, sgst: split.samt, total: d.total, status: 'ISSUED',
      };
    });

    // ── 10. Optionally save as draft ─────────────────────────────────────────
    let filingId: string | null = null;
    if (saveDraft) {
      const existing = await prisma.gstFiling.findFirst({
        where: {
          propertyId: propertyId,
          filingMonth: filingPeriod,
          returnType,
          status: 'DRAFT',
        }
      });

      if (existing) {
        const updated = await prisma.gstFiling.update({
          where: { id: existing.id },
          data: {
            jsonData: JSON.stringify(gstJson),
            totalTaxable,
            totalCgst,
            totalSgst,
            totalIgst,
            totalAmount: totalGrand,
            invoiceCount: totalInvoiceCount,
            generatedAt: new Date(),
          }
        });
        filingId = updated.id;
      } else {
        const created = await prisma.gstFiling.create({
          data: {
            propertyId: propertyId,
            filingMonth: filingPeriod,
            returnType,
            status: 'DRAFT',
            jsonData: JSON.stringify(gstJson),
            totalTaxable,
            totalCgst,
            totalSgst,
            totalIgst,
            totalAmount: totalGrand,
            invoiceCount: totalInvoiceCount,
          }
        });
        filingId = created.id;
      }
    }

    return apiResponse({
      filingId,
      json: gstJson,
      detailedInvoices,
      summary: {
        totalInvoices: totalInvoiceCount,
        totalTaxableValue: totalTaxable,
        totalCGST: totalCgst,
        totalSGST: totalSgst,
        totalIGST: totalIgst,
        totalGrandTotal: totalGrand,
        period: filingPeriod,
        gstin,
      }
    }, 'GSTR-1 JSON generated successfully');

  } catch (error) {
    console.error('GST Generate Error:', error);
    return apiError(error);
  }
}

