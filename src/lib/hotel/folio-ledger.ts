/**
 * Folio ledger — ONE place that decides what a guest owes.
 *
 * Before, three screens added up the folio in three different ways (N6), GST on room
 * rent depended on staff pressing a button (N9), restaurant bills got GST added twice,
 * and checkout could close a stay with money still due (N5).
 *
 * Rules used everywhere now:
 *  - A debit's gross value is max(debitAmount, netAmount). (Room-rent lines from the
 *    night audit store tax in netAmount; POS lines already include tax in debitAmount.)
 *  - taxAmount on a line = GST already inside that line.
 *  - Room and F&B lines that have no GST inside them get GST added automatically:
 *      room: by the per-night tariff slab (≤7,500: 5%, >7,500: 18%)
 *      F&B:  5%, or 18% at declared "specified premises"
 *    These are posted as sourceModule 'GST' lines with sourceRefId 'auto-gst:ROOM' / 'auto-gst:FOOD'.
 *    Staff no longer pick a GST rate by hand.
 *  - Credits with sourceModule 'DISCOUNT' are discounts (they reduce the taxable value);
 *    other credits are payments. Debits that are refunds add back to the balance.
 *  - Complimentary stays: no GST, nothing due.
 *
 * This file is pure (no database) so it can be unit tested.
 */
import { accommodationGstRate } from '@/lib/hotel/gst-service';

export type LineKind = 'ROOM' | 'FOOD' | 'GST' | 'REFUND' | 'OTHER';

export interface LedgerTxn {
  id?: string;
  txnType: string;
  sourceModule?: string | null;
  sourceRefId?: string | null;
  description?: string | null;
  debitAmount?: number | null;
  creditAmount?: number | null;
  taxAmount?: number | null;
  netAmount?: number | null;
  txnDate?: Date | string | null;
}

export interface LedgerContext {
  roomRatePerNight: number;
  specifiedPremises: boolean;
  complimentary: boolean;
  nights?: number;
  roomCount?: number;
  /** Booked per-night rate of each room on this folio (G-01: each unit is taxed on its own value). */
  roomRates?: number[];
  /** Date of supply (arrival); decides which rate table applies (G-02). */
  supplyDate?: Date | string | null;
}

export const AUTO_GST_ROOM = 'auto-gst:ROOM';
export const AUTO_GST_FOOD = 'auto-gst:FOOD';
export const DUE_TOLERANCE = 1; // rupees — rounding differences below this are not "due"

const ROOM_DESC = /room rent|room charge|room tariff|stay extension|additional night|room upgrade|upgrade surcharge|extra bed|extra adult|extra person|early check-?in|late check-?out/i;

export const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export function lineKind(t: LedgerTxn): LineKind {
  const sm = String(t.sourceModule || '').toUpperCase();
  const desc = String(t.description || '');
  if (sm === 'GST') return 'GST';
  if (sm === 'INVOICE_REFUND' || /^\s*refund\b/i.test(desc)) return 'REFUND';
  if (sm === 'POS' || sm === 'POS_ORDER' || sm === 'ROOM_SERVICE') return 'FOOD';
  if (sm === 'ROOM_RENT' || sm === 'NIGHT_AUDIT' || sm === 'ROOM' || ROOM_DESC.test(desc)) return 'ROOM';
  return 'OTHER';
}

export const isDebit = (t: LedgerTxn) => String(t.txnType).toUpperCase() === 'DEBIT';
export const isCredit = (t: LedgerTxn) => String(t.txnType).toUpperCase() === 'CREDIT';
export const isDiscount = (t: LedgerTxn) => isCredit(t) && String(t.sourceModule || '').toUpperCase() === 'DISCOUNT';

export function grossOf(t: LedgerTxn): number {
  return r2(Math.max(Number(t.debitAmount) || 0, Number(t.netAmount) || 0));
}

export function taxInside(t: LedgerTxn): number {
  return lineKind(t) === 'GST' ? grossOf(t) : r2(Number(t.taxAmount) || 0);
}

export function roomGstRate(ratePerNight: number, supplyDate?: Date | string | null): number {
  return accommodationGstRate(ratePerNight, supplyDate);
}

/** Auto-GST source ref for a room GST line at a rate (5% keeps the original id). */
export function autoGstRoomRef(rate: number): string {
  return rate === 5 ? AUTO_GST_ROOM : `${AUTO_GST_ROOM}:${rate}`;
}
export const isAutoGstRoomRef = (ref?: string | null) => ref === AUTO_GST_ROOM || String(ref || '').startsWith(`${AUTO_GST_ROOM}:`);

/**
 * Splits the billed room value (after discount) across the rooms on the folio, by each room's
 * booked rate, and taxes each room on its own value per unit per day (G-01).
 * Before, one rate was chosen from the average of all rooms before discount, so a ₹10,000 room
 * and a ₹5,000 room on one bill were both taxed at 5%, and an ₹8,000 room discounted to ₹7,000
 * was still taxed at 18%.
 */
