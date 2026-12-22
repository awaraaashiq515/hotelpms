import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { posSettleTotals } from '@/lib/pos-settle';

const read = (p: string) => readFileSync(p, 'utf8');

describe('G-49 settle keeps each line’s GST', () => {
  it('5% food line: ₹100 + ₹5 = ₹105 (live test order POS-1797817793687)', () => {
    expect(posSettleTotals([{ unitPrice: 50, quantity: 2, taxAmount: 5 }])).toEqual({ subtotal: 100, taxAmount: 5, discountAmount: 0, grandTotal: 105 });
  });
  it('18% line is not cut to a flat 5%', () => {
    const t = posSettleTotals([{ unitPrice: 1000, quantity: 1, taxAmount: 180 }]);
    expect(t.taxAmount).toBe(180);
    expect(t.grandTotal).toBe(1180);
  });
  it('mixed 5% + 18% with a discount', () => {
    const t = posSettleTotals([
      { unitPrice: 200, quantity: 1, taxAmount: 10 },
      { unitPrice: 500, quantity: 2, taxAmount: 180, discountAmount: 0 },
      { unitPrice: 100, quantity: 1, taxAmount: 4.5, discountAmount: 10 },
    ]);
    expect(t).toEqual({ subtotal: 1300, taxAmount: 194.5, discountAmount: 10, grandTotal: 1484.5 });
  });
  it('settle route no longer has the flat 5% rule', () => {
    const s = read('src/app/api/pos-orders/settle/route.ts');
    expect(s).not.toMatch(/subtotal \* 0\.05/);
    expect(s).toMatch(/computeBill\(billLines/); // the shared calculator: each line keeps its own GST rate
  });
});

describe('POS-03 / SEC-22 settle routes check the hotel', () => {
  it('settle uses guardSession and scopes the table lookup', () => {
    const s = read('src/app/api/pos-orders/settle/route.ts');
    expect(s).toMatch(/guardSession\(/);
    expect(s).toMatch(/deletedAt: null,\s*propertyId,\s*restaurantTableId/);
  });
  it('counter-settle uses guardSession on the order’s own hotel', () => {
    const s = read('src/app/api/pos-orders/counter-settle/route.ts');
    expect(s).toMatch(/guardSession\(\{ propertyId: target\.propertyId \}\)/);
  });
});

describe('POS-02 counter-settle settles once', () => {
  it('claims the order with a conditional update before writing a receipt', () => {
    const s = read('src/app/api/pos-orders/counter-settle/route.ts');
    const claim = s.indexOf("status: { not: 'SETTLED' }");
    const receipt = s.indexOf('tx.receipt.create');
    expect(claim).toBeGreaterThan(-1);
    expect(receipt).toBeGreaterThan(claim);
    expect(s).toMatch(/claimed\.count === 0/);
  });
});
