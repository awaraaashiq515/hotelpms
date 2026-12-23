import { NextRequest, NextResponse } from 'next/server';
import { deleteBackupCopy } from '@/lib/backup-db-copy';
import { getSession } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { resolveAuthorizedPropertyId, PropertyAccessError } from '@/lib/property-access';
import { actionApprovalRequest } from '@/server/services/discount.service';
import {
  BACKUP_KEEP, BACKUP_MODULES, createPropertyBackup, deletePropertyBackup, listAllPropertyBackups, isValidBackupName, safeCode, readPropertyBackupJson, restorePropertyBackup,
} from '@/lib/property-backup';

/**
 * Hotel Admin → Backup.
 * Rewritten for PostgreSQL (the old version read a SQLite file that the live server
 * does not have, so every backup failed). Owners/admins only, own property only.
 *
 * HOTEL_RECEPTIONIST gets a separate, narrower allowance (VIEW_ROLES): they can see
 * backup history and file a restore *request* (an ApprovalRequest an admin reviews),
 * but cannot create a manual backup, delete one, or download the raw export — those
 * stay gated to BACKUP_ROLES below (and the /api/backup/download route independently
 * re-checks BACKUP_ROLES itself regardless of anything returned from here).
 */
const BACKUP_ROLES = ['SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'ADMIN', 'OWNER'];
const VIEW_ROLES = [...BACKUP_ROLES, 'HOTEL_RECEPTIONIST'];

async function authorize(req: NextRequest, bodyCode?: string, allowedRoles: string[] = BACKUP_ROLES) {
  const session: any = await getSession();
  if (!session) return { error: NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 }) };
  if (!allowedRoles.includes(session.role)) {
    return { error: NextResponse.json({ success: false, error: 'Only the hotel owner or admin can manage backups' }, { status: 403 }) };
  }
  const propertyCode = bodyCode || req.nextUrl.searchParams.get('propertyCode') || undefined;
  const propertyId = req.nextUrl.searchParams.get('propertyId') || undefined;
  try {
    const id = await resolveAuthorizedPropertyId(session, { propertyCode, propertyId }, prisma);
    if (!id) return { error: NextResponse.json({ success: false, error: 'Property not found' }, { status: 404 }) };
    const property = await prisma.property.findUnique({ where: { id } }) as any;
    if (!property) return { error: NextResponse.json({ success: false, error: 'Property not found' }, { status: 404 }) };
    return { session, property };
  } catch (e: any) {
    if (e instanceof PropertyAccessError) return { error: NextResponse.json({ success: false, error: e.message }, { status: e.status }) };
    throw e;
  }
}

// Restore requests are filed as generic ApprovalRequest rows (same model the
// Discount Approvals feature's lower-level cousin uses) so this needs no schema
// migration: type 'BACKUP_RESTORE', refModule 'BACKUP', refId = backup name.
interface RestoreRequestRow {
  id: string;
  refId: string | null;
  status: string;
  reason: string;
  requestedBy: string;
  approvedBy: string | null;
  rejectedBy: string | null;
  createdAt: Date;
  actionedAt: Date | null;
}

async function listRestoreRequests(propertyId: string, requestedBy?: string) {
  const requests: RestoreRequestRow[] = await prisma.approvalRequest.findMany({
    // requestedBy undefined = no filter (admins see all); set = only that user's own requests
    where: { propertyId, type: 'BACKUP_RESTORE', requestedBy: requestedBy || undefined },
    orderBy: { createdAt: 'desc' },
    take: 25,
  });
  const userIds = Array.from(new Set(
    requests.flatMap((r) => [r.requestedBy, r.approvedBy, r.rejectedBy].filter(Boolean) as string[])
  ));
  const users: { id: string; fullName: string | null }[] = userIds.length
    ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true } })
    : [];
  const nameOf = (id: string | null) => (id ? users.find((u) => u.id === id)?.fullName || id : null);
  return requests.map((r) => ({
    id: r.id,
    backupName: r.refId,
    status: r.status,
    reason: r.reason,
    requestedBy: nameOf(r.requestedBy),
    approvedBy: nameOf(r.approvedBy),
    rejectedBy: nameOf(r.rejectedBy),
    createdAt: r.createdAt,
    actionedAt: r.actionedAt,
  }));
}

