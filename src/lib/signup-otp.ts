import { createHmac, timingSafeEqual } from 'crypto';
import { getJwtKey } from '@/lib/jwt-secret';

/** SEC-12: the OTP never goes into the readable signup token — only a keyed hash of it. */
export function otpHash(phone: string, otp: string): string {
  return createHmac('sha256', Buffer.from(getJwtKey())).update(`signup-otp|${phone}|${otp}`).digest('hex');
}

export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
