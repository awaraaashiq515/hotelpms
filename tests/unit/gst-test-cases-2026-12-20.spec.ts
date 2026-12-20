/**
 * GST calculation test cases from the 20 Dec 2026 audit brief, run against the code the
 * PMS and POS actually use (no re-implementation).
 */
import { describe, expect, it } from 'vitest';
import { accommodationGstRate, computeRoomGst } from '../../src/lib/hotel/gst-service';
import { effectiveItemTax, lineTax, restaurantServiceRate } from '../../src/lib/hotel/fnb-tax';
import { splitIntraState, buildGstr1 } from '../../src/lib/hotel/gstr1-export';
import { roomGstGroups } from '../../src/lib/hotel/folio-ledger';

const AFTER = '2026-12-20T06:00:00Z';   // after 22 Sep 2025
const BEFORE = '2025-09-10T06:00:00Z';  // before 22 Sep 2025

describe('₹10,000 taxable value', () => {
  it('5%: CGST 250, SGST 250, tax 500, invoice 10,500', () => {
    const r = computeRoomGst(10000 / 2, 2, false, AFTER); // ₹5,000 a night × 2 nights → 5% slab
    expect(r.taxRate).toBe(5);
    expect(r.taxableAmount).toBe(10000);
    expect(r.cgstAmount).toBe(250);
    expect(r.sgstAmount).toBe(250);
    expect(r.totalTax).toBe(500);
    expect(r.totalAmountWithTax).toBe(10500);
  });
  it('18%: CGST 900, SGST 900, tax 1,800, invoice 11,800', () => {
    const r = computeRoomGst(10000, 1, false, AFTER); // ₹10,000 a night → 18% slab
    expect(r.taxRate).toBe(18);
    expect([r.cgstAmount, r.sgstAmount, r.totalTax, r.totalAmountWithTax]).toEqual([900, 900, 1800, 11800]);
  });
  it('inter-State 18%: IGST 1,800, invoice 11,800 (GSTR-1 export)', () => {
    const { json } = buildGstr1([{
      docNo: 'INV/1', date: '2026-12-10', total: 11800, recipientGstin: '07AAACB1234C1ZH', pos: '07', interState: true, source: 'HOTEL',
      lines: [{ rate: 18, taxable: 10000, tax: 1800, sac: '997212' }],
    }] as any, { gstin: '02AAACH7409R1ZD', stateCode: '02', fp: '122026' }) as any;
    const itm = json.b2b[0].inv[0].itms[0].itm_det;
    expect(itm).toMatchObject({ txval: 10000, iamt: 1800, camt: 0, samt: 0 });
    expect(json.b2b[0].inv[0].val).toBe(11800);
  });
  it('intra-State split never loses a paisa', () => {
    expect(splitIntraState(1800)).toEqual({ camt: 900, samt: 900 });
    const odd = splitIntraState(0.05);
    expect(odd.camt + odd.samt).toBeCloseTo(0.05, 10);
  });
});

describe('Room ₹7,500 vs ₹7,501 (Notification 9/2025-CT(R), from 22 Sep 2025)', () => {
  it('₹7,500 a night → 5% (no ITC)', () => expect(accommodationGstRate(7500, AFTER)).toBe(5));
  it('₹7,501 a night → 18%', () => expect(accommodationGstRate(7501, AFTER)).toBe(18));
  it('before 22 Sep 2025, ₹7,500 → 12%', () => expect(accommodationGstRate(7500, BEFORE)).toBe(12));
  it('slab per room per night, after discount: 2 rooms at ₹7,000 and ₹8,000', () => {
    const groups = roomGstGroups(15000, { roomRatePerNight: 7500, specifiedPremises: false, complimentary: false, nights: 1, roomCount: 2, roomRates: [7000, 8000], supplyDate: AFTER } as any);
    const byRate = Object.fromEntries(groups.map((g) => [g.rate, g.base]));
    expect(byRate[5]).toBe(7000);
    expect(byRate[18]).toBe(8000);
  });
  it('a discount that brings ₹8,000 down to ₹7,500 moves the room to 5%', () => {
    const groups = roomGstGroups(7500, { roomRatePerNight: 8000, specifiedPremises: false, complimentary: false, nights: 1, roomCount: 1, roomRates: [8000], supplyDate: AFTER } as any);
    expect(groups).toEqual([{ rate: 5, base: 7500 }]);
  });
});

describe('Restaurant service', () => {
  it('ordinary restaurant 5%; specified premises 18%', () => {
    expect(restaurantServiceRate(false)).toBe(5);
    expect(restaurantServiceRate(true)).toBe(18);
    expect(effectiveItemTax({ hsnCode: '996331', taxRate: 12 }, false).rate).toBe(5);
    expect(effectiveItemTax({ hsnCode: '996331', taxRate: 5 }, true).rate).toBe(18);
  });
  it('liquor (non-GST) carries no GST', () => {
    expect(effectiveItemTax({ taxType: 'NON_GST', taxRate: 18 }, false).rate).toBe(0);
  });
  it('tax-exclusive ₹1,000 at 5% → ₹50 tax, ₹1,050 total', () => {
    expect(lineTax(1000, 5, 'EXCLUSIVE')).toEqual({ tax: 50, taxable: 1000, total: 1050 });
  });
  it('tax-inclusive ₹1,050 at 5% → ₹1,000 taxable + ₹50 tax', () => {
    const r = lineTax(1050, 5, 'INCLUSIVE');
    expect(r.taxable).toBeCloseTo(1000, 6);
    expect(r.tax).toBeCloseTo(50, 6);
    expect(r.total).toBe(1050);
  });
  it('discount reduces the taxable value before tax', () => {
    expect(lineTax(1000 - 100, 5, 'EXCLUSIVE')).toEqual({ tax: 45, taxable: 900, total: 945 });
  });
});
