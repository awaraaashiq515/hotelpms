/**
 * Small auth guard for internal dashboard API routes.
 *
 *   const g = await guardSession({ propertyId: body.propertyId });
 *   if (g.denied) return g.denied;
 *   // g.session is the signed-in user, g.propertyId the property they may use
 *
 * - No valid session (cookie or Bearer)          → 401
 * - A propertyId the user may not access          → 403  (see lib/property-access)
 * - `roles` given and the user's role not in it   → 403
 */
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { resolveAuthorizedPropertyId, PropertyAccessError } from '@/lib/property-access';

type GuardResult =
  | { denied: NextResponse; session: null; propertyId: null }
  | { denied: null; session: any; propertyId: string | null };

const deny = (status: number, message: string): GuardResult => ({
  denied: NextResponse.json({ success: false, message, error: message }, { status }),
  session: null,
  propertyId: null,
});

export async function guardSession(
  opts: { propertyId?: string | null; propertyCode?: string | null; roles?: string[] } = {},
): Promise<GuardResult> {
  let session: any = null;
  try {
    session = await getSession();
  } catch {
    session = null;
  }
  if (!session) return deny(401, 'Unauthorized');

  if (opts.roles && opts.roles.length && !opts.roles.includes(session.role)) {
    return deny(403, 'Forbidden');
  }

  try {
    const propertyId = await resolveAuthorizedPropertyId(session, {
      propertyId: opts.propertyId ?? null,
      propertyCode: opts.propertyCode ?? null,
    });
    return { denied: null, session, propertyId };
  } catch (e) {
    if (e instanceof PropertyAccessError) return deny(e.status, e.message);
    throw e;
  }
}
