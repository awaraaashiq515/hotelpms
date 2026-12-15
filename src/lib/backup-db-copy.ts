/**
 * A second copy of each server backup, kept in PostgreSQL (QA-09).
 *
 * Backups are written to BACKUP_DIR on the container's disk. On Coolify that disk is replaced
 * on every redeploy unless BACKUP_DIR is a mounted volume, so the nightly runs were logged as
 * COMPLETED while no file survived. The newest copies (gzip) are also kept in the database,
 * which does survive. The table stands alone and is created on first use.
 */
import { gzipSync, gunzipSync } from 'zlib';
import { pgExecute, pgQuery } from '@/lib/pg-raw';

export const DB_COPIES_KEEP = Math.max(1, parseInt(process.env.BACKUP_DB_KEEP || '7', 10) || 7);
// Very large backups stay file-only, so the database does not grow without limit
export const DB_COPY_MAX_BYTES = Math.max(1, parseInt(process.env.BACKUP_DB_MAX_MB || '50', 10) || 50) * 1024 * 1024;

let ready = false;
async function ensureTable() {
  if (ready) return;
  await pgExecute(`CREATE TABLE IF NOT EXISTS "PropertyBackupCopy" (
    "id" TEXT PRIMARY KEY,
    "propertyCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "info" TEXT NOT NULL DEFAULT '{}',
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  await pgExecute(`CREATE INDEX IF NOT EXISTS "PropertyBackupCopy_code_idx" ON "PropertyBackupCopy"("propertyCode", "createdAt")`);
  ready = true;
}

export async function saveBackupCopy(code: string, name: string, info: object, json: string): Promise<boolean> {
  if (Buffer.byteLength(json) > DB_COPY_MAX_BYTES) return false;
  await ensureTable();
  const data = gzipSync(Buffer.from(json, 'utf-8'));
  await pgExecute(
    `INSERT INTO "PropertyBackupCopy" ("id","propertyCode","name","info","data") VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT ("id") DO UPDATE SET "info" = EXCLUDED."info", "data" = EXCLUDED."data"`,
    `${code}/${name}`, code, name, JSON.stringify(info), data,
  );
  await pgExecute(
    `DELETE FROM "PropertyBackupCopy" WHERE "propertyCode" = $1 AND "id" NOT IN (
       SELECT "id" FROM "PropertyBackupCopy" WHERE "propertyCode" = $1 ORDER BY "createdAt" DESC LIMIT $2)`,
    code, DB_COPIES_KEEP,
  );
  return true;
}

export async function listBackupCopies(code: string): Promise<{ name: string; info: any }[]> {
  try {
    await ensureTable();
    const rows = await pgQuery<any[]>(`SELECT "name", "info" FROM "PropertyBackupCopy" WHERE "propertyCode" = $1 ORDER BY "createdAt" DESC`, code);
    return rows.map((r) => { let info: any = {}; try { info = JSON.parse(r.info); } catch {} return { name: r.name, info }; });
  } catch {
    return [];
  }
}

export async function readBackupCopy(code: string, name: string): Promise<string | null> {
  try {
    await ensureTable();
    const rows = await pgQuery<any[]>(`SELECT "data" FROM "PropertyBackupCopy" WHERE "id" = $1`, `${code}/${name}`);
    if (!rows.length) return null;
    return gunzipSync(Buffer.from(rows[0].data)).toString('utf-8');
  } catch {
    return null;
  }
}

export async function deleteBackupCopy(code: string, name: string): Promise<boolean> {
  try {
    await ensureTable();
    return (await pgExecute(`DELETE FROM "PropertyBackupCopy" WHERE "id" = $1`, `${code}/${name}`)) > 0;
  } catch {
    return false;
  }
}
