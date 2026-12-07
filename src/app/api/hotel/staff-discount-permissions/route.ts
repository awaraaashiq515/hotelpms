import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';

const LIMIT_PREFIX = 'staff_discount_limit_';
const USAGE_PREFIX = 'staff_discount_usage_';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const me = searchParams.get('me') === 'true';
    let staffId = searchParams.get('staffId');

    if (me) {
      const staff = await prisma.staffMember.findFirst({
        where: { userId: session.id },
        select: { id: true, name: true },
      });
      if (!staff) {
        return apiResponse({ staffId: null, maxDiscountPercent: 0, usages: [] });
      }
      staffId = staff.id;
      const [limitRow, usageRow] = await Promise.all([
        prisma.systemSetting.findUnique({ where: { key: `${LIMIT_PREFIX}${staffId}` } }),
        prisma.systemSetting.findUnique({ where: { key: `${USAGE_PREFIX}${staffId}` } }),
      ]);
      let maxDiscountPercent = 0;
      if (limitRow?.value) {
        try {
          maxDiscountPercent = Number(JSON.parse(limitRow.value).maxDiscountPercent || 0);
        } catch {}
      }
      let usages: any[] = [];
      if (usageRow?.value) {
        try {
          const parsed = JSON.parse(usageRow.value);
          if (Array.isArray(parsed)) usages = parsed;
        } catch {}
      }
      return apiResponse({
        staffId: staff.id,
        staffName: staff.name,
        maxDiscountPercent,
        usages,
      });
    }

    if (staffId) {
      const [limitRow, usageRow] = await Promise.all([
        prisma.systemSetting.findUnique({ where: { key: `${LIMIT_PREFIX}${staffId}` } }),
        prisma.systemSetting.findUnique({ where: { key: `${USAGE_PREFIX}${staffId}` } }),
      ]);
      let maxDiscountPercent = 0;
      if (limitRow?.value) {
        try {
          maxDiscountPercent = Number(JSON.parse(limitRow.value).maxDiscountPercent || 0);
        } catch {}
      }
      let usages: any[] = [];
      if (usageRow?.value) {
        try {
          const parsed = JSON.parse(usageRow.value);
          if (Array.isArray(parsed)) usages = parsed;
        } catch {}
      }
      return apiResponse({ staffId, maxDiscountPercent, usages });
    }

    // Return all limits map
    const rows = await prisma.systemSetting.findMany({
      where: { key: { startsWith: LIMIT_PREFIX } },
    });
    const permissions: Record<string, number> = {};
    for (const row of rows) {
      const id = row.key.slice(LIMIT_PREFIX.length);
      try {
        const parsed = JSON.parse(row.value);
        permissions[id] = Number(parsed.maxDiscountPercent || 0);
      } catch {
        permissions[id] = 0;
      }
    }

    return apiResponse({ permissions });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { action = 'SET_LIMIT', staffId } = body;

    if (!staffId) {
      return apiError(new Error('staffId is required'), 400);
    }

    if (action === 'LOG_USAGE') {
      const key = `${USAGE_PREFIX}${staffId}`;
      const existing = await prisma.systemSetting.findUnique({ where: { key } });
      let list: any[] = [];
      if (existing?.value) {
        try {
          const parsed = JSON.parse(existing.value);
          if (Array.isArray(parsed)) list = parsed;
        } catch {}
      }

      const entry = {
        id: `disc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        folioId: body.folioId || null,
        guestName: body.guestName || 'Guest',
        roomNumber: body.roomNumber || '',
        discountAmount: Number(body.discountAmount || 0),
        discountPercent: Number(body.discountPercent || 0),
        reason: body.reason || '',
        appliedBy: session.email || session.id || 'Staff',
        usedAt: new Date().toISOString(),
      };

      const updatedList = [entry, ...list].slice(0, 100);
      await prisma.systemSetting.upsert({
        where: { key },
        create: { key, value: JSON.stringify(updatedList) },
        update: { value: JSON.stringify(updatedList) },
      });

      return apiResponse(entry, 'Discount usage logged');
    }

    // SET_LIMIT: restrict to admin/manager/owner roles
    const allowedRoles = ['HOTEL_ADMIN', 'HOTEL_MANAGER', 'SUPER_ADMIN', 'RESTAURANTS_ADMIN'];
    if (!allowedRoles.includes(String(session.role || ''))) {
      return apiError(new Error('Only Admin or Manager can set staff discount permissions'), 403);
    }

    const pct = Math.min(100, Math.max(0, Number(body.maxDiscountPercent ?? 0)));
    const key = `${LIMIT_PREFIX}${staffId}`;
    const value = JSON.stringify({
      maxDiscountPercent: pct,
      updatedBy: session.email || session.id,
      updatedAt: new Date().toISOString(),
    });

    await prisma.systemSetting.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    });

    return apiResponse({ staffId, maxDiscountPercent: pct }, `Discount permission set to ${pct}%`);
  } catch (error) {
    return apiError(error);
  }
}
