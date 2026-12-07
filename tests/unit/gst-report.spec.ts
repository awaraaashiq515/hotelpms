import { describe, it, expect } from 'vitest';
import { summarizeGstInvoices, money, type GstInvoiceInput } from '@/lib/hotel/gst-report';

/**
 * The two invoices below are the ones the live system actually issued, taken from the folio
 * ledger and the Hotel Invoices & Bills screen during the audit, with the food tax corrected
 * from the truncated Rs 25.00 to the Rs 26.25 that 5% actually comes to.
 *
 * The old report turned these two stays into Rs 2,751 of output tax on Rs 22,924 of turnover,
 * by treating each total as GST-inclusive at a flat 12%. The hotel charged Rs 1,283.75 on
 * Rs 25,675. These tests pin the report to what was charged.
 */
const roomNight: GstInvoiceInput = {
  invoiceNo: 'INV/2026-27/0002',
  invoiceDate: '2026-12-07T00:00:00.000Z',
  subtotal: 8175,
  taxAmount: 407.5,
  totalAmount: 8582.5,
  guest: { firstName: 'Test', lastName: 'Guest', gstNumber: '07AAAAA0000A1Z5' },
  items: [
    { taxable: 7650, cgst: 191.25, sgst: 191.25, igst: 0, sacCode: '996311' },
    { taxable: 525, cgst: 13.13, sgst: 13.12, igst: 0, sacCode: '996331' },
  ],
};

const fiveNights: GstInvoiceInput = {
  invoiceNo: 'INV/2026-27/0001',
  invoiceDate: '2026-12-06T00:00:00.000Z',
  subtotal: 17500,
  taxAmount: 875,
  totalAmount: 18375,
  guest: { firstName: 'Walk', lastName: 'In' },
  items: [{ taxable: 17500, cgst: 437.5, sgst: 437.5, igst: 0, sacCode: '996311' }],
};

describe('GST filing summary (GST-M, GST-O, GST-B, GST-C)', () => {
  it('GST-M: reports the tax posted on the invoice, not a 12% reverse calculation', () => {
    const s = summarizeGstInvoices([roomNight, fiveNights]);

    // What the hotel actually charged: 5% on Rs 7,650 + 5% on Rs 525 + 5% on Rs 17,500.
    expect(s.outputGst).toBe(1283.75);
    expect(s.taxableTotal).toBe(25675);
    expect(s.invoiceTotal).toBe(26957.5);

    // What the old report produced from the same two stays, and must never produce again.
    expect(s.outputGst).not.toBe(2751);
    expect(s.taxableTotal).not.toBe(22924);
  });

  it('GST-O: uses the stored invoice number, in document order', () => {
    const s = summarizeGstInvoices([roomNight, fiveNights]);
    expect(s.rows.map((r) => r.invoiceNo)).toEqual(['INV/2026-27/0002', 'INV/2026-27/0001']);
    // The old report generated `INV-${202600 + idx}` from the loop index, which ran opposite
    // to the real numbering and mis-attributed every invoice.
    expect(s.rows.some((r) => /^INV-\d{6}$/.test(r.invoiceNo))).toBe(false);
  });

  it('GST-C: CGST + SGST + IGST always equals the reported total tax, per row', () => {
    const s = summarizeGstInvoices([roomNight, fiveNights]);
    for (const r of s.rows) {
      expect(money(r.cgst + r.sgst + r.igst)).toBe(r.tax);
    }
    expect(money(s.cgstTotal + s.sgstTotal + s.igstTotal)).toBe(s.outputGst);
  });

  it('GST-C: splits a legacy total-only tax so the halves still sum exactly', () => {
    // 1,875 halves to 937.50 — the old code rounded each half to 938 and printed 1,875.
    const legacy: GstInvoiceInput = {
      invoiceNo: 'INV/2026-27/0003', invoiceDate: '2026-12-01',
      subtotal: 15625, taxAmount: 1875, totalAmount: 17500, items: [],
    };
    const s = summarizeGstInvoices([legacy]);
    const r = s.rows[0];
    expect(money(r.cgst + r.sgst)).toBe(1875);
    expect(r.cgst).toBe(937.5);
    expect(r.sgst).toBe(937.5);
  });

  it('GST-B: reads the rate back from the lines instead of assuming 12% or 18%', () => {
    const s = summarizeGstInvoices([roomNight, fiveNights]);
    // Room at 5%, food at 5% -> a single 5% label, not a hard-coded 6%/9% column.
    expect(s.rows[1].rateLabel).toBe('5%');
    expect(s.rows[0].rateLabel).toBe('5%');
  });

  it('GST-B: labels a mixed-rate invoice with both rates', () => {
    const mixed: GstInvoiceInput = {
      invoiceNo: 'INV/2026-27/0004', invoiceDate: '2026-12-02',
      subtotal: 10000, totalAmount: 11300,
      items: [
        { taxable: 8000, cgst: 720, sgst: 720, sacCode: '996311' },   // 18%
        { taxable: 2000, cgst: 50, sgst: 50, sacCode: '996331' },     // 5%
      ],
    };
    const s = summarizeGstInvoices([mixed]);
    expect(s.rows[0].rateLabel).toBe('5% + 18%');
    expect(s.byRate.map((b) => b.rate)).toEqual([5, 18]);
    expect(s.byRate.find((b) => b.rate === 18)!.tax).toBe(1440);
    expect(s.byRate.find((b) => b.rate === 5)!.tax).toBe(100);
  });

  it('rate-wise buckets foot back to the turnover and the output tax', () => {
    const s = summarizeGstInvoices([roomNight, fiveNights]);
    expect(money(s.byRate.reduce((t, b) => t + b.taxable, 0))).toBe(s.taxableTotal);
    expect(money(s.byRate.reduce((t, b) => t + b.tax, 0))).toBe(s.outputGst);
  });

  it('produces a SAC-wise summary, which GSTR-1 requires', () => {
    const s = summarizeGstInvoices([roomNight, fiveNights]);
    const accommodation = s.bySac.find((b) => b.sac === '996311')!;
    const restaurant = s.bySac.find((b) => b.sac === '996331')!;
    expect(accommodation.taxable).toBe(25150);
    expect(restaurant.taxable).toBe(525);
    expect(money(accommodation.tax + restaurant.tax)).toBe(s.outputGst);
  });

  it('invents nothing when there are no invoices in the period', () => {
    const s = summarizeGstInvoices([]);
    expect(s.rows).toEqual([]);
    expect(s.taxableTotal).toBe(0);
    expect(s.outputGst).toBe(0);
    expect(s.invoiceTotal).toBe(0);
    expect(s.byRate).toEqual([]);
  });

  it('marks a recipient without a GSTIN as URP rather than leaving it blank', () => {
    const s = summarizeGstInvoices([fiveNights]);
    expect(s.rows[0].recipientGstin).toBe('URP (Consumer)');
    expect(summarizeGstInvoices([roomNight]).rows[0].recipientGstin).toBe('07AAAAA0000A1Z5');
  });

  it('prefers the reservation GSTIN over the guest record for a B2B stay', () => {
    const s = summarizeGstInvoices([{
      ...fiveNights,
      guest: { firstName: 'A', gstNumber: '07AAAAA0000A1Z5' },
      folio: { reservation: { gstNumber: '02bmapg7310q1z5', companyName: 'Acme' } },
    }]);
    expect(s.rows[0].recipientGstin).toBe('02BMAPG7310Q1Z5');
  });
});
