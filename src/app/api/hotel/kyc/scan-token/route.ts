import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { canAccessProperty } from '@/lib/property-access';
import { createKycScanToken } from '@/lib/kyc-scan-token';

/**
 * POST { guestId, reservationId? } → { token }
 * Signed-in staff create a 30-minute token for the phone KYC scan link of ONE guest.
 */
export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const guestId: string = body.guestId || '';
  const reservationId: string | null = body.reservationId || null;
  if (!guestId && !reservationId) {
    return NextResponse.json({ success: false, message: 'guestId or reservationId is required' }, { status: 400 });
  }

  const reservation = reservationId
    ? await prisma.reservation.findFirst({ where: { deletedAt: null, id: reservationId }, select: { id: true, guestId: true, propertyId: true } })
    : await prisma.reservation.findFirst({ where: { deletedAt: null, guestId }, orderBy: { createdAt: 'desc' }, select: { id: true, guestId: true, propertyId: true } });

  if (!reservation || (guestId && reservation.guestId !== guestId)) {
    return NextResponse.json({ success: false, message: 'Booking not found' }, { status: 404 });
  }
  if (!(await canAccessProperty(session, reservation.propertyId, prisma))) {
    return NextResponse.json({ success: false, message: 'Not allowed' }, { status: 403 });
  }

  const property = await prisma.property.findUnique({ where: { id: reservation.propertyId }, select: { organizationId: true } });
  const token = await createKycScanToken({
    guestId: reservation.guestId,
    reservationId: reservation.id,
    propertyId: reservation.propertyId,
    organizationId: property?.organizationId || '',
  });
  return NextResponse.json({ success: true, token, expiresInMinutes: 30 });
}