// ── GET → status + list ───────────────────────────────────────────────────────
export async function GET(req: NextRequest) {
  const auth = await authorize(req, undefined, VIEW_ROLES);
  if ('error' in auth) return auth.error;
  const { property, session } = auth;
  const canManage = BACKUP_ROLES.includes(session.role);

  const backups = await listAllPropertyBackups(property.code);
  const latest = backups[0] || null;
  const lastRun = await prisma.backupRun.findFirst({ where: { propertyId: property.id }, orderBy: { startedAt: 'desc' } }) as any;
  const lastOk = await prisma.backupRun.findFirst({ where: { propertyId: property.id, status: 'COMPLETED' }, orderBy: { startedAt: 'desc' } }) as any;
  const lastBackupAt = lastOk?.completedAt || latest?.timestamp || null;
  const needsBackupAlert = !lastBackupAt || Date.now() - new Date(lastBackupAt).getTime() > 26 * 60 * 60 * 1000;
  // A run was logged as COMPLETED but its file is not on this server's disk:
  // BACKUP_DIR is not persistent (wiped on redeploy) or the job wrote elsewhere.
  const lastServerOk = await prisma.backupRun.findFirst({
    where: { propertyId: property.id, status: 'COMPLETED', storageUrl: 'server' },
    orderBy: { startedAt: 'desc' },
  }) as any;
  const filesMissing = Boolean(lastServerOk) && backups.length === 0;
  const runs = await prisma.backupRun.findMany({ where: { propertyId: property.id }, orderBy: { startedAt: 'desc' }, take: 10 }) as any[];
  // An admin sees every restore request for the property; a receptionist sees only their own.
  const restoreRequests = await listRestoreRequests(property.id, canManage ? undefined : session.id);

  return NextResponse.json({
    property: { code: property.code, name: property.name, city: property.city || '' },
    permissions: {
      role: session.role,
      canCreateBackup: true,
      canDownload: true,
      canDelete: canManage,
      canRestore: canManage,
      canRequestRestore: true,
      canActionRestoreRequest: canManage,
      canArchiveRecords: canManage || session.role === 'HOTEL_MANAGER',
    },
    availableModules: BACKUP_MODULES.map(({ id, label, description }) => ({ id, label, description })),
    restoreRequests,
    status: {
      backupFormat: 'JSON',
      storage: 'server',
      desktopPath: 'Saved on the OrderMint PMS server',
      googleDriveDetected: false,
      googleDriveEmail: null,
      googleDrivePath: null,
      latestSnapshot: latest ? `${latest.dateStr} at ${latest.timeStr}` : 'Never',
      lastBackupAt,
      needsBackupAlert,
      lastRunStatus: lastRun?.status || null,
      lastRunError: lastRun?.status === 'FAILED' ? lastRun.error : null,
      totalBackups: backups.length,
      filesMissing,
      keepLast: BACKUP_KEEP,
      schedule: 'Daily automatic backup at night (IST)',
      dbExists: true,
      dbSizeMB: latest?.jsonSize || '—',
    },
    backups,
    recentLogs: runs.map((r) => ({
      propertyCode: property.code, success: r.status === 'COMPLETED', error: r.error || null,
      timestamp: r.startedAt, backupType: r.backupType, jsonSize: r.fileSize ? (r.fileSize / 1024).toFixed(1) + ' KB' : '—',
    })),
    pathSettings: null,
  });
}

