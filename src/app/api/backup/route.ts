import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { resolveAuthorizedPropertyId, PropertyAccessError } from '@/lib/property-access';
import {
  BACKUP_KEEP, createPropertyBackup, deletePropertyBackup, listPropertyBackups,
} from '@/lib/property-backup';

/**
 * Hotel Admin → Backup.
 * Rewritten for PostgreSQL (the old version read a SQLite file that the live server
 * does not have, so every backup failed). Owners/admins only, own property only.
 */
const BACKUP_ROLES = ['SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'ADMIN', 'OWNER'];

async function authorize(req: NextRequest, bodyCode?: string) {
  const session: any = await getSession();
  if (!session) return { error: NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 }) };
  if (!BACKUP_ROLES.includes(session.role)) {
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

// ── GET → status + list ───────────────────────────────────────────────────────
export async function GET(req: NextRequest) {
  const auth = await authorize(req);
  if ('error' in auth) return auth.error;
  const { property } = auth;

  const backups = listPropertyBackups(property.code);
  const latest = backups[0] || null;
  const lastRun = await prisma.backupRun.findFirst({ where: { propertyId: property.id }, orderBy: { startedAt: 'desc' } }) as any;
  const lastOk = await prisma.backupRun.findFirst({ where: { propertyId: property.id, status: 'COMPLETED' }, orderBy: { startedAt: 'desc' } }) as any;
  const lastBackupAt = lastOk?.completedAt || latest?.timestamp || null;
  const needsBackupAlert = !lastBackupAt || Date.now() - new Date(lastBackupAt).getTime() > 26 * 60 * 60 * 1000;
  const runs = await prisma.backupRun.findMany({ where: { propertyId: property.id }, orderBy: { startedAt: 'desc' }, take: 10 }) as any[];

  return NextResponse.json({
    property: { code: property.code, name: property.name, city: property.city || '' },
    status: {
      backupFormat: 'JSON',
      storage: 'server',
      desktopPath: 'Saved on the GuestFlow server',
      googleDriveDetected: false,
      googleDriveEmail: null,
      googleDrivePath: null,
      latestSnapshot: latest ? `${latest.dateStr} at ${latest.timeStr}` : 'Never',
      lastBackupAt,
      needsBackupAlert,
      lastRunStatus: lastRun?.status || null,
      lastRunError: lastRun?.status === 'FAILED' ? lastRun.error : null,
      totalBackups: backups.length,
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

// ── POST → create backup (restore is not available from the web yet) ──────────
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({} as any));
  const auth = await authorize(req, body.propertyCode);
  if ('error' in auth) return auth.error;

  if (body.action === 'restore') return restoreNotAvailable();

  const result = await createPropertyBackup(auth.property.id, 'MANUAL');
  return NextResponse.json(result, { status: result.success ? 200 : 500 });
}

function restoreNotAvailable() {
  return NextResponse.json({
    success: false,
    error: 'Restore from the web is switched off for safety. Download the backup and contact GuestFlow support to restore it.',
  }, { status: 501 });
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
    error: 'Backups are stored on the GuestFlow server. Custom folders are no longer supported; use Download to keep a copy.',
  }, { status: 410 });
}

// ── DELETE → delete one backup of this property ───────────────────────────────
export async function DELETE(req: NextRequest) {
  const auth = await authorize(req);
  if ('error' in auth) return auth.error;
  const name = req.nextUrl.searchParams.get('name') || '';
  if (!name) return NextResponse.json({ success: false, error: 'name required' }, { status: 400 });
  const ok = deletePropertyBackup(auth.property.code, name);
  if (!ok) return NextResponse.json({ success: false, error: 'Backup not found' }, { status: 404 });
  return NextResponse.json({ success: true });
}
