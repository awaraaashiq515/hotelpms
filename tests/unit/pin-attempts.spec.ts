import { describe, it, expect } from 'vitest';
import { checkPinLockout, recordPinFailure, clearPinFailures } from '@/lib/pin-attempts';

describe('manager PIN lockout', () => {
  it('locks a property after 5 wrong PINs and unlocks after 15 minutes', () => {
    const p = 'prop-lock-test';
    const t0 = 1_000_000;
    for (let i = 0; i < 4; i++) recordPinFailure(p, t0 + i);
    expect(checkPinLockout(p, t0 + 10)).toBeNull();
    recordPinFailure(p, t0 + 5);
    expect(checkPinLockout(p, t0 + 10)).toMatch(/Too many wrong manager PINs/);
    expect(checkPinLockout(p, t0 + 15 * 60 * 1000 + 10)).toBeNull();
  });

  it('keeps properties separate and clears on success', () => {
    for (let i = 0; i < 5; i++) recordPinFailure('prop-a', 2_000_000 + i);
    expect(checkPinLockout('prop-b', 2_000_010)).toBeNull();
    clearPinFailures('prop-a');
    expect(checkPinLockout('prop-a', 2_000_010)).toBeNull();
  });
});
