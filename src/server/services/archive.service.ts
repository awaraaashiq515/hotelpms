import { prisma } from '@/lib/prisma';

/**
 * Soft delete / archive for bookings, sales, invoices and folios.
 *
 * Nothing here ever deletes a row. Archiving stamps deletedAt/deletedBy/
 * deleteReason; restoring clears them. Every read path across the app filters
 * `deletedAt: null`, so an archived record drops out of all lists and reports
 * while staying intact in the database and in property backups.
 *
 * Archiving a booking cascades to its folios and their invoices and POS orders,
 * because a live invoice hanging off a hidden booking would look like corrupt
 * data. The cascade stamps the SAME deletedAt instant on every affected row,
 * which is what makes restore exact: restoring the booking restores only the
 * children archived by that same action, and leaves anything archived earlier,
 * on its own, still archived.
 */

export type ArchiveType = 'booking' | 'sale' | 'invoice' | 'folio';

/**
 * The slice of the Prisma transaction client this service uses. Declared
 * structurally rather than imported, so it type-checks even where the generated
 * Prisma client is unavailable.
 */
interface TxModel {
  findMany: <T = Record<string, unknown>>(args: unknown) => Promise<T[]>;
  updateMany: (args: unknown) => Promise<{ count: number }>;
  create: (args: unknown) => Promise<unknown>;
}
type Tx = Record<string, TxModel>;

export const ARCHIVE_TYPES: ArchiveType[] = ['booking', 'sale', 'invoice', 'folio'];

export const TYPE_LABEL: Record<ArchiveType, string> = {
  booking: 'Booking',
  sale: 'POS sale',
  invoice: 'Invoice',
  folio: 'Folio',
};

export class ArchiveError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'ArchiveError';
    this.status = status;
  }
}

/** Property scoping. Folio carries no propertyId of its own; it hangs off the reservation. */
function scopeWhere(type: ArchiveType, propertyId: string): Record<string, unknown> {
  return type === 'folio' ? { reservation: { propertyId } } : { propertyId };
}

function delegate(type: ArchiveType) {
  switch (type) {
    case 'booking': return prisma.reservation;
    case 'sale': return prisma.posOrder;
    case 'invoice': return prisma.invoice;
    case 'folio': return prisma.folio;
  }
}

export function assertType(value: unknown): ArchiveType {
  if (typeof value !== 'string' || !ARCHIVE_TYPES.includes(value as ArchiveType)) {
    throw new ArchiveError(`type must be one of: ${ARCHIVE_TYPES.join(', ')}`);
  }
  return value as ArchiveType;
}

export function assertIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new ArchiveError('Select at least one record');
  }
  if (value.length > 500) {
    throw new ArchiveError('Too many records in one go — select 500 or fewer');
  }
  const ids = value.filter((v): v is string => typeof v === 'string' && v.length > 0);
  if (ids.length !== value.length) throw new ArchiveError('One or more ids are invalid');
  return Array.from(new Set(ids));
}

export type ListScope = 'active' | 'archived';

export function assertScope(value: unknown): ListScope {
  if (value === undefined || value === null || value === '') return 'archived';
  if (value !== 'active' && value !== 'archived') {
    throw new ArchiveError("scope must be 'active' or 'archived'");
  }
  return value;
}

/**
 * Records of one type for this property, newest first.
 *
 * This is the one place that intentionally reads archived rows, so it builds its
 * own deletedAt condition rather than relying on the `deletedAt: null` filter
 * every other read in the app applies.
 */
export async function listRecords(
  type: ArchiveType, propertyId: string, scope: ListScope = 'archived', take = 200,
) {
  const archived = scope === 'archived';
  const where = {
    ...scopeWhere(type, propertyId),
    deletedAt: archived ? { not: null } : null,
  };
  const orderBy = archived
    ? { deletedAt: 'desc' }
    : type === 'invoice'
      ? { invoiceDate: 'desc' }
      : type === 'folio'
        ? { id: 'desc' }
        : { createdAt: 'desc' };
  const rows: Record<string, unknown>[] = await (delegate(type) as {
    findMany: (a: unknown) => Promise<Record<string, unknown>[]>;
  }).findMany({ where, orderBy, take });

  const userIds = Array.from(new Set(
    rows.map((r) => r.deletedBy).filter((v): v is string => typeof v === 'string')
  ));
  const users: { id: string; fullName: string | null }[] = userIds.length
    ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true } })
    : [];
  const nameOf = (id: unknown) =>
    typeof id === 'string' ? (users.find((u) => u.id === id)?.fullName || id) : null;

  return rows.map((r) => ({
    id: r.id as string,
    type,
    // A short human label per type so one table can show them all.
    label: (r.bookingNo || r.orderNo || r.invoiceNo || r.folioNo || r.id) as string,
    status: (r.status || r.invoiceStatus || null) as string | null,
    amount: (r.totalAmount ?? r.grandTotal ?? r.closingBalance ?? null) as number | null,
    deletedAt: (r.deletedAt ?? null) as Date | null,
    deletedBy: nameOf(r.deletedBy),
    deleteReason: (r.deleteReason || null) as string | null,
    createdAt: (r.createdAt ?? r.invoiceDate ?? null) as Date | null,
  }));
}

export async function countArchived(propertyId: string) {
  const entries = await Promise.all(ARCHIVE_TYPES.map(async (type) => {
    const n: number = await (delegate(type) as {
      count: (a: unknown) => Promise<number>;
    }).count({ where: { ...scopeWhere(type, propertyId), deletedAt: { not: null } } });
    return [type, n] as const;
  }));
  return Object.fromEntries(entries) as Record<ArchiveType, number>;
}

