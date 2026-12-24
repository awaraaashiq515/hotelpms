import { prisma } from '@/lib/prisma';
import { lockInTx } from '@/lib/db-lock';
import { getCurrentFinancialYear } from '@/lib/hotel/gst-service';

/**
 * GST invoice numbers (Rule 46(b) of the CGST Rules): a consecutive serial number of at most
 * 16 characters, unique in the financial year. Room bills and restaurant bills each have
 * their own series, which the rule allows.
 *
 * The number is taken under a lock that is held until the surrounding transaction ends, so
 * two bills made at the same moment can never get the same number, and a bill that fails
 * leaves no gap. Archived invoices still count: their numbers are used.
 */
const isPostgresDb = () => /^postgres(ql)?:\/\//i.test(String(process.env.DATABASE_URL || ''));

async function nextNumber(tx: any, propertyId: string, lockName: string, prefixes: string[]): Promise<number> {
  await lockInTx(tx, 'doc-no', lockName, propertyId);
  let max = 0;
  for (const prefix of prefixes) {
    if (typeof tx.$queryRaw === 'function' && isPostgresDb()) {
      const rows: any[] = await tx.$queryRaw`
        SELECT MAX(CAST(substring(substr("invoiceNo", ${prefix.length + 1}::int) from '^[0-9]{1,9}') AS integer)) AS n
        FROM "Invoice" WHERE "propertyId" = ${propertyId} AND starts_with("invoiceNo", ${prefix})`;
      max = Math.max(max, Number(rows?.[0]?.n) || 0);
    } else {
      const existing = await tx.invoice.findMany({
        where: { propertyId, invoiceNo: { startsWith: prefix } },
        select: { invoiceNo: true },
      });
      for (const row of existing) {
        max = Math.max(max, serialOf(row?.invoiceNo, prefixes));
      }
    }
  }
  return max + 1;
}

/** Serial of a number like INV/2026-27/0012 (12). */
export function serialOf(no: string | null | undefined, prefixes: string[]): number {
  const prefix = prefixes.find((p) => String(no || '').startsWith(p));
  if (!prefix) return 0;
  const m = /^(\d+)/.exec(String(no).slice(prefix.length));
  return m ? parseInt(m[1], 10) : 0;
}

const shortFy = (fy: string) => fy.replace(/^20(\d\d-)/, '$1');

/** Room bills and manual invoices: INV/2026-27/0001, then INV/26-27/10000 to stay within 16 characters. */
export async function getNextInvoiceNumber(propertyId: string, tx: any = prisma): Promise<string> {
  const fy = getCurrentFinancialYear();
  const long = `INV/${fy}/`;
  const short = `INV/${shortFy(fy)}/`;
  const seq = await nextNumber(tx, propertyId, 'INV', [long, short]);
  return seq > 9999 ? `${short}${seq}` : `${long}${String(seq).padStart(4, '0')}`;
}

/** Restaurant bills: PJ/26-27/00001. */
export async function getNextPosInvoiceNumber(propertyId: string, tx: any = prisma): Promise<string> {
  const fy = getCurrentFinancialYear();
  const short = `PJ/${shortFy(fy)}/`;
  const seq = await nextNumber(tx, propertyId, 'PJ', [short]);
  return `${short}${String(seq).padStart(5, '0')}`;
}
