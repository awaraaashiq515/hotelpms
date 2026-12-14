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

import { apiError } from '@/lib/api-utils';

describe('apiError hides database internals', () => {
  it('replaces Prisma raw-query messages with a generic one', async () => {
    const res = apiError(new Error('Invalid `prisma.$executeRawUnsafe()` invocation: Raw query failed. Code: `42601`. Message: `ERROR: syntax error at or near ","`'));
    const body = await res.json();
    expect(body.message).not.toMatch(/prisma|42601|syntax/i);
    expect(res.status).toBe(500);
  });
  it('keeps ordinary validation messages', async () => {
    const res = apiError(new Error('Item name and price are required'), 400);
    expect((await res.json()).message).toBe('Item name and price are required');
  });
});

import { withoutPropertySecrets } from '@/lib/property-secrets';
describe('withoutPropertySecrets', () => {
  it('drops credential columns and keeps the rest', () => {
    const out: any = withoutPropertySecrets({ name: 'H', taxDetails: 'x', gmailAppPassword: 'p', metaAccessToken: 't', twilioAuthToken: 'a', posTerminalPin: '1', managerDiscountPin: '2' });
    expect(out).toEqual({ name: 'H', taxDetails: 'x' });
  });
  it('passes null through', () => { expect(withoutPropertySecrets(null)).toBeNull(); });
});

import { scrubPropertySecrets } from '@/lib/property-secrets';
describe('scrubPropertySecrets', () => {
  it('removes credential columns at any depth and keeps dates', () => {
    const d = new Date('2026-12-14T00:00:00Z');
    const out: any = scrubPropertySecrets({
      user: { name: 'hk', property: { name: 'H', gmailAppPassword: 'x', metaAccessToken: 'y' } },
      reservations: [{ id: 1, at: d, property: { name: 'H', twilioAuthToken: 'z', whatsAppApiKey: 'k' } }],
    });
    expect(out.user.property).toEqual({ name: 'H' });
    expect(out.reservations[0].property).toEqual({ name: 'H' });
    expect(out.reservations[0].at).toBe(d);
    expect(JSON.stringify(out)).not.toMatch(/gmailAppPassword|metaAccessToken|twilioAuthToken|whatsAppApiKey/);
  });
});
