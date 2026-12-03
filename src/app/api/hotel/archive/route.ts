import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { resolveAuthorizedPropertyId, PropertyAccessError } from '@/lib/property-access';
import {
  ARCHIVE_TYPES, ArchiveError, archiveRecords, assertIds, assertScope, assertType,
  countArchived, listRecords, restoreRecords,
} from '@/server/services/archive.service';

/**
 * Archive (temporary delete) and restore for bookings, sales, invoices and folios.
 *
 * There is deliberately no permanent-delete action here, for any role: archiving
 * stamps deletedAt and restoring clears it, and nothing on this route removes a
 * row. Records stay in the database and in property backups.
 *
 * Archiving and restoring financial records is a management action, so both are
 * limited to the roles below. (These are spelled out rather than taken from
 * server/auth/permissions.ts because that map keys on SUPERADMIN and has no
 * ADMIN or RESTAURANTS_ADMIN entry, so using it here would lock out three admin
 * roles that can manage every other part of the property.)
 */
const ARCHIVE_ROLES = [
  'SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'ADMIN', 'OWNER', 'HOTEL_MANAGER',
];

interface ArchiveSession { id: string; role?: string }

async function authorize(req: NextRequest, bodyCode?: string) {
  const session = (await getSession()) as ArchiveSession | null;
  if (!session) {
    return { error: NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 }) };
  }
  if (!ARCHIVE_ROLES.includes(session.role || '')) {
    return {
      error: NextResponse.json({
        success: false,
        error: 'Only a hotel owner, admin or manager can archive or restore records',
      }, { status: 403 }),
    };
  }
  const propertyCode = bodyCode || req.nextUrl.searchParams.get('propertyCode') || undefined;
  const propertyId = req.nextUrl.searchParams.get('propertyId') || undefined;
  try {
    const id = await resolveAuthorizedPropertyId(session, { propertyCode, propertyId }, prisma);
    if (!id) {
      return { error: NextResponse.json({ success: false, error: 'Property not found' }, { status: 404 }) };
    }
    return { session, propertyId: id };
  } catch (e) {
    if (e instanceof PropertyAccessError) {
      return { error: NextResponse.json({ success: false, error: e.message }, { status: e.status }) };
    }
    throw e;
  }
}

function fail(e: unknown) {
  if (e instanceof ArchiveError) {
    return NextResponse.json({ success: false, error: e.message }, { status: e.status });
  }
  const message = e instanceof Error ? e.message : 'Something went wrong';
  return NextResponse.json({ success: false, error: message }, { status: 500 });
}

// ── GET → records of one type (?scope=active|archived), plus archived counts ───
export async function GET(req: NextRequest) {
  const auth = await authorize(req);
  if ('error' in auth) return auth.error;
  try {
    const type = assertType(req.nextUrl.searchParams.get('type') || 'booking');
    const scope = assertScope(req.nextUrl.searchParams.get('scope'));
    const [records, counts] = await Promise.all([
      listRecords(type, auth.propertyId, scope),
      countArchived(auth.propertyId),
    ]);
    return NextResponse.json({ success: true, type, scope, types: ARCHIVE_TYPES, counts, records });
  } catch (e) {
    return fail(e);
  }
}

// ── POST → { action: 'archive' | 'restore', type, ids[], reason? } ─────────────
export async function POST(req: NextRequest) {
  const body: Record<string, unknown> = await req.json().catch(() => ({}));
  const auth = await authorize(req, typeof body.propertyCode === 'string' ? body.propertyCode : undefined);
  if ('error' in auth) return auth.error;

  try {
    const type = assertType(body.type);
    const ids = assertIds(body.ids);

    if (body.action === 'archive') {
      const reason = String(body.reason || '').trim().slice(0, 500);
      if (!reason) {
        return NextResponse.json(
          { success: false, error: 'Please give a reason so this can be audited' }, { status: 400 });
      }
      const r = await archiveRecords(type, ids, auth.propertyId, auth.session.id, reason);
      if (!r.archived) {
        return NextResponse.json(
          { success: false, error: 'Nothing was archived — those records may already be archived' },
          { status: 404 });
      }
      return NextResponse.json({
        success: true, ...r,
        message: r.cascaded
          ? `Archived ${r.archived} record(s) and ${r.cascaded} linked folio/invoice/order(s). They can be restored at any time.`
          : `Archived ${r.archived} record(s). They can be restored at any time.`,
      });
    }

    if (body.action === 'restore') {
      const r = await restoreRecords(type, ids, auth.propertyId, auth.session.id);
      if (!r.restored) {
        return NextResponse.json(
          { success: false, error: 'Nothing was restored — those records may already be active' },
          { status: 404 });
      }
      return NextResponse.json({
        success: true, ...r,
        message: r.cascaded
          ? `Restored ${r.restored} record(s) and ${r.cascaded} linked folio/invoice/order(s).`
          : `Restored ${r.restored} record(s).`,
      });
    }

    return NextResponse.json(
      { success: false, error: "action must be 'archive' or 'restore'" }, { status: 400 });
  } catch (e) {
    return fail(e);
  }
}

// ── DELETE → not available, by design ─────────────────────────────────────────
export async function DELETE() {
  return NextResponse.json({
    success: false,
    error: 'Permanent deletion is not available. Records are archived so they can always be restored.',
  }, { status: 405 });
}
