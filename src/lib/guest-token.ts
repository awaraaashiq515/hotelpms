/**
 * Verified identity of a guest using the guest portal or the in-room portal.
 *
 * The id must come from the signed token. An id in the query string or body, or a
 * token that was only decoded and not verified, is not proof of who is asking.
 */
import { jwtVerify } from 'jose';
import { getJwtKey } from '@/lib/jwt-secret';

export interface GuestIdentity {
  guestId: string;
  propertyId: string | null;
  roomId: string | null;
  roomNumber: string | null;
  reservationId: string | null;
}

export async function getGuestIdentity(request: Request): Promise<GuestIdentity | null> {
  const header = request.headers.get('authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  try {
    const { payload } = await jwtVerify(header.slice(7), getJwtKey(), { algorithms: ['HS256'] });
    if (payload.type !== 'GUEST_PORTAL' && payload.type !== 'ROOM_PORTAL') return null;
    if (typeof payload.guestId !== 'string' || !payload.guestId) return null;
    const text = (v: unknown) => (typeof v === 'string' && v ? v : null);
    return {
      guestId: payload.guestId,
      propertyId: text(payload.propertyId),
      roomId: text(payload.roomId),
      roomNumber: text(payload.roomNumber),
      reservationId: text(payload.reservationId),
    };
  } catch {
    return null;
  }
}
