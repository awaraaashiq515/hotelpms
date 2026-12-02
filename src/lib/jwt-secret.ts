/**
 * Single place for the JWT signing key.
 * In production a missing JWT_SECRET is a hard error: the old fallback string was
 * public in the source code, so anyone could sign a valid session with it.
 */
const DEV_FALLBACK = 'super-secret-default-key-change-it-in-prod';

export function getJwtSecret(): string {
  const s = process.env.JWT_SECRET;
  if (s && s !== DEV_FALLBACK) {
    if (s.length < 32) console.warn('[security] JWT_SECRET is shorter than 32 characters – please use a longer random value.');
    return s;
  }
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_WEAK_JWT_SECRET !== '1') {
    throw new Error('JWT_SECRET is not set (or uses the public default). Set a long random JWT_SECRET in the hosting environment.');
  }
  return DEV_FALLBACK;
}

let cached: Uint8Array | null = null;
export function getJwtKey(): Uint8Array {
  if (!cached) cached = new TextEncoder().encode(getJwtSecret());
  return cached;
}
