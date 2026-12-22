/**
 * "May this staff member work with this hotel's record?" for screens used both from the
 * dashboard (session) and from the staff app (walkie-talkie token).
 *
 * Staff may use every property of their own organization (a hotel and its restaurant share
 * rooms, kitchen and store), never another organization's.
 */
import { prisma } from '@/lib/prisma';

export interface StaffCaller {
  role?: any;
  organizationId?: string | null;
  propertyId?: string | null;
  property?: { organizationId?: string | null } | null;
}

export async function sameOrganization(caller: StaffCaller | null | undefined, propertyId?: string | null): Promise<boolean> {
  if (!caller || !propertyId) return false;
  const role = typeof caller.role === 'string' ? caller.role : caller.role?.name;
  if (role === 'SUPER_ADMIN' || caller.propertyId === propertyId) return true;
  let org = caller.organizationId || caller.property?.organizationId || null;
  if (!org && caller.propertyId) {
    org = (await prisma.property.findUnique({ where: { id: caller.propertyId }, select: { organizationId: true } }))?.organizationId || null;
  }
  if (!org) return false;
  return Boolean(await prisma.property.findFirst({ where: { id: propertyId, organizationId: org }, select: { id: true } }));
}
