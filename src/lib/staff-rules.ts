/**
 * Who may create, change or remove a login.
 *
 *  - Only managers and owners manage logins.
 *  - Nobody can give a role above their own, so no one can promote themselves (or a friend).
 *  - Nobody can touch a login of another owner's hotel, or of someone senior to them.
 */
import { MANAGER_ROLES } from '@/lib/api-guard';
import { canAccessProperty, ORG_ADMIN_ROLES } from '@/lib/property-access';

export class StaffRuleError extends Error {
  status: number;
  constructor(message: string, status = 403) {
    super(message);
    this.status = status;
  }
}

/** Fields of a User that must never leave the server. */
export function safeUser<T extends Record<string, any>>(user: T) {
  const { passwordHash: _p, twoFactorSecret: _t, posPin: _n, fcmToken: _f, ...rest } = user;
  return rest;
}

export function roleRank(name: string | null | undefined): number {
  const role = String(name || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (role === 'SUPER_ADMIN' || role === 'SUPERADMIN') return 100;
  if (ORG_ADMIN_ROLES.includes(role)) return 80;
  if (MANAGER_ROLES.includes(role) || role === 'GM') return 60;
  return 10;
}

export function assertManagesStaff(session: { role?: string | null }) {
  if (roleRank(session.role) < 60) throw new StaffRuleError('Only the owner or a manager can manage staff logins.');
}

export function assertCanAssignRole(session: { role?: string | null }, roleName: string | null | undefined) {
  assertManagesStaff(session);
  if (roleRank(roleName) > roleRank(session.role)) throw new StaffRuleError('You cannot give a role higher than your own.');
}

/** The hotel a staff member is placed in must be one the signed-in user may manage. */
export async function assertStaffProperty(session: any, propertyId: string | null | undefined, db: any) {
  if (propertyId && !(await canAccessProperty(session, propertyId, db))) throw new StaffRuleError('You do not have access to this hotel.');
}

/** Loads a login the signed-in user may manage. Logins of other owners look like they do not exist. */
export async function loadManagedUser(session: any, id: string, db: any) {
  const user = await db.user.findUnique({ where: { id }, include: { role: true, property: true } });
  const sameOrg = user && (session.role === 'SUPER_ADMIN' || user.organizationId === session.organizationId);
  const reach = sameOrg && (!user.propertyId || roleRank(session.role) >= 80 || user.propertyId === session.propertyId);
  if (!user || !reach) throw new StaffRuleError('User not found', 404);
  if (user.id !== session.id && roleRank(user.role?.name) > roleRank(session.role)) throw new StaffRuleError('You cannot manage this login.');
  return user;
}
