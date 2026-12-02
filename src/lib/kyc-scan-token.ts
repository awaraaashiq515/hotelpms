/**
 * Short-lived, single-guest token for the phone KYC scan page (/kyc-scan).
 * The phone is usually not signed in, so the staff screen creates this token and
 * puts it in the QR link. It only allows reading/uploading KYC for ONE guest.
 */
import { SignJWT, jwtVerify } from 'jose';
import { getJwtKey } from '@/lib/jwt-secret';

export type KycScanClaims = {
  purpose: 'kyc-scan';
  guestId: string;
  reservationId?: string | null;
  propertyId: string;
  organizationId: string;
};

const TTL = '30m';

export async function createKycScanToken(c: Omit<KycScanClaims, 'purpose'>): Promise<string> {
  return new SignJWT({ ...c, purpose: 'kyc-scan' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(TTL)
    .sign(getJwtKey());
}

export async function verifyKycScanToken(token?: string | null): Promise<KycScanClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getJwtKey(), { algorithms: ['HS256'] });
    if (payload.purpose !== 'kyc-scan' || !payload.guestId) return null;
    return payload as unknown as KycScanClaims;
  } catch {
    return null;
  }
}
