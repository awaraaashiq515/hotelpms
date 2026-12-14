import { describe, it, expect } from 'vitest';
import { splitAdvanceByMode, isCashCredit } from '@/lib/hotel/advance-mode';

describe('splitAdvanceByMode', () => {
  it('reads a single mode from the booking note', () => {
    expect(splitAdvanceByMode(1000, 'Requests: none | Advance Paid: ₹1,000 via CASH')).toEqual([{ amount: 1000, mode: 'CASH' }]);
  });
  it('reads a split advance', () => {
    expect(splitAdvanceByMode(1000, 'Advance Paid: ₹1,000 (Split: ₹400 Cash + ₹600 Online via UPI / QR)')).toEqual([
      { amount: 400, mode: 'CASH' },
      { amount: 600, mode: 'UPI' },
    ]);
  });
  it('prefers an explicit mode', () => {
    expect(splitAdvanceByMode(500, 'Advance Paid: ₹500 via CASH', 'card')).toEqual([{ amount: 500, mode: 'CARD' }]);
  });
  it('marks an unknown mode instead of guessing online', () => {
    expect(splitAdvanceByMode(500, null)).toEqual([{ amount: 500, mode: 'UNSPECIFIED' }]);
  });
  it('returns nothing for no advance', () => {
    expect(splitAdvanceByMode(0, 'Advance Paid: ₹0 via CASH')).toEqual([]);
  });
  it('detects cash credit lines', () => {
    expect(isCashCredit('Advance Deposit Payment (CASH)')).toBe(true);
    expect(isCashCredit('Advance Deposit Payment (UPI)')).toBe(false);
    expect(isCashCredit('Cashback adjustment')).toBe(false);
  });
});
