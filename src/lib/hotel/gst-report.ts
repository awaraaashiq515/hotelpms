/**
 * GST filing summary — built from issued invoices, never re-derived.
 *
 * The filing report used to take `Reservation.totalAmount`, treat it as GST-inclusive at a
 * flat 12% (`Math.round(amt / 1.12)`), halve the result for CGST and SGST, and print an
 * invoice number generated from the loop index. The consequences were:
 *
 *  - 12% has not been a lawful accommodation rate since 18 July 2022. The current structure
 *    (22 September 2025) is 5% up to ₹7,500 per night and 18% above it.
 *  - The report's tax did not match the tax actually charged on the folio, so GSTR-1 would
 *    declare output tax the hotel never collected.
 *  - `Math.round(gst / 2)` for both halves meant CGST + SGST did not add up to the stated
 *    total (938 + 938 against a printed 1,875).
 *  - The generated invoice numbers ran opposite to the real ones, so reconciling by position
 *    attributed every invoice to the wrong recipient.
 *
 * Everything below reads stored values. Taxable value, CGST, SGST and IGST come off the
 * invoice lines; the rate is read back from them rather than assumed; and the only arithmetic
 * is addition, rounding to paise, and one half-split for legacy invoices that stored a total
 * tax without the split — done so the two halves always sum to the total exactly.
 */

/** Rounds to paise. */
export const money = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

export interface GstInvoiceItemInput {
  taxable?: number | null;
  taxAmount?: number | null;
  cgst?: number | null;
  sgst?: number | null;
  igst?: number | null;
  sacCode?: string | null;
  hsnCode?: string | null;
}

export interface GstInvoiceInput {
  invoiceNo: string;
  invoiceDate: Date | string;
  subtotal?: number | null;
  taxAmount?: number | null;
  totalAmount?: number | null;
  guest?: { firstName?: string | null; lastName?: string | null; companyName?: string | null; gstNumber?: string | null } | null;
  folio?: { reservation?: { gstNumber?: string | null; companyName?: string | null } | null } | null;
  items?: GstInvoiceItemInput[] | null;
}

export interface GstInvoiceRow {
  invoiceNo: string;
  date: string;
  recipient: string;
  recipientGstin: string;
  taxable: number;
  rateLabel: string;
  cgst: number;
  sgst: number;
  igst: number;
  tax: number;
  total: number;
}

export interface GstRateBucket { rate: number; taxable: number; tax: number }
export interface GstSacBucket { sac: string; taxable: number; tax: number }

export interface GstSummary {
  rows: GstInvoiceRow[];
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  outputGst: number;
  invoiceTotal: number;
  byRate: GstRateBucket[];
  bySac: GstSacBucket[];
}

const lineTaxOf = (i: GstInvoiceItemInput): number =>
  money((Number(i.cgst) || 0) + (Number(i.sgst) || 0) + (Number(i.igst) || 0));

/** Rate to one decimal, e.g. 5, 12, 18, 2.5. */
const rateOf = (tax: number, taxable: number): number => Math.round((tax / taxable) * 1000) / 10;

