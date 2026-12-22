/**
 * GST rate for a food & beverage item sold at a POS outlet.
 *
 * Restaurant service (SAC 9963xx, or no code) has no rate of the hotel's choosing:
 * Notification 11/2017-CT(R) as amended fixes it by premises —
 *   - "specified premises" (from 1 Apr 2025: a premises that supplied hotel accommodation
 *     above ₹7,500 per unit per day in the preceding FY, or that opted in): 18% with ITC;
 *   - any other premises: 5% without ITC.
 * Before, every product carried its own rate (default 5%) and the specified-premises
 * setting was ignored at the POS, so a specified-premises hotel billed restaurant food at 5%
 * while the same food posted to a room got 18% (G-04).
 *
 * Kept as they are:
 *   - items with a goods HSN code (e.g. packaged water 2201): their own rate;
 *   - an explicit 0% rate, and taxType EXEMPT / NON_GST: no GST. NON_GST is for alcoholic
 *     liquor for human consumption, which is outside GST and taxed by the State (G-06).
 */
export const RESTAURANT_SAC = '996331';
export const NO_GST_TAX_TYPES = new Set(['EXEMPT', 'NON_GST']);

export function restaurantServiceRate(specifiedPremises: boolean): number {
  return specifiedPremises ? 18 : 5;
}

export function isRestaurantServiceCode(hsnCode?: string | null): boolean {
  const code = String(hsnCode || '').replace(/\s/g, '');
  return code === '' || code.startsWith('9963');
}

export interface ItemTaxInput { taxRate?: number | null; taxType?: string | null; hsnCode?: string | null }

/** The rate (percent) and tax type the POS must apply to this item. */
export function effectiveItemTax(product: ItemTaxInput | null | undefined, specifiedPremises: boolean): { rate: number; taxType: string } {
  const taxType = String(product?.taxType || 'EXCLUSIVE').toUpperCase();
  if (NO_GST_TAX_TYPES.has(taxType)) return { rate: 0, taxType };
  const stored = product?.taxRate;
  if (stored === 0) return { rate: 0, taxType: 'EXEMPT' };
  if (isRestaurantServiceCode(product?.hsnCode)) return { rate: restaurantServiceRate(specifiedPremises), taxType };
  return { rate: stored ?? restaurantServiceRate(specifiedPremises), taxType };
}

/** Splits a line amount (after discount) into tax and total for the item's tax type. */
export function lineTax(amountAfterDiscount: number, rate: number, taxType: string) {
  const a = Math.max(0, Number(amountAfterDiscount) || 0);
  if (NO_GST_TAX_TYPES.has(String(taxType).toUpperCase()) || !(rate > 0)) return { tax: 0, taxable: a, total: a };
  if (String(taxType).toUpperCase() === 'INCLUSIVE') {
    const taxable = a / (1 + rate / 100);
    return { tax: a - taxable, taxable, total: a };
  }
  const tax = (a * rate) / 100;
  return { tax, taxable: a, total: a + tax };
}

/**
 * Invoice-line fields recorded at sale time (G-27): taxable value after discount, CGST/SGST
 * halves that add up to the tax, the SAC, and a status that says whether the line was
 * non-GST (liquor) or exempt — something the stored order alone could not tell later.
 */
export function invoiceLineTax(item: { lineTax?: number; lineNetAfterDiscount?: number; taxRate?: number; taxType?: string; hsnCode?: string | null }) {
  const tax = Math.round((Number(item.lineTax) || 0) * 100) / 100;
  const type = String(item.taxType || 'EXCLUSIVE').toUpperCase();
  const amount = Number(item.lineNetAfterDiscount) || 0;
  const taxable = Math.round((type === 'INCLUSIVE' ? amount - tax : amount) * 100) / 100;
  const cgst = Math.round((tax / 2) * 100) / 100;
  const status = type === 'NON_GST' ? 'NON_GST' : (type === 'EXEMPT' || (tax === 0 && !(Number(item.taxRate) > 0))) ? 'EXEMPT' : 'NORMAL';
  return { taxable, cgst, sgst: Math.round((tax - cgst) * 100) / 100, igst: 0, sacCode: item.hsnCode || RESTAURANT_SAC, status };
}

/** GST and total of a cart as shown before the order is sent, using each item's own rate. The server's bill decides. */
export function cartTax(items: Array<ItemTaxInput & { sellingPrice: number; quantity: number }>) {
  return items.reduce((sum, item) => {
    const { rate, taxType } = effectiveItemTax({ ...item, taxRate: item.taxRate ?? undefined }, (item.taxRate ?? 0) === 18 && isRestaurantServiceCode(item.hsnCode));
    const line = lineTax(item.sellingPrice * item.quantity, rate, taxType);
    return { taxable: sum.taxable + line.taxable, tax: sum.tax + line.tax, total: sum.total + line.total };
  }, { taxable: 0, tax: 0, total: 0 });
}
