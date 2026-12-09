import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiError, apiResponse } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { resolveAuthorizedPropertyId } from '@/lib/property-access';

export async function GET(request: NextRequest) {
  try {
    const session: any = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const propertyId = await resolveAuthorizedPropertyId(
      session,
      { propertyId: searchParams.get('propertyId') },
      prisma,
    );
    if (!propertyId) return apiError(new Error('Property not found'), 404);

    const status = searchParams.get('status') || 'all';
    const limit = Math.min(200, Math.max(10, Number(searchParams.get('limit') || 100)));

    const where: any = { propertyId };
    if (status !== 'all') where.status = status;

    const [postings, grouped, setting] = await Promise.all([
      prisma.tallyPosting.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        take: limit,
      }),
      prisma.tallyPosting.groupBy({
        by: ['status'],
        where: { propertyId },
        _count: { _all: true },
      }),
      prisma.tallySetting.findUnique({
        where: { propertyId },
        select: { syncEnabled: true, lastSeenAt: true, tallyReachable: true, activeCompany: true, companyName: true },
      }),
    ]);

    const counts: Record<string, number> = { pending: 0, sending: 0, posted: 0, failed: 0, skipped: 0 };
    for (const g of grouped) counts[g.status] = g._count._all;

    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
    const agentOffline = Boolean(
      setting?.syncEnabled && (!setting.lastSeenAt || new Date(setting.lastSeenAt).getTime() < twoHoursAgo),
    );

    return apiResponse({
      postings,
      counts,
      health: {
        syncEnabled: Boolean(setting?.syncEnabled),
        lastSeenAt: setting?.lastSeenAt || null,
        tallyReachable: Boolean(setting?.tallyReachable),
        activeCompany: setting?.activeCompany || null,
        companyName: setting?.companyName || '',
        agentOffline,
        hasFailures: counts.failed > 0,
      },
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session: any = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const propertyId = await resolveAuthorizedPropertyId(
      session,
      { propertyId: body?.propertyId },
      prisma,
    );
    if (!propertyId) return apiError(new Error('Property not found'), 404);

    const action = String(body?.action || '');

    if (action === 'retry' && body.postingId) {
      const updated = await prisma.tallyPosting.updateMany({
        where: { id: String(body.postingId), propertyId },
        data: { status: 'pending', attempts: 0, nextRetryAt: null, lastError: null },
      });
      return apiResponse({ updated: updated.count }, 'Posting queued for retry');
    }

    if (action === 'retry_all_failed') {
      const updated = await prisma.tallyPosting.updateMany({
        where: { propertyId, status: 'failed' },
        data: { status: 'pending', attempts: 0, nextRetryAt: null, lastError: null },
      });
      return apiResponse({ updated: updated.count }, 'All failed postings queued for retry');
    }

    if (action === 'skip' && body.postingId) {
      const updated = await prisma.tallyPosting.updateMany({
        where: { id: String(body.postingId), propertyId },
        data: { status: 'skipped', nextRetryAt: null },
      });
      return apiResponse({ updated: updated.count }, 'Posting marked as skipped');
    }

    if (action === 'create_test_posting') {
      // Educational mode in Tally only accepts 1st, 2nd, or last day of month -> use 2026-04-01
      const testDate = new Date('2026-04-01T10:00:00.000Z');
      const suffix = Date.now().toString().slice(-5);
      const voucherNumber = `GF-TEST-${suffix}`;
      const posting = await prisma.tallyPosting.create({
        data: {
          propertyId,
          sourceType: 'invoice',
          sourceId: `sandbox-test-${suffix}`,
          voucherType: 'Sales',
          voucherNumber,
          voucherDate: testDate,
          status: 'pending',
          payloadJson: JSON.stringify({
            voucherType: 'Sales',
            voucherNumber,
            voucherDate: testDate.toISOString(),
            partyLedgerKey: 'walkin',
            narration: 'Sandbox test invoice (Room 2000 + F&B 500 + 5% GST)',
            entries: [
              { ledgerKey: 'walkin', side: 'debit', amount: 2625, isPartyLedger: true },
              { ledgerKey: 'room_revenue', side: 'credit', amount: 2000 },
              { ledgerKey: 'fnb_sales', side: 'credit', amount: 500 },
              { ledgerKey: 'cgst', side: 'credit', amount: 62.5 },
              { ledgerKey: 'sgst', side: 'credit', amount: 62.5 },
            ],
          }),
        },
      });
      return apiResponse({ posting }, 'Sandbox test posting queued (dated 1 Apr 2026 for Tally Educational mode)');
    }

    return apiError(new Error('Unsupported action'), 400);
  } catch (error) {
    return apiError(error);
  }
}
