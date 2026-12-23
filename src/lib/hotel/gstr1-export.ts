/**
 * GSTR-1 working data (JSON in the GSTN offline-tool layout) from issued documents.
 * Pure: no database. Used by POST /api/gst/generate.
 *
 * Fixes against the old builder (GST audit, 14 Dec 2026):
 *  G-07  POS orders posted to a room folio were counted twice (the order AND the hotel invoice
 *        line). They are now reported once, on the hotel invoice.
 *  G-08  the rate came from the product's CURRENT rate; it is now read back from the tax that
 *        was actually charged.
 *  G-09  every document went to B2CS; documents to a GSTIN holder now go to B2B, invoice-wise.
 *  G-12  CGST and SGST were each rounded from tax/2; the second half is now the remainder.
 *  G-22  POS line `totalAmount` is stored before tax and before discount, but was treated as
 *        tax-inclusive, so exclusive-priced food was under-reported (₹100 + ₹5 → ₹95 taxable).
 *        Taxable value is now derived from the tax charged at each rate.
 *  B2CL  inter-State B2C invoices above ₹1 lakh (rule 59(4) from 1 Aug 2024; was ₹2.5 lakh).
 *  NON-GST / exempt / nil sales are reported in `nil`, not mixed into taxable value.
 */
export const B2CL_LIMIT = 100000;
const SLABS = [0.25, 1.5, 3, 5, 12, 18, 28, 40];

export const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

/** Bills that are issued documents. Used by GSTR-1, GSTR-3B, the tax report and the GST report alike. */
export const GST_BILL_STATUSES = ['SETTLED', 'COMPLETED', 'BILL_PRINTED'];
export const GST_CANCELLED_STATUSES = ['VOID', 'CANCELLED', 'CANCELED'];

/** A recipient that can go in the B2B part of GSTR-1. */
export const isRegisteredGstin = (v?: string | null) => /^[0-9]{2}[A-Z0-9]{13}$/.test(String(v || '').trim().toUpperCase());

/**
 * Rate (percent) implied by tax on a taxable value, snapped to a notified slab. Tax rounded to the
 * rupee on a small bill is still at its slab (₹4 on ₹70 is 5%, not 5.71%, which the portal rejects).
 */
export function impliedRate(tax: number, taxable: number): number {
  if (!(taxable > 0) || !(tax > 0)) return 0;
  const raw = (tax / taxable) * 100;
  for (const s of SLABS) if (Math.abs(raw - s) <= 0.3) return s;
  const near = SLABS.filter((s) => s >= 5).sort((a, b) => Math.abs(raw - a) - Math.abs(raw - b))[0];
  if (Math.abs(tax - (taxable * near) / 100) <= 0.51 && Math.abs(raw - near) <= 1.5) return near;
  return Math.round(raw * 100) / 100;
}

/**
 * GSTR-1 Table 13: each number series is its own row. "INV/2026-27/0012" and "PJ/26-27/00040" were
 * reported as one run from the first bill of the month to the last, whichever series they were in.
 */
export function documentSeries(issued: string[], cancelled: string[] = []) {
  const groups = new Map<string, { no: string; n: number; cancelled: boolean }[]>();
  const add = (no: string, isCancelled: boolean) => {
    if (!no) return;
    const m = /^(.*?)(\d+)$/.exec(no);
    const prefix = m ? m[1] : no;
    const list = groups.get(prefix) || [];
    list.push({ no, n: m ? Number(m[2]) : 0, cancelled: isCancelled });
    groups.set(prefix, list);
  };
  issued.forEach((n) => add(n, false));
  cancelled.forEach((n) => add(n, true));
  return [...groups.values()].map((list, i) => {
    list.sort((a, b) => a.n - b.n);
    const cancel = list.filter((x) => x.cancelled).length;
    return { num: i + 1, from: list[0].no, to: list[list.length - 1].no, totnum: list.length, cancel, net_issue: list.length - cancel };
  });
}

