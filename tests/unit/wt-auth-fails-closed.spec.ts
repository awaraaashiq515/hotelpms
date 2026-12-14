/**
 * Walkie-talkie sign-in must fail closed.
 *
 * The defect these tests pin: verifyFirebaseToken treated a missing
 * FIREBASE_SERVICE_ACCOUNT_KEY as permission to accept any token. No deploy
 * configuration in this repository sets that key, so on a production host
 * where it is absent the chain was:
 *
 *   POST /api/walkie-talkie/auth  { "firebaseToken": "+91XXXXXXXXXX" }
 *     -> mock branch returns { phone: "+91XXXXXXXXXX" }, attacker's choice
 *     -> route finds the user with that phone
 *     -> signs a 30-day walkie-talkie session and returns the user record
 *
 * No password, no OTP, no captcha. That token then authorises every route
 * using getWTUserFromRequest: housekeeping, staff chat, orders, room service,
 * daily menus, staff location and profile photo.
 *
 * These tests run the real module under different environments, so a
 * regression here fails the build rather than waiting to be noticed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The module under test imports the Prisma client at module scope. These cases
// never reach the database, so stub it out and the suite runs without a
// generated client.
vi.mock('../../src/lib/prisma', () => ({
  prisma: { user: { findUnique: vi.fn() } },
}));

const ORIGINAL_ENV = { ...process.env };

/**
 * The module reads NODE_ENV and the mock flag once, at import time, so each
 * case needs a fresh module registry.
 */
async function loadWithEnv(env: Record<string, string | undefined>) {
  vi.resetModules();
  process.env = { ...ORIGINAL_ENV, ...env };
  return import('../../src/lib/walkie-talkie-auth');
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('verifyFirebaseToken in production', () => {
  it('refuses an arbitrary token when no service account is configured', async () => {
    const { verifyFirebaseToken } = await loadWithEnv({
      NODE_ENV: 'production',
      FIREBASE_SERVICE_ACCOUNT_KEY: undefined,
      FIREBASE_MOCK_MODE: undefined,
    });

    expect(await verifyFirebaseToken('+919876543210')).toBeNull();
    expect(await verifyFirebaseToken('anything-at-all')).toBeNull();
    expect(await verifyFirebaseToken('')).toBeNull();
  });

  it('cannot be put into mock mode by setting the flag', async () => {
    // Someone setting FIREBASE_MOCK_MODE on a production host, by accident or
    // otherwise, must not reopen the hole.
    const { verifyFirebaseToken } = await loadWithEnv({
      NODE_ENV: 'production',
      FIREBASE_MOCK_MODE: 'true',
      FIREBASE_SERVICE_ACCOUNT_KEY: undefined,
    });

    expect(await verifyFirebaseToken('+919876543210')).toBeNull();
  });

  it('never invents a default user', async () => {
    const { verifyFirebaseToken } = await loadWithEnv({
      NODE_ENV: 'production',
      FIREBASE_SERVICE_ACCOUNT_KEY: undefined,
    });

    const result = await verifyFirebaseToken('no-plus-prefix');
    // The old code answered { phone: '+919999999999' } here.
    expect(result).toBeNull();
  });
});

describe('verifyFirebaseToken in development', () => {
  it('accepts a phone-shaped token only when mock mode is asked for', async () => {
    const { verifyFirebaseToken } = await loadWithEnv({
      NODE_ENV: 'development',
      FIREBASE_MOCK_MODE: 'true',
      FIREBASE_SERVICE_ACCOUNT_KEY: undefined,
    });

    expect(await verifyFirebaseToken('+919876543210')).toEqual({
      phone: '+919876543210',
      name: 'WT Staff Member',
    });
  });

  it('still refuses a token that is not phone-shaped', async () => {
    const { verifyFirebaseToken } = await loadWithEnv({
      NODE_ENV: 'development',
      FIREBASE_MOCK_MODE: 'true',
      FIREBASE_SERVICE_ACCOUNT_KEY: undefined,
    });

    expect(await verifyFirebaseToken('not-a-phone')).toBeNull();
  });

  it('does not enter mock mode unless the flag is set', async () => {
    const { verifyFirebaseToken } = await loadWithEnv({
      NODE_ENV: 'development',
      FIREBASE_MOCK_MODE: undefined,
      FIREBASE_SERVICE_ACCOUNT_KEY: undefined,
    });

    expect(await verifyFirebaseToken('+919876543210')).toBeNull();
  });
});
