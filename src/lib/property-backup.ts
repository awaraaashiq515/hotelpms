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
import { PROPERTY_SECRET_FIELDS } from './property-secrets';
import { prisma } from '@/lib/prisma';
import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
import { saveBackupCopy, listBackupCopies, readBackupCopy } from '@/lib/backup-db-copy';

export const BACKUP_ROOT = path.resolve(process.env.BACKUP_DIR || path.join(process.cwd(), 'backups'));
export const BACKUP_KEEP = Math.max(3, parseInt(process.env.BACKUP_KEEP || '30', 10) || 30);
const DATA_FILE = 'hotel-data-backup.json';
const INFO_FILE = 'backup-info.json';
const NAME_RE = /^backup-[0-9T-]+(?:-(?:auto|manual))?$/;

export interface BackupModuleDef {
  id: string;
  label: string;
  description: string;
  models: string[];
}

export const BACKUP_MODULES: BackupModuleDef[] = [
  {
    id: 'bookings',
    label: 'Bookings & Reservations',
    description: 'Reservations, room assignments, agent & channel bookings',
    models: ['Reservation', 'ReservationRoom', 'CheckIn', 'CheckOut', 'RoomBlock', 'AgentBooking', 'EmailBooking', 'BanquetBooking', 'RentalBikeBooking', 'SpaBooking', 'SpaAppointment', 'TransportBooking', 'TableReservation'],
  },
  {
    id: 'guests',
    label: 'Guests & CRM',
    description: 'Guest profiles, KYC, loyalty points, feedback & lost-found',
    models: ['Guest', 'GuestDocument', 'LoyaltyLog', 'TableFeedback', 'OrderRating', 'LostItem', 'MembershipCard', 'MembershipUsage', 'Coupon', 'Campaign'],
  },
  {
    id: 'billing',
    label: 'Folios, Invoices & Sales',
    description: 'Folios, transactions, invoices, payments, expenses & vouchers',
    models: ['Folio', 'FolioTransaction', 'Invoice', 'InvoiceItem', 'InvoiceSeries', 'Payment', 'Receipt', 'Settlement', 'CreditNote', 'DebitNote', 'Voucher', 'VoucherEntry', 'JournalEntry', 'JournalLine', 'Account', 'Expense', 'ExpenseCategory', 'PaymentMode', 'DayClosing', 'DiscountApproval'],
  },
  {
    id: 'rooms',
    label: 'Rooms & Housekeeping',
    description: 'Rooms, room types, floors, housekeeping & maintenance',
    models: ['Room', 'RoomType', 'HousekeepingTask', 'MaintenanceTicket', 'LaundryRequest', 'HotelInventoryKit', 'HotelInventoryKitItem', 'HotelInventoryKitUsage'],
  },
  {
    id: 'pos',
    label: 'POS & Restaurant',
    description: 'POS orders, KOTs, menu items, categories & dining tables',
    models: ['Outlet', 'Category', 'Product', 'ProductVariant', 'Combo', 'ComboItem', 'Floor', 'Table', 'PosOrder', 'PosOrderItem', 'KotTicket', 'KotItem', 'KotStatusLog', 'DeliveryZone', 'DeliveryTrip'],
  },
  {
    id: 'staff',
    label: 'Staff & Attendance',
    description: 'Staff directory, attendance, leaves, shifts & payroll',
    models: ['StaffMember', 'Attendance', 'LeaveRequest', 'PayrollRun', 'PayrollRunEntry', 'PayrollSetting', 'Shift'],
  },
  {
    id: 'inventory',
    label: 'Inventory & Vendors',
    description: 'Stock items, purchase orders, vendors & suppliers',
    models: ['InventoryItem', 'StockItem', 'StockMovement', 'StockAdjustment', 'StockRequest', 'ProductIngredient', 'InventoryLog', 'Warehouse', 'PurchaseOrder', 'Vendor', 'Supplier', 'PurchaseInvoice'],
  },
];

export function filterPlanByModules(plan: Plan[], modules?: string[]): Plan[] {
  if (!modules || modules.length === 0 || modules.includes('all')) return plan;
  const allowed = new Set<string>(['Property']);
  for (const modId of modules) {
    const def = BACKUP_MODULES.find((m) => m.id === modId);
    if (def) def.models.forEach((m) => allowed.add(m));
  }
  return plan.filter((p) => allowed.has(p.model));
}

// Never copied into a property backup (security tokens, live locks, global config)
const EXCLUDED_MODELS = new Set([
  'PasswordResetToken', 'WTSpeakerLock', 'Organization', 'Role', 'Permission', 'RolePermission',
  'Package', 'PackageFeature', 'PackagePermission', 'FeaturePricing', 'SystemSetting', 'PaymentSetting',
  'BackupRun',
]);
const MAX_DEPTH = 3;

