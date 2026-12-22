import { decodeJwt, jwtVerify, SignJWT } from 'jose';
import { getJwtKey } from './jwt-secret';

const PURPOSE = '2fa-pending';

/** Given out after the right password when a code is still needed. Lasts 5 minutes and is not a login. */
export function pendingTwoFactor(uid: string) {
  return new SignJWT({ purpose: PURPOSE, uid }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('5m').sign(getJwtKey());
}

export async function readPendingTwoFactor(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtKey(), { algorithms: ['HS256'] });
    return payload.purpose === PURPOSE && typeof payload.uid === 'string' ? payload.uid : null;
  } catch {
    return null;
  }
}

/** The user named in the proof, unverified: only for counting tries. */
export function pendingUserId(token: unknown): string {
  try { return String(decodeJwt(String(token)).uid || 'unknown'); } catch { return 'unknown'; }
}
