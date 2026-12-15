/**
 * Input tax credit (ITC) on purchase bills — pure rules, no database (G-15).
 *
 * Law applied (have a CA confirm the classification of each purchase):
 *  - CGST Act s.16 (conditions), s.17(1)–(2) (business use, common credit), s.17(5) (blocked).
 *  - Notification 11/2017-CT(R) as amended by 15/2025 (22 Sep 2025): hotel rooms up to
 *    ₹7,500 per unit per day and restaurant service outside specified premises are 5%
 *    WITHOUT ITC — credit on inputs used for them must not be taken.
 *  - 06/2026-CT(R) (1 Nov 2026): for those 5% supplies, ITC on input services in the SAME
 *    LINE of business (e.g. rooms bought from another hotel) is allowed, capped at tax at
 *    2.5% CGST + 2.5% SGST (5% IGST) of the taxable value.
 *  - Before 22 Sep 2025 rooms up to ₹7,500 were 12% WITH ITC.
 *  - CGST Rules 42 / 43: common credit is reversed in the ratio of exempt (incl. non-taxable,
 *    e.g. liquor) and no-ITC turnover to total turnover; common capital goods over 60 months.
 */

export const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export type PurchaseCategory = 'GOODS' | 'SERVICES' | 'CAPITAL_GOODS';
/** What the purchase is used for. */
export type PurchaseUsage =
  | 'ROOMS_5'        // rooms up to ₹7,500 (5% without ITC)
  | 'ROOMS_18'       // rooms above ₹7,500 (18% with ITC)
  | 'RESTAURANT_5'   // restaurant, not specified premises (5% without ITC)
  | 'RESTAURANT_18'  // restaurant at specified premises (18% with ITC)
  | 'OTHER_TAXABLE'  // other taxable supplies with ITC (spa at 18%, banquet hall rent…)
  | 'COMMON'         // used for both — reversed by Rule 42 / 43
  | 'NON_BUSINESS';  // personal / non-business — s.17(1)

export const BLOCKED_REASONS: Record<string, string> = {
  MOTOR_VEHICLE: 'Motor vehicles / their repair & insurance — s.17(5)(a), (ab)',
  FOOD_BEVERAGE: 'Food, beverages, outdoor catering, beauty, health services for staff — s.17(5)(b)(i)',
  CLUB_FITNESS: 'Club membership, health & fitness centre — s.17(5)(b)(ii)',
  TRAVEL_BENEFIT: 'Travel benefits to employees (leave / home travel) — s.17(5)(b)(iii)',
  WORKS_CONTRACT: 'Works contract / construction of immovable property (except plant & machinery) — s.17(5)(c), (d)',
  COMPOSITION: 'Bought from a composition dealer — no tax charged',
  PERSONAL: 'Goods or services for personal consumption — s.17(5)(g)',
  LOST_GIFT: 'Goods lost, stolen, destroyed, written off, or given as gifts / free samples — s.17(5)(h)',
  OTHER: 'Other blocked credit',
};

export const RATE_CHANGE_DATE = new Date('2025-09-21T18:30:00.000Z');   // 22 Sep 2025 00:00 IST
export const SAME_LINE_FROM = new Date('2026-10-31T18:30:00.000Z');      // 1 Nov 2026 00:00 IST

export interface PurchaseBill {
  billDate: Date | string;
  supplierGstin?: string | null;
  taxable: number; cgst: number; sgst: number; igst: number; cess?: number;
  category: PurchaseCategory;
  usage: PurchaseUsage;
  sameLine?: boolean;          // input service in the same line of business (06/2026)
  blockedReason?: string | null;
}

export type ItcStatus = 'ELIGIBLE' | 'BLOCKED' | 'NO_ITC_SUPPLY' | 'CAPPED_SAME_LINE' | 'COMMON' | 'NON_BUSINESS' | 'NO_GSTIN';

