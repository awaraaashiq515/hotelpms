/**
 * src/server/services/backup.service.ts
 * WP-0.12: Server backup service.
 * Creates BackupRun records and checks staleness alerts.
 */

import { prisma } from '@/lib/prisma';

// Before: this wrote a "COMPLETED" BackupRun pointing at a file that was never made.
// Now it makes a real property backup (see src/lib/property-backup.ts).
export async function createDatabaseBackup(propertyId?: string, backupType: 'AUTO' | 'MANUAL' = 'AUTO') {
  if (!propertyId) {
    const { runScheduledBackups } = await import('@/lib/property-backup');
    return runScheduledBackups();
  }
  const { createPropertyBackup } = await import('@/lib/property-backup');
  return createPropertyBackup(propertyId, backupType);
}

export async function checkBackupStaleness(propertyId?: string): Promise<{ isStale: boolean; lastBackupAt: Date | null; hoursSinceLast: number }> {
  const lastBackup = await prisma.backupRun.findFirst({
    where: {
      ...(propertyId ? { propertyId } : {}),
      status: 'COMPLETED',
    },
    orderBy: { completedAt: 'desc' },
  });

  if (!lastBackup || !lastBackup.completedAt) {
    return { isStale: true, lastBackupAt: null, hoursSinceLast: Infinity };
  }

  const hoursSinceLast = (Date.now() - new Date(lastBackup.completedAt).getTime()) / (1000 * 60 * 60);
  return {
    isStale: hoursSinceLast > 26,
    lastBackupAt: lastBackup.completedAt,
    hoursSinceLast,
  };
}
