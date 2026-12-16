import crypto from 'crypto';
import Razorpay from 'razorpay';
import { prisma } from '@/lib/prisma';

export const RAZORPAY_SETTING_KEYS = [
  'RAZORPAY_ENABLED',
  'RAZORPAY_KEY_ID',
  'RAZORPAY_KEY_SECRET',
] as const;

export interface RazorpayConfig {
  enabled: boolean;
  keyId: string;
  keySecret: string;
}

/**
 * Loads Razorpay configuration dynamically from Super Admin SystemSettings,
 * falling back to environment variables. Never expose keySecret to the client.
 */
export async function getRazorpayConfig(): Promise<RazorpayConfig> {
  const rows = await prisma.systemSetting.findMany({
    where: { key: { in: [...RAZORPAY_SETTING_KEYS] } },
  });
  const map = rows.reduce((acc, r) => {
    acc[r.key] = r.value;
    return acc;
  }, {} as Record<string, string>);

  const keyId =
    (map.RAZORPAY_KEY_ID || '').trim() ||
    process.env.RAZORPAY_KEY_ID ||
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
    '';

  const keySecret =
    (map.RAZORPAY_KEY_SECRET || '').trim() ||
    process.env.RAZORPAY_KEY_SECRET ||
    '';

  const enabled =
    map.RAZORPAY_ENABLED !== undefined
      ? map.RAZORPAY_ENABLED === 'true'
      : Boolean(keyId && keySecret);

  return { enabled, keyId, keySecret };
}

export function createRazorpayClient(keyId: string, keySecret: string) {
  return new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });
}

export function verifyRazorpaySignature(
  orderId: string,
  paymentId: string,
  signature: string,
  keySecret: string
): boolean {
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(signature, 'utf8');

  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
