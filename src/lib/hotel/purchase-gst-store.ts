/**
 * Purchase GST bills (supplier tax invoices) for ITC — raw SQL table, created on first use,
 * because production has no migration step (adding a Prisma model would break every deploy
 * until someone ran `prisma db push`). The table stands alone: nothing else depends on it.
 */
import { randomUUID } from 'crypto';
import { pgExecute, pgQuery } from '@/lib/pg-raw';
import { financialYear } from '@/lib/time';
import { BLOCKED_REASONS, PurchaseCategory, PurchaseUsage, r2 } from '@/lib/hotel/itc';
import { validateGstin } from '@/lib/hotel/gst-validation';

let ready = false;
export async function ensurePurchaseGstTable() {
  if (ready) return;
  await pgExecute(`CREATE TABLE IF NOT EXISTS "GstPurchaseBill" (
    "id" TEXT PRIMARY KEY,
    "propertyId" TEXT NOT NULL,
    "supplierName" TEXT NOT NULL,
    "supplierGstin" TEXT,
    "billNo" TEXT NOT NULL,
    "billDate" TIMESTAMP(3) NOT NULL,
    "fy" TEXT NOT NULL,
    "taxable" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cgst" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sgst" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "igst" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cess" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "category" TEXT NOT NULL DEFAULT 'GOODS',
    "usage" TEXT NOT NULL DEFAULT 'COMMON',
    "sameLine" BOOLEAN NOT NULL DEFAULT FALSE,
    "blockedReason" TEXT,
    "notes" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3)
  )`);
  await pgExecute(`CREATE INDEX IF NOT EXISTS "GstPurchaseBill_property_date_idx" ON "GstPurchaseBill"("propertyId", "billDate")`);
  // One bill per supplier GSTIN + bill number + FY (duplicate purchase invoices)
  await pgExecute(`CREATE UNIQUE INDEX IF NOT EXISTS "GstPurchaseBill_dup_key" ON "GstPurchaseBill"
    ("propertyId", UPPER(COALESCE("supplierGstin", "supplierName")), UPPER(REGEXP_REPLACE("billNo", '[^A-Za-z0-9]', '', 'g')), "fy") WHERE "deletedAt" IS NULL`);
  ready = true;
}

const CATEGORIES: PurchaseCategory[] = ['GOODS', 'SERVICES', 'CAPITAL_GOODS'];
const USAGES: PurchaseUsage[] = ['ROOMS_5', 'ROOMS_18', 'RESTAURANT_5', 'RESTAURANT_18', 'OTHER_TAXABLE', 'COMMON', 'NON_BUSINESS'];

export interface BillInput {
  supplierName: string; supplierGstin?: string | null; billNo: string; billDate: string;
  taxable: number; cgst?: number; sgst?: number; igst?: number; cess?: number; total?: number;
  category?: string; usage?: string; sameLine?: boolean; blockedReason?: string | null; notes?: string | null;
}

/** Validates and normalises a bill. Returns warnings that do not stop saving. */
export function normaliseBill(b: BillInput, hotelStateCode?: string | null): { bill?: any; error?: string; warnings: string[] } {
  const warnings: string[] = [];
  const supplierName = String(b.supplierName || '').trim();
  const billNo = String(b.billNo || '').trim();
  if (!supplierName) return { error: 'Supplier name is required', warnings };
  if (!billNo) return { error: 'Supplier bill number is required', warnings };
  if (billNo.length > 16) warnings.push('Bill numbers on tax invoices are at most 16 characters (Rule 46) — check it.');
  const date = new Date(`${String(b.billDate).slice(0, 10)}T12:00:00+05:30`);
  if (isNaN(date.getTime())) return { error: 'Bill date is not valid', warnings };
  // G-32: compare calendar days in IST (a bill dated today is stored at 12:00 IST and was
  // rejected as "in the future" before noon)
  const todayIst = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  if (String(b.billDate).slice(0, 10) > todayIst) return { error: 'Bill date is in the future', warnings };
  let gstin: string | null = null;
  if (String(b.supplierGstin || '').trim()) {
    const v = validateGstin(String(b.supplierGstin));
    if (!v.valid) return { error: v.error || 'Supplier GSTIN is not valid', warnings };
    gstin = v.normalized;
  } else warnings.push('No supplier GSTIN — no ITC can be taken on this bill.');
  const taxable = r2(Number(b.taxable) || 0), cgst = r2(Number(b.cgst) || 0), sgst = r2(Number(b.sgst) || 0), igst = r2(Number(b.igst) || 0), cess = r2(Number(b.cess) || 0);
  if (taxable < 0 || cgst < 0 || sgst < 0 || igst < 0 || cess < 0) return { error: 'Amounts cannot be negative', warnings };
  if ((cgst || sgst) && igst) return { error: 'A bill has either CGST + SGST (same State) or IGST (other State), not both', warnings };
  if (Math.abs(cgst - sgst) > 0.05) warnings.push('CGST and SGST are normally equal — check the bill.');
  if (gstin && hotelStateCode) {
    const same = gstin.slice(0, 2) === String(hotelStateCode).padStart(2, '0');
    if (same && igst) warnings.push('Supplier is in your State but the bill charges IGST — usually CGST + SGST.');
    if (!same && (cgst || sgst)) warnings.push('Supplier is in another State but the bill charges CGST + SGST — usually IGST.');
  }
  const total = r2(Number(b.total) || taxable + cgst + sgst + igst + cess);
  if (Math.abs(total - (taxable + cgst + sgst + igst + cess)) > 1) warnings.push('Bill total does not equal taxable value + tax.');
  const category = CATEGORIES.includes(b.category as any) ? b.category : 'GOODS';
  const usage = USAGES.includes(b.usage as any) ? b.usage : 'COMMON';
  const blockedReason = b.blockedReason && BLOCKED_REASONS[b.blockedReason] ? b.blockedReason : null;
  return {
    bill: { supplierName, supplierGstin: gstin, billNo, billDate: date, fy: financialYear(date), taxable, cgst, sgst, igst, cess, total,
      category, usage, sameLine: Boolean(b.sameLine), blockedReason, notes: b.notes ? String(b.notes).slice(0, 500) : null },
    warnings,
  };
}

