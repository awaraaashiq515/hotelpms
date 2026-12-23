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

import { businessDate } from '@/lib/time';
import { isRegisteredGstin } from '@/lib/hotel/gstr1-export';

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
  source?: 'HOTEL_INVOICE' | 'RESTAURANT_POS';
  subtotal?: number | null;
  taxAmount?: number | null;
  totalAmount?: number | null;
  guest?: { firstName?: string | null; lastName?: string | null; companyName?: string | null; gstNumber?: string | null } | null;
  folio?: { reservation?: { gstNumber?: string | null; companyName?: string | null } | null } | null;
  items?: GstInvoiceItemInput[] | null;
  defaultSacCode?: string | null;
  categoryLabel?: string | null;
  placeOfSupply?: string | null;
}

export interface GstInvoiceRow {
  invoiceNo: string;
  date: string;
  supplyType: 'B2B' | 'B2CS' | 'B2CL';
  category: string;
  hsnSac: string;
  recipient: string;
  recipientGstin: string;
  placeOfSupply: string;
  reverseCharge: 'N';
  taxable: number;
  rateLabel: string;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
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
  cessTotal: number;
  outputGst: number;
  invoiceTotal: number;
  b2bTaxable: number;
  b2bTax: number;
  b2bCount: number;
  b2cTaxable: number;
  b2cTax: number;
  b2cCount: number;
  restaurantTaxable: number;
  restaurantTax: number;
  restaurantCount: number;
  byRate: GstRateBucket[];
  bySac: GstSacBucket[];
}

export interface GstSummaryOptions {
  placeOfSupply?: string | null;
}

const lineTaxOf = (i: GstInvoiceItemInput): number =>
  money((Number(i.cgst) || 0) + (Number(i.sgst) || 0) + (Number(i.igst) || 0));

const STANDARD_GST_SLABS = [0, 5, 12, 18, 28, 40];

/** Indian GST state code lookup (first 2 digits of GSTIN). */
const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan',
  '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh',
  '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura',
  '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand',
  '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra', '29': 'Karnataka',
  '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu',
  '34': 'Puducherry', '35': 'Andaman & Nicobar Islands', '36': 'Telangana',
  '37': 'Andhra Pradesh', '38': 'Ladakh',
};

/**
 * Effective GST rate snapped to standard Indian GST slabs when within rounding
 * tolerance (±0.9%) so small rupee rounding never produces bogus labels like "5.2% + 5.7%".
 */
const rateOf = (tax: number, taxable: number): number => {
  if (taxable <= 0 || tax <= 0) return 0;
  const raw = (tax / taxable) * 100;
  for (const slab of STANDARD_GST_SLABS) {
    if (slab > 0 && Math.abs(raw - slab) <= 0.9) return slab;
  }
  return Math.round(raw * 10) / 10;
};

