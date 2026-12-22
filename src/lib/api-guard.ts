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

/**
 * Guard for a dashboard handler that receives its property in the query string or body.
 * Pass the parsed body when the handler reads `propertyId` / `propertyCode` from it.
 *
 *   const guard = await guardRequest(request, { body });
 *   if (guard.denied) return guard.denied;
 */
export async function guardRequest(
  request: Request,
  opts: { body?: any; roles?: string[] } = {},
): Promise<GuardResult> {
  const { searchParams } = new URL(request.url);
  const pick = (key: 'propertyId' | 'propertyCode') => {
    const fromBody = opts.body && !Array.isArray(opts.body) ? opts.body[key] : null;
    return [searchParams.get(key), fromBody].filter((v) => typeof v === 'string' && v.trim()) as string[];
  };
  const ids = pick('propertyId');
  const codes = pick('propertyCode');

  // Every property named in the request must be allowed, not only the first one:
  // handlers differ in whether they prefer the query string or the body.
  const checks = [...ids.map((propertyId) => ({ propertyId })), ...codes.map((propertyCode) => ({ propertyCode }))];
  if (checks.length === 0) return guardSession({ roles: opts.roles });
  let first: GuardResult | null = null;
  for (const check of checks) {
    let result = await guardSession({ ...check, roles: opts.roles });
    // Some screens send the property code in the propertyId field.
    if (result.denied?.status === 404 && 'propertyId' in check) {
      result = await guardSession({ propertyCode: check.propertyId, roles: opts.roles });
    }
    if (result.denied) return result;
    first = first ?? result;
  }
  return first!;
}

/**
 * Guard for a handler that reads or changes one record by id. The record's own
 * property decides access. A record of another hotel answers 404, so ids cannot be probed.
 */
export async function guardRecord(
  record: { propertyId?: string | null } | null | undefined,
  opts: { roles?: string[]; notFound?: string } = {},
): Promise<GuardResult> {
  const signedIn = await guardSession({ roles: opts.roles });
  if (signedIn.denied) return signedIn;
  const notFound = opts.notFound ?? 'Record not found';
  if (!record?.propertyId) return deny(404, notFound);
  const scoped = await guardSession({ propertyId: record.propertyId });
  return scoped.denied ? deny(404, notFound) : scoped;
}

/** Roles that may change money already taken, staff accounts and approval limits. */
export const MANAGER_ROLES = ['SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'ADMIN', 'OWNER', 'HOTEL_MANAGER', 'MANAGER'];
