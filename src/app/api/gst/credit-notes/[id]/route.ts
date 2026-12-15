import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { guardSession } from '@/lib/api-guard';
import { apiResponse, apiError } from '@/lib/api-utils';
import { ensureCreditNoteTable, invoiceRateLines } from '@/lib/hotel/credit-note-service';
import { creditNoteLines } from '@/lib/hotel/credit-note';
import { splitIntraState } from '@/lib/hotel/gstr1-export';
import { extractSupplierGstin } from '@/lib/hotel/gst-validation';

/** GET /api/gst/credit-notes/:id — everything needed to print the credit note (Rule 53). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const g = await guardSession({});
    if (g.denied) return g.denied;
    await ensureCreditNoteTable();
    const { id } = await params;
    const note = await prisma.creditNote.findFirst({ where: { id, propertyId: g.propertyId! } });
    if (!note) return apiError(new Error('Credit note not found'), 404);
    const invoice = await prisma.invoice.findFirst({
      where: { id: note.invoiceId },
      include: { items: true, guest: true, folio: { select: { reservation: { select: { gstNumber: true, companyName: true } } } } },
    });
    const property = await prisma.property.findFirst({ where: { id: g.propertyId! }, include: { organization: { select: { gstNumber: true, legalName: true, name: true } } } });
    const lines = invoice ? creditNoteLines(await invoiceRateLines(prisma, invoice), invoice.totalAmount, note.amount) : [];
    return apiResponse({
      note,
      supplier: {
        name: (property as any)?.organization?.legalName || property?.name, address: [property?.address, property?.city, property?.state].filter(Boolean).join(', '),
        gstin: extractSupplierGstin(property as any), stateCode: property?.stateCode,
      },
      recipient: (() => {
        // Rule 53(1A)(c): name, address and GSTIN (if registered) of the recipient.
        const gstin = (invoice as any)?.folio?.reservation?.gstNumber || invoice?.guest?.gstNumber || null;
        const person = [invoice?.guest?.firstName, invoice?.guest?.lastName].filter(Boolean).join(' ');
        const company = (invoice as any)?.folio?.reservation?.companyName || null;
        return {
          name: (gstin && company) ? company : (person || company || 'Guest'),
          attention: (gstin && company && person) ? person : null,
          address: invoice?.guest?.address || null,
          gstin,
        };
      })(),
      invoice: invoice ? { invoiceNo: invoice.invoiceNo, invoiceDate: invoice.invoiceDate, totalAmount: invoice.totalAmount } : null,
      lines: lines.map((l) => ({ ...l, ...(l.rate > 0 ? splitIntraState(l.tax) : { camt: 0, samt: 0 }) })),
    });
  } catch (error) {
    return apiError(error);
  }
}
