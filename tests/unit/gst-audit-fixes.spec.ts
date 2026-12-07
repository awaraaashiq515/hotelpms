import { describe, it, expect } from 'vitest';
import { computeRoomGst } from '@/lib/hotel/gst-service';
import { requiredAutoGst, buildInvoiceLines, calendarNights } from '@/lib/hotel/folio-ledger';
import { validateGstin, computeGstinChecksum, extractSupplierGstin, parseSpecifiedPremises } from '@/lib/hotel/gst-validation';

describe('GST Audit Fixes (B-1, B-2, B-3, B-5, B-6, B-21)', () => {
  it('B-2: removes obsolete nil slab below Rs 1,000 and taxes <= 7500 at 5%', () => {
    expect(computeRoomGst(999, 1, false).taxRate).toBe(5);
    expect(computeRoomGst(1000, 1, false).taxRate).toBe(5);
    expect(computeRoomGst(7500, 1, false).taxRate).toBe(5);
    expect(computeRoomGst(7501, 1, false).taxRate).toBe(18);
    expect(computeRoomGst(0, 1, false).taxRate).toBe(0);
    expect(computeRoomGst(5000, 1, true).taxRate).toBe(0);
  });

  it('B-1: derives room GST slab from billed roomBase/nights, not stored roomRatePerNight', () => {
    const res = requiredAutoGst(
      [{ txnType: 'DEBIT', sourceModule: 'ROOM_RENT', debitAmount: 7650 }],
      { roomRatePerNight: 7500, specifiedPremises: false, complimentary: false, nights: 1 }
    );
    expect(res).toHaveLength(1);
    expect(res[0].rate).toBe(18);
    expect(res[0].tax).toBe(1377);

    // 2 nights at Rs 15,000 total (Rs 7,500/night) stays at 5%
    const twoNight5 = requiredAutoGst(
      [{ txnType: 'DEBIT', sourceModule: 'ROOM_RENT', debitAmount: 15000 }],
      { roomRatePerNight: 7500, specifiedPremises: false, complimentary: false, nights: 2 }
    );
    expect(twoNight5[0].rate).toBe(5);
  });

  it('B-6: validates 15-char GSTIN pattern and mod-36 checksum', () => {
    const validCheck = computeGstinChecksum('07AAAAA0000A1Z');
    const validGstin = `07AAAAA0000A1Z${validCheck}`;
    const badCheck = validCheck === '9' ? '8' : '9';

    expect(validateGstin('02BMAPG7310Q1Z').valid).toBe(false); // 14 chars (missing checksum)
    expect(validateGstin(validGstin).valid).toBe(true); // valid checksum
    expect(validateGstin(`07AAAAA0000A1Z${badCheck}`).valid).toBe(false); // wrong checksum
    expect(validateGstin('INVALIDGSTIN123').valid).toBe(false);
  });

  it('B-3 & B-5: extracts supplier GSTIN safely and reads declared specifiedPremises', () => {
    expect(extractSupplierGstin({ taxDetails: 'Not Registered / Pending in Settings' })).toBeNull();
    expect(extractSupplierGstin({ taxDetails: '07AAAAA0000A1Z5' })).toBe('07AAAAA0000A1Z5');
    expect(extractSupplierGstin({ taxDetails: JSON.stringify({ gstin: '07AAAAA0000A1Z5', specifiedPremises: true }) })).toBe('07AAAAA0000A1Z5');
    expect(parseSpecifiedPremises(JSON.stringify({ specifiedPremises: true }))).toBe(true);
    expect(parseSpecifiedPremises(JSON.stringify({ specifiedPremises: false }))).toBe(false);
    expect(parseSpecifiedPremises('07AAAAA0000A1Z5')).toBe(false);
  });

  it('B-21: rounds final invoice total to nearest rupee per Section 170 CGST', () => {
    const inv = buildInvoiceLines(
      [
        { txnType: 'DEBIT', sourceModule: 'ROOM_RENT', debitAmount: 8175 },
        { txnType: 'DEBIT', sourceModule: 'GST', sourceRefId: 'auto-gst:ROOM', debitAmount: 408.75 },
      ],
      { roomRatePerNight: 8175, specifiedPremises: false, complimentary: false, nights: 1 }
    );
    // 8175 + 408.75 = 8583.75 -> rounded to 8584
    expect(inv.total).toBe(8584);
  });

  it('calculates calendar nights ignoring check-in/out time-of-day so Rs 17,000 over 2 nights is 18% GST', () => {
    const nights = calendarNights('2026-12-07T06:00:00', '2026-12-09T21:00:00');
    expect(nights).toBe(2);
    const res = requiredAutoGst(
      [{ txnType: 'DEBIT', sourceModule: 'ROOM_RENT', debitAmount: 17000 }],
      { roomRatePerNight: 8500, specifiedPremises: false, complimentary: false, nights }
    );
    expect(res).toHaveLength(1);
    expect(res[0].rate).toBe(18);
    expect(res[0].tax).toBe(3060);
  });
});
