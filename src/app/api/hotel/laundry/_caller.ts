/**
 * Shared property resolution for the laundry API routes.
 *
 * - Writes: the caller must be signed-in staff (session cookie) or a staff app
 *   token, and may only touch their own property. A session user may name
 *   another property only if property-access allows it (same organization).
 * - Reads of the price menu are also allowed for a guest's room-portal token,
 *   and for an explicit ?propertyId / ?propertyCode (prices are shown to guests).
 */
import { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getWTUserFromRequest } from '@/lib/walkie-talkie-auth';
import { getJwtKey } from '@/lib/jwt-secret';
import { resolveAuthorizedPropertyId, PropertyAccessError } from '@/lib/property-access';

export type LaundryCaller = {
  propertyId: string;
  name: string;
};

const clean = (v: unknown) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s && s !== 'all' && s !== 'null' && s !== 'undefined' ? s : null;
};

/** Staff caller (session or staff app token) scoped to a property they may use. */
export async function resolveStaffCaller(
  req: NextRequest,
  requested: { propertyId?: unknown; propertyCode?: unknown } = {},
): Promise<LaundryCaller | { error: string; status: number }> {
  const session: any = await getSession().catch(() => null);
  if (session) {
    try {
      const propertyId = await resolveAuthorizedPropertyId(session, {
        propertyId: clean(requested.propertyId),
        propertyCode: clean(requested.propertyCode),
      });
      if (!propertyId) return { error: 'No property selected', status: 400 };
      return { propertyId, name: session.fullName || session.email || 'Staff' };
    } catch (e) {
      if (e instanceof PropertyAccessError) return { error: e.message, status: e.status };
      throw e;
    }
  }
  const staff: any = await getWTUserFromRequest(req).catch(() => null);
  if (staff?.propertyId) return { propertyId: staff.propertyId, name: staff.fullName || 'Staff' };
  return { error: 'Unauthorized', status: 401 };
}

async function roomPortalPropertyId(req: NextRequest): Promise<string | null> {
  const auth = req.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getJwtKey(), { algorithms: ['HS256'] });
    if ((payload as any).type !== 'ROOM_PORTAL') return null;
    return ((payload as any).propertyId as string) || null;
  } catch {
    return null;
  }
}

/** Property whose price menu should be shown, or null when none can be worked out. */
export async function resolveMenuReadProperty(req: NextRequest): Promise<string | null> {
  const { searchParams } = new URL(req.url);
  const qId = clean(searchParams.get('propertyId'));
  const qCode = clean(searchParams.get('propertyCode'));
  if (qId) return qId;
  if (qCode) {
    const p = await prisma.property.findFirst({
      where: { OR: [{ code: qCode }, { code: qCode.toUpperCase() }, { code: qCode.toLowerCase() }] },
      select: { id: true },
    });
    return p?.id || null;
  }
  const staff = await resolveStaffCaller(req);
  if ('propertyId' in staff) return staff.propertyId;
  return roomPortalPropertyId(req);
}
