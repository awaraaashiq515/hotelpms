import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { resolveAdminProperty } from '@/lib/api-utils';
import {
  getMessageQuotaConfig,
  getOrganizationMessageQuota,
} from '@/lib/message-quota';
import { getRazorpayConfig } from '@/lib/razorpay';

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !session.organizationId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const [quota, config, rzpConfig, paymentSettings, recharges, logs] = await Promise.all([
      getOrganizationMessageQuota(session.organizationId),
      getMessageQuotaConfig(),
      getRazorpayConfig(),
      prisma.paymentSetting.findUnique({ where: { id: 'system' } }),
      prisma.messageRechargeRequest.findMany({
        where: { organizationId: session.organizationId },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      prisma.messageLog.findMany({
        where: { organizationId: session.organizationId },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        quota,
        config,
        razorpay: {
          enabled: rzpConfig.enabled && Boolean(rzpConfig.keyId && rzpConfig.keySecret),
          keyId: rzpConfig.enabled ? rzpConfig.keyId : '',
        },
        paymentSettings: paymentSettings || {
          upiId: 'pay@ordermint',
          upiName: 'OrderMint PMS',
          bankName: 'OrderMint Global Bank',
          bankAccount: '1200384819283',
          bankIfsc: 'ORDM0001092',
          bankSwift: 'ORDMININBB',
        },
        recharges,
        logs,
      },
    });
  } catch (error: any) {
    console.error('[Hotel Message Credits GET Error]:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to load message credits' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !session.organizationId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { packId, customMessages, paymentReference, paymentMode } = body;

    if (!paymentReference || String(paymentReference).trim().length < 6) {
      return NextResponse.json(
        { success: false, error: 'Please enter a valid UTR / Payment Reference (minimum 6 characters).' },
        { status: 400 }
      );
    }

    const config = await getMessageQuotaConfig();
    let messageCount = 0;
    let amount = 0;
    let packName = 'Custom Top-Up';

    if (packId) {
      const selectedPack = config.packs.find((p) => p.id === packId);
      if (!selectedPack) {
        return NextResponse.json({ success: false, error: 'Selected message pack not found.' }, { status: 400 });
      }
      messageCount = selectedPack.messages;
      amount = selectedPack.price;
      packName = selectedPack.name;
    } else {
      messageCount = Math.floor(Number(customMessages) || 0);
      if (messageCount < config.minRechargeCount) {
        return NextResponse.json(
          {
            success: false,
            error: `Minimum custom recharge is ${config.minRechargeCount} messages.`,
          },
          { status: 400 }
        );
      }
      amount = Math.round(messageCount * config.pricePerUnit * 100) / 100;
      packName = `Custom (${messageCount.toLocaleString()} Messages)`;
    }

    const propertyId = await resolveAdminProperty(session, prisma);

    const created = await prisma.messageRechargeRequest.create({
      data: {
        organizationId: session.organizationId,
        propertyId: propertyId || null,
        requestedByUserId: session.id,
        messageCount,
        amount,
        packName,
        paymentReference: String(paymentReference).trim(),
        paymentMode: paymentMode === 'BANK' ? 'BANK' : 'UPI',
        status: 'PENDING_APPROVAL',
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Payment reference submitted! Super Admin will verify and credit your messages shortly.',
      data: created,
    });
  } catch (error: any) {
    console.error('[Hotel Message Credits POST Error]:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to submit recharge request' },
      { status: 500 }
    );
  }
}
