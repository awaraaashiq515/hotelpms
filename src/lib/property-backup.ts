/**
 * Property backups for the live PostgreSQL database.
 *
 * The old backup code ran `sqlite3 prisma/dev.db` — that file does not exist on the
 * live server (data is in PostgreSQL), so every backup failed with "dev.db not found".
 *
 * This module exports ONE property's data through Prisma, as JSON:
 *   - every model that has a `propertyId` column  → rows of this property
 *   - org-level models (Guest, Vendor, …)          → rows of this property's organization
 *   - child models without either column           → rows whose parent belongs to this property
 *     (e.g. Folio → Reservation, FolioTransaction → Folio → Reservation), up to 3 levels
 *
 * Files are stored on the server in BACKUP_DIR (default: <app>/backups), one folder per
 * property code. On Docker/Coolify, BACKUP_DIR must be a mounted volume or backups are
 * lost on redeploy. For a full-database copy use scripts/pg-backup.sh (pg_dump).
 */
import { Prisma } from '@prisma/client'; // Prisma.dmmf lists every table
import { prisma } from '@/lib/prisma';
import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';

export const BACKUP_ROOT = path.resolve(process.env.BACKUP_DIR || path.join(process.cwd(), 'backups'));
export const BACKUP_KEEP = Math.max(3, parseInt(process.env.BACKUP_KEEP || '30', 10) || 30);
const DATA_FILE = 'hotel-data-backup.json';
const INFO_FILE = 'backup-info.json';
const NAME_RE = /^backup-[0-9T-]+(?:-(?:auto|manual))?$/;

// Never copied into a property backup (security tokens, live locks, global config)
const EXCLUDED_MODELS = new Set([
  'PasswordResetToken', 'WTSpeakerLock', 'Organization', 'Role', 'Permission', 'RolePermission',
  'Package', 'PackageFeature', 'PackagePermission', 'FeaturePricing', 'SystemSetting', 'PaymentSetting',
  'BackupRun',
]);
const MAX_DEPTH = 3;

type DmmfModel = { name: string; fields: any[] };
type Plan = { model: string; where: any; scope: 'property' | 'organization' | 'child' };

function delegateName(model: string) {
  return model.charAt(0).toLowerCase() + model.slice(1);
}

function hasScalar(m: DmmfModel, name: string) {
  return m.fields.some((f) => f.kind === 'scalar' && f.name === name);
}

/** Works out which rows of which tables belong to a property. Pure: no DB access. */
export function buildBackupPlan(models: DmmfModel[], propertyId: string, organizationId: string | null): Plan[] {
  const plans = new Map<string, Plan>();
  for (const m of models) {
    if (EXCLUDED_MODELS.has(m.name)) continue;
    if (m.name === 'Property') {
      plans.set(m.name, { model: m.name, where: { id: propertyId }, scope: 'property' });
    } else if (hasScalar(m, 'propertyId')) {
      plans.set(m.name, { model: m.name, where: { propertyId }, scope: 'property' });
    } else if (organizationId && hasScalar(m, 'organizationId')) {
      plans.set(m.name, { model: m.name, where: { organizationId }, scope: 'organization' });
    }
  }
  // Child tables: follow a foreign-key relation to an already-planned parent
  for (let depth = 0; depth < MAX_DEPTH; depth++) {
    let added = false;
    for (const m of models) {
      if (plans.has(m.name) || EXCLUDED_MODELS.has(m.name)) continue;
      const rel = m.fields.find(
        (f) => f.kind === 'object' && !f.isList && (f.relationFromFields?.length ?? 0) > 0 &&
          plans.has(f.type) && plans.get(f.type)!.scope !== 'organization'
      ) || m.fields.find(
        (f) => f.kind === 'object' && !f.isList && (f.relationFromFields?.length ?? 0) > 0 && plans.has(f.type)
      );
      if (!rel) continue;
      plans.set(m.name, { model: m.name, where: { [rel.name]: plans.get(rel.type)!.where }, scope: 'child' });
      added = true;
    }
    if (!added) break;
  }
  return [...plans.values()];
}

