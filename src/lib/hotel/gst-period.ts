/**
 * Outward documents of a tax period — POS bills (not posted to a room), hotel invoices and
 * credit notes — as per-rate lines. One source for GSTR-1, the ITC reversal ratio (Rule 42)
 * and the GSTR-3B summary, so the three always agree.
 */
import { prisma } from '@/lib/prisma';
import { ExportDoc, GST_BILL_STATUSES, GST_CANCELLED_STATUSES, hasSaleTimeTax, hotelInvoiceLines, posOrderLines } from '@/lib/hotel/gstr1-export';
import { ensureCreditNoteTable, invoiceRateLines } from '@/lib/hotel/credit-note-service';
import { creditNoteLines } from '@/lib/hotel/credit-note';
import type { TurnoverSplit } from '@/lib/hotel/itc';

export async function collectOutwardDocs(propertyId: string, startDate: Date, endDate: Date): Promise<ExportDoc[]> {
    // ── 3. POS bills not posted to a room (room-posted food is on the hotel invoice, G-07) ──
  // The bill's own date decides the month. An order taken at 11:50 PM on the 31st and billed after
  // midnight was filed in the old month with a bill dated in the new one.
  const billedInPeriod = await prisma.invoice.findMany({
    where: { deletedAt: null, propertyId, posOrderId: { not: null }, invoiceDate: { gte: startDate, lte: endDate } },
    select: { posOrderId: true },
  });
  const orders = await prisma.posOrder.findMany({
    where: {
      deletedAt: null,
      propertyId,
      folioId: null,
      items: { some: {} }, // an order merged into another bill is not a document
      status: { in: GST_BILL_STATUSES },
      OR: [{ createdAt: { gte: startDate, lte: endDate } }, { id: { in: billedInPeriod.map((i: any) => i.posOrderId as string) } }],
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
        select: { posOrderId: true, invoiceNo: true, invoiceDate: true, items: true },
      })
    : [];
  const posInvoiceNo = new Map(posInvoices.map((i: any) => [i.posOrderId, i]));

  // ── 4. Hotel invoices: every issued invoice, paid or not (tax is due on issue, G-10) ──
  const invoices = await prisma.invoice.findMany({
    where: {
      deletedAt: null,
      propertyId,
      posOrderId: null,
      invoiceStatus: { notIn: [...GST_CANCELLED_STATUSES, 'PROFORMA'] },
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

  const inPeriod = (d: Date | string) => new Date(d) >= startDate && new Date(d) <= endDate;
  const docs: ExportDoc[] = [
    ...orders.filter((o: any) => inPeriod((posInvoiceNo.get(o.id) as any)?.invoiceDate || o.createdAt)).map((o: any) => {
      const inv = posInvoiceNo.get(o.id) as any;
      return {
        docNo: inv?.invoiceNo || o.orderNo, date: inv?.invoiceDate || o.createdAt, source: 'POS' as const,
        recipientGstin: o.guest?.gstNumber || null, total: Number(o.grandTotal) || 0,
        // G-27: lines written at sale time when present, else derived from the order
        lines: inv && hasSaleTimeTax(inv.items) ? hotelInvoiceLines(inv.items) : posOrderLines(o),
      };
    }),
    ...invoices.map((inv: any) => ({
      docNo: inv.invoiceNo, date: inv.invoiceDate, source: 'HOTEL' as const,
      recipientGstin: inv.folio?.reservation?.gstNumber || inv.guest?.gstNumber || null,
      total: Number(inv.totalAmount) || 0,
      lines: hotelInvoiceLines(inv.items),
    })),
  ];
  // ── 4b. Credit notes issued in the period (G-14): reported against their invoice ──
  await ensureCreditNoteTable();
  const notes = await prisma.creditNote.findMany({
    where: { propertyId, status: 'ISSUED', createdAt: { gte: startDate, lte: endDate } },
    orderBy: { createdAt: 'asc' },
  });
  if (notes.length) {
    const noteInvoices = await prisma.invoice.findMany({
      where: { id: { in: [...new Set(notes.map((n: any) => n.invoiceId))] } },
      include: { items: true, guest: { select: { gstNumber: true } }, folio: { select: { reservation: { select: { gstNumber: true } } } } },
    });
    const invById = new Map(noteInvoices.map((i: any) => [i.id, i]));
    for (const n of notes as any[]) {
      const inv: any = invById.get(n.invoiceId);
      if (!inv) continue;
      docs.push({
        docNo: n.creditNoteNo, date: n.createdAt, source: 'CREDIT_NOTE',
        recipientGstin: inv.folio?.reservation?.gstNumber || inv.guest?.gstNumber || null,
        total: Number(n.amount) || 0,
        lines: creditNoteLines(await invoiceRateLines(prisma, inv), inv.totalAmount, n.amount),
        noteOf: { invoiceNo: inv.invoiceNo, invoiceDate: inv.invoiceDate, invoiceTotal: inv.totalAmount },
      });
    }
  }
  return docs;
}

/** Numbers of bills cancelled in the period: they are not sales, but Table 13 of GSTR-1 counts them. */
export async function cancelledDocNos(propertyId: string, startDate: Date, endDate: Date): Promise<string[]> {
  const rows = await prisma.invoice.findMany({
    where: { propertyId, invoiceDate: { gte: startDate, lte: endDate }, invoiceStatus: { in: GST_CANCELLED_STATUSES } },
    select: { invoiceNo: true },
  });
  return rows.map((r: any) => r.invoiceNo);
}

/**
 * Turnover split for the Rule 42 ratio and GSTR-3B: 5% supplies under heading 9963 (rooms up to
 * ₹7,500 and restaurant service outside specified premises) are "without ITC"; 0% lines are
 * exempt / non-GST; everything else allows ITC. Credit notes reduce their own bucket.
 */
export function turnoverSplit(docs: ExportDoc[]): TurnoverSplit & { nilExempt: number; nonGst: number; taxableWithTax: { taxable: number; cgst: number; sgst: number; igst: number } } {
  const t = { withItc: 0, noItc: 0, exempt: 0, nilExempt: 0, nonGst: 0, taxableWithTax: { taxable: 0, cgst: 0, sgst: 0, igst: 0 } };
  const r = (n: number) => Math.round(n * 100) / 100;
  for (const d of docs) {
    const sign = d.noteOf ? -1 : 1;
    for (const l of d.lines) {
      const v = sign * l.taxable;
      if (l.rate === 0) {
        t.exempt = r(t.exempt + v);
        if (l.nilKind === 'EXEMPT') t.nilExempt = r(t.nilExempt + v); else t.nonGst = r(t.nonGst + v);
        continue;
      }
      // G-43: 5% accommodation / restaurant service is the no-ITC scheme. POS lines are restaurant
      // service whatever code the menu item carries.
      const noItcScheme = l.rate === 5 && (d.source === 'POS' || String(l.sac || '').startsWith('9963'));
      if (noItcScheme) t.noItc = r(t.noItc + v); else t.withItc = r(t.withItc + v);
      const half = Math.round((l.tax / 2) * 100) / 100;
      t.taxableWithTax.taxable = r(t.taxableWithTax.taxable + v);
      if (d.interState) t.taxableWithTax.igst = r(t.taxableWithTax.igst + sign * l.tax);
      else { t.taxableWithTax.cgst = r(t.taxableWithTax.cgst + sign * half); t.taxableWithTax.sgst = r(t.taxableWithTax.sgst + sign * (l.tax - half)); }
    }
  }
  return t;
}
