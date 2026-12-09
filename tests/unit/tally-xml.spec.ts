import { describe, expect, it } from 'vitest';
import {
  buildCreateLedgerXml,
  buildVoucherXml,
  escapeXml,
  formatTallyDate,
  parseTallyResponse,
} from '@/lib/tally/xml';

const DEFAULT_MAP: Record<string, string> = {
  walkin: 'Walk-in Guests',
  room_revenue: 'Room Revenue',
  fnb_sales: 'Food & Beverage Sales',
  cgst: 'Output CGST',
  sgst: 'Output SGST',
  igst: 'Output IGST',
  upi: 'UPI Collections',
  round_off: 'Round Off',
};

describe('Tally XML Builder', () => {
  it('escapes XML special characters including &', () => {
    expect(escapeXml('Food & Beverage <Sales>')).toBe('Food &amp; Beverage &lt;Sales&gt;');
  });

  it('formats dates as YYYYMMDD', () => {
    expect(formatTallyDate('2026-04-01T10:00:00.000Z')).toBe('20260401');
  });

  it('builds a balanced B2C Sales voucher with Tally sign rules and REMOTEID', () => {
    const xml = buildVoucherXml(
      'GuestFlow Test Hotel',
      '000123',
      {
        voucherType: 'Sales',
        voucherNumber: 'GF-INV-1001',
        voucherDate: '2026-04-01',
        partyLedgerKey: 'walkin',
        narration: 'Folio F-5001, Room 101',
        entries: [
          { ledgerKey: 'walkin', side: 'debit', amount: 2625, isPartyLedger: true },
          { ledgerKey: 'room_revenue', side: 'credit', amount: 2000 },
          { ledgerKey: 'fnb_sales', side: 'credit', amount: 500 },
          { ledgerKey: 'cgst', side: 'credit', amount: 62.5 },
          { ledgerKey: 'sgst', side: 'credit', amount: 62.5 },
        ],
      },
      DEFAULT_MAP,
    );

    expect(xml).toContain('REMOTEID="GF-POST-000123"');
    expect(xml).toContain('<LEDGERNAME>Food &amp; Beverage Sales</LEDGERNAME>');
    expect(xml).toContain('<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>');
    expect(xml).toContain('<AMOUNT>-2625.00</AMOUNT>');
    expect(xml).toContain('<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>');
    expect(xml).toContain('<AMOUNT>2000.00</AMOUNT>');
    expect(xml).toContain('<AMOUNT>62.50</AMOUNT>');
  });

  it('auto-adds Round Off entry when paise difference <= 1', () => {
    const xml = buildVoucherXml(
      'GuestFlow Test Hotel',
      '000125',
      {
        voucherType: 'Sales',
        voucherNumber: 'GF-INV-1002',
        voucherDate: '2026-04-02',
        partyLedgerKey: 'walkin',
        narration: 'Rounding test',
        entries: [
          { ledgerKey: 'walkin', side: 'debit', amount: 1000, isPartyLedger: true },
          { ledgerKey: 'room_revenue', side: 'credit', amount: 999.51 },
        ],
      },
      DEFAULT_MAP,
    );

    expect(xml).toContain('<LEDGERNAME>Round Off</LEDGERNAME>');
    expect(xml).toContain('<AMOUNT>0.49</AMOUNT>');
  });

  it('builds corporate ledger creation XML with GSTIN', () => {
    const xml = buildCreateLedgerXml('GuestFlow Test Hotel', {
      ledgerName: 'ABC Pvt Ltd',
      parentGroup: 'Sundry Debtors',
      stateName: 'Punjab',
      gstRegistrationType: 'Regular',
      partyGstin: '03AAAAA0000A1Z5',
    });

    expect(xml).toContain('<LEDGER NAME="ABC Pvt Ltd" ACTION="Create">');
    expect(xml).toContain('<PARTYGSTIN>03AAAAA0000A1Z5</PARTYGSTIN>');
  });

  it('parses Tally success and error XML responses', () => {
    const okRes = parseTallyResponse(
      '<RESPONSE><CREATED>1</CREATED><ALTERED>0</ALTERED><IGNORED>0</IGNORED><ERRORS>0</ERRORS><LASTVCHID>87</LASTVCHID></RESPONSE>',
    );
    expect(okRes).toEqual({
      ok: true,
      created: 1,
      altered: 0,
      ignored: 0,
      errors: 0,
      lastVchId: '87',
      lineError: null,
    });

    const errRes = parseTallyResponse(
      '<RESPONSE><CREATED>0</CREATED><ERRORS>1</ERRORS><LINEERROR>Ledger "Walk-in" does not exist</LINEERROR></RESPONSE>',
    );
    expect(errRes.ok).toBe(false);
    expect(errRes.errors).toBe(1);
    expect(errRes.lineError).toContain('does not exist');
  });
});
