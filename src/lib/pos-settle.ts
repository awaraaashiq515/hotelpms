/** Order totals from its lines, the same way the POS create endpoint works them out (G-49). */
export function posSettleTotals(items: Array<{ unitPrice?: number | null; quantity?: number | null; taxAmount?: number | null; discountAmount?: number | null }>) {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const subtotal = items.reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 0), 0);
  const taxAmount = items.reduce((s, i) => s + (Number(i.taxAmount) || 0), 0);
  const discountAmount = items.reduce((s, i) => s + (Number(i.discountAmount) || 0), 0);
  return { subtotal: r2(subtotal), taxAmount: r2(taxAmount), discountAmount: r2(discountAmount), grandTotal: r2(subtotal - discountAmount + taxAmount) };
}