function jsonReplacer(_key: string, value: any) {
  if (typeof value === 'bigint') return value.toString();
  if (value && typeof value === 'object' && value.constructor?.name === 'Decimal') return value.toString();
  if (value && value.type === 'Buffer' && Array.isArray(value.data)) return { $base64: Buffer.from(value.data).toString('base64') };
  return value;
}

export function safeCode(code: string) {
  return String(code || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
}

export function isValidBackupName(name: string) {
  return NAME_RE.test(name);
}

function propertyDir(code: string) {
  const dir = path.join(BACKUP_ROOT, safeCode(code));
  if (!dir.startsWith(BACKUP_ROOT + path.sep)) throw new Error('Invalid property code');
  return dir;
}

export function backupFolder(code: string, name: string): string | null {
  if (!isValidBackupName(name)) return null;
  const dir = path.join(propertyDir(code), name);
  return fs.existsSync(path.join(dir, DATA_FILE)) ? dir : null;
}

export interface BackupResult {
  success: boolean;
  backupName?: string;
  propertyCode: string;
  propertyName?: string;
  timestamp?: string;
  dateStr?: string;
  timeStr?: string;
  jsonSize?: string;
  dbSizeMB?: string;
  recordsCount?: number;
  tablesCount?: number;
  location?: string;
  error?: string | null;
}

function sizeLabel(bytes: number) {
  return bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(2) + ' MB' : (bytes / 1024).toFixed(1) + ' KB';
}

function istParts(d: Date) {
  return {
    dateStr: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }),
    timeStr: d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }),
  };
}

/** Creates a JSON backup of one property and records it in BackupRun. */
export async function createPropertyBackup(propertyId: string, type: 'AUTO' | 'MANUAL' = 'MANUAL'): Promise<BackupResult> {
  const startedAt = new Date();
  const property = await prisma.property.findUnique({ where: { id: propertyId } }) as any;
  if (!property) return { success: false, propertyCode: '', error: 'Property not found' };
  const code = safeCode(property.code);
  const stamp = startedAt.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const name = `backup-${stamp}-${type === 'AUTO' ? 'auto' : 'manual'}`;
  const { dateStr, timeStr } = istParts(startedAt);

  try {
    const models = (Prisma as any).dmmf.datamodel.models as DmmfModel[];
    const plan = buildBackupPlan(models, property.id, property.organizationId || null);
    const data: Record<string, any[]> = {};
    const skipped: Record<string, string> = {};
    let totalRecords = 0;
    for (const p of plan) {
      const delegate = (prisma as any)[delegateName(p.model)];
      if (!delegate?.findMany) continue;
      try {
        const rows = await delegate.findMany({ where: p.where });
        if (rows.length) { data[p.model] = rows; totalRecords += rows.length; }
      } catch (e: any) {
        skipped[p.model] = String(e?.message || e).slice(0, 200);
      }
    }

    const payload = {
      system: 'GuestFlow PMS',
      format: 'guestflow-property-backup',
      version: 2,
      createdAt: startedAt.toISOString(),
      backupType: type,
      property: { id: property.id, code: property.code, name: property.name, organizationId: property.organizationId },
      tables: Object.keys(data).length,
      records: totalRecords,
      skipped,
      data,
    };
    const json = JSON.stringify(payload, jsonReplacer);
    const checksum = createHash('sha256').update(json).digest('hex');

    const dir = path.join(propertyDir(code), name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, DATA_FILE), json, 'utf-8');
    const info = {
      system: 'GuestFlow PMS', format: 'JSON', jsonFile: DATA_FILE,
      propertyCode: property.code, propertyName: property.name, city: property.city || '',
      backupType: type, backupDate: dateStr, backupTime: timeStr, timestamp: startedAt.toISOString(),
      jsonSizeKB: sizeLabel(Buffer.byteLength(json)), sizeBytes: Buffer.byteLength(json),
      recordsCount: totalRecords, tablesCount: Object.keys(data).length, checksum,
      skippedTables: Object.keys(skipped),
    };
    fs.writeFileSync(path.join(dir, INFO_FILE), JSON.stringify(info, null, 2));
    pruneOldBackups(code);

    await prisma.backupRun.create({
      data: {
        propertyId: property.id, backupType: type, status: 'COMPLETED', fileName: `${code}/${name}/${DATA_FILE}`,
        fileSize: Math.min(Buffer.byteLength(json), 2_147_483_647), storageUrl: null, checksum: `sha256:${checksum}`,
        startedAt, completedAt: new Date(),
      },
    }).catch(() => {});

    return {
      success: true, backupName: name, propertyCode: property.code, propertyName: property.name,
      timestamp: startedAt.toISOString(), dateStr, timeStr, jsonSize: info.jsonSizeKB, dbSizeMB: info.jsonSizeKB,
      recordsCount: totalRecords, tablesCount: info.tablesCount, location: 'server', error: null,
    };
  } catch (e: any) {
    await prisma.backupRun.create({
      data: { propertyId: property.id, backupType: type, status: 'FAILED', fileName: name, fileSize: 0, startedAt, completedAt: new Date(), error: String(e?.message || e).slice(0, 500) },
    }).catch(() => {});
    return { success: false, propertyCode: property.code, propertyName: property.name, error: e?.message || 'Backup failed' };
  }
}

