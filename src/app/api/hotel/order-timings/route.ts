import { NextRequest } from 'next/server';
import { sameOrganization } from '@/lib/staff-scope';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { checkOrderWindowStatus } from '@/lib/hotel/order-timings';

const KEY_PREFIX = 'room_order_timings_';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    let propertyId = searchParams.get('propertyId');

    if (!propertyId) {
      const session = await getSession().catch(() => null);
      propertyId = session?.propertyId || null;
    }

    if (!propertyId) {
      const firstProp = await prisma.property.findFirst({ select: { id: true } });
      propertyId = firstProp?.id || null;
    }

    if (!propertyId) {
      return apiResponse(checkOrderWindowStatus({ enabled: false }));
    }

    const row = await prisma.systemSetting.findUnique({
      where: { key: `${KEY_PREFIX}${propertyId}` },
    });

    let parsed: any = { enabled: false, openTime: '07:00', closeTime: '23:00', closedMessage: '' };
    if (row?.value) {
      try {
        parsed = { ...parsed, ...JSON.parse(row.value) };
      } catch {}
    }

    return apiResponse(checkOrderWindowStatus(parsed));
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const allowedRoles = ['HOTEL_ADMIN', 'HOTEL_MANAGER', 'SUPER_ADMIN', 'RESTAURANTS_ADMIN'];
    if (!allowedRoles.includes(String(session.role || ''))) {
      return apiError(new Error('Only Admin or Manager can update order timings'), 403);
    }

    const body = await request.json();
    let propertyId = body.propertyId || session.propertyId;
    if (propertyId && !(await sameOrganization(session, propertyId))) return apiError(new Error('Property not found'), 404);
    if (!propertyId) {
      const firstProp = await prisma.property.findFirst({ select: { id: true } });
      propertyId = firstProp?.id || null;
    }
    if (!propertyId) {
      return apiError(new Error('Property ID is required'), 400);
    }

    const payload = {
      enabled: Boolean(body.enabled),
      openTime: String(body.openTime || '07:00'),
      closeTime: String(body.closeTime || '23:00'),
      closedMessage: String(body.closedMessage || '').trim(),
    };

    const key = `${KEY_PREFIX}${propertyId}`;
    await prisma.systemSetting.upsert({
      where: { key },
      create: { key, value: JSON.stringify(payload) },
      update: { value: JSON.stringify(payload) },
    });

    return apiResponse(checkOrderWindowStatus(payload), 'Room ordering timings saved');
  } catch (error) {
    return apiError(error);
  }
}
