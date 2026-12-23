/**
 * Server-side check of the hotel's discount limit.
 *
 * The screens already ask for an approval above the limit, but a limit that only the
 * browser checks can be skipped. Used when a discount is put on a room bill or a
 * restaurant bill.
 */
import { MANAGER_ROLES } from '@/lib/api-guard';

export class DiscountLimitError extends Error {
  status = 403;
}

const STAFF_LIMIT_PREFIX = 'staff_discount_limit_';

export async function assertDiscountAllowed(
  db: any,
  opts: {
    session: { role?: string | null };
    propertyId: string;
    /** Total discount on the bill after this one is added. */
    amount: number;
    /** Bill value the percentage is measured against. */
    base: number;
    approvalId?: string | null;
    /** Staff member who gives the discount, when the hotel gave them a personal limit. */
    staffId?: string | null;
  },
): Promise<void> {
  const { session, propertyId, amount, base, approvalId, staffId } = opts;
  if (!(amount > 0)) return;
  if (amount > base + 0.01) throw new DiscountLimitError('The discount cannot be more than the bill.');
  if (MANAGER_ROLES.includes(String(session.role || ''))) return;

  const property = await db.property.findUnique({
    where: { id: propertyId },
    select: { discountApprovalEnabled: true, maxStaffDiscountPercent: true, maxStaffDiscountAmount: true },
  });
  if (!property?.discountApprovalEnabled) return;

  const percent = base > 0 ? (amount / base) * 100 : 100;
  const maxPercent = property.maxStaffDiscountPercent ?? 10;
  const maxAmount = property.maxStaffDiscountAmount ?? 200;
  if (percent <= maxPercent + 0.01 && amount <= maxAmount + 0.01) return;

  if (staffId) {
    const staff = await db.staffMember.findFirst({ where: { id: staffId, propertyId, isActive: true }, select: { id: true } });
    const row = staff ? await db.systemSetting.findUnique({ where: { key: `${STAFF_LIMIT_PREFIX}${staff.id}` } }) : null;
    let personal = 0;
    try { personal = Number(JSON.parse(row?.value || '{}').maxDiscountPercent) || 0; } catch { personal = 0; }
    if (personal > 0 && percent <= personal + 0.01) return;
  }

  if (approvalId) {
    const approval = await db.discountApproval.findUnique({ where: { id: approvalId } });
    if (approval?.propertyId === propertyId && approval.status === 'APPROVED') {
      // The approval covers the amount the manager saw, not any later, larger one.
      if (amount <= Number(approval.discountAmount || 0) + 1) return;
      throw new DiscountLimitError(`Only ₹${Number(approval.discountAmount || 0).toFixed(0)} was approved. Ask for a new approval.`);
    }
    throw new DiscountLimitError('This extra discount has not been approved by Admin yet.');
  }
  throw new DiscountLimitError(
    `Extra discount of ₹${amount.toFixed(0)} (${percent.toFixed(1)}%) requires Admin approval. Allowed limit is ${maxPercent}% / ₹${maxAmount}.`,
  );
}
