/**
 * tests/integration/gst.phase2.spec.ts
 * GST audit (Dec 2026) against a real PostgreSQL database: credit notes, purchase-bill ITC
 * store, outward documents for GSTR-1 / Rule 42 / GSTR-3B, prior-year specified premises,
 * and the raw-SQL tables that production creates on first use.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { prisma } from '@/lib/prisma';
import { pgQuery } from '@/lib/pg-raw';
import { ensureCreditNoteTable, issueCreditNote, nextCreditNoteNo, invoiceRateLines, creditedSoFar } from '@/lib/hotel/credit-note-service';
import { ensurePurchaseGstTable, normaliseBill, createBill, listBills, deleteBill, updateBill } from '@/lib/hotel/purchase-gst-store';
import { collectOutwardDocs, turnoverSplit } from '@/lib/hotel/gst-period';
import { buildGstr1 } from '@/lib/hotel/gstr1-export';
import { computeItc, itcForPeriod } from '@/lib/hotel/itc';
import { computePriorYearMaxRate, refreshSpecifiedPremises } from '@/lib/hotel/fnb-tax-server';
import { financialYear } from '@/lib/time';

const TAG = `GSTIT-${Date.now()}`;
let propertyId = '';
let otherPropertyId = '';
const invoiceIds: string[] = [];
let originalTaxDetails: string | null = null;

async function makeInvoice(pid: string, no: string, items: any[], extra: any = {}) {
  const total = items.reduce((s, i) => s + (i.taxable || 0) + (i.cgst || 0) + (i.sgst || 0), 0);
  const inv = await prisma.invoice.create({
    data: {
      propertyId: pid, invoiceNo: no, totalAmount: Math.round(total * 100) / 100, paymentStatus: 'PAID', invoiceStatus: 'SETTLED',
      invoiceDate: new Date(), ...extra,
      items: { create: items.map((i) => ({ description: i.description || 'Room', qty: 1, unitPrice: i.taxable, totalAmount: i.taxable, taxAmount: (i.cgst || 0) + (i.sgst || 0), ...i })) },
    } as any,
  });
  invoiceIds.push(inv.id);
  return inv;
}

beforeAll(async () => {
  const props = await prisma.property.findMany({ select: { id: true, taxDetails: true }, take: 2, orderBy: { createdAt: 'asc' } });
  propertyId = props[0].id;
  otherPropertyId = props[1]?.id || props[0].id;
  originalTaxDetails = props[0].taxDetails ?? null;
  await ensureCreditNoteTable();
  await ensurePurchaseGstTable();
});

afterAll(async () => {
  await prisma.creditNote.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
  await prisma.invoiceItem.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
  await prisma.invoice.deleteMany({ where: { id: { in: invoiceIds } } });
  await pgQuery(`DELETE FROM "GstPurchaseBill" WHERE "notes" = $1`, TAG);
  await prisma.property.update({ where: { id: propertyId }, data: { taxDetails: originalTaxDetails } });
});

describe('[GST-CN] Credit notes on PostgreSQL', () => {
  it('[GST-CN-01] the old global unique number is replaced by a per-property unique index', async () => {
    const idx = await pgQuery<any[]>(`SELECT indexname FROM pg_indexes WHERE tablename = 'CreditNote'`);
    const names = idx.map((r) => r.indexname);
    expect(names).toContain('CreditNote_propertyId_creditNoteNo_key');
    expect(names).not.toContain('CreditNote_creditNoteNo_key');
  });

  it('[GST-CN-02] issues pro-rata notes with FY numbering, and refuses more than the invoice', async () => {
    const inv = await makeInvoice(propertyId, `${TAG}-1`, [
      { taxable: 5000, cgst: 125, sgst: 125, sacCode: '996311', status: 'NORMAL' },
      { taxable: 10000, cgst: 900, sgst: 900, sacCode: '996311', status: 'NORMAL' },
    ]);
    const lines = await invoiceRateLines(prisma, inv);
    expect(lines.map((l) => [l.rate, l.taxable])).toEqual(expect.arrayContaining([[5, 5000], [18, 10000]]));

    const n1 = await prisma.$transaction((tx: any) => issueCreditNote(tx, { propertyId, invoiceId: inv.id, amount: 1705, reason: `${TAG} partial` }));
    expect(n1.creditNoteNo).toMatch(new RegExp(`^CN/${financialYear()}/\\d{4}$`));
    expect(n1.taxAmount).toBe(205);
    const n2 = await prisma.$transaction((tx: any) => issueCreditNote(tx, { propertyId, invoiceId: inv.id, reason: `${TAG} rest` }));
    expect(n2.amount).toBe(15345);
    expect(Number(n2.creditNoteNo.split('/').pop())).toBe(Number(n1.creditNoteNo.split('/').pop()) + 1);
    expect(await creditedSoFar(prisma, inv.id)).toBe(17050);
    await expect(prisma.$transaction((tx: any) => issueCreditNote(tx, { propertyId, invoiceId: inv.id, amount: 1, reason: 'too much' }))).rejects.toThrow(/cannot exceed/);
  });

  it('[GST-CN-03] two hotels can both have note number 1 of the year (G-28)', async () => {
    if (otherPropertyId === propertyId) return;
    const inv = await makeInvoice(otherPropertyId, `${TAG}-2`, [{ taxable: 1000, cgst: 25, sgst: 25, sacCode: '996311', status: 'NORMAL' }]);
    const no = await nextCreditNoteNo(prisma, otherPropertyId);
    const n = await prisma.$transaction((tx: any) => issueCreditNote(tx, { propertyId: otherPropertyId, invoiceId: inv.id, amount: 105, reason: TAG }));
    expect(n.creditNoteNo).toBe(no);
  });

  it('[GST-CN-04] void invoices cannot be credited', async () => {
    const inv = await makeInvoice(propertyId, `${TAG}-3`, [{ taxable: 1000, cgst: 25, sgst: 25, sacCode: '996311' }], { invoiceStatus: 'VOID' });
    await expect(prisma.$transaction((tx: any) => issueCreditNote(tx, { propertyId, invoiceId: inv.id, reason: TAG }))).rejects.toThrow(/issued tax invoice/);
  });
});

describe('[GST-OUT] Outward documents feed GSTR-1, Rule 42 and GSTR-3B', () => {
  it('[GST-OUT-01] the period collects invoices and credit notes; totals net the notes', async () => {
    const start = new Date(Date.now() - 3600_000), end = new Date(Date.now() + 3600_000);
    const docs = (await collectOutwardDocs(propertyId, start, end)).filter((d) => d.docNo.startsWith(TAG) || d.noteOf?.invoiceNo?.startsWith(TAG));
    const inv1 = docs.find((d) => d.docNo === `${TAG}-1`)!;
    expect(inv1.lines.reduce((s, l) => s + l.tax, 0)).toBe(2050);
    const notes = docs.filter((d) => d.noteOf?.invoiceNo === `${TAG}-1`);
    expect(notes).toHaveLength(2);
    expect(docs.find((d) => d.docNo === `${TAG}-3`)).toBeUndefined(); // VOID is not turnover
    const t = turnoverSplit([inv1, ...notes]);
    expect(t.withItc).toBe(0); // fully credited
    expect(t.noItc).toBe(0);
    const { json } = buildGstr1([inv1, ...notes], { gstin: '02ABCDE1234F1Z5', stateCode: '02', fp: '122026' }) as any;
    expect(json.doc_issue.doc_det[1]).toMatchObject({ doc_num: 5 });
  });
});

describe('[GST-ITC] Purchase bills table (created on first use)', () => {
  const base = { supplierName: 'Himachal Linen Co', supplierGstin: '02AAACH7409R1ZD', billDate: new Date().toISOString().slice(0, 10), taxable: 10000, cgst: 900, sgst: 900, category: 'GOODS', usage: 'COMMON', notes: TAG };

  it('[GST-ITC-01] validates the GSTIN checksum and tax heads', () => {
    expect(normaliseBill({ ...base, supplierGstin: '02AAACH7409R1Z0', billNo: 'X' } as any, '02').error).toMatch(/checksum/i);
    expect(normaliseBill({ ...base, igst: 1800, billNo: 'X' } as any, '02').error).toMatch(/not both/);
  });

  it('[GST-ITC-02] saves, lists, blocks duplicates (LC/0045 = LC-0045), updates and soft-deletes', async () => {
    const ok = normaliseBill({ ...base, billNo: 'LC/0045' } as any, '02');
    expect(ok.error).toBeUndefined();
    const id = await createBill(propertyId, ok.bill, 'test');
    const dup = normaliseBill({ ...base, billNo: 'LC-0045' } as any, '02').bill;
    await expect(createBill(propertyId, dup, 'test')).rejects.toThrow(/already entered/);
    const rows = (await listBills(propertyId)).filter((b) => b.notes === TAG);
    expect(rows).toHaveLength(1);
    expect(computeItc(rows[0])).toMatchObject({ status: 'COMMON', cgst: 900 });
    expect(await updateBill(propertyId, id, { ...ok.bill, usage: 'ROOMS_18' })).toBe(1);
    expect(await deleteBill(propertyId, id)).toBe(1);
    expect((await listBills(propertyId)).filter((b) => b.notes === TAG)).toHaveLength(0);
  });

  it('[GST-ITC-03] register for the month reads the table without SQL errors', async () => {
    const bills = await listBills(propertyId, new Date(Date.now() - 86400_000 * 31), new Date());
    const r = itcForPeriod(bills, { start: new Date(Date.now() - 86400_000 * 31), end: new Date() }, { withItc: 1, noItc: 1, exempt: 0 });
    expect(r.ratio).toBe(0.5);
  });
});

describe('[GST-SP] Specified premises from last FY (G-05)', () => {
  it('[GST-SP-01] prior-year query runs on PostgreSQL and the result is cached in taxDetails', async () => {
    const max = await computePriorYearMaxRate(propertyId, financialYear());
    expect(max).toBeGreaterThanOrEqual(0);
    const st = await refreshSpecifiedPremises(propertyId);
    expect(st.fy).toBe(financialYear());
    expect(st.specified).toBe(max > 7500 || st.declared);
    const p = await prisma.property.findUnique({ where: { id: propertyId }, select: { taxDetails: true } });
    expect(JSON.parse(p!.taxDetails!).specifiedPremisesAuto.maxRate).toBe(max);
  });
});
