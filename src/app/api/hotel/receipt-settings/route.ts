import { guardSession } from '@/lib/api-guard';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const g = await guardSession({ propertyId: searchParams.get('propertyId') || (session as any).propertyId });
    if (g.denied) return g.denied;
    const propertyId = g.propertyId;
    if (!propertyId) {
      return apiResponse({ enabled: true });
    }

    const key = `WHATSAPP_ORDER_RECEIPT_${propertyId}`;
    const setting = await prisma.systemSetting.findUnique({ where: { key } });
    return apiResponse({ enabled: setting?.value !== 'false' });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const g = await guardSession({ propertyId: body.propertyId || (session as any).propertyId });
    if (g.denied) return g.denied;
    const propertyId = g.propertyId;
    if (!propertyId) return apiError(new Error('propertyId is required'), 400);

    const enabled = Boolean(body.enabled);
    const key = `WHATSAPP_ORDER_RECEIPT_${propertyId}`;

    await prisma.systemSetting.upsert({
      where: { key },
      update: { value: enabled ? 'true' : 'false' },
      create: { key, value: enabled ? 'true' : 'false' },
    });

    return apiResponse({ enabled }, enabled ? 'WhatsApp bill receipt enabled' : 'WhatsApp bill receipt disabled');
  } catch (error) {
    return apiError(error);
  }
}