/** CGST/SGST halves that always add up to the tax. */
export function splitIntraState(tax: number) {
  const camt = r2(tax / 2);
  return { camt, samt: r2(tax - camt) };
}

/**
 * G-42: food and drink served by a restaurant is a supply of service (SAC 9963xx), even when the
 * menu item carries a goods HSN (2106, 1905...). Keep a SAC the item already has; otherwise 996331.
 */
export function restaurantSac(code?: string | null): string {
  const c = String(code || '').trim()
  return /^99\d{4}$/.test(c) ? c : '996331'
}

export interface RateLine { rate: number; taxable: number; tax: number; sac: string; qty?: number; desc?: string; nilKind?: 'EXEMPT' | 'NON_GST' }

export interface ExportDoc {
  docNo: string;
  date: Date | string;
  recipientGstin?: string | null;   // blank = unregistered
  total: number;                    // invoice value
  interState?: boolean;             // place of supply outside the supplier's State
  pos?: string;                     // 2-digit State code of place of supply
  lines: RateLine[];                // taxable value and tax per rate (0% = nil / exempt / non-GST)
  source: 'HOTEL' | 'POS' | 'CREDIT_NOTE';
  /** For a credit note: the invoice it reduces (G-14). Lines are positive; they are subtracted. */
  noteOf?: { invoiceNo: string; invoiceDate: Date | string; invoiceTotal: number };
}

/** POS item as stored: totalAmount = qty × unit price (before tax and discount). */
export interface PosItemIn { quantity: number; totalAmount: number; taxAmount?: number | null; product?: { hsnCode?: string | null; name?: string | null; taxType?: string | null } | null }

/**
 * Taxable value per rate for a POS order, from the tax actually charged. Exclusive items:
 * base = line amount; inclusive: base = amount − tax; both scaled by the bill discount.
 */
export function posOrderLines(order: { items: PosItemIn[]; grandTotal?: number | null; taxAmount?: number | null }): RateLine[] {
  const items = (order.items || []).map((it) => {
    const tax = Number(it.taxAmount) || 0;
    const amount = Number(it.totalAmount) || 0;
    const inclusive = String(it.product?.taxType || '').toUpperCase() === 'INCLUSIVE';
    return { it, tax, base: Math.max(0, inclusive ? amount - tax : amount), sac: restaurantSac(it.product?.hsnCode) };
  });
  // Bill discounts are spread over the lines: scale each line's value by what was actually billed.
  const preTotal = items.reduce((s, x) => s + x.base, 0);
  const taxTotal = items.reduce((s, x) => s + x.tax, 0);
  const grand = Number(order.grandTotal) || 0;
  const factor = grand > 0 && preTotal > 0 ? Math.min(1, Math.max(0, (grand - taxTotal) / preTotal)) : 1;

  const byKey = new Map<string, RateLine>();
  let untaxed = 0;
  for (const x of items) {
    const post = x.base * factor;
    if (!(x.tax > 0)) { untaxed += post; continue; }
    const rate = impliedRate(x.tax, post);
    const key = `${rate}|${x.sac}`;
    const l = byKey.get(key) || { rate, taxable: 0, tax: 0, sac: x.sac, qty: 0, desc: String(x.it.product?.name || 'Restaurant service').slice(0, 30) };
    l.tax = r2(l.tax + x.tax); l.qty = (l.qty || 0) + (Number(x.it.quantity) || 0);
    byKey.set(key, l);
  }
  // Taxable value = tax ÷ rate, so it matches the tax actually charged to the paisa
  const lines: RateLine[] = [...byKey.values()].map((l) => ({ ...l, taxable: r2((l.tax * 100) / l.rate) }));
  if (untaxed > 0.5) lines.push({ rate: 0, taxable: r2(untaxed), tax: 0, sac: '996331', qty: 0, desc: 'Nil / exempt / non-GST', nilKind: 'NON_GST' });
  return lines;
}

