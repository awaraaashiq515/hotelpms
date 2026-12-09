import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiError, apiResponse } from '@/lib/api-utils';
import { authenticateTallyAgent } from '@/lib/tally/queue';

const RETRY_MINUTES = [1, 5, 15, 60];

interface AckItem {
  postingId: string;
  status: 'posted' | 'failed';
  tallyVchId?: string | null;
  error?: string | null;
}

export async function POST(request: NextRequest) {
  try {
    const setting = await authenticateTallyAgent(request);
    if (!setting) return apiError(new Error('Invalid or missing Tally agent API key'), 401);

    const body = await request.json();
    const items: AckItem[] = Array.isArray(body?.results) ? body.results : [body];

    const updated: string[] = [];
    for (const item of items) {
      if (!item?.postingId || (item.status !== 'posted' && item.status !== 'failed')) continue;

      const existing = await prisma.tallyPosting.findFirst({
        where: { id: item.postingId, propertyId: setting.propertyId },
      });
      if (!existing) continue;

      if (item.status === 'posted') {
        await prisma.tallyPosting.update({
          where: { id: existing.id },
          data: {
            status: 'posted',
            tallyVchId: item.tallyVchId || existing.tallyVchId,
            lastError: null,
            nextRetryAt: null,
            postedAt: new Date(),
          },
        });
      } else {
        const idx = Math.max(0, existing.attempts - 1);
        const delayMin = RETRY_MINUTES[Math.min(idx, RETRY_MINUTES.length - 1)];
        const nextRetryAt =
          existing.attempts < 5 ? new Date(Date.now() + delayMin * 60_000) : null;

        await prisma.tallyPosting.update({
          where: { id: existing.id },
          data: {
            status: 'failed',
            lastError: String(item.error || 'Unknown Tally error').slice(0, 1000),
            nextRetryAt,
          },
        });
      }
      updated.push(existing.id);
    }

    return apiResponse({ acknowledged: updated.length, ids: updated });
  } catch (error) {
    return apiError(error);
  }
}