export function summarizeGstInvoices(
  invoices: GstInvoiceInput[],
  options: GstSummaryOptions = {}
): GstSummary {
  const rows: GstInvoiceRow[] = [];
  const byRate = new Map<number, { taxable: number; tax: number }>();
  const bySac = new Map<string, { taxable: number; tax: number }>();
  let taxableTotal = 0, cgstTotal = 0, sgstTotal = 0, igstTotal = 0, invoiceTotal = 0;
  let b2bTaxable = 0, b2bTax = 0, b2bCount = 0;
  let b2cTaxable = 0, b2cTax = 0, b2cCount = 0;
  let restaurantTaxable = 0, restaurantTax = 0, restaurantCount = 0;
  const defaultPos = String(options.placeOfSupply || '').trim() || 'Same State (Intra-State)';

  for (const inv of invoices) {
    const items = inv.items || [];
    const hasItems = items.length > 0;
    const isRestaurantSource = inv.source === 'RESTAURANT_POS';
    const fallbackSac = String(inv.defaultSacCode || (isRestaurantSource ? '996331' : '996311')).trim();

    const taxable = hasItems
      ? money(items.reduce((s, i) => s + (Number(i.taxable) || 0), 0))
      : money(Number(inv.subtotal) || 0);

    let cgst = money(items.reduce((s, i) => s + (Number(i.cgst) || 0), 0));
    let sgst = money(items.reduce((s, i) => s + (Number(i.sgst) || 0), 0));
    const igst = money(items.reduce((s, i) => s + (Number(i.igst) || 0), 0));
    const storedTax = money(Number(inv.taxAmount) || 0);

    // Legacy invoice or POS order: a total tax with no split stored on the lines. Split once,
    // half up, and derive the second half by subtraction so cgst + sgst === tax, always.
    if (cgst === 0 && sgst === 0 && igst === 0 && storedTax > 0) {
      cgst = money(storedTax / 2);
      sgst = money(storedTax - cgst);
    }
    const tax = money(cgst + sgst + igst);

    const rates = new Set<number>();
    const sacCodes = new Set<string>();
    let bucketedTaxable = 0, bucketedTax = 0;
    let hasRoomSac = false;
    let hasFoodSac = isRestaurantSource;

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
      const sac = String(i.sacCode || i.hsnCode || fallbackSac).trim();
      if (sac) {
        sacCodes.add(sac);
        if (sac.startsWith('99631')) hasRoomSac = true;
        if (sac.startsWith('99633') || sac.startsWith('99632')) hasFoodSac = true;
        const b = bySac.get(sac) || { taxable: 0, tax: 0 };
        b.taxable = money(b.taxable + t); b.tax = money(b.tax + lt); bySac.set(sac, b);
      }
    }

    if (sacCodes.size === 0 && fallbackSac) {
      sacCodes.add(fallbackSac);
      if (fallbackSac.startsWith('99631')) hasRoomSac = true;
      if (fallbackSac.startsWith('99633') || fallbackSac.startsWith('99632')) hasFoodSac = true;
      if (taxable > 0) {
        const b = bySac.get(fallbackSac) || { taxable: 0, tax: 0 };
        b.taxable = money(b.taxable + taxable); b.tax = money(b.tax + tax); bySac.set(fallbackSac, b);
      }
    }

    if (bucketedTax === 0 && taxable > 0 && tax > 0) {
      const r = rateOf(tax, taxable);
      rates.add(r);
      const b = byRate.get(r) || { taxable: 0, tax: 0 };
      b.taxable = money(b.taxable + taxable); b.tax = money(b.tax + tax); byRate.set(r, b);
    } else {
      const remainder = money(taxable - bucketedTaxable);
      if (remainder !== 0) {
        const b = byRate.get(0) || { taxable: 0, tax: 0 };
        b.taxable = money(b.taxable + remainder); byRate.set(0, b);
      }
    }

    const recipientGstin = String(
      inv.folio?.reservation?.gstNumber || inv.guest?.gstNumber || ''
    ).trim().toUpperCase();
    // Same test as the GSTR-1 file, so an unusable GSTIN is B2C in both
    const isB2B = isRegisteredGstin(recipientGstin);
    const total = money(Number(inv.totalAmount) || 0);
    const supplyType: 'B2B' | 'B2CS' | 'B2CL' = isB2B
      ? 'B2B'
      : igst > 0 && total > 100000 // rule 59(4): ₹1 lakh from 1 Aug 2024 (was ₹2.5 lakh)
        ? 'B2CL'
        : 'B2CS';

    const stateCode = recipientGstin.slice(0, 2);
    const hasValidGstinFormat = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(recipientGstin);
    const placeOfSupply = String(inv.placeOfSupply || '').trim()
      || (hasValidGstinFormat && GST_STATE_CODES[stateCode] ? `${stateCode}-${GST_STATE_CODES[stateCode]}` : defaultPos);

    const category = inv.categoryLabel
      || (hasRoomSac && hasFoodSac
        ? 'Mixed (Room + F&B)'
        : hasFoodSac
          ? 'Restaurant / F&B'
          : 'Room Accommodation');

    const recipient = [inv.guest?.firstName, inv.guest?.lastName].filter(Boolean).join(' ').trim()
      || inv.folio?.reservation?.companyName
      || inv.guest?.companyName
      || 'Walk-in guest';

    taxableTotal = money(taxableTotal + taxable);
    cgstTotal = money(cgstTotal + cgst);
    sgstTotal = money(sgstTotal + sgst);
    igstTotal = money(igstTotal + igst);
    invoiceTotal = money(invoiceTotal + total);

    if (isB2B) {
      b2bTaxable = money(b2bTaxable + taxable);
      b2bTax = money(b2bTax + tax);
      b2bCount++;
    } else {
      b2cTaxable = money(b2cTaxable + taxable);
      b2cTax = money(b2cTax + tax);
      b2cCount++;
    }

    if (hasFoodSac) {
      restaurantTaxable = money(restaurantTaxable + taxable);
      restaurantTax = money(restaurantTax + tax);
      restaurantCount++;
    }

    rows.push({
      invoiceNo: inv.invoiceNo,
      date: businessDate(undefined, new Date(inv.invoiceDate)), // India date, as printed on the bill
      supplyType,
      category,
      hsnSac: [...sacCodes].sort().join(', ') || '—',
      recipient,
      recipientGstin: isB2B ? recipientGstin : 'URP (Consumer)',
      placeOfSupply,
      reverseCharge: 'N',
      taxable,
      rateLabel: rates.size === 0 ? '—' : [...rates].sort((a, b) => a - b).map((r) => `${r}%`).join(' + '),
      cgst, sgst, igst, cess: 0, tax, total,
    });
  }

  return {
    rows,
    taxableTotal, cgstTotal, sgstTotal, igstTotal, cessTotal: 0,
    outputGst: money(cgstTotal + sgstTotal + igstTotal),
    invoiceTotal,
    b2bTaxable, b2bTax, b2bCount,
    b2cTaxable, b2cTax, b2cCount,
    restaurantTaxable, restaurantTax, restaurantCount,
    byRate: [...byRate.entries()].sort((a, b) => a[0] - b[0]).map(([rate, b]) => ({ rate, taxable: b.taxable, tax: b.tax })),
    bySac: [...bySac.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([sac, b]) => ({ sac, taxable: b.taxable, tax: b.tax })),
  };
}
