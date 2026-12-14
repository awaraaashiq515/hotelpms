/**
 * Credit notes (CGST Act s.34, CGST Rule 53) — pure calculations, no database.
 *
 * A credit note reduces the value and tax of an invoice already issued (bill refunded,
 * cancelled after issue, or a post-bill discount). It carries the same rates as the
 * invoice, in proportion to the amount credited, and must be issued by 30 November after
 * the end of the financial year of the invoice (or the annual return date, if earlier).
 * An overpayment refunded to a guest is NOT a credit note — no supply value changed.
 */
import type { RateLine } from '@/lib/hotel/gstr1-export';

export const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

/** Last day a credit note may be issued against an invoice dated `invoiceDate` (IST). */
export function creditNoteDeadline(invoiceDate: Date | string): Date {
  const d = new Date(new Date(invoiceDate).getTime() + 330 * 60_000); // IST calendar
  const fyEndYear = d.getUTCMonth() >= 3 ? d.getUTCFullYear() + 1 : d.getUTCFullYear();
  // 30 November of the FY that starts on 1 April fyEndYear, end of day IST
  return new Date(`${fyEndYear}-11-30T23:59:59.999+05:30`);
}

/**
 * Per-rate lines of a credit note for `amount` (tax-inclusive) against an invoice whose
 * per-rate lines and total are given. Taxable value and tax are scaled by amount ÷ total;
 * the last line absorbs paise so the note adds up to the amount.
 */
export function creditNoteLines(invoiceLines: RateLine[], invoiceTotal: number, amount: number): RateLine[] {
  const total = Number(invoiceTotal) || 0;
  if (!(total > 0) || !(amount > 0)) return [];
  const f = Math.min(1, amount / total);
  const lines = invoiceLines
    .filter((l) => l.taxable !== 0 || l.tax !== 0)
    .map((l) => ({ ...l, taxable: r2(l.taxable * f), tax: r2(l.tax * f) }));
  const sum = r2(lines.reduce((s, l) => s + l.taxable + l.tax, 0));
  const diff = r2(r2(amount) - sum);
  // Rounding left over from the invoice's own round-off goes to the taxable value of the
  // largest line (never to tax), only when it is small.
  if (lines.length && Math.abs(diff) > 0 && Math.abs(diff) <= 1) {
    const big = lines.reduce((a, b) => (b.taxable > a.taxable ? b : a));
    big.taxable = r2(big.taxable + diff);
  }
  return lines;
}

export interface CreditNoteCheck { ok: boolean; error?: string; maxAmount: number }

/** Validates a requested credit against the invoice and the notes already issued on it. */
export function checkCreditNote(opts: {
  invoiceTotal: number; alreadyCredited: number; amount: number; invoiceDate: Date | string; now?: Date; invoiceStatus?: string | null;
}): CreditNoteCheck {
  const maxAmount = r2(Math.max(0, (Number(opts.invoiceTotal) || 0) - (Number(opts.alreadyCredited) || 0)));
  if (['VOID', 'CANCELLED', 'CANCELED', 'PROFORMA'].includes(String(opts.invoiceStatus || '').toUpperCase())) {
    return { ok: false, error: 'A credit note can only be issued against an issued tax invoice.', maxAmount };
  }
  if (!(opts.amount > 0)) return { ok: false, error: 'Enter an amount greater than zero.', maxAmount };
  if (r2(opts.amount) > maxAmount) {
    return { ok: false, error: `The credit cannot exceed the invoice balance not yet credited (₹${maxAmount.toFixed(2)}).`, maxAmount };
  }
  const deadline = creditNoteDeadline(opts.invoiceDate);
  if ((opts.now || new Date()) > deadline) {
    return { ok: false, error: `The time limit for a credit note on this invoice ended on ${deadline.toISOString().slice(0, 10)} (CGST Act s.34(2)).`, maxAmount };
  }
  return { ok: true, maxAmount };
}