// ── POST → create backup, or file / action a restore request ───────────────────
// action 'request-restore'  → VIEW_ROLES  (receptionist included): files a PENDING request
// action 'approve-restore' / 'reject-restore' → BACKUP_ROLES only
// action 'restore'          → still switched off for everyone (unchanged)
// no action                 → BACKUP_ROLES only: creates a real backup (unchanged)
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({} as any));
  const action = body.action as string | undefined;

  if (action === 'request-restore') {
    const auth = await authorize(req, body.propertyCode, VIEW_ROLES);
    if ('error' in auth) return auth.error;
    const backupName = String(body.backupName || '');
    if (!isValidBackupName(backupName)) {
      return NextResponse.json({ success: false, error: 'A valid backup must be selected' }, { status: 400 });
    }
    if (!(await listAllPropertyBackups(auth.property.code)).some((b) => b.name === backupName)) {
      return NextResponse.json({ success: false, error: 'Backup not found' }, { status: 404 });
    }
    const reason = String(body.reason || '').trim().slice(0, 500);
    if (!reason) {
      return NextResponse.json({ success: false, error: 'Please say why this backup needs to be restored' }, { status: 400 });
    }
    const already = await prisma.approvalRequest.findFirst({
      where: { propertyId: auth.property.id, type: 'BACKUP_RESTORE', status: 'PENDING', refId: backupName, requestedBy: auth.session.id },
    });
    if (already) {
      return NextResponse.json({ success: false, error: 'You already have a pending request for this backup' }, { status: 409 });
    }
    await prisma.approvalRequest.create({
      data: {
        propertyId: auth.property.id,
        type: 'BACKUP_RESTORE',
        status: 'PENDING',
        requestedBy: auth.session.id,
        refModule: 'BACKUP',
        refId: backupName,
        reason,
        pinVerified: false,
      },
    });
    return NextResponse.json({
      success: true,
      message: 'Restore request sent to the hotel owner or admin for review.',
    });
  }

  if (action === 'approve-restore' || action === 'reject-restore') {
    const auth = await authorize(req, body.propertyCode);
    if ('error' in auth) return auth.error;
    const requestId = String(body.requestId || '');
    if (!requestId) return NextResponse.json({ success: false, error: 'requestId required' }, { status: 400 });
    const existing = await prisma.approvalRequest.findUnique({ where: { id: requestId } });
    // Scope guard: never action a request belonging to another property.
    if (!existing || existing.propertyId !== auth.property.id || existing.type !== 'BACKUP_RESTORE') {
      return NextResponse.json({ success: false, error: 'Restore request not found' }, { status: 404 });
    }
    if (existing.status !== 'PENDING') {
      return NextResponse.json({ success: false, error: `This request was already ${existing.status.toLowerCase()}` }, { status: 409 });
    }
    await actionApprovalRequest(requestId, action === 'approve-restore' ? 'APPROVE' : 'REJECT', auth.session.id);
    return NextResponse.json({
      success: true,
      // Approving records the decision; it does not run a restore. Restores are
      // still done by OrderMint PMS support from a downloaded backup (see restoreNotAvailable).
      message: action === 'approve-restore'
        ? 'Request approved and logged. Download the backup and contact OrderMint PMS support to carry out the restore.'
        : 'Request rejected and logged.',
    });
  }

  if (action === 'restore') {
    const restoreAuth = await authorize(req, body.propertyCode, BACKUP_ROLES);
    if ('error' in restoreAuth) return restoreAuth.error;
    const backupName = typeof body.backupName === 'string' ? body.backupName : undefined;
    let payload = body.payload && typeof body.payload === 'object' ? body.payload : undefined;
    if (!backupName && !payload) {
      return NextResponse.json({ success: false, error: 'Select a backup or upload a backup JSON file to restore' }, { status: 400 });
    }
    // Read the chosen backup before the safety backup below, which may prune the oldest ones
    if (!payload && backupName) {
      const text = await readPropertyBackupJson(safeCode(restoreAuth.property.code), backupName);
      if (!text) return NextResponse.json({ success: false, error: 'Backup file not found' }, { status: 400 });
      try { payload = JSON.parse(text); } catch {
        return NextResponse.json({ success: false, error: 'Backup file is corrupted or invalid JSON' }, { status: 400 });
      }
    }
    // QA-10: take a safety backup of the current data first, so a wrong restore can be undone
    const safety = await createPropertyBackup(restoreAuth.property.id, 'MANUAL', { storageLocation: 'server' });
    if (!safety.success) {
      return NextResponse.json({ success: false, error: `Could not take a safety backup before restoring: ${safety.error}` }, { status: 500 });
    }
    const restored = await restorePropertyBackup(restoreAuth.property.id, { backupName, payload });
    (restored as any).safetyBackup = safety.backupName;
    return NextResponse.json(restored, { status: restored.success ? 200 : 400 });
  }

  const createAuth = await authorize(req, body.propertyCode, VIEW_ROLES);
  if ('error' in createAuth) return createAuth.error;
  const modules = Array.isArray(body.modules) ? body.modules.filter((m: unknown): m is string => typeof m === 'string') : ['all'];
  const storageLocation = ['laptop', 'custom_folder', 'server', 'cloud'].includes(body.storageLocation)
    ? body.storageLocation
    : 'laptop';
  const includeJson = Boolean(body.includeJson) || storageLocation === 'laptop' || storageLocation === 'custom_folder';

  const result = await createPropertyBackup(createAuth.property.id, 'MANUAL', {
    modules,
    storageLocation,
    includeJson,
  });
  return NextResponse.json(result, { status: result.success ? 200 : 500 });
}

function restoreNotAvailable() {
  return NextResponse.json({
    success: false,
    error: 'Use POST with action "restore" to restore a backup.',
  }, { status: 400 });
}

// ── PUT → restore (switched off) ──────────────────────────────────────────────
export async function PUT(req: NextRequest) {
  const auth = await authorize(req);
  if ('error' in auth) return auth.error;
  return restoreNotAvailable();
}

// ── PATCH → custom folder settings (removed: it let users write to any server folder)
export async function PATCH(req: NextRequest) {
  const auth = await authorize(req);
  if ('error' in auth) return auth.error;
  return NextResponse.json({
    success: false,
    error: 'Backups are stored on the OrderMint PMS server. Custom folders are no longer supported; use Download to keep a copy.',
  }, { status: 410 });
}

// ── DELETE → delete one backup of this property ───────────────────────────────
export async function DELETE(req: NextRequest) {
  const auth = await authorize(req);
  if ('error' in auth) return auth.error;
  const name = req.nextUrl.searchParams.get('name') || '';
  if (!name) return NextResponse.json({ success: false, error: 'name required' }, { status: 400 });
  const onDisk = deletePropertyBackup(auth.property.code, name);
  const inDb = await deleteBackupCopy(safeCode(auth.property.code), name);
  const ok = onDisk || inDb;
  if (!ok) return NextResponse.json({ success: false, error: 'Backup not found' }, { status: 404 });
  return NextResponse.json({ success: true });
}
