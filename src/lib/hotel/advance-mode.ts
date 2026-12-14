/**
 * Works out how a booking advance was paid, so the folio credit lines say
 * "(CASH)" or "(UPI)" and the invoices page can split cash from online.
 *
 * The booking form records the mode only in the reservation's addOnNotes, e.g.
 *   "Advance Paid: ₹1,000 via CASH"
 *   "Advance Paid: ₹1,000 (Split: ₹400 Cash + ₹600 Online via UPI / QR)"
 */
export type AdvancePart = { amount: number; mode: string };

const num = (s: string) => Number(s.replace(/[,\s]/g, '')) || 0;

export function splitAdvanceByMode(
  total: number,
  notes?: string | null,
  explicitMode?: string | null,
): AdvancePart[] {
  if (!(total > 0)) return [];
  const mode = (explicitMode || '').trim().toUpperCase();
  if (mode && mode !== 'SPLIT') return [{ amount: total, mode }];

  const text = notes || '';
  const split = text.match(/Split:\s*₹\s*([\d,.]+)\s*Cash\s*\+\s*₹\s*([\d,.]+)\s*Online(?:\s*via\s*([A-Za-z /]+))?/i);
  if (split) {
    const cash = Math.min(total, num(split[1]));
    const online = Math.max(0, total - cash);
    const onlineMode = (split[3] || 'ONLINE').split('/')[0].trim().toUpperCase().replace(/\s+/g, '_') || 'ONLINE';
    return [
      ...(cash > 0 ? [{ amount: cash, mode: 'CASH' }] : []),
      ...(online > 0 ? [{ amount: online, mode: onlineMode }] : []),
    ];
  }

  const via = text.match(/Advance Paid:\s*₹\s*[\d,.]+\s*via\s*([A-Za-z_]+)/i);
  if (via) return [{ amount: total, mode: via[1].toUpperCase() }];

  return [{ amount: total, mode: 'UNSPECIFIED' }];
}

/** True when a folio credit line's text names a cash payment. */
export function isCashCredit(description?: string | null): boolean {
  return /\bCASH\b/i.test(description || '');
}
