/**
 * Credit notes — database side (see credit-note.ts for the rules).
 */
import { lockInTx } from '@/lib/db-lock';
import { prisma } from '@/lib/prisma';
import { pgExecute } from '@/lib/pg-raw';
import { financialYear } from '@/lib/time';
import { checkCreditNote, creditNoteLines, r2 } from '@/lib/hotel/credit-note';
import { hotelInvoiceLines, posOrderLines, hasSaleTimeTax, RateLine } from '@/lib/hotel/gstr1-export';

let ready = false;
/**
 * Production has no migration step, so the table and the per-property unique number
 * (G-28: was unique across ALL hotels, so a second hotel's CN/…/00001 would fail) are
 * made sure of here. Each statement is idempotent.
 */
export async function ensureCreditNoteTable() {
  if (ready) return;
  await pgExecute(`CREATE TABLE IF NOT EXISTS "CreditNote" (
    "id" TEXT PRIMARY KEY, "propertyId" TEXT NOT NULL, "creditNoteNo" TEXT NOT NULL, "invoiceId" TEXT NOT NULL,
    "folioId" TEXT, "guestId" TEXT, "amount" DOUBLE PRECISION NOT NULL, "taxAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'ISSUED', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  try { await pgExecute(`ALTER TABLE "CreditNote" DROP CONSTRAINT IF EXISTS "CreditNote_creditNoteNo_key"`); } catch {}
  try { await pgExecute(`DROP INDEX IF EXISTS "CreditNote_creditNoteNo_key"`); } catch {}
  await pgExecute(`CREATE UNIQUE INDEX IF NOT EXISTS "CreditNote_propertyId_creditNoteNo_key" ON "CreditNote"("propertyId", "creditNoteNo")`);
  await pgExecute(`CREATE INDEX IF NOT EXISTS "CreditNote_propertyId_idx" ON "CreditNote"("propertyId")`);
  await pgExecute(`CREATE INDEX IF NOT EXISTS "CreditNote_invoiceId_idx" ON "CreditNote"("invoiceId")`);
  ready = true;
}

/** Next number in the hotel's own FY series: CN/2026-27/0001 (same style as INV/2026-27/0001). */
export async function nextCreditNoteNo(db: any, propertyId: string): Promise<string> {
  const prefix = `CN/${financialYear()}/`;
  // Held until the transaction ends: two credit notes at the same moment never share a number
  await lockInTx(db, 'doc-no', 'CN', propertyId);
  const notes = await db.creditNote.findMany({ where: { propertyId, creditNoteNo: { startsWith: prefix } }, select: { creditNoteNo: true } });
  const seq = notes.reduce((max: number, n: any) => Math.max(max, parseInt(String(n.creditNoteNo).split('/').pop() || '0', 10) || 0), 0) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

/** Per-rate lines of an invoice, the same way GSTR-1 reads them. */
export async function invoiceRateLines(db: any, invoice: any): Promise<RateLine[]> {
  const items = invoice.items || (await db.invoiceItem.findMany({ where: { invoiceId: invoice.id } }));
  if (!invoice.posOrderId || hasSaleTimeTax(items)) return hotelInvoiceLines(items);
  const order = await db.posOrder.findFirst({
    where: { id: invoice.posOrderId },
    include: { items: { include: { product: { select: { hsnCode: true, name: true, taxType: true } } } } },
  });
  return order ? posOrderLines(order) : hotelInvoiceLines(items);
}

export async function creditedSoFar(db: any, invoiceId: string): Promise<number> {
  const agg = await db.creditNote.aggregate({ where: { invoiceId, status: 'ISSUED' }, _sum: { amount: true } });
  return Number(agg?._sum?.amount) || 0;
}

/**
 * Issues a credit note for `amount` (tax-inclusive; omit for the whole remaining invoice).
 * Throws with a plain message when the amount, the invoice or the time limit does not allow it.
 */
export async function issueCreditNote(db: any, opts: { propertyId: string; invoiceId: string; amount?: number; reason: string }) {
  await ensureCreditNoteTable();
  const invoice = await db.invoice.findFirst({ where: { id: opts.invoiceId, propertyId: opts.propertyId, deletedAt: null }, include: { items: true } });
  if (!invoice) throw new Error('Invoice not found');
  const already = await creditedSoFar(db, invoice.id);
  const amount = r2(opts.amount ?? Math.max(0, invoice.totalAmount - already));
  const check = checkCreditNote({ invoiceTotal: invoice.totalAmount, alreadyCredited: already, amount, invoiceDate: invoice.invoiceDate, invoiceStatus: invoice.invoiceStatus });
  if (!check.ok) throw new Error(check.error);
  const lines = creditNoteLines(await invoiceRateLines(db, invoice), invoice.totalAmount, amount);
  const taxAmount = r2(lines.reduce((s, l) => s + l.tax, 0));
  const creditNoteNo = await nextCreditNoteNo(db, opts.propertyId);
  return db.creditNote.create({
    data: {
      propertyId: opts.propertyId, creditNoteNo, invoiceId: invoice.id, folioId: invoice.folioId || null, guestId: invoice.guestId || null,
      amount, taxAmount, reason: String(opts.reason || 'Credit note').slice(0, 500), status: 'ISSUED',
    },
  });
}
