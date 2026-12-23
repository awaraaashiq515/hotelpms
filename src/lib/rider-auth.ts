/**
 * Who is the delivery rider making this request?
 *
 * The rider app used to send a driver id and the server believed it, so anyone could act as
 * any user by id. The id now comes only from a signed cookie that is set at sign-in, and the
 * account is read again on every request, so a deactivated rider is stopped at once.
 */
import { SignJWT, jwtVerify } from 'jose';
import type { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getJwtKey } from '@/lib/jwt-secret';

const COOKIE = 'rider_session';
const DAYS = 7;

export interface Rider {
  id: string;
  fullName: string;
  propertyId: string | null;
  organizationId: string | null;
}

export async function setRiderCookie(response: NextResponse, request: Request, riderId: string) {
  const token = await new SignJWT({ type: 'RIDER', riderId })
    .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(`${DAYS}d`).sign(getJwtKey());
  const host = new URL(request.url).hostname;
  const local = host === 'localhost' || host === '127.0.0.1' || /^(192\.168|10|172)\./.test(host);
  response.cookies.set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', path: '/', maxAge: DAYS * 86400,
    secure: process.env.NODE_ENV === 'production' && !local,
  });
}

export function clearRiderCookie(response: NextResponse) {
  response.cookies.set(COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
}

export async function getRider(request: Request): Promise<Rider | null> {
  const token = (request.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (!token) return null;
  let riderId: unknown;
  try {
    const { payload } = await jwtVerify(token, getJwtKey(), { algorithms: ['HS256'] });
    if (payload.type !== 'RIDER') return null;
    riderId = payload.riderId;
  } catch {
    return null;
  }
  if (typeof riderId !== 'string' || !riderId) return null;
  const user = await prisma.user.findFirst({
    where: { id: riderId, isActive: true, role: { name: 'DELIVERY_RIDER' } },
    select: { id: true, fullName: true, propertyId: true, organizationId: true, property: { select: { organizationId: true } } },
  });
  if (!user) return null;
  // A rider who signed up for a branch belongs to that branch's organization
  return { id: user.id, fullName: user.fullName, propertyId: user.propertyId, organizationId: user.property?.organizationId || user.organizationId };
}

/** Rider fields the app needs. Never the whole user record: it holds the password hash. */
export function riderProfile(u: any) {
  return {
    id: u.id, name: u.fullName, phone: u.phone, email: u.email,
    vehicleNumber: u.vehicleNumber, vehicleType: u.vehicleType || 'BIKE', isActive: u.isActive,
    propertyId: u.propertyId, dutyStatus: u.wtStatus || 'offline', deliveryRadius: u.deliveryRadius || 5.0,
  };
}