export function roomGstGroups(roomBaseAfterDiscount: number, ctx: LedgerContext): { rate: number; base: number }[] {
  if (!(roomBaseAfterDiscount > 0)) return [];
  const nights = Math.max(1, ctx.nights ?? 1);
  let rates = (ctx.roomRates || []).map((r) => Number(r) || 0).filter((r) => r > 0);
  if (!rates.length) {
    const count = Math.max(1, ctx.roomCount ?? 1);
    rates = Array.from({ length: count }, () => 1);
  }
  const total = rates.reduce((a, b) => a + b, 0);
  const byRate = new Map<number, number>();
  let allocated = 0;
  rates.forEach((w, i) => {
    const share = i === rates.length - 1 ? r2(roomBaseAfterDiscount - allocated) : r2((roomBaseAfterDiscount * w) / total);
    allocated = r2(allocated + share);
    const rate = roomGstRate(share / nights, ctx.supplyDate);
    byRate.set(rate, r2((byRate.get(rate) || 0) + share));
  });
  return [...byRate.entries()].map(([rate, base]) => ({ rate, base })).sort((a, b) => a.rate - b.rate);
}

/** A POS line whose order the outlet billed with no GST (liquor, exempt items): never add GST to it (G-06). */
const isUntaxedPosOrderLine = (t: LedgerTxn) =>
  lineKind(t) === 'FOOD' && Boolean(t.sourceRefId) && !(Number(t.taxAmount) > 0);

export function foodGstRate(specifiedPremises: boolean): number {
  return specifiedPremises ? 18 : 5;
}

export interface AutoGstLine {
  sourceRefId: string;
  kind: 'ROOM' | 'FOOD';
  base: number;
  rate: number;
  tax: number;
  description: string;
}

/** GST that must be added for room / F&B lines that carry no GST of their own. */
export function requiredAutoGst(txns: LedgerTxn[], ctx: LedgerContext): AutoGstLine[] {
  if (ctx.complimentary) return [];
  const debits = txns.filter(isDebit);
  const discounts = txns.filter(isDiscount).reduce((s, t) => s + (Number(t.creditAmount) || 0), 0);
  // Taxable value before discount: everything except GST lines, refunds and the tax inside lines
  const preDiscountValue = debits
    .filter((t) => !['GST', 'REFUND'].includes(lineKind(t)))
    .reduce((s, t) => s + grossOf(t) - taxInside(t), 0);
  const factor = preDiscountValue > 0 ? Math.max(0, 1 - discounts / preDiscountValue) : 1;

  let roomBase = 0, foodBase = 0;
  for (const t of debits) {
    if (taxInside(t) > 0) continue;
    const k = lineKind(t);
    if (k === 'ROOM') roomBase += grossOf(t);
    if (k === 'FOOD' && !isUntaxedPosOrderLine(t)) foodBase += grossOf(t);
  }
  const out: AutoGstLine[] = [];
  for (const g of roomGstGroups(r2(roomBase * factor), ctx)) {
    if (!(g.rate > 0)) continue;
    out.push({ sourceRefId: autoGstRoomRef(g.rate), kind: 'ROOM', base: g.base, rate: g.rate, tax: r2((g.base * g.rate) / 100),
      description: `GST @ ${g.rate}% on room rent (CGST ${g.rate / 2}% + SGST ${g.rate / 2}%)` });
  }
  const fRate = foodGstRate(ctx.specifiedPremises);
  if (foodBase > 0) {
    const base = r2(foodBase * factor);
    out.push({ sourceRefId: AUTO_GST_FOOD, kind: 'FOOD', base, rate: fRate, tax: r2((base * fRate) / 100),
      description: `GST @ ${fRate}% on food & beverage (CGST ${fRate / 2}% + SGST ${fRate / 2}%)` });
  }
  return out.filter((l) => l.tax > 0);
}

export interface FolioSummary {
  charges: number;      // everything billed, incl. GST (before discount)
  discounts: number;
  payments: number;     // money received, minus refunds paid back
  tax: number;
  taxable: number;
  balance: number;      // what the guest still owes (never negative)
  overpaid: number;     // money to return to the guest
  autoGst: AutoGstLine[];
}

/**
 * Totals for a folio as it WILL be at checkout: existing GST lines are replaced by the
 * automatic ones. `withoutGstLines` = transactions minus all GST lines.
 */