/**
 * Archive records. Only rows that are live and belong to this property are
 * touched, so a stray id from another hotel is silently skipped rather than
 * leaking its existence.
 */
export async function archiveRecords(
  type: ArchiveType, ids: string[], propertyId: string, userId: string, reason: string,
) {
  const stamp = new Date();
  const data = { deletedAt: stamp, deletedBy: userId, deleteReason: reason };
  const scope = scopeWhere(type, propertyId);

  if (type === 'booking') {
    // An in-house guest's booking must not vanish from the active lists.
    const live: { id: string; bookingNo: string }[] = await prisma.reservation.findMany({
      where: { ...scope, id: { in: ids }, deletedAt: null, status: 'CHECKED_IN' },
      select: { id: true, bookingNo: true },
    });
    if (live.length) {
      throw new ArchiveError(
        `Cannot archive a checked-in booking: ${live.map((r) => r.bookingNo).join(', ')}. Check the guest out first.`,
        409,
      );
    }
  }

  const result = await prisma.$transaction(async (txClient) => {
    const tx = txClient as unknown as Tx;
    const main = await tx[delegateKey(type)].updateMany({
      where: { ...scope, id: { in: ids }, deletedAt: null },
      data,
    });

    let cascaded = 0;
    if (type === 'booking' && main.count) {
      // Children of the archived bookings, stamped with the same instant.
      // Scoped through reservation.propertyId as well as reservationId: `ids` is
      // caller-supplied and may name a booking in another hotel, which the
      // updateMany above correctly skips — the cascade has to skip it too.
      const folios: { id: string }[] = await tx.folio.findMany({
        where: { reservationId: { in: ids }, reservation: { propertyId }, deletedAt: null },
        select: { id: true },
      });
      const folioIds = folios.map((f) => f.id);
      if (folioIds.length) {
        cascaded += (await tx.invoice.updateMany({
          where: { folioId: { in: folioIds }, deletedAt: null }, data,
        })).count;
        cascaded += (await tx.posOrder.updateMany({
          where: { folioId: { in: folioIds }, deletedAt: null }, data,
        })).count;
        cascaded += (await tx.folio.updateMany({
          where: { id: { in: folioIds }, deletedAt: null }, data,
        })).count;
      }
    }

    await tx.auditLog.create({
      data: {
        propertyId, userId,
        moduleName: moduleName(type),
        actionType: 'ARCHIVE',
        recordId: ids.length === 1 ? ids[0] : 'MULTIPLE',
        newData: JSON.stringify({ type, ids, reason, archived: main.count, cascaded, at: stamp }),
      },
    });

    return { archived: main.count, cascaded, stamp };
  }, { timeout: 120000 });

  return result;
}

/**
 * Restore records. Children are un-archived only when they share the parent's
 * exact deletedAt instant, so anything archived separately stays archived.
 */
export async function restoreRecords(
  type: ArchiveType, ids: string[], propertyId: string, userId: string,
) {
  const clear = { deletedAt: null, deletedBy: null, deleteReason: null };
  const scope = scopeWhere(type, propertyId);

  const result = await prisma.$transaction(async (txClient) => {
    const tx = txClient as unknown as Tx;
    let stamps: (Date | null)[] = [];
    if (type === 'booking') {
      const rows: { deletedAt: Date | null }[] = await tx.reservation.findMany({
        where: { ...scope, id: { in: ids }, deletedAt: { not: null } },
        select: { deletedAt: true },
      });
      stamps = rows.map((r) => r.deletedAt).filter(Boolean);
    }

    const main = await tx[delegateKey(type)].updateMany({
      where: { ...scope, id: { in: ids }, deletedAt: { not: null } },
      data: clear,
    });

    let cascaded = 0;
    if (type === 'booking' && stamps.length) {
      // Property-scoped for the same reason as the archive cascade, and matched
      // on the parent's exact deletedAt instant so a child that was archived
      // separately, before this booking was, stays archived.
      const folios: { id: string }[] = await tx.folio.findMany({
        where: {
          reservationId: { in: ids },
          reservation: { propertyId },
          deletedAt: { in: stamps as Date[] },
        },
        select: { id: true },
      });
      const folioIds = folios.map((f) => f.id);
      if (folioIds.length) {
        cascaded += (await tx.invoice.updateMany({
          where: { folioId: { in: folioIds }, deletedAt: { in: stamps as Date[] } }, data: clear,
        })).count;
        cascaded += (await tx.posOrder.updateMany({
          where: { folioId: { in: folioIds }, deletedAt: { in: stamps as Date[] } }, data: clear,
        })).count;
        cascaded += (await tx.folio.updateMany({
          where: { id: { in: folioIds }, deletedAt: { in: stamps as Date[] } }, data: clear,
        })).count;
      }
    }

    await tx.auditLog.create({
      data: {
        propertyId, userId,
        moduleName: moduleName(type),
        actionType: 'RESTORE',
        recordId: ids.length === 1 ? ids[0] : 'MULTIPLE',
        newData: JSON.stringify({ type, ids, restored: main.count, cascaded }),
      },
    });

    return { restored: main.count, cascaded };
  }, { timeout: 120000 });

  return result;
}

function delegateKey(type: ArchiveType): string {
  return { booking: 'reservation', sale: 'posOrder', invoice: 'invoice', folio: 'folio' }[type];
}

function moduleName(type: ArchiveType): string {
  return { booking: 'RESERVATION', sale: 'POS_ORDER', invoice: 'INVOICE', folio: 'FOLIO' }[type];
}