/** Sign-in and permission columns of a user: kept as they are on restore. */
const USER_ACCESS_FIELDS = ['passwordHash', 'twoFactorSecret', 'twoFactorBackupCodes', 'twoFactorEnabled', 'posPin', 'roleId', 'organizationId', 'propertyId', 'email'];
const SECRET_COLUMNS = new Set<string>(['passwordHash', 'twoFactorSecret', 'twoFactorBackupCodes', 'posPin', 'fcmToken', 'pinCode', 'pin', 'guestPortalPassword', ...PROPERTY_SECRET_FIELDS]);

class OutsideHotelError extends Error {}

/** The backup as it may leave the server: the same records without passwords, PINs and service keys. */
export function backupForDownload(json: string): string {
  return JSON.stringify(JSON.parse(json, (key, value) => (SECRET_COLUMNS.has(key) ? undefined : value)));
}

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
  modules?: string[];
  fileName?: string;
  jsonContent?: string;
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

/** Creates a JSON backup of one property (optionally filtered by modules) and records it in BackupRun. */
export async function createPropertyBackup(
  propertyId: string,
  type: 'AUTO' | 'MANUAL' = 'MANUAL',
  options?: { modules?: string[]; storageLocation?: 'laptop' | 'custom_folder' | 'server' | 'cloud'; includeJson?: boolean }
): Promise<BackupResult> {
  const startedAt = new Date();
  const property = await prisma.property.findUnique({ where: { id: propertyId } }) as any;
  if (!property) return { success: false, propertyCode: '', error: 'Property not found' };
  const code = safeCode(property.code);
  const stamp = startedAt.toISOString().replace(/[:.]/g, '-').slice(0, 23); // with milliseconds: two backups in one second must not share a folder
  const name = `backup-${stamp}-${type === 'AUTO' ? 'auto' : 'manual'}`;
  const { dateStr, timeStr } = istParts(startedAt);
  const selectedModules = options?.modules?.length ? options.modules : ['all'];
  const storageLocation = options?.storageLocation || 'server';

  try {
    const models = (Prisma as any).dmmf.datamodel.models as DmmfModel[];
    const fullPlan = buildBackupPlan(models, property.id, property.organizationId || null);
    const plan = filterPlanByModules(fullPlan, selectedModules);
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
      system: 'OrderMint PMS',
      format: 'ordermint-property-backup',
      version: 2,
      createdAt: startedAt.toISOString(),
      backupType: type,
      modules: selectedModules,
      storageLocation,
      property: { id: property.id, code: property.code, name: property.name, organizationId: property.organizationId },
      tables: Object.keys(data).length,
      records: totalRecords,
      skipped,
      data,
    };
    const json = JSON.stringify(payload, jsonReplacer);
    const checksum = createHash('sha256').update(json).digest('hex');
    const sizeBytes = Buffer.byteLength(json);
    const sizeKB = sizeLabel(sizeBytes);
    const saveOnServer = storageLocation === 'server';

    if (saveOnServer) {
      const dir = path.join(propertyDir(code), name);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, DATA_FILE), json, 'utf-8');
      const info = {
        system: 'OrderMint PMS', format: 'JSON', jsonFile: DATA_FILE,
        propertyCode: property.code, propertyName: property.name, city: property.city || '',
        backupType: type, modules: selectedModules, storageLocation,
        backupDate: dateStr, backupTime: timeStr, timestamp: startedAt.toISOString(),
        jsonSizeKB: sizeKB, sizeBytes,
        recordsCount: totalRecords, tablesCount: Object.keys(data).length, checksum,
        skippedTables: Object.keys(skipped),
      };
      fs.writeFileSync(path.join(dir, INFO_FILE), JSON.stringify(info, null, 2));
      pruneOldBackups(code);
      // QA-09: also keep a copy in the database, which survives redeploys
      await saveBackupCopy(code, name, info, json).catch((e) => console.error('[backup] database copy failed', e));
    }

    await prisma.backupRun.create({
      data: {
        propertyId: property.id, backupType: type, status: 'COMPLETED',
        fileName: saveOnServer ? `${code}/${name}/${DATA_FILE}` : `${code}-${name}.json`,
        fileSize: Math.min(sizeBytes, 2_147_483_647), storageUrl: storageLocation, checksum: `sha256:${checksum}`,
        startedAt, completedAt: new Date(),
      },
    }).catch(() => {});

    return {
      success: true, backupName: name, propertyCode: property.code, propertyName: property.name,
      timestamp: startedAt.toISOString(), dateStr, timeStr, jsonSize: sizeKB, dbSizeMB: sizeKB,
      recordsCount: totalRecords, tablesCount: Object.keys(data).length, location: storageLocation,
      modules: selectedModules, fileName: `${code}-${name}.json`,
      ...(options?.includeJson || !saveOnServer ? { jsonContent: backupForDownload(json) } : {}),
      error: null,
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
        name: n, propertyCode: code, format: 'JSON', fileType: 'json', location: info.storageLocation || 'server',
        backupType: info.backupType || (n.endsWith('-auto') ? 'AUTO' : 'MANUAL'),
        modules: Array.isArray(info.modules) ? info.modules : ['all'],
        timestamp: info.timestamp || n, dateStr: info.backupDate || '—', timeStr: info.backupTime || '—',
        jsonSize: size, dbSizeMB: size, recordsCount: info.recordsCount ?? null, tablesCount: info.tablesCount ?? null,
        hasJson: true, hasGoogleDrive: false, status: 'COMPLETED',
      };
    });
}