export interface ItcResult {
  status: ItcStatus;
  cgst: number; sgst: number; igst: number; cess: number;  // credit that may be taken now
  ineligible: number;                                      // tax on the bill that is not credit
  note: string;
}

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function computeItc(b: PurchaseBill): ItcResult {
  const tax = r2((b.cgst || 0) + (b.sgst || 0) + (b.igst || 0) + (b.cess || 0));
  const none = (status: ItcStatus, note: string): ItcResult => ({ status, cgst: 0, sgst: 0, igst: 0, cess: 0, ineligible: tax, note });
  const full = (status: ItcStatus, note: string): ItcResult => ({ status, cgst: r2(b.cgst), sgst: r2(b.sgst), igst: r2(b.igst), cess: r2(b.cess || 0), ineligible: 0, note });

  if (!GSTIN.test(String(b.supplierGstin || '').trim().toUpperCase())) return none('NO_GSTIN', 'No valid supplier GSTIN — no credit (s.16(2)(a): a tax invoice from a registered supplier is needed).');
  if (b.blockedReason) return none('BLOCKED', BLOCKED_REASONS[b.blockedReason] || 'Blocked credit — s.17(5)');
  if (b.usage === 'NON_BUSINESS') return none('NON_BUSINESS', 'Not used for business — s.17(1).');

  const date = new Date(b.billDate);
  if (b.usage === 'ROOMS_5' || b.usage === 'RESTAURANT_5') {
    if (b.usage === 'ROOMS_5' && date < RATE_CHANGE_DATE) return full('ELIGIBLE', 'Before 22 Sep 2025 rooms up to ₹7,500 were 12% with ITC.');
    if (b.sameLine && date >= SAME_LINE_FROM) {
      const capHalf = r2(b.taxable * 0.025), capIgst = r2(b.taxable * 0.05);
      const cgst = Math.min(r2(b.cgst), capHalf), sgst = Math.min(r2(b.sgst), capHalf), igst = Math.min(r2(b.igst), capIgst);
      return { status: 'CAPPED_SAME_LINE', cgst, sgst, igst, cess: 0, ineligible: r2(tax - cgst - sgst - igst),
        note: 'Same line of business (06/2026, from 1 Nov 2026): credit up to 2.5% CGST + 2.5% SGST (5% IGST).' };
    }
    return none('NO_ITC_SUPPLY', 'Used for a 5% supply without ITC (15/2025) — credit must not be taken.');
  }
  if (b.usage === 'COMMON') return full('COMMON', b.category === 'CAPITAL_GOODS'
    ? 'Common capital goods — credited over 60 months with reversal (Rule 43).'
    : 'Common input — taken now, part reversed each month (Rule 42).');
  return full('ELIGIBLE', 'Used for supplies with ITC.');
}

export interface TurnoverSplit {
  withItc: number;     // taxable value of supplies that allow ITC (18% rooms, specified-premises food…)
  noItc: number;       // taxable value of 5%-without-ITC supplies
  exempt: number;      // exempt + non-GST (liquor) + nil
}

/** Share of common credit that must be reversed: (no-ITC + exempt) ÷ total turnover. */
export function reversalRatio(t: TurnoverSplit): number {
  const total = (t.withItc || 0) + (t.noItc || 0) + (t.exempt || 0);
  if (!(total > 0)) return 0;
  return Math.min(1, Math.max(0, ((t.noItc || 0) + (t.exempt || 0)) / total));
}

/** Months (1-based) between a capital-goods bill and the period, for Rule 43's 60-month life. */
export function monthsSince(billDate: Date | string, periodStart: Date): number {
  const b = new Date(new Date(billDate).getTime() + 330 * 60_000), p = new Date(periodStart.getTime() + 330 * 60_000);
  return (p.getUTCFullYear() - b.getUTCFullYear()) * 12 + (p.getUTCMonth() - b.getUTCMonth()) + 1;
}