export function summarizeFolio(txns: LedgerTxn[], ctx: LedgerContext): FolioSummary & { withoutGstLines: LedgerTxn[] } {
  const withoutGstLines = txns.filter((t) => !(isDebit(t) && lineKind(t) === 'GST'));
  const autoGst = requiredAutoGst(withoutGstLines, ctx);
  let charges = 0, refunds = 0, tax = 0;
  for (const t of withoutGstLines) {
    if (!isDebit(t)) continue;
    if (lineKind(t) === 'REFUND') { refunds += grossOf(t); continue; }
    charges += grossOf(t);
    tax += taxInside(t);
  }
  for (const g of autoGst) { charges += g.tax; tax += g.tax; }
  const discounts = txns.filter(isDiscount).reduce((s, t) => s + (Number(t.creditAmount) || 0), 0);
  const received = txns.filter((t) => isCredit(t) && !isDiscount(t)).reduce((s, t) => s + (Number(t.creditAmount) || 0), 0);
  const payments = received - refunds;
  if (ctx.complimentary) {
    return { charges: 0, discounts: 0, payments: r2(payments), tax: 0, taxable: 0, balance: 0, overpaid: r2(Math.max(0, payments)), autoGst: [], withoutGstLines };
  }
  const raw = charges - discounts - payments;
  return {
    charges: r2(charges), discounts: r2(discounts), payments: r2(payments), tax: r2(tax),
    taxable: r2(charges - tax - discounts),
    balance: r2(Math.max(0, raw)), overpaid: r2(Math.max(0, -raw)), autoGst, withoutGstLines,
  };
}

export interface InvoiceLine {
  description: string;
  qty: number;
  unitPrice: number;
  taxable: number;
  taxAmount: number;
  cgst: number;
  sgst: number;
  totalAmount: number;
  sacCode: string;
  hsnCode: string;
  status: string;
}

/**
 * Invoice lines for a folio whose GST lines are already the automatic ones.
 * The auto GST is spread over the room / F&B lines it belongs to, so each line shows
 * its own tax and the invoice total equals the folio total.
 */
export function buildInvoiceLines(txns: LedgerTxn[], ctx: LedgerContext, roomLabel = 'Room') {
  if (ctx.complimentary) {
    const line: InvoiceLine = { description: `Complimentary / hosted stay - ${roomLabel}`, qty: 1, unitPrice: 0, taxable: 0, taxAmount: 0, cgst: 0, sgst: 0, totalAmount: 0, sacCode: '996311', hsnCode: '996311', status: 'COMPLIMENTARY' };
    return { lines: [line], subtotal: 0, tax: 0, total: 0, roundOff: 0 };
  }
  const debits = txns.filter((t) => isDebit(t) && !['REFUND'].includes(lineKind(t)));
  const gstByKind: Record<string, number> = { ROOM: 0, FOOD: 0, OTHER: 0 };
  for (const t of debits) {
    if (lineKind(t) !== 'GST') continue;
    const k = t.sourceRefId === AUTO_GST_FOOD ? 'FOOD' : isAutoGstRoomRef(t.sourceRefId) ? 'ROOM' : 'OTHER';
    gstByKind[k] += grossOf(t);
  }
  const lines: InvoiceLine[] = [];
  const pools: Record<string, InvoiceLine[]> = { ROOM: [], FOOD: [] };
  for (const t of debits) {
    const k = lineKind(t);
    if (k === 'GST') continue;
    const gross = grossOf(t);
    const inside = taxInside(t);
    const sac = k === 'FOOD' ? '996331' : '996311';
    const line: InvoiceLine = {
      description: t.description || (k === 'FOOD' ? 'Food & beverage' : k === 'ROOM' ? `Room accommodation - ${roomLabel}` : 'Other charges'),
      qty: 1, unitPrice: r2(gross - inside), taxable: r2(gross - inside), taxAmount: inside,
      cgst: r2(inside / 2), sgst: r2(inside - r2(inside / 2)), totalAmount: gross, sacCode: sac, hsnCode: sac, status: 'NORMAL',
    };
    lines.push(line);
    if ((k === 'ROOM' || k === 'FOOD') && inside === 0) pools[k].push(line);
  }
  // G-01: rooms taxed at different rates on one bill get one invoice line per rate,
  // so each line's taxable value and GST show the rate actually applied.
  const roomGroups = debits.filter((t) => lineKind(t) === 'GST' && isAutoGstRoomRef(t.sourceRefId));
  if (roomGroups.length > 1 && pools.ROOM.length) {
    const preDiscount = r2(pools.ROOM.reduce((sum, l) => sum + l.taxable, 0));
    const groups = requiredAutoGst(txns.filter((t) => !(isDebit(t) && lineKind(t) === 'GST')), ctx).filter((g) => g.kind === 'ROOM');
    const postTotal = groups.reduce((sum, g) => sum + g.base, 0) || 1;
    for (const l of pools.ROOM) lines.splice(lines.indexOf(l), 1);
    let left = preDiscount;
    groups.forEach((g, i) => {
      const taxable = i === groups.length - 1 ? r2(left) : r2((preDiscount * g.base) / postTotal);
      left = r2(left - taxable);
      const tax = r2(roomGroups.filter((t) => t.sourceRefId === autoGstRoomRef(g.rate)).reduce((sum, t) => sum + grossOf(t), 0));
      lines.push({ description: `Room accommodation - ${roomLabel} (GST ${g.rate}%)`, qty: 1, unitPrice: taxable, taxable,
        taxAmount: tax, cgst: r2(tax / 2), sgst: r2(tax - r2(tax / 2)), totalAmount: r2(taxable + tax),
        sacCode: '996311', hsnCode: '996311', status: 'NORMAL' });
    });
    gstByKind.ROOM = 0;
    pools.ROOM = [];
  }

  // Spread auto GST over its lines (proportional; the last line takes the rounding)
  for (const k of ['ROOM', 'FOOD'] as const) {
    let remaining = r2(gstByKind[k]);
    const pool = pools[k];
    if (!remaining) continue;
    if (!pool.length) { gstByKind.OTHER += remaining; continue; }
    const base = pool.reduce((s, l) => s + l.taxable, 0) || 1;
    pool.forEach((l, i) => {
      const share = i === pool.length - 1 ? remaining : r2((gstByKind[k] * l.taxable) / base);
      remaining = r2(remaining - share);
      l.taxAmount = share; l.cgst = r2(share / 2); l.sgst = r2(share - r2(share / 2)); l.totalAmount = r2(l.taxable + share);
    });
  }
  if (gstByKind.OTHER > 0) {
    const g = r2(gstByKind.OTHER);
    lines.push({ description: 'GST', qty: 1, unitPrice: 0, taxable: 0, taxAmount: g, cgst: r2(g / 2), sgst: r2(g - r2(g / 2)), totalAmount: g, sacCode: '996311', hsnCode: '996311', status: 'NORMAL' });
  }
  const discounts = r2(txns.filter(isDiscount).reduce((s, t) => s + (Number(t.creditAmount) || 0), 0));
  if (discounts > 0) {
    lines.push({ description: 'Discount', qty: 1, unitPrice: -discounts, taxable: -discounts, taxAmount: 0, cgst: 0, sgst: 0, totalAmount: -discounts, sacCode: '996311', hsnCode: '996311', status: 'DISCOUNT' });
  }
  const tax = r2(lines.reduce((s, l) => s + l.taxAmount, 0));
  const rawTotal = r2(lines.reduce((s, l) => s + l.totalAmount, 0));
  const total = Math.round(rawTotal);
  // subtotal = taxable value. The rupee rounding (Section 170) is shown apart, never hidden in the taxable value.
  return { lines, subtotal: r2(rawTotal - tax), tax, total, roundOff: r2(total - rawTotal) };
}