/**
 * Invoice items → taxable value and tax per rate. Used for hotel invoices and, since G-27,
 * for POS invoices (whose lines record the taxable value and GST type at sale time).
 * A "Discount" line (negative value, no tax) is spread over the taxed lines: the GST on the
 * bill was charged on the value after discount, so that is the taxable value to report.
 */
export function hotelInvoiceLines(items: { taxable?: number | null; taxAmount?: number | null; cgst?: number | null; sgst?: number | null; igst?: number | null; sacCode?: string | null; hsnCode?: string | null; qty?: number | null; description?: string | null; status?: string | null }[]): RateLine[] {
  const rows = (items || []).map((i) => ({
    i,
    taxable: Number(i.taxable) || 0,
    tax: r2((Number(i.cgst) || 0) + (Number(i.sgst) || 0) + (Number(i.igst) || 0)) || r2(Number(i.taxAmount) || 0),
    status: String(i.status || 'NORMAL').toUpperCase(),
  }));
  const discount = -rows.filter((x) => x.taxable < 0 && x.tax === 0).reduce((s, x) => s + x.taxable, 0);
  const positive = rows.filter((x) => x.taxable > 0);
  const posTotal = positive.reduce((s, x) => s + x.taxable, 0);
  const factor = posTotal > 0 ? Math.max(0, (posTotal - discount) / posTotal) : 1;

  const byKey = new Map<string, RateLine>();
  for (const x of rows) {
    if (x.taxable < 0 && x.tax === 0) continue; // discount, spread above
    if (x.taxable === 0 && x.tax === 0) continue;
    const taxable = r2(x.taxable * factor);
    const nilKind = x.status === 'NON_GST' ? 'NON_GST' as const : x.status === 'EXEMPT' ? 'EXEMPT' as const : undefined;
    const rate = nilKind || !(x.tax > 0) ? 0 : impliedRate(x.tax, taxable);
    const sac = String(x.i.sacCode || x.i.hsnCode || '996311').trim();
    const key = `${rate}|${sac}|${nilKind || ''}`;
    const l = byKey.get(key) || { rate, taxable: 0, tax: 0, sac, qty: 0, desc: String(x.i.description || '').slice(0, 30), ...(rate === 0 ? { nilKind: nilKind || 'NON_GST' } : {}) };
    l.taxable = r2(l.taxable + taxable); l.tax = r2(l.tax + x.tax); l.qty = (l.qty || 0) + (Number(x.i.qty) || 1);
    byKey.set(key, l);
  }
  return [...byKey.values()];
}

/** True when a POS invoice's lines were written with the sale-time GST fields (G-27). */
export const hasSaleTimeTax = (items: { taxable?: number | null; status?: string | null }[]) =>
  (items || []).some((i) => (Number(i.taxable) || 0) > 0 || ['NON_GST', 'EXEMPT'].includes(String(i.status || '').toUpperCase()));

