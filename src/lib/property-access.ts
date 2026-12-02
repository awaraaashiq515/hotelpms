/**
 * Property access guard (multi-tenant safety).
 *
 * Rule: a request may only read or change data of a property that the signed-in
 * user is allowed to see. A property id/code that arrives in the URL or body is a
 * *request*, never proof of access.
 *
 *  - SUPER_ADMIN                         → any property
 *  - Org-level admins (see ORG_ADMIN_ROLES) → any property of their own organization
 *  - Everyone else (staff roles)          → only their own home property (session.propertyId)
 */
import { prisma as defaultPrisma } from '@/lib/prisma';

export const ORG_ADMIN_ROLES = ['RESTAURANTS_ADMIN', 'HOTEL_ADMIN', 'ADMIN', 'OWNER'];

export class PropertyAccessError extends Error {
  status: number;
  constructor(message = 'You do not have access to this property', status = 403) {
    super(message);
    this.status = status;
  }
}

function clean(v?: string | null): string | null {
  if (!v) return null;
  const t = String(v).trim();
  if (!t || t === 'null' || t === 'undefined' || t === 'all') return null;
  return t;
}

/**
 * Returns the property id the session may use for this request.
 * Throws PropertyAccessError (403) when a different property is requested without rights.
 */
export async function resolveAuthorizedPropertyId(
  session: { role?: string; organizationId?: string | null; propertyId?: string | null } | null,
  requested: { propertyId?: string | null; propertyCode?: string | null } = {},
  prisma: any = defaultPrisma,
): Promise<string | null> {
  if (!session) throw new PropertyAccessError('Unauthorized', 401);

  const reqId = clean(requested.propertyId);
  const reqCode = clean(requested.propertyCode);

  let target: { id: string; organizationId: string } | null = null;
  if (reqId) {
    target = await prisma.property.findUnique({ where: { id: reqId }, select: { id: true, organizationId: true } });
  } else if (reqCode) {
    target = await prisma.property.findFirst({
      where: { OR: [{ code: reqCode }, { code: reqCode.toUpperCase() }, { code: reqCode.toLowerCase() }] },
      select: { id: true, organizationId: true },
    });
  }

  // Nothing (valid) requested → the user's own property
  if (!target) {
    if (reqId || reqCode) throw new PropertyAccessError('Property not found', 404);
    if (session.propertyId) return session.propertyId;
    if (session.organizationId && (ORG_ADMIN_ROLES.includes(session.role || '') || session.role === 'SUPER_ADMIN')) {
      const first = await prisma.property.findFirst({
        where: { organizationId: session.organizationId },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      });
      return first?.id ?? null;
    }
    return null;
  }

  if (session.role === 'SUPER_ADMIN') return target.id;
  if (target.id === session.propertyId) return target.id;
  if (ORG_ADMIN_ROLES.includes(session.role || '') && session.organizationId && target.organizationId === session.organizationId) {
    return target.id;
  }
  throw new PropertyAccessError();
}

/** True when the session may access the given property id (no throw). */
export async function canAccessProperty(session: any, propertyId: string, prisma: any = defaultPrisma): Promise<boolean> {
  try {
    return (await resolveAuthorizedPropertyId(session, { propertyId }, prisma)) === propertyId;
  } catch {
    return false;
  }
}

/**
 * Prisma `where` fragment that limits a model with a `propertyId` column to the
 * properties this session may touch. Use it on updates/deletes by id.
 */
export function propertyScopeWhere(session: any): Record<string, any> {
  if (!session) return { propertyId: '__none__' };
  if (session.role === 'SUPER_ADMIN') return {};
  if (ORG_ADMIN_ROLES.includes(session.role) && session.organizationId) {
    return { property: { organizationId: session.organizationId } };
  }
  return { propertyId: session.propertyId || '__none__' };
}
