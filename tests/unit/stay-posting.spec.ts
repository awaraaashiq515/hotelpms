import { describe, it as test, expect } from 'vitest';
import { isPlannedStayRentLine } from '@/lib/hotel/stay-posting';

describe('isPlannedStayRentLine (night audit must not charge booked nights twice)', () => {
  test('check-in stay posting is recognised by its marker', () => {
    expect(isPlannedStayRentLine({ txnType: 'DEBIT', sourceRefId: 'stay:res1', description: 'anything' })).toBe(true);
  });
  test('seeded / older rent lines are recognised by description', () => {
    expect(isPlannedStayRentLine({ txnType: 'DEBIT', description: 'Room Rent Charges - 1 Night' })).toBe(true);
    expect(isPlannedStayRentLine({ txnType: 'DEBIT', description: 'Room Rent (101) — planned stay' })).toBe(true);
  });
  test('night audit lines, payments and other charges are not', () => {
    expect(isPlannedStayRentLine({ txnType: 'DEBIT', description: 'Night Audit Room Charge (2026-12-13, 5% GST) - Room 101' })).toBe(false);
    expect(isPlannedStayRentLine({ txnType: 'CREDIT', description: 'Room Rent refund' })).toBe(false);
    expect(isPlannedStayRentLine({ txnType: 'DEBIT', description: 'Extra: Extra Bed / Mattress' })).toBe(false);
    expect(isPlannedStayRentLine({ txnType: 'DEBIT', description: 'Roomrentals' })).toBe(false);
  });
});
