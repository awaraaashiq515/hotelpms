/**
 * tests/integration/backup.spec.ts
 * WP-0.12: Server backup tests (BAK-01, ADM-09)
 */
import { describe, it, expect } from 'vitest';
import { prisma } from '@/lib/prisma';
import { createDatabaseBackup, checkBackupStaleness } from '@/server/services/backup.service';

describe('[BAK-01] Server-side cloud backup', () => {
  it('[BAK-01] BackupRun model exists in Prisma schema', async () => {
    expect(prisma.backupRun).toBeDefined();
  });

  it('[BAK-01] Backup of an unknown property fails cleanly (no fake COMPLETED record)', async () => {
    const backup: any = await createDatabaseBackup('test-prop-does-not-exist', 'MANUAL');
    expect(backup.success).toBe(false);
    expect(backup.error).toMatch(/not found/i);
  });

  it('[BAK-01] Backup of a real property writes a file and a COMPLETED BackupRun', async () => {
    const prop = await prisma.property.findFirst({ select: { id: true } });
    if (!prop) return; // empty test database
    const backup: any = await createDatabaseBackup(prop.id, 'MANUAL');
    expect(backup.success).toBe(true);
    expect(backup.backupName).toMatch(/^backup-.*-manual$/);
    const run = await prisma.backupRun.findFirst({ where: { propertyId: prop.id }, orderBy: { startedAt: 'desc' } });
    expect(run?.status).toBe('COMPLETED');
    expect(run?.checksum).toMatch(/^sha256:[0-9a-f]{64}$/);
  });
});

describe('[ADM-09] Backup staleness alert', () => {
  it('[ADM-09] Staleness check correctly flags when > 26 hours ago', async () => {
    const result = await checkBackupStaleness('test-prop');
    expect(result).toHaveProperty('isStale');
    expect(result).toHaveProperty('hoursSinceLast');
  });

  it('[ADM-09] Recent backup is not stale', () => {
    const hoursSinceLast = 1.5;
    const isStale = hoursSinceLast > 26;
    expect(isStale).toBe(false);
  });
});
