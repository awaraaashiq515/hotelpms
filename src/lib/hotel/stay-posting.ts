/**
 * A folio line that charges the booked nights up front ("planned stay").
 * The night audit must not charge those nights again.
 *
 * Check-in marks it with sourceRefId "stay:<reservationId>". Older or seeded
 * folios only have a description such as "Room Rent (101) — planned stay"
 * or "Room Rent Charges - 1 Night", so any debit whose description starts
 * with "Room Rent" counts too. Night-audit lines start with "Night Audit".
 */
export function isPlannedStayRentLine(t: { txnType?: string | null; sourceRefId?: string | null; description?: string | null }): boolean {
  if (t.txnType !== 'DEBIT') return false;
  if ((t.sourceRefId || '').startsWith('stay:')) return true;
  return /^room rent\b/i.test((t.description || '').trim());
}
