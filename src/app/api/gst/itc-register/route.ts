import { NextRequest } from 'next/server';
import { GST_ACCOUNTS_ROLES } from '@/lib/hotel/gst-roles';
import { guardSession } from '@/lib/api-guard';
import { apiResponse, apiError } from '@/lib/api-utils';
import { istPeriod } from '@/lib/hotel/gstr1-export';
import { collectOutwardDocs, turnoverSplit } from '@/lib/hotel/gst-period';
import { itcForPeriod } from '@/lib/hotel/itc';
import { listBills } from '@/lib/hotel/purchase-gst-store';

/**
 * GET /api/gst/itc-register?month=12&year=2026
 * ITC register for the month (credit per bill, Rule 42/43 reversal) and GSTR-3B working data
 * (3.1 outward supplies, 4 ITC). Working data for review — not a filed return.
 */
export async function GET(request: NextRequest) {
  try {
    const sp = new URL(request.url).searchParams;
    const g = await guardSession({ propertyId: sp.get('propertyId'), roles: GST_ACCOUNTS_ROLES });
    if (g.denied) return g.denied;
    const month = sp.get('month'), year = sp.get('year');
    if (!month || !year) return apiError(new Error('month and year are required'), 400);
    const period = istPeriod({ month, year });

    const docs = await collectOutwardDocs(g.propertyId!, period.start, period.end);
    const turnover = turnoverSplit(docs);
    // Bills of the month, plus common capital goods of the last 60 months (Rule 43)
    const sixtyMonthsAgo = new Date(period.start); sixtyMonthsAgo.setUTCMonth(sixtyMonthsAgo.getUTCMonth() - 60);
    const bills = (await listBills(g.propertyId!, sixtyMonthsAgo, period.end))
      .filter((b) => new Date(b.billDate) >= period.start || (b.category === 'CAPITAL_GOODS' && b.usage === 'COMMON'));
    const reg = itcForPeriod(bills, { start: period.start, end: period.end }, turnover);

    const sumBy = (pick: (l: any) => number) => Math.round(reg.lines.reduce((a, l) => a + pick(l), 0) * 100) / 100;
    const gstr3b = {
      '3.1(a) Outward taxable supplies': turnover.taxableWithTax,
      '3.1(c) Nil rated / exempt': turnover.nilExempt,
      '3.1(e) Non-GST supplies': turnover.nonGst,
      '4(A)(5) All other ITC': {
        cgst: sumBy((l) => (l.category === 'CAPITAL_GOODS' && l.itc.status === 'COMMON') ? l.itc.cgst / 60 : l.itc.cgst),
        sgst: sumBy((l) => (l.category === 'CAPITAL_GOODS' && l.itc.status === 'COMMON') ? l.itc.sgst / 60 : l.itc.sgst),
        igst: sumBy((l) => (l.category === 'CAPITAL_GOODS' && l.itc.status === 'COMMON') ? l.itc.igst / 60 : l.itc.igst),
      },
      '4(B)(1) Reversal — Rules 42 & 43': Math.round((reg.reversal42 + reg.reversal43) * 100) / 100,
      '4(D) Ineligible ITC (not claimed)': reg.ineligible,
      'Net ITC available': reg.net,
    };
    return apiResponse({ period: period.fp, turnover, ...reg, gstr3b,
      note: 'Working data for review by your CA. Reversal ratio = (5%-without-ITC + exempt + non-GST turnover) ÷ total turnover of the month; Rule 42 also needs a yearly true-up.' });
  } catch (error) {
    return apiError(error);
  }
}