/** Calendar nights between arrival and departure (ignores time-of-day so 07 Dec 08:00 -> 09 Dec 18:00 is 2 nights, not 3). */
export function calendarNights(arrivalDate?: Date | string | null, departureDate?: Date | string | null): number {
  if (!arrivalDate || !departureDate) return 1;
  const a = new Date(arrivalDate);
  const d = new Date(departureDate);
  if (isNaN(a.getTime()) || isNaN(d.getTime())) return 1;
  const aDay = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const dDay = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.max(1, Math.round((dDay - aDay) / 86_400_000));
}

/** Per-night tariff used for the GST slab. */
export function perNightRate(res: { rooms?: { ratePerNight?: number | null }[]; roomType?: { baseRate?: number | null } | null; totalAmount?: number | null; arrivalDate?: Date | string | null; departureDate?: Date | string | null } | null | undefined): number {
  const r = Number(res?.rooms?.[0]?.ratePerNight) || 0;
  if (r > 0) return r;
  const total = Number(res?.totalAmount) || 0;
  if (total > 0 && res?.arrivalDate && res?.departureDate) {
    const n = calendarNights(res.arrivalDate, res.departureDate);
    return r2(total / n);
  }
  return Number(res?.roomType?.baseRate) || 0;
}

/**
 * A stay is free only when the bill is waived, or it is an owner's guest billed as complimentary.
 * NOTE: Reservation.ownerBillingType defaults to "COMPLIMENTARY" for EVERY booking in the schema,
 * so it must only be read for owner guests. Reading it alone made ordinary walk-ins free.
 */
export function isComplimentaryStay(res: { waiveBill?: boolean | null; isOwnerGuest?: boolean | null; ownerBillingType?: string | null } | null | undefined): boolean {
  if (!res) return false;
  if (res.waiveBill) return true;
  return Boolean(res.isOwnerGuest) && (res.ownerBillingType ?? 'COMPLIMENTARY') === 'COMPLIMENTARY';
}
