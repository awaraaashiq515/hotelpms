/**
 * What a menu item costs, according to the hotel's own menu.
 *
 * The till, the tablets and the guest pages all send a price with each item. That price
 * comes from a browser, so it is only a hint about which size was picked: the amount
 * charged must always be a price that exists on the menu.
 */
export class BillInputError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export const MENU_PRICE_SELECT = {
  id: true, name: true, propertyId: true, isActive: true, hsnCode: true, taxRate: true, taxType: true, menuType: true,
  sellingPrice: true, halfPrice: true, pegPrice: true, bottlePrice: true,
  variants: { select: { id: true, name: true, price: true } },
} as const;

const same = (a: number, b: number) => Math.abs(a - b) < 0.011;
const norm = (s: unknown) => String(s || '').trim().toLowerCase();

/** The price the browser sent with an item, or null when it sent none. */
export function sentPrice(item: any): number | null {
  const v = item?.sellingPrice ?? item?.unitPrice ?? item?.basePrice ?? item?.price;
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Every price this product can be sold at. */
export function menuPrices(product: any): number[] {
  return [
    product?.sellingPrice, product?.halfPrice, product?.pegPrice, product?.bottlePrice,
    ...((product?.variants || []) as any[]).map((v) => v.price),
  ].map(Number).filter((n) => Number.isFinite(n) && n > 0);
}

/**
 * Menu price for the chosen size. A named size wins. Otherwise the sent price is used to
 * tell which size was meant, and only when it is a real menu price.
 */
export function menuUnitPrice(product: any, item: any): number {
  const variants = (product?.variants || []) as any[];
  const byId = item?.variantId ? variants.find((v) => v.id === item.variantId) : null;
  if (byId) return Number(byId.price) || 0;
  const size = norm(item?.variantName) || norm(item?.portion) || norm(item?.size);
  const byName = size ? variants.find((v) => norm(v.name) === size) : null;
  if (byName) return Number(byName.price) || 0;
  if (size === 'half' && Number(product?.halfPrice) > 0) return Number(product.halfPrice);
  const sent = sentPrice(item);
  if (size !== 'full' && sent !== null && menuPrices(product).some((p) => same(p, sent))) return sent;
  return Number(product?.sellingPrice) || 0;
}

/** Quantity as a whole number above zero, or an error. */
export function cleanQty(item: any): number {
  const raw = item?.quantity ?? item?.qty ?? 1;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 10_000) {
    throw new BillInputError(`Quantity must be a whole number of 1 or more${item?.name ? ` (${item.name})` : ''}.`);
  }
  return n;
}

/** Hotels whose menu may be used on this hotel's bills: its own and those of the same owner. */
export async function menuPropertyIds(db: any, propertyId: string): Promise<string[]> {
  const own = await db.property.findUnique({ where: { id: propertyId }, select: { organizationId: true } });
  if (!own?.organizationId) return [propertyId];
  const all = await db.property.findMany({ where: { organizationId: own.organizationId }, select: { id: true } });
  return all.map((p: any) => p.id);
}

/**
 * Reprices items ordered by a guest (QR page, guest portal, room tablet, delivery page).
 * The guest never decides the price: anything that is not on the menu becomes the menu price.
 */
export async function priceGuestItems<T extends Record<string, any>>(db: any, propertyId: string, items: T[]) {
  if (!Array.isArray(items) || items.length === 0) throw new BillInputError('Please add at least one item.');
  const ids = [...new Set(items.map((i) => String(i.productId || i.id || '')).filter(Boolean))];
  const allowed = await menuPropertyIds(db, propertyId);
  const products = await db.product.findMany({ where: { id: { in: ids }, propertyId: { in: allowed } }, select: MENU_PRICE_SELECT });
  const byId = new Map<string, any>(products.map((p: any) => [p.id, p]));
  return items.map((item) => {
    const id = String(item.productId || item.id || '');
    const product = byId.get(id);
    if (!product) throw new BillInputError(`${item.name || 'This item'} is not on the menu.`);
    const qty = cleanQty(item);
    const price = menuUnitPrice(product, item);
    return { ...item, productId: id, name: item.name || product.name, qty, quantity: qty, unitPrice: price, sellingPrice: price, price, product };
  });
}
