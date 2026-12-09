import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiError, apiResponse } from '@/lib/api-utils';
import { authenticateTallyAgent } from '@/lib/tally/queue';

export async function GET(request: NextRequest) {
  try {
    const setting = await authenticateTallyAgent(request);
    if (!setting) return apiError(new Error('Invalid or missing Tally agent API key'), 401);
    if (!setting.syncEnabled) {
      return apiResponse({ postings: [], syncEnabled: false });
    }

    const { searchParams } = new URL(request.url);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') || 50)));
    const now = new Date();

    const candidates = await prisma.tallyPosting.findMany({
      where: {
        propertyId: setting.propertyId,
        OR: [
          { status: 'pending' },
          {
            status: 'failed',
            attempts: { lt: 5 },
            OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
          },
        ],
      },
      orderBy: [{ voucherDate: 'asc' }, { createdAt: 'asc' }],
      take: limit,
    });

    if (candidates.length > 0) {
      await prisma.tallyPosting.updateMany({
        where: { id: { in: candidates.map((c) => c.id) } },
        data: { status: 'sending', attempts: { increment: 1 } },
      });
    }

    const postings = candidates.map((p) => ({
      id: p.id,
      sourceType: p.sourceType,
      sourceId: p.sourceId,
      voucherType: p.voucherType,
      voucherNumber: p.voucherNumber,
      voucherDate: p.voucherDate,
      payload: JSON.parse(p.payloadJson),
      attempts: p.attempts + 1,
    }));

    return apiResponse({ postings, syncEnabled: true });
  } catch (error) {
    return apiError(error);
  }
}
