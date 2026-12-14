import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { resolveStaffCaller } from '../_caller';

// Daily linen wash tracker. Uses the DailyWashLog Prisma model; this route used
// SQLite-only raw SQL (fails on PostgreSQL) and seeded made-up wash batches into
// every hotel, which inflated "today" figures. No fake batches are added now.

const todayIST = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().split('T')[0];

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const caller = await resolveStaffCaller(req, {
      propertyId: searchParams.get('propertyId'),
      propertyCode: searchParams.get('propertyCode'),
    });
    if ('error' in caller) return apiError(new Error(caller.error), caller.status);
    const date = searchParams.get('date');

    const logs = await prisma.dailyWashLog.findMany({
      where: { propertyId: caller.propertyId, ...(date ? { date } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    const todayStr = todayIST();
    const todayLogs = logs.filter((l) => l.date === todayStr);
    const sum = (k: 'piecesWashed' | 'cleanCount' | 'soiledPending') =>
      todayLogs.reduce((acc, l) => acc + (Number(l[k]) || 0), 0);

    return apiResponse({
      logs,
      summary: {
        todayPiecesWashed: sum('piecesWashed'),
        todayCleanReady: sum('cleanCount'),
        todaySoiledPending: sum('soiledPending'),
        totalBatches: todayLogs.length,
      },
    });
  } catch (err: any) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { date, itemName, washType, piecesWashed, cleanCount, soiledPending, detergentUsed, washStatus, notes, loggedBy } = body;

    if (!itemName || piecesWashed === undefined) {
      return apiError(new Error('Item name and pieces count are required'), 400);
    }
    const caller = await resolveStaffCaller(req, body);
    if ('error' in caller) return apiError(new Error(caller.error), caller.status);

    const totalWashed = Math.max(0, Math.round(Number(piecesWashed) || 0));
    const clean = cleanCount !== undefined ? Math.max(0, Math.round(Number(cleanCount) || 0)) : totalWashed;
    const soiled = soiledPending !== undefined ? Math.max(0, Math.round(Number(soiledPending) || 0)) : Math.max(0, totalWashed - clean);

    const log = await prisma.dailyWashLog.create({
      data: {
        propertyId: caller.propertyId,
        date: date || todayIST(),
        itemName,
        washType: washType || 'HOTEL_LINEN',
        piecesWashed: totalWashed,
        cleanCount: clean,
        soiledPending: soiled,
        detergentUsed: detergentUsed || 'Standard Detergent Cycle',
        washStatus: washStatus || 'COMPLETED',
        notes: notes || '',
        loggedBy: loggedBy || caller.name || 'Housekeeping Staff',
      },
    });

    return apiResponse({ id: log.id, success: true, message: `Logged ${totalWashed} pieces of ${itemName} washed!` }, 'Created', 201);
  } catch (err: any) {
    return apiError(err);
  }
}
