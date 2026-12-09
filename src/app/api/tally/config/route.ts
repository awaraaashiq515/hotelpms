import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiError, apiResponse } from '@/lib/api-utils';
import { authenticateTallyAgent, ensureDefaultLedgerMap } from '@/lib/tally/queue';

export async function GET(request: NextRequest) {
  try {
    const setting = await authenticateTallyAgent(request);
    if (!setting) return apiError(new Error('Invalid or missing Tally agent API key'), 401);

    await ensureDefaultLedgerMap(setting.propertyId, prisma);
    const rows = await prisma.tallyLedgerMap.findMany({
      where: { propertyId: setting.propertyId },
      orderBy: { guestflowKey: 'asc' },
    });

    const ledgerMap: Record<string, string> = {};
    for (const r of rows) {
      ledgerMap[r.guestflowKey] = r.tallyLedgerName;
    }

    return apiResponse({
      propertyId: setting.propertyId,
      propertyName: setting.property?.name || '',
      companyName: setting.companyName,
      b2cMode: setting.b2cMode,
      syncEnabled: setting.syncEnabled,
      syncStartDate: setting.syncStartDate,
      ledgerMap,
      ledgerDefinitions: rows,
    });
  } catch (error) {
    return apiError(error);
  }
}
