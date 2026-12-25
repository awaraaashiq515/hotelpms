import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { resolveAdminProperty } from '@/lib/api-utils';
import { guardSession } from '@/lib/api-guard';

const DEFAULT_RATES = {
  EP: 0,
  CP: 350,
  MAP: 850,
  AP: 1400,
};

async function resolvePropertyId(request: NextRequest) {
  const url = new URL(request.url);
  const queryPropertyId = url.searchParams.get('propertyId');
  if (queryPropertyId) return queryPropertyId;

  const session = await getSession();
  if (session) {
    const adminProp = await resolveAdminProperty(session, prisma);
    if (adminProp) return adminProp;
    if (session.propertyId) return session.propertyId;
  }

  const firstProp = await prisma.property.findFirst({ select: { id: true } });
  return firstProp?.id || 'default';
}

export async function GET(request: NextRequest) {
  try {
    const propertyId = await resolvePropertyId(request);
    const key = `MEAL_PLAN_RATES_${propertyId}`;
    const setting = await prisma.systemSetting.findUnique({ where: { key } });

    let rates = { ...DEFAULT_RATES };
    if (setting?.value) {
      try {
        const parsed = JSON.parse(setting.value);
        rates = {
          EP: Math.max(0, Number(parsed.EP ?? DEFAULT_RATES.EP) || 0),
          CP: Math.max(0, Number(parsed.CP ?? DEFAULT_RATES.CP) || 0),
          MAP: Math.max(0, Number(parsed.MAP ?? DEFAULT_RATES.MAP) || 0),
          AP: Math.max(0, Number(parsed.AP ?? DEFAULT_RATES.AP) || 0),
        };
      } catch {}
    }

    return NextResponse.json({ success: true, data: rates, propertyId });
  } catch (error: any) {
    console.error('Meal Plan Rates GET Error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Failed to load meal plan rates' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const propertyId = body?.propertyId || (await resolvePropertyId(request));

    const g = await guardSession({ propertyId: propertyId !== 'default' ? propertyId : undefined });
    if (g.denied) return g.denied;

    const rates = {
      EP: Math.max(0, Number(body?.EP ?? DEFAULT_RATES.EP) || 0),
      CP: Math.max(0, Number(body?.CP ?? DEFAULT_RATES.CP) || 0),
      MAP: Math.max(0, Number(body?.MAP ?? DEFAULT_RATES.MAP) || 0),
      AP: Math.max(0, Number(body?.AP ?? DEFAULT_RATES.AP) || 0),
    };

    const key = `MEAL_PLAN_RATES_${propertyId}`;
    await prisma.systemSetting.upsert({
      where: { key },
      update: { value: JSON.stringify(rates) },
      create: { key, value: JSON.stringify(rates) },
    });

    return NextResponse.json({ success: true, data: rates, message: 'Meal plan prices saved!' });
  } catch (error: any) {
    console.error('Meal Plan Rates POST Error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Failed to save meal plan rates' }, { status: 500 });
  }
}
