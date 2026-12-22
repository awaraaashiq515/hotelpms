import { NextRequest } from 'next/server';
import { apiResponse, apiError } from '@/lib/api-utils';
import { guardRequest } from '@/lib/api-guard';
import { collectOutwardDocs } from '@/lib/hotel/gst-period';

export async function GET(request: NextRequest) {
  try {
    const guard = await guardRequest(request);
    if (guard.denied) return guard.denied;
    if (!guard.propertyId) return apiError(new Error('Select a hotel first.'), 400);

    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');

    if (!startDate || !endDate) {
      return apiError(new Error('Start and End dates are required (YYYY-MM-DD)'), 400);
    }

    const start = new Date(startDate + 'T00:00:00');
    const end = new Date(endDate + 'T23:59:59.999');

    // Same documents as GSTR-1 and GSTR-3B: every issued bill, paid or not (tax is due on issue),
    // food charged to a room only once (on the hotel invoice), credit notes subtracted.
    const docs = await collectOutwardDocs(guard.propertyId, start, end);
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const rows = docs.map((d) => {
      const sign = d.noteOf ? -1 : 1;
      return {
        source: d.source, no: d.docNo, date: d.date,
        subtotal: r2(sign * d.lines.reduce((t, l) => t + l.taxable, 0)),
        taxAmount: r2(sign * d.lines.reduce((t, l) => t + l.tax, 0)),
        total: r2(sign * d.total),
      };
    });
    const totalTaxable = r2(rows.reduce((t, r) => t + r.subtotal, 0));
    const totalTax = r2(rows.reduce((t, r) => t + r.taxAmount, 0));

    return apiResponse({
      summary: { totalTaxable, totalTax, combinedTotal: r2(totalTaxable + totalTax) },
      posOrders: rows.filter((r) => r.source === 'POS')
        .map((r) => ({ orderNo: r.no, subtotal: r.subtotal, taxAmount: r.taxAmount, grandTotal: r.total, createdAt: r.date })),
      invoices: rows.filter((r) => r.source !== 'POS')
        .map((r) => ({ invoiceNo: r.no, subtotal: r.subtotal, taxAmount: r.taxAmount, totalAmount: r.total, invoiceDate: r.date })),
    });
  } catch (error) {
    return apiError(error);
  }
}
