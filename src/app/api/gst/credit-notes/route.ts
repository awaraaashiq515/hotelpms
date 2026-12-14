import { NextRequest } from 'next/server';
import { GST_ACCOUNTS_ROLES } from '@/lib/hotel/gst-roles';
import { prisma } from '@/lib/prisma';
import { guardSession } from '@/lib/api-guard';
import { apiResponse, apiError } from '@/lib/api-utils';
import { ensureCreditNoteTable, issueCreditNote, creditedSoFar } from '@/lib/hotel/credit-note-service';
import { checkCreditNote } from '@/lib/hotel/credit-note';


/** GET /api/gst/credit-notes?from=YYYY-MM-DD&to=YYYY-MM-DD[&invoiceId=] */
export async function GET(request: NextRequest) {
  try {
    const sp = new URL(request.url).searchParams;
    const g = await guardSession({ propertyId: sp.get('propertyId') });
    if (g.denied) return g.denied;
    await ensureCreditNoteTable();
    const lookup = sp.get('invoiceNo');
    if (lookup) {
      const inv = await prisma.invoice.findFirst({
        where: { propertyId: g.propertyId!, deletedAt: null, invoiceNo: lookup.trim() },
        select: { id: true, invoiceNo: true, invoiceDate: true, totalAmount: true, taxAmount: true, invoiceStatus: true, guest: { select: { firstName: true, lastName: true, gstNumber: true } } },
      });
      if (!inv) return apiError(new Error(`No invoice ${lookup} in this hotel`), 404);
      const credited = await creditedSoFar(prisma, inv.id);
      return apiResponse({ ...inv, credited, remaining: Math.max(0, Math.round((inv.totalAmount - credited) * 100) / 100) });
    }
    const from = sp.get('from'), to = sp.get('to'), invoiceId = sp.get('invoiceId');
    const notes = await prisma.creditNote.findMany({
      where: {
        propertyId: g.propertyId!,
        ...(invoiceId ? { invoiceId } : {}),
        ...(from || to ? { createdAt: {
          ...(from ? { gte: new Date(`${from}T00:00:00+05:30`) } : {}),
          ...(to ? { lte: new Date(`${to}T23:59:59.999+05:30`) } : {}),
        } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    const invoices = await prisma.invoice.findMany({
      where: { id: { in: [...new Set(notes.map((n: any) => n.invoiceId))] } },
      select: { id: true, invoiceNo: true, invoiceDate: true, totalAmount: true, guest: { select: { firstName: true, lastName: true, gstNumber: true } } },
    });
    const byId = new Map(invoices.map((i: any) => [i.id, i]));
    return apiResponse(notes.map((n: any) => ({ ...n, invoice: byId.get(n.invoiceId) || null })));
  } catch (error) {
    return apiError(error);
  }
}

/**
 * POST /api/gst/credit-notes  { invoiceId, amount?, reason, preview? }
 * Issues a credit note against an issued invoice (value reduced after the bill: refund,
 * cancellation, post-bill discount). Not for returning an overpayment — that is not a
 * change in the value of supply. `preview: true` only checks the amount.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const g = await guardSession({ propertyId: body.propertyId, roles: GST_ACCOUNTS_ROLES });
    if (g.denied) return g.denied;
    if (!body.invoiceId) return apiError(new Error('invoiceId is required'), 400);
    if (!String(body.reason || '').trim()) return apiError(new Error('Enter the reason for the credit note'), 400);
    await ensureCreditNoteTable();

    if (body.preview) {
      const inv = await prisma.invoice.findFirst({ where: { id: body.invoiceId, propertyId: g.propertyId!, deletedAt: null } });
      if (!inv) return apiError(new Error('Invoice not found'), 404);
      const already = await creditedSoFar(prisma, inv.id);
      const amount = Number(body.amount ?? inv.totalAmount - already);
      return apiResponse(checkCreditNote({ invoiceTotal: inv.totalAmount, alreadyCredited: already, amount, invoiceDate: inv.invoiceDate, invoiceStatus: inv.invoiceStatus }));
    }

    const note = await prisma.$transaction((tx: any) => issueCreditNote(tx, {
      propertyId: g.propertyId!, invoiceId: body.invoiceId,
      amount: body.amount !== undefined && body.amount !== null && body.amount !== '' ? Number(body.amount) : undefined,
      reason: String(body.reason).trim(),
    }));
    return apiResponse(note, `Credit note ${note.creditNoteNo} issued`, 201);
  } catch (error: any) {
    const msg = String(error?.message || '');
    const known = /cannot exceed|time limit|greater than zero|only be issued|not found/i.test(msg);
    return apiError(error, known ? 400 : 500);
  }
}