export function listPropertyBackups(code: string) {
  const dir = propertyDir(code);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((n) => isValidBackupName(n) && fs.existsSync(path.join(dir, n, DATA_FILE)))
    .sort().reverse()
    .map((n) => {
      let info: any = {};
      try { info = JSON.parse(fs.readFileSync(path.join(dir, n, INFO_FILE), 'utf-8')); } catch {}
      const size = info.jsonSizeKB || sizeLabel(fs.statSync(path.join(dir, n, DATA_FILE)).size);
      return {
        name: n, propertyCode: code, format: 'JSON', fileType: 'json', location: 'server',
        backupType: info.backupType || (n.endsWith('-auto') ? 'AUTO' : 'MANUAL'),
        timestamp: info.timestamp || n, dateStr: info.backupDate || '—', timeStr: info.backupTime || '—',
        jsonSize: size, dbSizeMB: size, recordsCount: info.recordsCount ?? null, tablesCount: info.tablesCount ?? null,
        hasJson: true, hasGoogleDrive: false,
      };
    });
}

export function deletePropertyBackup(code: string, name: string) {
  const dir = backupFolder(code, name);
  if (!dir) return false;
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}

export function pruneOldBackups(code: string, keep = BACKUP_KEEP) {
  const list = listPropertyBackups(code);
  for (const b of list.slice(keep)) deletePropertyBackup(code, b.name);
}

export function backupDataPath(code: string, name: string) {
  const dir = backupFolder(code, name);
  return dir ? path.join(dir, DATA_FILE) : null;
}

/** Nightly: back up every property that has no backup in the last 20 hours. */
export async function runScheduledBackups(log = console) {
  const since = new Date(Date.now() - 20 * 60 * 60 * 1000);
  const properties = await prisma.property.findMany({ select: { id: true, code: true } }) as any[];
  let ok = 0, failed = 0;
  for (const p of properties) {
    const recent = await prisma.backupRun.findFirst({ where: { propertyId: p.id, status: 'COMPLETED', startedAt: { gte: since } } });
    if (recent) continue;
    const r = await createPropertyBackup(p.id, 'AUTO');
    if (r.success) ok++; else { failed++; log.error?.(`[backup] ${p.code} failed: ${r.error}`); }
  }
  log.log?.(`[backup] nightly run: ${ok} done, ${failed} failed, ${properties.length} properties`);
  return { ok, failed, total: properties.length };
}
