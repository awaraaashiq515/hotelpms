/**
 * Ownership check for routes that open, change or delete one record by its id.
 *
 * A record id that arrives in the URL or body is a *request*, never proof of access. Call
 * `assertOwnsRecord` before touching the record. A record of another hotel answers 404,
 * exactly like one that does not exist, so ids cannot be probed. A missing record passes, so
 * each route keeps its own "not found" answer.
 *
 * Staff may use every property of their own organization (a hotel and its restaurant share
 * rooms, kitchen and store), never another organization's. See `sameOrganization`.
 */
import { prisma } from '@/lib/prisma';
import { MANAGER_ROLES } from '@/lib/api-guard';
import { PropertyAccessError } from '@/lib/property-access';
import { sameOrganization, type StaffCaller } from '@/lib/staff-scope';

const ORG = { select: { organizationId: true } };
const PROP = { select: { propertyId: true } };

/** Models that do not carry `propertyId` themselves: where to find the owner. */
const OWNER_SELECT: Record<string, any> = {
  property: { organizationId: true },
  guest: { organizationId: true },
  account: { propertyId: true, organizationId: true },
  user: { propertyId: true, organizationId: true },
  membershipCard: { guest: ORG },
  folio: { reservation: PROP },
  folioTransaction: { folio: { select: { reservation: PROP } } },
  posOrderItem: { posOrder: PROP },
  kotItem: { kot: PROP },
  invoiceItem: { invoice: PROP },
  payrollRunEntry: { payrollRun: PROP },
};

function ownerOf(row: any): { propertyId?: string | null; organizationId?: string | null } {
  if (!row || typeof row !== 'object') return {};
  if (row.propertyId || row.organizationId) return row;
  for (const v of Object.values(row)) {
    const found = ownerOf(v);
    if (found.propertyId || found.organizationId) return found;
  }
  return {};
}

/** True when the record belongs to the caller's organization, or does not exist. */
export async function ownsRecord(caller: StaffCaller | null | undefined, model: string, id: unknown): Promise<boolean> {
  if (!caller) return false;
  if (id === undefined || id === null || id === '') return true;
  const role = typeof caller.role === 'string' ? caller.role : caller.role?.name;
  if (role === 'SUPER_ADMIN') return true;
  const row = await (prisma as any)[model].findUnique({
    where: { id: String(id) },
    select: OWNER_SELECT[model] ?? { propertyId: true },
  });
  if (!row) return true;
  const owner = ownerOf(row);
  if (owner.propertyId) return sameOrganization(caller, owner.propertyId);
  if (!owner.organizationId) return false;
  if (caller.organizationId) return caller.organizationId === owner.organizationId;
  if (!caller.propertyId) return false;
  const home = await prisma.property.findUnique({ where: { id: caller.propertyId }, select: { organizationId: true } });
  return home?.organizationId === owner.organizationId;
}

/** Throws 404 when any of the ids belongs to another organization. */
export async function assertOwnsRecord(
  caller: unknown,
  model: string,
  id: unknown,
  notFound = 'Record not found',
): Promise<void> {
  if (!(await ownsRecord(caller as StaffCaller | null, model, id))) throw new PropertyAccessError(notFound, 404);
}

export function assertManager(caller: any, message = 'Only the owner or a manager can do this.'): void {
  if (!caller) throw new PropertyAccessError('Unauthorized', 401);
  if (![...MANAGER_ROLES, 'GM'].includes(caller.role)) throw new PropertyAccessError(message, 403);
}

/**
 * Suppliers are one list shared by every hotel on the platform, with no owner column. The supplier's
 * own login may change its record; a manager may change one that no other organization has ordered from.
 */
export async function assertCanEditSupplier(caller: any, supplierId: unknown): Promise<void> {
  if (!caller) throw new PropertyAccessError('Unauthorized', 401);
  if (caller.role === 'SUPER_ADMIN' || !supplierId) return;
  const user = await prisma.user.findUnique({ where: { id: String(caller.id) }, select: { supplierId: true } });
  if (user?.supplierId) {
    if (user.supplierId === supplierId) return;
    throw new PropertyAccessError('Supplier not found', 404);
  }
  assertManager(caller);
  const usedElsewhere = await prisma.b2BOrder.findFirst({
    where: { supplierId: String(supplierId), property: { organizationId: { not: caller.organizationId || '__none__' } } },
    select: { id: true },
  });
  if (usedElsewhere) throw new PropertyAccessError('This supplier also serves other hotels, so only OrderMint support can change it.', 403);
}

/** Singers are shared the same way: a manager may change one who has no shows at another organization. */
export async function assertCanEditSinger(caller: any, singerId: unknown): Promise<void> {
  if (!caller) throw new PropertyAccessError('Unauthorized', 401);
  if (caller.role === 'SUPER_ADMIN' || !singerId) return;
  assertManager(caller);
  const usedElsewhere = await prisma.performance.findFirst({
    where: { singerId: String(singerId), property: { organizationId: { not: caller.organizationId || '__none__' } } },
    select: { id: true },
  });
  if (usedElsewhere) throw new PropertyAccessError('This singer also performs at other hotels, so only OrderMint support can change the profile.', 403);
}

/** A purchase order may be changed by the hotel that placed it or by the supplier that received it. */
export async function assertOrderParty(caller: any, orderId: unknown): Promise<void> {
  if (!caller) throw new PropertyAccessError('Unauthorized', 401);
  const order = await prisma.b2BOrder.findUnique({ where: { id: String(orderId) }, select: { propertyId: true, supplierId: true } });
  if (!order || (await sameOrganization(caller, order.propertyId))) return;
  const user = await prisma.user.findUnique({ where: { id: String(caller.id) }, select: { supplierId: true } });
  if (!user?.supplierId || user.supplierId !== order.supplierId) throw new PropertyAccessError('Order not found', 404);
}