export async function listBills(propertyId: string, from?: Date, to?: Date): Promise<any[]> {
  await ensurePurchaseGstTable();
  const rows = await pgQuery<any[]>(
    `SELECT * FROM "GstPurchaseBill" WHERE "propertyId" = $1 AND "deletedAt" IS NULL
       AND ($2::timestamp IS NULL OR "billDate" >= $2::timestamp) AND ($3::timestamp IS NULL OR "billDate" <= $3::timestamp)
     ORDER BY "billDate" DESC, "createdAt" DESC LIMIT 2000`,
    propertyId, from ? from.toISOString() : null, to ? to.toISOString() : null,
  );
  return rows.map((r) => ({ ...r, taxable: Number(r.taxable), cgst: Number(r.cgst), sgst: Number(r.sgst), igst: Number(r.igst), cess: Number(r.cess), total: Number(r.total) }));
}

export async function createBill(propertyId: string, bill: any, user?: string | null) {
  await ensurePurchaseGstTable();
  const id = randomUUID();
  try {
    await pgExecute(
      `INSERT INTO "GstPurchaseBill" ("id","propertyId","supplierName","supplierGstin","billNo","billDate","fy","taxable","cgst","sgst","igst","cess","total","category","usage","sameLine","blockedReason","notes","createdBy")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
      id, propertyId, bill.supplierName, bill.supplierGstin, bill.billNo, bill.billDate, bill.fy, bill.taxable, bill.cgst, bill.sgst, bill.igst, bill.cess, bill.total,
      bill.category, bill.usage, bill.sameLine, bill.blockedReason, bill.notes, user || null,
    );
  } catch (e: any) {
    if (/GstPurchaseBill_dup_key|duplicate key|23505|already exists|unique constraint/i.test(String(e?.message) + " " + JSON.stringify(e?.meta || {}))) throw new Error(`Bill ${bill.billNo} from this supplier is already entered for FY ${bill.fy}.`);
    throw e;
  }
  return id;
}

export async function updateBill(propertyId: string, id: string, bill: any) {
  await ensurePurchaseGstTable();
  try {
    return await pgExecute(
      `UPDATE "GstPurchaseBill" SET "supplierName"=$3,"supplierGstin"=$4,"billNo"=$5,"billDate"=$6,"fy"=$7,"taxable"=$8,"cgst"=$9,"sgst"=$10,"igst"=$11,"cess"=$12,"total"=$13,
         "category"=$14,"usage"=$15,"sameLine"=$16,"blockedReason"=$17,"notes"=$18,"updatedAt"=CURRENT_TIMESTAMP
       WHERE "id"=$1 AND "propertyId"=$2 AND "deletedAt" IS NULL`,
      id, propertyId, bill.supplierName, bill.supplierGstin, bill.billNo, bill.billDate, bill.fy, bill.taxable, bill.cgst, bill.sgst, bill.igst, bill.cess, bill.total,
      bill.category, bill.usage, bill.sameLine, bill.blockedReason, bill.notes,
    );
  } catch (e: any) {
    if (/GstPurchaseBill_dup_key|duplicate key|23505|already exists|unique constraint/i.test(String(e?.message) + " " + JSON.stringify(e?.meta || {}))) throw new Error(`Bill ${bill.billNo} from this supplier is already entered for FY ${bill.fy}.`);
    throw e;
  }
}

/** Soft delete: the row stays for the audit trail. */
export async function deleteBill(propertyId: string, id: string) {
  await ensurePurchaseGstTable();
  return pgExecute(`UPDATE "GstPurchaseBill" SET "deletedAt"=CURRENT_TIMESTAMP WHERE "id"=$1 AND "propertyId"=$2 AND "deletedAt" IS NULL`, id, propertyId);
}
