import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiError, apiResponse } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { resolveAuthorizedPropertyId } from '@/lib/property-access';
import { ensureDefaultLedgerMap, generateAgentApiKey } from '@/lib/tally/queue';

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

    let setting = await prisma.tallySetting.findUnique({ where: { propertyId } });
    if (!setting) {
      const prop = await prisma.property.findUnique({ where: { id: propertyId }, select: { name: true } });
      setting = await prisma.tallySetting.create({
        data: {
          propertyId,
          companyName: prop?.name || '',
        },
      });
    }

    await ensureDefaultLedgerMap(propertyId, prisma);
    const ledgerMaps = await prisma.tallyLedgerMap.findMany({
      where: { propertyId },
      orderBy: { guestflowKey: 'asc' },
    });

    return apiResponse({
      setting: {
        id: setting.id,
        propertyId: setting.propertyId,
        companyName: setting.companyName,
        hasApiKey: Boolean(setting.agentApiKeyHash),
        agentApiKeyPrefix: setting.agentApiKeyPrefix,
        b2cMode: setting.b2cMode,
        syncEnabled: setting.syncEnabled,
        syncStartDate: setting.syncStartDate,
        lastSeenAt: setting.lastSeenAt,
        agentVersion: setting.agentVersion,
        tallyReachable: setting.tallyReachable,
        activeCompany: setting.activeCompany,
      },
      ledgerMaps,
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: NextRequest) {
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

    const setting = await prisma.tallySetting.upsert({
      where: { propertyId },
      update: {
        companyName: body.companyName !== undefined ? String(body.companyName).trim() : undefined,
        b2cMode: body.b2cMode === 'day_summary' ? 'day_summary' : body.b2cMode === 'per_invoice' ? 'per_invoice' : undefined,
        syncEnabled: typeof body.syncEnabled === 'boolean' ? body.syncEnabled : undefined,
        syncStartDate: body.syncStartDate ? new Date(body.syncStartDate) : body.syncStartDate === null ? null : undefined,
      },
      create: {
        propertyId,
        companyName: String(body.companyName || '').trim(),
        b2cMode: body.b2cMode === 'day_summary' ? 'day_summary' : 'per_invoice',
        syncEnabled: Boolean(body.syncEnabled),
        syncStartDate: body.syncStartDate ? new Date(body.syncStartDate) : null,
      },
    });

    if (Array.isArray(body.ledgerMaps)) {
      for (const item of body.ledgerMaps) {
        if (!item?.guestflowKey || !item?.tallyLedgerName) continue;
        await prisma.tallyLedgerMap.upsert({
          where: {
            propertyId_guestflowKey: {
              propertyId,
              guestflowKey: String(item.guestflowKey).trim(),
            },
          },
          update: {
            tallyLedgerName: String(item.tallyLedgerName).trim(),
            tallyParentGroup: String(item.tallyParentGroup || 'Sales Accounts').trim(),
            sacCode: item.sacCode ? String(item.sacCode).trim() : null,
            taxType: item.taxType ? String(item.taxType).trim() : null,
          },
          create: {
            propertyId,
            guestflowKey: String(item.guestflowKey).trim(),
            tallyLedgerName: String(item.tallyLedgerName).trim(),
            tallyParentGroup: String(item.tallyParentGroup || 'Sales Accounts').trim(),
            sacCode: item.sacCode ? String(item.sacCode).trim() : null,
            taxType: item.taxType ? String(item.taxType).trim() : null,
          },
        });
      }
    }

    return apiResponse({ setting }, 'Tally settings saved');
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session: any = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json().catch(() => ({}));
    const propertyId = await resolveAuthorizedPropertyId(
      session,
      { propertyId: body?.propertyId },
      prisma,
    );
    if (!propertyId) return apiError(new Error('Property not found'), 404);

    const { rawKey, hash, prefix } = generateAgentApiKey();
    await prisma.tallySetting.upsert({
      where: { propertyId },
      update: { agentApiKeyHash: hash, agentApiKeyPrefix: prefix },
      create: { propertyId, companyName: '', agentApiKeyHash: hash, agentApiKeyPrefix: prefix },
    });

    return apiResponse({ apiKey: rawKey, prefix }, 'New Tally agent API key generated');
  } catch (error) {
    return apiError(error);
  }
}
