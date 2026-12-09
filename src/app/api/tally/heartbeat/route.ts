import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiError, apiResponse } from '@/lib/api-utils';
import { authenticateTallyAgent } from '@/lib/tally/queue';

export async function POST(request: NextRequest) {
  try {
    const setting = await authenticateTallyAgent(request);
    if (!setting) return apiError(new Error('Invalid or missing Tally agent API key'), 401);

    const body = await request.json().catch(() => ({}));
    const agentVersion = body?.agentVersion ? String(body.agentVersion) : setting.agentVersion;
    const tallyReachable = Boolean(body?.tallyReachable);
    const activeCompany = body?.activeCompany ? String(body.activeCompany) : null;

    await prisma.tallySetting.update({
      where: { id: setting.id },
      data: {
        lastSeenAt: new Date(),
        agentVersion,
        tallyReachable,
        activeCompany,
      },
    });

    const companyMatches =
      Boolean(setting.companyName) &&
      Boolean(activeCompany) &&
      setting.companyName.trim().toLowerCase() === activeCompany!.trim().toLowerCase();

    return apiResponse({
      ok: true,
      syncEnabled: setting.syncEnabled,
      expectedCompany: setting.companyName,
      companyMatches,
      serverTime: new Date().toISOString(),
    });
  } catch (error) {
    return apiError(error);
  }
}