export function summarizeGstInvoices(invoices: GstInvoiceInput[]): GstSummary {
  const rows: GstInvoiceRow[] = [];
  const byRate = new Map<number, { taxable: number; tax: number }>();
  const bySac = new Map<string, { taxable: number; tax: number }>();
  let taxableTotal = 0, cgstTotal = 0, sgstTotal = 0, igstTotal = 0, invoiceTotal = 0;

  for (const inv of invoices) {
    const items = inv.items || [];
    const hasItems = items.length > 0;

    const taxable = hasItems
      ? money(items.reduce((s, i) => s + (Number(i.taxable) || 0), 0))
      : money(Number(inv.subtotal) || 0);

    let cgst = money(items.reduce((s, i) => s + (Number(i.cgst) || 0), 0));
    let sgst = money(items.reduce((s, i) => s + (Number(i.sgst) || 0), 0));
    const igst = money(items.reduce((s, i) => s + (Number(i.igst) || 0), 0));
    const storedTax = money(Number(inv.taxAmount) || 0);

    // Legacy invoice: a total tax with no split stored on the lines. Split once, half up,
    // and derive the second half by subtraction so cgst + sgst === tax, always.
    if (cgst === 0 && sgst === 0 && igst === 0 && storedTax > 0) {
      cgst = money(storedTax / 2);
      sgst = money(storedTax - cgst);
    }
    const tax = money(cgst + sgst + igst);

    const rates = new Set<number>();
    let bucketedTaxable = 0, bucketedTax = 0;
    for (const i of items) {
      const t = money(Number(i.taxable) || 0);
      const lt = lineTaxOf(i);
      if (t > 0 && lt > 0) {
        const r = rateOf(lt, t);
        rates.add(r);
        const b = byRate.get(r) || { taxable: 0, tax: 0 };
        b.taxable = money(b.taxable + t); b.tax = money(b.tax + lt); byRate.set(r, b);
        bucketedTaxable = money(bucketedTaxable + t);
        bucketedTax = money(bucketedTax + lt);
      }
      const sac = String(i.sacCode || i.hsnCode || '').trim();
      if (sac) {
        const b = bySac.get(sac) || { taxable: 0, tax: 0 };
        b.taxable = money(b.taxable + t); b.tax = money(b.tax + lt); bySac.set(sac, b);
      }
    }

    if (bucketedTax === 0 && taxable > 0 && tax > 0) {
      // No per-line split (legacy, or split derived above): bucket the whole invoice.
      const r = rateOf(tax, taxable);
      rates.add(r);
      const b = byRate.get(r) || { taxable: 0, tax: 0 };
      b.taxable = money(b.taxable + taxable); b.tax = money(b.tax + tax); byRate.set(r, b);
    } else {
      const remainder = money(taxable - bucketedTaxable);
      if (remainder !== 0) {
        // Exempt / zero-rated remainder. Recorded so the buckets still foot to turnover.
        const b = byRate.get(0) || { taxable: 0, tax: 0 };
        b.taxable = money(b.taxable + remainder); byRate.set(0, b);
      }
    }

    const recipientGstin = String(
      inv.folio?.reservation?.gstNumber || inv.guest?.gstNumber || ''
    ).trim().toUpperCase();
    const recipient = [inv.guest?.firstName, inv.guest?.lastName].filter(Boolean).join(' ').trim()
      || inv.folio?.reservation?.companyName
      || inv.guest?.companyName
      || 'Walk-in guest';
    const total = money(Number(inv.totalAmount) || 0);

    taxableTotal = money(taxableTotal + taxable);
    cgstTotal = money(cgstTotal + cgst);
    sgstTotal = money(sgstTotal + sgst);
    igstTotal = money(igstTotal + igst);
    invoiceTotal = money(invoiceTotal + total);

    rows.push({
      invoiceNo: inv.invoiceNo,
      date: new Date(inv.invoiceDate).toISOString().split('T')[0],
      recipient,
      recipientGstin: recipientGstin || 'URP (Consumer)',
      taxable,
      rateLabel: rates.size === 0 ? '—' : [...rates].sort((a, b) => a - b).map((r) => `${r}%`).join(' + '),
      cgst, sgst, igst, tax, total,
    });
  }

  return {
    rows,
    taxableTotal, cgstTotal, sgstTotal, igstTotal,
    outputGst: money(cgstTotal + sgstTotal + igstTotal),
    invoiceTotal,
    byRate: [...byRate.entries()].sort((a, b) => a[0] - b[0]).map(([rate, b]) => ({ rate, taxable: b.taxable, tax: b.tax })),
    bySac: [...bySac.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([sac, b]) => ({ sac, taxable: b.taxable, tax: b.tax })),
  };
}