const fmtDate = (d: Date | string) => {
  const x = new Date(d);
  const ist = new Date(x.getTime() + 330 * 60_000);
  const dd = String(ist.getUTCDate()).padStart(2, '0'), mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}-${mm}-${ist.getUTCFullYear()}`;
};

/** IST calendar bounds of a month or a day, as UTC instants (G-11). */
export function istPeriod(opts: { month?: string | number; year?: string | number; date?: string }) {
  if (opts.date) {
    const start = new Date(`${opts.date}T00:00:00+05:30`);
    return { start, end: new Date(start.getTime() + 86_400_000 - 1), fp: `D${opts.date.split('-').reverse().join('')}` };
  }
  const m = String(opts.month).padStart(2, '0');
  const y = Number(opts.year);
  const start = new Date(`${y}-${m}-01T00:00:00+05:30`);
  const nm = Number(m) === 12 ? `${y + 1}-01` : `${y}-${String(Number(m) + 1).padStart(2, '0')}`;
  const end = new Date(new Date(`${nm}-01T00:00:00+05:30`).getTime() - 1);
  return { start, end, fp: `${m}${y}` };
}

export function buildGstr1(docs: ExportDoc[], supplier: { gstin: string; stateCode: string; fp: string }, cancelledNos: string[] = []) {
  const b2bMap = new Map<string, { ctin: string; inv: any[] }>();
  const b2cl: Record<string, { pos: string; inv: any[] }> = {};
  const b2cs = new Map<string, { sply_ty: string; pos: string; typ: string; rt: number; txval: number; iamt: number; camt: number; samt: number; csamt: number }>();
  const hsn = new Map<string, { hsn_sc: string; desc: string; uqc: string; qty: number; rt: number; txval: number; iamt: number; camt: number; samt: number; csamt: number }>();
  const nil = { intra_unreg: 0, intra_reg: 0, inter_unreg: 0, inter_reg: 0 }; // non-GST (liquor)
  const expt = { intra_unreg: 0, intra_reg: 0, inter_unreg: 0, inter_reg: 0 }; // exempt
  let taxable = 0, cgst = 0, sgst = 0, igst = 0, total = 0;

  const cdnrMap = new Map<string, { ctin: string; nt: any[] }>();
  const cdnur: any[] = [];
  const addCreditNote = (d: ExportDoc) => {
    const ctin = String(d.recipientGstin || '').trim().toUpperCase();
    const registered = isRegisteredGstin(ctin);
    const inter = Boolean(d.interState);
    const pos = d.pos || supplier.stateCode;
    total = r2(total - d.total);
    const itms: any[] = [];
    d.lines.forEach((l, idx) => {
      if (l.rate === 0) {
        const k = `${inter ? 'inter' : 'intra'}_${registered ? 'reg' : 'unreg'}` as keyof typeof nil;
        if (l.nilKind === 'EXEMPT') expt[k] = r2(expt[k] - l.taxable); else nil[k] = r2(nil[k] - l.taxable);
        return;
      }
      const amt = inter ? { iamt: r2(l.tax), camt: 0, samt: 0 } : { iamt: 0, ...splitIntraState(l.tax) };
      taxable = r2(taxable - l.taxable); cgst = r2(cgst - amt.camt); sgst = r2(sgst - amt.samt); igst = r2(igst - amt.iamt);
      itms.push({ num: idx + 1, itm_det: { rt: l.rate, txval: r2(l.taxable), ...amt, csamt: 0 } });
      const hk = `${registered ? 'B2B' : 'B2C'}|${l.sac}|${l.rate}`;
      const h = hsn.get(hk) || { hsn_sc: l.sac, desc: sacDescription(l.sac, l.desc), uqc: 'OTH', qty: 0, rt: l.rate, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 };
      h.txval = r2(h.txval - l.taxable); h.iamt = r2(h.iamt - amt.iamt); h.camt = r2(h.camt - amt.camt); h.samt = r2(h.samt - amt.samt);
      hsn.set(hk, h);
      const largeInter = inter && (d.noteOf?.invoiceTotal || 0) > B2CL_LIMIT;
      if (!registered && !largeInter) {
        // A credit note to a consumer reduces the B2CS figure of its rate and place of supply
        const ck = `${inter ? 'INTER' : 'INTRA'}|${pos}|${l.rate}`;
        const c = b2cs.get(ck) || { sply_ty: inter ? 'INTER' : 'INTRA', pos, typ: 'OE', rt: l.rate, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 };
        c.txval = r2(c.txval - l.taxable); c.iamt = r2(c.iamt - amt.iamt); c.camt = r2(c.camt - amt.camt); c.samt = r2(c.samt - amt.samt);
        b2cs.set(ck, c);
      }
    });
    if (!itms.length) return;
    const nt = { ntty: 'C', nt_num: d.docNo, nt_dt: fmtDate(d.date), val: r2(d.total), pos, rchrg: 'N', inv_typ: 'R', itms };
    if (registered) {
      const e = cdnrMap.get(ctin) || { ctin, nt: [] };
      e.nt.push(nt); cdnrMap.set(ctin, e);
    } else if (inter && (d.noteOf?.invoiceTotal || 0) > B2CL_LIMIT) {
      cdnur.push({ ...nt, typ: 'B2CL' });
    }
  };
  const sorted = [...docs].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  for (const d of sorted) {
    if (d.noteOf) { addCreditNote(d); continue; }
    const ctin = String(d.recipientGstin || '').trim().toUpperCase();
    const registered = isRegisteredGstin(ctin);
    const inter = Boolean(d.interState);
    const pos = d.pos || supplier.stateCode;
    total = r2(total + d.total);
    const itms: any[] = [];
    d.lines.forEach((l, idx) => {
      if (l.rate === 0) {
        const k = `${inter ? 'inter' : 'intra'}_${registered ? 'reg' : 'unreg'}` as keyof typeof nil;
        if (l.nilKind === 'EXEMPT') expt[k] = r2(expt[k] + l.taxable);
        else nil[k] = r2(nil[k] + l.taxable);
        return;
      }
      const amt = inter ? { iamt: r2(l.tax), camt: 0, samt: 0 } : { iamt: 0, ...splitIntraState(l.tax) };
      taxable = r2(taxable + l.taxable); cgst = r2(cgst + amt.camt); sgst = r2(sgst + amt.samt); igst = r2(igst + amt.iamt);
      itms.push({ num: idx + 1, itm_det: { rt: l.rate, txval: r2(l.taxable), ...amt, csamt: 0 } });
      const hk = `${registered ? 'B2B' : 'B2C'}|${l.sac}|${l.rate}`;
      const h = hsn.get(hk) || { hsn_sc: l.sac, desc: sacDescription(l.sac, l.desc), uqc: 'OTH', qty: 0, rt: l.rate, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 };
      h.qty += l.qty || 0; h.txval = r2(h.txval + l.taxable); h.iamt = r2(h.iamt + amt.iamt); h.camt = r2(h.camt + amt.camt); h.samt = r2(h.samt + amt.samt);
      hsn.set(hk, h);
      if (!registered && !(inter && d.total > B2CL_LIMIT)) {
        const ck = `${inter ? 'INTER' : 'INTRA'}|${pos}|${l.rate}`;
        const c = b2cs.get(ck) || { sply_ty: inter ? 'INTER' : 'INTRA', pos, typ: 'OE', rt: l.rate, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 };
        c.txval = r2(c.txval + l.taxable); c.iamt = r2(c.iamt + amt.iamt); c.camt = r2(c.camt + amt.camt); c.samt = r2(c.samt + amt.samt);
        b2cs.set(ck, c);
      }
    });
    if (!itms.length) continue;
    const invRow = { inum: d.docNo, idt: fmtDate(d.date), val: r2(d.total), pos, rchrg: 'N', inv_typ: 'R', itms };
    if (registered) {
      const e = b2bMap.get(ctin) || { ctin, inv: [] };
      e.inv.push(invRow); b2bMap.set(ctin, e);
    } else if (inter && d.total > B2CL_LIMIT) {
      (b2cl[pos] ||= { pos, inv: [] }).inv.push({ inum: d.docNo, idt: invRow.idt, val: invRow.val, itms });
    }
  }

  // INTRA = within the State, INTR = inter-State. Since G-27 POS lines say whether they were
  // exempt or non-GST (liquor); older bills without that go to non-GST — review before filing.
  const nilInv = [
    { sply_ty: 'INTRAB2B', nil_amt: 0, expt_amt: expt.intra_reg, ngsup_amt: nil.intra_reg },
    { sply_ty: 'INTRAB2C', nil_amt: 0, expt_amt: expt.intra_unreg, ngsup_amt: nil.intra_unreg },
    { sply_ty: 'INTRB2B', nil_amt: 0, expt_amt: expt.inter_reg, ngsup_amt: nil.inter_reg },
    { sply_ty: 'INTRB2C', nil_amt: 0, expt_amt: expt.inter_unreg, ngsup_amt: nil.inter_unreg },
  ].filter((x) => x.ngsup_amt > 0 || x.expt_amt > 0);

  const docNos = sorted.filter((d) => !d.noteOf).map((d) => d.docNo).filter(Boolean);
  const noteNos = sorted.filter((d) => d.noteOf).map((d) => d.docNo).filter(Boolean);
  const json = {
    gstin: supplier.gstin,
    fp: supplier.fp,
    version: 'GST3.0.4',
    hash: 'hash',
    ...(b2bMap.size && { b2b: [...b2bMap.values()] }),
    ...(Object.keys(b2cl).length && { b2cl: Object.values(b2cl) }),
    ...(b2cs.size && { b2cs: [...b2cs.values()] }),
    ...(cdnrMap.size && { cdnr: [...cdnrMap.values()] }),
    ...(cdnur.length && { cdnur }),
    ...(nilInv.length && { nil: { inv: nilInv } }),
    ...(hsn.size && { hsn: hsnTables(hsn) }),
    doc_issue: { doc_det: [
      { doc_num: 1, docs: documentSeries(docNos, cancelledNos) },
      ...(noteNos.length ? [{ doc_num: 5, docs: documentSeries(noteNos) }] : []),
    ] },
  };
  return { json, totals: { taxable, cgst, sgst, igst, total, nil: r2(nil.intra_reg + nil.intra_unreg + nil.inter_reg + nil.inter_unreg + expt.intra_reg + expt.intra_unreg + expt.inter_reg + expt.inter_unreg), b2bCount: [...b2bMap.values()].reduce((s, e) => s + e.inv.length, 0), creditNotes: noteNos.length } };
}


/** Plain service names for the SAC codes a hotel uses; the line's own text is kept for anything else. */
const SAC_NAMES: Record<string, string> = {
  '996311': 'Room or unit accommodation services',
  '996312': 'Camp site services',
  '996313': 'Recreational and vacation camp services',
  '996321': 'Room or unit accommodation services for students',
  '996322': 'Room or unit accommodation services provided by Hostels, Camps, Paying Guest etc.',
  '996331': 'Services provided by Restaurants, Cafes and similar eating facilities',
  '996332': 'Services provided by Restaurants, Cafes and similar eating facilities including takeaway',
  '996334': 'Catering services in exhibition halls, events, marriage halls and other outdoor / indoor functions',
  '996337': 'Other contract food services',
  '997212': 'Rental or leasing services involving own or leased non-residential property',
}
export function sacDescription(sac: string, fallback?: string | null): string {
  return SAC_NAMES[String(sac).trim()] || String(fallback || '').slice(0, 30)
}

/**
 * GSTR-1 Table 12 is split into B2B and B2C parts from the May 2025 tax period.
 * Rows are keyed "B2B|sac|rate" / "B2C|sac|rate"; each part is numbered from 1.
 */
export function hsnTables(hsn: Map<string, any>) {
  const part = (p: 'B2B' | 'B2C') => [...hsn.entries()]
    .filter(([k]) => k.startsWith(p + '|'))
    .map(([, h], i) => ({ num: i + 1, ...h, val: Math.round((h.txval + h.iamt + h.camt + h.samt + h.csamt) * 100) / 100 }))
  const hsn_b2b = part('B2B'), hsn_b2c = part('B2C')
  return { ...(hsn_b2b.length && { hsn_b2b }), ...(hsn_b2c.length && { hsn_b2c }) }
}
