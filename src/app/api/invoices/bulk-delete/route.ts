import { NextRequest } from 'next/server';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { archiveRecords, ArchiveError } from '@/server/services/archive.service';

/**
 * Bulk archive invoices. Kept at this path so existing callers keep working.
 *
 * This used to hard-delete: it removed the invoice rows along with their items
 * and settlements, then renumbered every remaining invoice of the property. That
 * rewrote invoice numbers which had already been issued to guests — a problem
 * for GST records — and the deletion could not be undone.
 *
 * It now archives instead. Invoice numbers are left exactly as issued (there is
 * nothing to renumber, because nothing is removed), items and settlements are
 * untouched, and anything archived here can be restored from Deleted Records.
 *
 * archiveRecords scopes every update to the caller's property, so an id from
 * another hotel is skipped rather than archived.
 *
 * It also now requires a management role, matching /api/hotel/archive. Before,
 * any signed-in user with a property could permanently delete that property's
 * invoices.
 */
const ARCHIVE_ROLES = [
  'SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'ADMIN', 'OWNER', 'HOTEL_MANAGER',
];

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !session.propertyId) {
      return apiError(new Error('Unauthorized'), 401);
    }
    if (!ARCHIVE_ROLES.includes((session as { role?: string }).role || '')) {
      return apiError(new Error('Only a hotel owner, admin or manager can archive invoices'), 403);
    }

    const { ids, reason } = await request.json();
    if (!Array.isArray(ids) || ids.length === 0) {
      return apiError(new Error('Invalid or empty IDs array'), 400);
    }

    const result = await archiveRecords(
      'invoice',
      ids,
      session.propertyId as string,
      session.id,
      String(reason || '').trim() || 'Bulk archived from Invoices',
    );

    if (!result.archived) {
      return apiError(new Error('No matching invoices found, or they are already archived'), 404);
    }

    return apiResponse(
      result,
      `${result.archived} invoice(s) archived. Invoice numbers are unchanged and these can be restored from Deleted Records.`,
    );
  } catch (error) {
    if (error instanceof ArchiveError) return apiError(error, error.status);
    return apiError(error);
  }
}
