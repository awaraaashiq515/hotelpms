import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { encrypt, decrypt, getSession } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { guardSession } from '@/lib/api-guard';
import { secureJson } from '@/lib/secure-json';

export const BIKE_COOKIE = 'bike_vendor_session';

/** SEC-15: vendor login now sets a signed, httpOnly cookie; the APIs check it. */
export async function withBikeCookie(vendorId: string, body: any, init?: ResponseInit) {
  const res = secureJson(body, init);
  const token = await encrypt({ kind: 'bike-vendor', vendorId });
  res.cookies.set(BIKE_COOKIE, token, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 8 * 60 * 60, secure: process.env.NODE_ENV === 'production' });
  return res;
}

export async function signedBikeVendorId(): Promise<string | null> {
  const raw = (await cookies()).get(BIKE_COOKIE)?.value;
  if (!raw) return null;
  try {
    const p: any = await decrypt(raw);
    return p && p.kind === 'bike-vendor' && p.vendorId ? String(p.vendorId) : null;
  } catch {
    return null;
  }
}

/** Allowed: that vendor (signed cookie), or hotel staff of the hotel the vendor belongs to. */
export async function denyBikeVendor(_req: NextRequest, vendorId: string | null | undefined): Promise<NextResponse | null> {
  if (!vendorId) return NextResponse.json({ success: false, message: 'Vendor ID is required' }, { status: 400 });
  const own = await signedBikeVendorId();
  if (own && own === vendorId) return null;
  const vendor = await prisma.bikeRentalVendor.findUnique({ where: { id: vendorId }, select: { propertyId: true } });
  if (!vendor) return NextResponse.json({ success: false, message: 'Vendor not found' }, { status: 404 });
  if (!vendor.propertyId) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  const g = await guardSession({ propertyId: vendor.propertyId });
  return g.denied ?? null;
}

/** Any signed-in vendor or staff member (for uploads). */
export async function denyAnonymousBike(): Promise<NextResponse | null> {
  if (await signedBikeVendorId()) return null;
  const s = await getSession().catch(() => null);
  return s ? null : NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
}