export interface RegisterLine extends PurchaseBill { id?: string; billNo?: string; supplierName?: string }

/**
 * ITC for a tax period. Bills dated in the period give their credit; common inputs are
 * reversed by the ratio (Rule 42); common capital goods give 1/60 a month for 60 months
 * (dated in or before the period), less the ratio share (Rule 43).
 */
export function itcForPeriod(bills: RegisterLine[], period: { start: Date; end: Date }, turnover: TurnoverSplit) {
  const ratio = reversalRatio(turnover);
  const lines: (RegisterLine & { itc: ItcResult; reversal: number; creditThisPeriod: number })[] = [];
  let available = 0, reversal42 = 0, reversal43 = 0, ineligible = 0, capitalCredit = 0;
  for (const b of bills) {
    const d = new Date(b.billDate);
    const inPeriod = d >= period.start && d <= period.end;
    const itc = computeItc(b);
    const credit = r2(itc.cgst + itc.sgst + itc.igst + itc.cess);
    if (b.category === 'CAPITAL_GOODS' && itc.status === 'COMMON') {
      const m = monthsSince(b.billDate, period.start);
      if (m < 1 || m > 60) continue;
      const monthly = r2(credit / 60);
      const rev = r2(monthly * ratio);
      capitalCredit = r2(capitalCredit + monthly); reversal43 = r2(reversal43 + rev);
      lines.push({ ...b, itc, reversal: rev, creditThisPeriod: r2(monthly - rev) });
      continue;
    }
    if (!inPeriod) continue;
    ineligible = r2(ineligible + itc.ineligible);
    if (itc.status === 'COMMON') {
      const rev = r2(credit * ratio);
      available = r2(available + credit); reversal42 = r2(reversal42 + rev);
      lines.push({ ...b, itc, reversal: rev, creditThisPeriod: r2(credit - rev) });
    } else {
      available = r2(available + credit);
      lines.push({ ...b, itc, reversal: 0, creditThisPeriod: credit });
    }
  }
  available = r2(available + capitalCredit);
  return { ratio: Math.round(ratio * 10000) / 10000, available, reversal42, reversal43, ineligible, net: r2(available - reversal42 - reversal43), lines };
}

// ── GSTR-2B matching ─────────────────────────────────────────────────────────

export interface TwoBInvoice { ctin: string; supplierName?: string; inum: string; dt?: string; val: number; txval: number; igst: number; cgst: number; sgst: number; cess: number; itcAvailable?: boolean }

/** Reads B2B invoices from a GSTR-2B JSON as downloaded from the GST portal. */
export function parseGstr2b(json: any): TwoBInvoice[] {
  const root = json?.data?.docdata || json?.docdata || json?.data || json;
  const b2b = root?.b2b || [];
  const out: TwoBInvoice[] = [];
  for (const s of b2b) {
    for (const inv of s.inv || []) {
      const items = inv.items || inv.itms || [];
      const sum = (k: string) => r2(items.reduce((a: number, it: any) => a + (Number(it[k] ?? it.itm_det?.[k]) || 0), 0));
      out.push({
        ctin: String(s.ctin || '').toUpperCase(), supplierName: s.trdnm, inum: String(inv.inum || ''), dt: inv.dt,
        val: Number(inv.val) || 0, txval: sum('txval'), igst: sum('igst') || sum('iamt'), cgst: sum('cgst') || sum('camt'), sgst: sum('sgst') || sum('samt'), cess: sum('cess') || sum('csamt'),
        itcAvailable: String(inv.itcavl || 'Y').toUpperCase() !== 'N',
      });
    }
  }
  return out;
}

/** Supplier GSTIN + bill number, ignoring spaces, punctuation and zero-padding of the number parts ("LC/0045" = "LC-45"). */
const key = (gstin: string, no: string) =>
  `${String(gstin).trim().toUpperCase()}|${String(no).trim().toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean).map((p) => p.replace(/^([A-Z]*)0+(?=\d)/, '$1')).join('')}`;

