/**
 * Price and discount checks (N12). Before, a room could be given a −150% discount and every
 * night showed ₹ −1,750. All rate / discount changes now pass through these checks.
 */
export const RATE_MANAGER_ROLES = ['SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'ADMIN', 'OWNER', 'HOTEL_MANAGER', 'MANAGER', 'GM'];
const OWNER_ROLES = ['SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'ADMIN', 'OWNER'];
/** Discounts above this need an owner/admin login. */
export const MANAGER_DISCOUNT_LIMIT = Number(process.env.MANAGER_DISCOUNT_LIMIT || 50);

export class PricingError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/** A money amount that must be a real number ≥ 0 (null/'' allowed when optional). */
export function checkAmount(value: unknown, label: string, { optional = true, max = 10_000_000 } = {}): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') {
    if (optional) return null;
    throw new PricingError(`${label} is required.`);
  }
  const n = Number(value);
  if (!Number.isFinite(n)) throw new PricingError(`${label} must be a number.`);
  if (n < 0) throw new PricingError(`${label} cannot be negative.`);
  if (n > max) throw new PricingError(`${label} is too large.`);
  return Math.round(n * 100) / 100;
}

/** Discount in percent: 0–100; above MANAGER_DISCOUNT_LIMIT only for owners/admins. */
export function checkDiscountPercent(value: unknown, role: string | undefined): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '' || Number(value) === 0) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) throw new PricingError('Discount must be a number.');
  if (n < 0 || n > 100) throw new PricingError('Discount must be between 0% and 100%.');
  if (n > MANAGER_DISCOUNT_LIMIT && !OWNER_ROLES.includes(String(role))) {
    throw new PricingError(`Discounts above ${MANAGER_DISCOUNT_LIMIT}% need the owner's approval.`, 403);
  }
  return Math.round(n * 100) / 100;
}

export function checkGstRate(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const n = Number(value);
  if (![0, 5, 12, 18, 28].includes(n)) throw new PricingError('GST rate must be 0, 5, 12, 18 or 28%.');
  return n;
}

/** Selling price after a percentage discount, never below ₹0. */
export function discountedRate(base: number, discountPct?: number | null): number {
  const pct = Math.min(100, Math.max(0, Number(discountPct) || 0));
  return Math.max(0, Math.round((Number(base) || 0) * (1 - pct / 100) * 100) / 100);
}