/** Server backups on disk plus database copies whose file is gone (QA-09), newest first. */
export async function listAllPropertyBackups(code: string) {
  const onDisk = listPropertyBackups(code);
  const names = new Set(onDisk.map((b) => b.name));
  const copies = (await listBackupCopies(code)).filter((c) => isValidBackupName(c.name) && !names.has(c.name)).map(({ name: n, info }) => ({
    name: n, propertyCode: code, format: 'JSON', fileType: 'json', location: 'database',
    backupType: info.backupType || (n.endsWith('-auto') ? 'AUTO' : 'MANUAL'),
    modules: Array.isArray(info.modules) ? info.modules : ['all'],
    timestamp: info.timestamp || n, dateStr: info.backupDate || '—', timeStr: info.backupTime || '—',
    jsonSize: info.jsonSizeKB || '—', dbSizeMB: info.jsonSizeKB || '—', recordsCount: info.recordsCount ?? null, tablesCount: info.tablesCount ?? null,
    hasJson: true, hasGoogleDrive: false, status: 'COMPLETED',
  }));
  return [...onDisk, ...copies].sort((a, b) => String(b.name).localeCompare(String(a.name)));
}

/** The backup JSON from disk, or from the database copy when the file is gone. */
export async function readPropertyBackupJson(code: string, name: string): Promise<string | null> {
  const file = backupDataPath(code, name);
  if (file && fs.existsSync(file)) return fs.readFileSync(file, 'utf-8');
  return readBackupCopy(code, name);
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

export interface RestoreResult {
  success: boolean;
  restoredTables: number;
  restoredRecords: number;
  skipped: Record<string, string>;
  error?: string;
}

/**
 * Safely restores records from a server backup (by name) or an uploaded JSON backup payload.
 * Uses upsert per record so existing unrelated data is preserved and foreign keys are
 * resolved across two dependency passes.
 */
export async function restorePropertyBackup(
  propertyId: string,
  source: { backupName?: string; payload?: any }
): Promise<RestoreResult> {
  const property = await prisma.property.findUnique({ where: { id: propertyId } }) as any;
  if (!property) return { success: false, restoredTables: 0, restoredRecords: 0, skipped: {}, error: 'Property not found' };

  let payload = source.payload;
  if (!payload && source.backupName) {
    const text = await readPropertyBackupJson(safeCode(property.code), source.backupName);
    if (!text) {
      return { success: false, restoredTables: 0, restoredRecords: 0, skipped: {}, error: 'Backup file not found' };
    }
    try {
      payload = JSON.parse(text);
    } catch {
      return { success: false, restoredTables: 0, restoredRecords: 0, skipped: {}, error: 'Backup file is corrupted or invalid JSON' };
    }
  }

  if (!payload || payload.format !== 'ordermint-property-backup' || typeof payload.data !== 'object' || !payload.data) {
    return { success: false, restoredTables: 0, restoredRecords: 0, skipped: {}, error: 'Invalid OrderMint PMS backup format' };
  }

  if (payload.property?.id && payload.property.id !== property.id && payload.property?.code !== property.code) {
    return {
      success: false, restoredTables: 0, restoredRecords: 0, skipped: {},
      error: `This backup belongs to property "${payload.property.code || payload.property.id}", not "${property.code}".`,
    };
  }

  const models = (Prisma as any).dmmf.datamodel.models as DmmfModel[];
  const modelMap = new Map(models.map((m) => [m.name, m]));
  // An uploaded file can say anything, so every row is checked against the same rules that decide
  // what a backup of this hotel contains. Nothing outside the hotel is ever read or written.
  const organizationId: string | null = property.organizationId || null;
  const plans = new Map(buildBackupPlan(models, property.id, organizationId).map((p) => [p.model, p]));
  const platformRoles = new Set((await prisma.role.findMany({ where: { name: 'SUPER_ADMIN' }, select: { id: true } })).map((r) => r.id));
  const entries = Object.entries(payload.data as Record<string, any[]>).filter(
    ([name, rows]) => !EXCLUDED_MODELS.has(name) && modelMap.has(name) && Array.isArray(rows) && rows.length > 0
  );

  // Restore Property first, then other models across 2 passes to satisfy FK dependencies
  entries.sort(([a], [b]) => (a === 'Property' ? -1 : b === 'Property' ? 1 : 0));

  let restoredRecords = 0;
  const restoredTableSet = new Set<string>();
  let remaining = entries;
  const skipped: Record<string, string> = {};
  const refused = (model: string, count: number) => { skipped[model] = `${count} record(s) do not belong to this hotel and were not restored`; };

  for (let pass = 0; pass < 2 && remaining.length > 0; pass++) {
    const nextRetry: typeof entries = [];
    for (const [modelName, rows] of remaining) {
      const delegate = (prisma as any)[delegateName(modelName)];
      const m = modelMap.get(modelName)!;
      const pkField = m.fields.find((f) => f.isId)?.name || 'id';
      const plan = plans.get(modelName);
      if (!delegate?.upsert || !plan) continue;

      // Which of these ids already exist, and which of those are ours?
      const ids = [...new Set(rows.map((r) => r?.[pkField]).filter((v) => v !== undefined && v !== null))];
      const known = new Set<any>(), ours = new Set<any>();
      for (let i = 0; i < ids.length; i += 1000) {
        const pick = { [pkField]: { in: ids.slice(i, i + 1000) } };
        for (const r of await delegate.findMany({ where: pick, select: { [pkField]: true } })) known.add(r[pkField]);
        for (const r of await delegate.findMany({ where: { AND: [pick, plan.where] }, select: { [pkField]: true } })) ours.add(r[pkField]);
      }
      let outside = 0;

      let tableHadFkError = false;
      for (const rawRow of rows) {
        if (!rawRow || typeof rawRow !== 'object' || !(pkField in rawRow)) continue;
        const cleanRow: Record<string, any> = {};
        for (const f of m.fields) {
          if (f.kind === 'scalar' && f.name in rawRow) {
            const val = rawRow[f.name];
            if (val && typeof val === 'object' && '$base64' in val) {
              cleanRow[f.name] = Buffer.from(val.$base64, 'base64');
            } else {
              cleanRow[f.name] = val;
            }
          }
        }
        const id = cleanRow[pkField];
        const exists = known.has(id);
        const wrongHotel =
          (exists && !ours.has(id)) ||
          (modelName !== 'Property' && 'propertyId' in cleanRow && cleanRow.propertyId !== property.id && (cleanRow.propertyId !== null || plan.scope === 'property')) ||
          ('organizationId' in cleanRow && cleanRow.organizationId !== null && cleanRow.organizationId !== organizationId);
        if (wrongHotel) { outside++; continue; }
        const update = { ...cleanRow };
        if (modelName === 'User') {
          // A restore never changes how an existing person signs in or what they may do.
          for (const k of USER_ACCESS_FIELDS) delete update[k];
          if (!exists && platformRoles.has(cleanRow.roleId)) { outside++; continue; }
          // The copy given to a browser has no password; such a person needs a new one from the owner.
          if (!exists && !cleanRow.passwordHash) cleanRow.passwordHash = '!restored-without-password';
        }
        const where = { [pkField]: id };
        try {
          if (plan.scope === 'child') {
            // Belongs to the hotel only through its parent, so check after writing and undo if not.
            await prisma.$transaction(async (tx) => {
              const t = (tx as any)[delegateName(modelName)];
              await t.upsert({ where, update, create: cleanRow });
              if (!(await t.findFirst({ where: { AND: [where, plan.where] }, select: { [pkField]: true } }))) throw new OutsideHotelError();
            });
          } else {
            await delegate.upsert({ where, update, create: cleanRow });
          }
          restoredRecords++;
          restoredTableSet.add(modelName);
        } catch (e: any) {
          if (e instanceof OutsideHotelError) {
            outside++;
          } else if (pass === 0) {
            tableHadFkError = true;
          } else {
            skipped[modelName] = String(e?.message || e).slice(0, 180);
          }
        }
      }
      if (outside) refused(modelName, outside);
      if (tableHadFkError) nextRetry.push([modelName, rows]);
    }
    remaining = nextRetry;
  }

  return {
    success: true,
    restoredTables: restoredTableSet.size,
    restoredRecords,
    skipped,
  };
}
