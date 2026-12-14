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

/** Rate (percent) implied by tax on a taxable value, snapped to a notified slab. */
export function impliedRate(tax: number, taxable: number): number {
  if (!(taxable > 0) || !(tax > 0)) return 0;
  const raw = (tax / taxable) * 100;
  for (const s of SLABS) if (Math.abs(raw - s) <= 0.3) return s;
  return Math.round(raw * 100) / 100;
}

/** CGST/SGST halves that always add up to the tax. */
export function splitIntraState(tax: number) {
  const camt = r2(tax / 2);
  return { camt, samt: r2(tax - camt) };
}

export interface RateLine { rate: number; taxable: number; tax: number; sac: string; qty?: number; desc?: string }

export interface ExportDoc {
  docNo: string;
  date: Date | string;
  recipientGstin?: string | null;   // blank = unregistered
  total: number;                    // invoice value
  interState?: boolean;             // place of supply outside the supplier's State
  pos?: string;                     // 2-digit State code of place of supply
  lines: RateLine[];                // taxable value and tax per rate (0% = nil / exempt / non-GST)
  source: 'HOTEL' | 'POS';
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
    return { it, tax, base: Math.max(0, inclusive ? amount - tax : amount), sac: String(it.product?.hsnCode || '996331').trim() || '996331' };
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
  if (untaxed > 0.5) lines.push({ rate: 0, taxable: r2(untaxed), tax: 0, sac: '996331', qty: 0, desc: 'Nil / exempt / non-GST' });
  return lines;
}

/** Hotel invoice items carry taxable value and CGST/SGST/IGST. */
export function hotelInvoiceLines(items: { taxable?: number | null; taxAmount?: number | null; cgst?: number | null; sgst?: number | null; igst?: number | null; sacCode?: string | null; hsnCode?: string | null; qty?: number | null; description?: string | null }[]): RateLine[] {
  const byKey = new Map<string, RateLine>();
  for (const i of items || []) {
    const taxable = Number(i.taxable) || 0;
    const tax = r2((Number(i.cgst) || 0) + (Number(i.sgst) || 0) + (Number(i.igst) || 0)) || r2(Number(i.taxAmount) || 0);
    if (taxable === 0 && tax === 0) continue;
    const rate = taxable > 0 ? impliedRate(tax, taxable) : 0;
    const sac = String(i.sacCode || i.hsnCode || '996311').trim();
    const key = `${rate}|${sac}`;
    const l = byKey.get(key) || { rate, taxable: 0, tax: 0, sac, qty: 0, desc: String(i.description || '').slice(0, 30) };
    l.taxable = r2(l.taxable + taxable); l.tax = r2(l.tax + tax); l.qty = (l.qty || 0) + (Number(i.qty) || 1);
    byKey.set(key, l);
  }
  return [...byKey.values()];
}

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

export function buildGstr1(docs: ExportDoc[], supplier: { gstin: string; stateCode: string; fp: string }) {
  const b2bMap = new Map<string, { ctin: string; inv: any[] }>();
  const b2cl: Record<string, { pos: string; inv: any[] }> = {};
  const b2cs = new Map<string, { sply_ty: string; pos: string; typ: string; rt: number; txval: number; iamt: number; camt: number; samt: number; csamt: number }>();
  const hsn = new Map<string, { hsn_sc: string; desc: string; uqc: string; qty: number; rt: number; txval: number; iamt: number; camt: number; samt: number; csamt: number }>();
  const nil = { intra_unreg: 0, intra_reg: 0, inter_unreg: 0, inter_reg: 0 };
  let taxable = 0, cgst = 0, sgst = 0, igst = 0, total = 0;

  const sorted = [...docs].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  for (const d of sorted) {
    const ctin = String(d.recipientGstin || '').trim().toUpperCase();
    const registered = /^[0-9]{2}[A-Z0-9]{13}$/.test(ctin);
    const inter = Boolean(d.interState);
    const pos = d.pos || supplier.stateCode;
    total = r2(total + d.total);
    const itms: any[] = [];
    d.lines.forEach((l, idx) => {
      if (l.rate === 0) {
        const k = `${inter ? 'inter' : 'intra'}_${registered ? 'reg' : 'unreg'}` as keyof typeof nil;
        nil[k] = r2(nil[k] + l.taxable);
        return;
      }
      const amt = inter ? { iamt: r2(l.tax), camt: 0, samt: 0 } : { iamt: 0, ...splitIntraState(l.tax) };
      taxable = r2(taxable + l.taxable); cgst = r2(cgst + amt.camt); sgst = r2(sgst + amt.samt); igst = r2(igst + amt.iamt);
      itms.push({ num: idx + 1, itm_det: { rt: l.rate, txval: r2(l.taxable), ...amt, csamt: 0 } });
      const hk = `${l.sac}|${l.rate}`;
      const h = hsn.get(hk) || { hsn_sc: l.sac, desc: l.desc || '', uqc: 'OTH', qty: 0, rt: l.rate, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 };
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

  const nilInv = [
    // INTRA = within the State, INTR = inter-State. Untaxed POS sales are mostly liquor (non-GST);
    // exempt items cannot be told apart in stored orders, so all go to ngsup_amt — review before filing.
    { sply_ty: 'INTRAB2B', nil_amt: 0, expt_amt: 0, ngsup_amt: nil.intra_reg },
    { sply_ty: 'INTRAB2C', nil_amt: 0, expt_amt: 0, ngsup_amt: nil.intra_unreg },
    { sply_ty: 'INTRB2B', nil_amt: 0, expt_amt: 0, ngsup_amt: nil.inter_reg },
    { sply_ty: 'INTRB2C', nil_amt: 0, expt_amt: 0, ngsup_amt: nil.inter_unreg },
  ].filter((x) => x.ngsup_amt > 0);

  const docNos = sorted.map((d) => d.docNo).filter(Boolean);
  const json = {
    gstin: supplier.gstin,
    fp: supplier.fp,
    version: 'GST3.0.4',
    hash: 'hash',
    ...(b2bMap.size && { b2b: [...b2bMap.values()] }),
    ...(Object.keys(b2cl).length && { b2cl: Object.values(b2cl) }),
    ...(b2cs.size && { b2cs: [...b2cs.values()] }),
    ...(nilInv.length && { nil: { inv: nilInv } }),
    ...(hsn.size && { hsn: { data: [...hsn.values()].map((h, i) => ({ num: i + 1, ...h, val: r2(h.txval + h.iamt + h.camt + h.samt) })) } }),
    doc_issue: { doc_det: [{ doc_num: 1, docs: [{ num: 1, from: docNos[0] || '', to: docNos[docNos.length - 1] || '', totnum: docNos.length, cancel: 0, net_issue: docNos.length }] }] },
  };
  return { json, totals: { taxable, cgst, sgst, igst, total, nil: r2(nil.intra_reg + nil.intra_unreg + nil.inter_reg + nil.inter_unreg), b2bCount: [...b2bMap.values()].reduce((s, e) => s + e.inv.length, 0) } };
}
