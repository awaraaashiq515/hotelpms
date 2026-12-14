import { NextRequest } from 'next/server';
import { GST_ACCOUNTS_ROLES } from '@/lib/hotel/gst-roles';
import { guardSession } from '@/lib/api-guard';
import { apiResponse, apiError } from '@/lib/api-utils';
import { istPeriod } from '@/lib/hotel/gstr1-export';
import { matchGstr2b, parseGstr2b } from '@/lib/hotel/itc';
import { listBills } from '@/lib/hotel/purchase-gst-store';

/**
 * POST /api/gst/gstr2b-match  { json: <GSTR-2B JSON from the GST portal>, month?, year? }
 * Matches the supplier invoices in 2B with the bills entered here. Nothing is stored.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const g = await guardSession({ propertyId: body.propertyId, roles: GST_ACCOUNTS_ROLES });
    if (g.denied) return g.denied;
    const json = typeof body.json === 'string' ? JSON.parse(body.json) : body.json;
    if (!json) return apiError(new Error('Upload the GSTR-2B JSON file'), 400);
    const rtnprd = String(json?.data?.rtnprd || json?.rtnprd || '');
    const month = body.month || (rtnprd.length === 6 ? rtnprd.slice(0, 2) : null);
    const year = body.year || (rtnprd.length === 6 ? rtnprd.slice(2) : null);
    if (!month || !year) return apiError(new Error('Could not read the return period from the file; choose the month'), 400);
    const gstin = String(json?.data?.gstin || json?.gstin || '');
    const period = istPeriod({ month, year });
    const twoB = parseGstr2b(json);
    const bills = await listBills(g.propertyId!, period.start, period.end);
    const rows = matchGstr2b(bills, twoB);
    const count = (s: string) => rows.filter((r) => r.status === s).length;
    return apiResponse({
      period: period.fp, gstin, invoicesIn2B: twoB.length, billsInBooks: bills.length,
      summary: { matched: count('MATCHED'), mismatch: count('AMOUNT_MISMATCH'), booksOnly: count('IN_BOOKS_ONLY'), twoBOnly: count('IN_2B_ONLY') },
      rows,
      note: 'Bills in your books but not in 2B: the supplier has not filed them yet — ITC cannot be taken until they appear (s.16(2)(aa)).',
    });
  } catch (error: any) {
    return apiError(error, error instanceof SyntaxError ? 400 : 500);
  }
}