export type MatchStatus = 'MATCHED' | 'AMOUNT_MISMATCH' | 'IN_BOOKS_ONLY' | 'IN_2B_ONLY';

/** Matches bills in the books to 2B by supplier GSTIN + bill number (ignoring spaces, slashes, leading zeros). */
export function matchGstr2b(bills: (RegisterLine & { id?: string; billNo?: string })[], twoB: TwoBInvoice[], tolerance = 1) {
  const map = new Map(twoB.map((t) => [key(t.ctin, t.inum), t]));
  const used = new Set<string>();
  const rows: { status: MatchStatus; bill?: any; twoB?: TwoBInvoice; taxDiff: number }[] = [];
  for (const b of bills) {
    const k = key(String(b.supplierGstin || ''), String(b.billNo || ''));
    const t = map.get(k);
    const bookTax = r2(b.cgst + b.sgst + b.igst + (b.cess || 0));
    if (!t) { rows.push({ status: 'IN_BOOKS_ONLY', bill: b, taxDiff: bookTax }); continue; }
    used.add(k);
    const diff = r2(bookTax - (t.cgst + t.sgst + t.igst + t.cess));
    rows.push({ status: Math.abs(diff) <= tolerance && Math.abs(b.taxable - t.txval) <= tolerance ? 'MATCHED' : 'AMOUNT_MISMATCH', bill: b, twoB: t, taxDiff: diff });
  }
  for (const t of twoB) if (!used.has(key(t.ctin, t.inum))) rows.push({ status: 'IN_2B_ONLY', twoB: t, taxDiff: -r2(t.cgst + t.sgst + t.igst + t.cess) });
  return rows;
}


/**
 * GSTR-3B working figures in the layout used since Notification 14/2022 and
 * Circular 170/02/2022: Table 4(A)(5) shows the gross credit on the month's bills
 * (as GSTR-2B carries it), and every permanent reversal (Rules 42/43 and blocked
 * credit under s.17(5), personal use, exclusive non-ITC use) goes in 4(B)(1).
 * 4(D) is no longer used for s.17(5). Net 4(C) = 4(A) - 4(B).
 */
export function gstr3bTable4(
  reg: ReturnType<typeof itcForPeriod>,
  turnover: { taxableWithTax: any; nilExempt: number; nonGst: number },
  period: { start: Date; end: Date },
) {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const inPeriod = (d: Date | string) => { const t = new Date(d); return t >= period.start && t <= period.end; };
  const gross = { cgst: 0, sgst: 0, igst: 0 };
  for (const l of reg.lines) {
    const capitalCommon = l.category === 'CAPITAL_GOODS' && l.itc.status === 'COMMON';
    for (const h of ['cgst', 'sgst', 'igst'] as const) {
      if (capitalCommon) gross[h] += l.itc[h] / 60;
      else if (inPeriod(l.billDate)) gross[h] += Number((l as any)[h] || 0);
    }
  }
  const reversal = r2(reg.reversal42 + reg.reversal43 + reg.ineligible);
  return {
    '3.1(a) Outward taxable supplies': turnover.taxableWithTax,
    '3.1(c) Nil rated / exempt': turnover.nilExempt,
    '3.1(e) Non-GST supplies': turnover.nonGst,
    '4(A)(5) All other ITC': { cgst: r2(gross.cgst), sgst: r2(gross.sgst), igst: r2(gross.igst) },
    '4(B)(1) Reversal — Rules 38, 42, 43 & s.17(5)': reversal,
    '  of which Rules 42 & 43': r2(reg.reversal42 + reg.reversal43),
    '  of which blocked / ineligible (s.17(5), personal, exclusive non-ITC use)': reg.ineligible,
    '4(B)(2) Others': 0,
    '4(C) Net ITC available': r2(gross.cgst + gross.sgst + gross.igst - reversal),
  };
}
