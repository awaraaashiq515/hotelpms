import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import {
  DEFAULT_MESSAGE_TRIGGERS,
  getMessageQuotaConfig,
  computeQuotaSummary,
  MESSAGE_SETTING_KEYS,
  MESSAGE_TRIGGER_DEFINITIONS,
  normalizeMessageCategory,
} from '@/lib/message-quota';
import { getRazorpayConfig } from '@/lib/razorpay';

export async function GET() {
  try {
    const session = await getSession();
    if (!session || session.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const [config, rzpConfig, orgs, recharges, logGroups, recentLogsAll, triggerSettings] = await Promise.all([
      getMessageQuotaConfig(),
      getRazorpayConfig(),
      prisma.organization.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          subscriptionStatus: true,
          freeMessageLimit: true,
          freeMessagesUsed: true,
          paidMessageBalance: true,
          totalMessagesSent: true,
          properties: {
            select: {
              id: true,
              name: true,
              code: true,
              whatsAppEnabled: true,
              whatsAppProvider: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.messageRechargeRequest.findMany({
        include: {
          organization: {
            select: { id: true, name: true, email: true, phone: true, gstNumber: true, address: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      prisma.messageLog.groupBy({
        by: ['organizationId', 'channel', 'status'],
        _count: { _all: true },
      }),
      prisma.messageLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 300,
        select: {
          id: true,
          organizationId: true,
          propertyId: true,
          channel: true,
          recipient: true,
          status: true,
          creditType: true,
          errorMessage: true,
          createdAt: true,
        },
      }),
      prisma.systemSetting.findMany({
        where: { key: { startsWith: 'HOTEL_MSG_TRIGGERS_' } },
      }),
    ]);

    const userIds = Array.from(
      new Set(recharges.map((r) => r.requestedByUserId).filter((id): id is string => Boolean(id)))
    );
    const propertyIds = Array.from(
      new Set(recharges.map((r) => r.propertyId).filter((id): id is string => Boolean(id)))
    );

    const [users, properties] = await Promise.all([
      userIds.length > 0
        ? prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, fullName: true, email: true },
        })
        : Promise.resolve([]),
      propertyIds.length > 0
        ? prisma.property.findMany({
          where: { id: { in: propertyIds } },
          select: { id: true, name: true, code: true },
        })
        : Promise.resolve([]),
    ]);

    const userMap = new Map(users.map((u) => [u.id, u]));
    const propMap = new Map(properties.map((p) => [p.id, p]));

    const enrichedRecharges = recharges.map((r) => {
      const dt = new Date(r.createdAt);
      const ym = `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const user = r.requestedByUserId ? userMap.get(r.requestedByUserId) : null;
      const prop = r.propertyId ? propMap.get(r.propertyId) : null;
      return {
        ...r,
        invoiceNo: `MSG-INV-${ym}-${r.id.slice(-6).toUpperCase()}`,
        requestedByUser: user || null,
        property: prop || null,
      };
    });

    const triggerMap = new Map<string, Record<string, boolean>>();
    for (const row of triggerSettings) {
      const orgId = row.key.replace('HOTEL_MSG_TRIGGERS_', '');
      try {
        const parsed = JSON.parse(row.value);
        triggerMap.set(orgId, {
          bookingConfirmation: parsed.bookingConfirmation !== false,
          orderBillReceipt: parsed.orderBillReceipt !== false,
          orderStatusUpdates: parsed.orderStatusUpdates !== false,
          agentInvoice: parsed.agentInvoice !== false,
          marketingOffers: parsed.marketingOffers !== false,
          birthdayWishes: parsed.birthdayWishes !== false,
        });
      } catch {
        triggerMap.set(orgId, { ...DEFAULT_MESSAGE_TRIGGERS });
      }
    }

    const logSummaryMap = new Map<string, { whatsappSent: number; smsSent: number; blocked: number; failed: number }>();
    for (const g of logGroups) {
      const entry = logSummaryMap.get(g.organizationId) || { whatsappSent: 0, smsSent: 0, blocked: 0, failed: 0 };
      const cnt = g._count._all || 0;
      if (g.status === 'SENT') {
        if (g.channel === 'SMS') entry.smsSent += cnt;
        else entry.whatsappSent += cnt;
      } else if (g.status === 'BLOCKED_QUOTA') {
        entry.blocked += cnt;
      } else if (g.status === 'FAILED') {
        entry.failed += cnt;
      }
      logSummaryMap.set(g.organizationId, entry);
    }

    const recentLogsByOrg = new Map<string, typeof recentLogsAll>();
    for (const log of recentLogsAll) {
      const list = recentLogsByOrg.get(log.organizationId) || [];
      if (list.length < 15) {
        list.push(log);
        recentLogsByOrg.set(log.organizationId, list);
      }
    }

    const categorySummaryMap = new Map<
      string,
      { utilityPurchased: number; marketingPurchased: number; allPurposePurchased: number; totalSpent: number; rechargeCount: number }
    >();
    for (const r of enrichedRecharges) {
      if (r.status !== 'APPROVED') continue;
      const entry = categorySummaryMap.get(r.organizationId) || {
        utilityPurchased: 0,
        marketingPurchased: 0,
        allPurposePurchased: 0,
        totalSpent: 0,
        rechargeCount: 0,
      };
      const pName = (r.packName || '').toLowerCase();
      if (pName.includes('utility')) {
        entry.utilityPurchased += r.messageCount;
      } else if (pName.includes('marketing')) {
        entry.marketingPurchased += r.messageCount;
      } else {
        entry.allPurposePurchased += r.messageCount;
      }
      entry.totalSpent += Number(r.amount) || 0;
      entry.rechargeCount += 1;
      categorySummaryMap.set(r.organizationId, entry);
    }

    const organizations = orgs.map((org) => ({
      ...org,
      quota: computeQuotaSummary(org, config),
      categorySummary: categorySummaryMap.get(org.id) || {
        utilityPurchased: 0,
        marketingPurchased: 0,
        allPurposePurchased: 0,
        totalSpent: 0,
        rechargeCount: 0,
      },
      logSummary: logSummaryMap.get(org.id) || { whatsappSent: 0, smsSent: 0, blocked: 0, failed: 0 },
      triggers: triggerMap.get(org.id) || { ...DEFAULT_MESSAGE_TRIGGERS },
      recentLogs: recentLogsByOrg.get(org.id) || [],
    }));

    return NextResponse.json({
      success: true,
      data: {
        config,
        triggerDefinitions: MESSAGE_TRIGGER_DEFINITIONS,
        razorpay: {
          enabled: rzpConfig.enabled,
          keyId: rzpConfig.keyId,
          hasSecret: Boolean(rzpConfig.keySecret),
          keySecretMasked: rzpConfig.keySecret ? `••••${rzpConfig.keySecret.slice(-4)}` : '',
        },
        organizations,
        recharges: enrichedRecharges,
      },
    });
  } catch (error: any) {
    console.error('[Super Admin Message Credits GET Error]:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to load message credit settings' },
      { status: 500 }
    );
  }
}

// PUT: Update global free message limit, price per message, packs, and enforcement toggle
export async function PUT(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const updates: Record<string, string> = {};

    if (body.quotaEnabled !== undefined) {
      updates.MSG_QUOTA_ENABLED = String(Boolean(body.quotaEnabled));
    }
    if (body.freeLimit !== undefined) {
      const val = Math.max(0, Math.floor(Number(body.freeLimit) || 0));
      updates.MSG_FREE_LIMIT = String(val);
    }
    if (body.pricePerUnit !== undefined) {
      const val = Math.max(0.05, Number(body.pricePerUnit) || 0.5);
      updates.MSG_PRICE_PER_UNIT = String(val);
    }
    if (body.categoryRates && typeof body.categoryRates === 'object') {
      if (body.categoryRates.utility !== undefined) {
        const val = Math.max(0.05, Number(body.categoryRates.utility) || 0.2);
        updates.MSG_RATE_UTILITY = String(val);
      }
      if (body.categoryRates.marketing !== undefined) {
        const val = Math.max(0.05, Number(body.categoryRates.marketing) || 1.0);
        updates.MSG_RATE_MARKETING = String(val);
      }
    }
    if (body.minRechargeCount !== undefined) {
      const val = Math.max(1, Math.floor(Number(body.minRechargeCount) || 100));
      updates.MSG_MIN_RECHARGE_COUNT = String(val);
    }
    if (body.lowBalanceThreshold !== undefined) {
      const val = Math.max(0, Math.floor(Number(body.lowBalanceThreshold) || 10));
      updates.MSG_LOW_BALANCE_THRESHOLD = String(val);
    }
    if (Array.isArray(body.packs)) {
      const sanitized = body.packs.map((p: any, idx: number) => ({
        id: String(p.id || `pack-${idx + 1}`),
        name: String(p.name || `Pack ${idx + 1}`).trim(),
        messages: Math.max(1, Math.floor(Number(p.messages) || 100)),
        price: Math.max(1, Number(p.price) || 99),
        category: normalizeMessageCategory(p.category),
        ...(p.badge ? { badge: String(p.badge).trim() } : {}),
      }));
      updates.MSG_PACKS_JSON = JSON.stringify(sanitized);
    }

    for (const key of MESSAGE_SETTING_KEYS) {
      if (updates[key] !== undefined) {
        await prisma.systemSetting.upsert({
          where: { key },
          update: { value: updates[key] },
          create: { key, value: updates[key] },
        });
      }
    }

    if (body.razorpay && typeof body.razorpay === 'object') {
      if (body.razorpay.enabled !== undefined) {
        await prisma.systemSetting.upsert({
          where: { key: 'RAZORPAY_ENABLED' },
          update: { value: String(Boolean(body.razorpay.enabled)) },
          create: { key: 'RAZORPAY_ENABLED', value: String(Boolean(body.razorpay.enabled)) },
        });
      }
      if (body.razorpay.keyId !== undefined) {
        await prisma.systemSetting.upsert({
          where: { key: 'RAZORPAY_KEY_ID' },
          update: { value: String(body.razorpay.keyId).trim() },
          create: { key: 'RAZORPAY_KEY_ID', value: String(body.razorpay.keyId).trim() },
        });
      }
      if (body.razorpay.keySecret && String(body.razorpay.keySecret).trim().length > 0) {
        await prisma.systemSetting.upsert({
          where: { key: 'RAZORPAY_KEY_SECRET' },
          update: { value: String(body.razorpay.keySecret).trim() },
          create: { key: 'RAZORPAY_KEY_SECRET', value: String(body.razorpay.keySecret).trim() },
        });
      }
    }

    const [config, rzpConfig] = await Promise.all([
      getMessageQuotaConfig(),
      getRazorpayConfig(),
    ]);
    return NextResponse.json({
      success: true,
      message: 'Global message quota, pricing & Razorpay settings updated successfully',
      data: config,
      razorpay: {
        enabled: rzpConfig.enabled,
        keyId: rzpConfig.keyId,
        hasSecret: Boolean(rzpConfig.keySecret),
        keySecretMasked: rzpConfig.keySecret ? `••••${rzpConfig.keySecret.slice(-4)}` : '',
      },
    });
  } catch (error: any) {
    console.error('[Super Admin Message Credits PUT Error]:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update settings' },
      { status: 500 }
    );
  }
}

// POST: Approve/Reject recharge OR update specific organization's free limit / paid balance
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { action } = body;

    if (action === 'APPROVE_RECHARGE' || action === 'REJECT_RECHARGE') {
      const { rechargeId, adminNotes } = body;
      if (!rechargeId) {
        return NextResponse.json({ success: false, error: 'rechargeId is required' }, { status: 400 });
      }

      const recharge = await prisma.messageRechargeRequest.findUnique({
        where: { id: rechargeId },
      });

      if (!recharge) {
        return NextResponse.json({ success: false, error: 'Recharge request not found' }, { status: 404 });
      }
      if (recharge.status !== 'PENDING_APPROVAL') {
        return NextResponse.json(
          { success: false, error: `Recharge request is already ${recharge.status}` },
          { status: 400 }
        );
      }

      if (action === 'APPROVE_RECHARGE') {
        const updated = await prisma.$transaction(async (tx) => {
          const reqUpdated = await tx.messageRechargeRequest.update({
            where: { id: rechargeId },
            data: {
              status: 'APPROVED',
              adminNotes: adminNotes || null,
              approvedBy: session.id,
              approvedAt: new Date(),
            },
          });

          await tx.organization.update({
            where: { id: recharge.organizationId },
            data: {
              paidMessageBalance: { increment: recharge.messageCount },
              messageQuotaAlertSent: false,
            },
          });

          if (recharge.propertyId) {
            await tx.notification.create({
              data: {
                propertyId: recharge.propertyId,
                title: 'Message Credits Added!',
                message: `Your recharge of ${recharge.messageCount.toLocaleString()} messages (₹${recharge.amount}) has been approved and credited to your account.`,
                type: 'MESSAGE_QUOTA_RECHARGED',
                priority: 'HIGH',
              },
            });
          }

          return reqUpdated;
        });

        return NextResponse.json({
          success: true,
          message: `Approved! ${recharge.messageCount} messages credited to organization.`,
          data: updated,
        });
      } else {
        const updated = await prisma.$transaction(async (tx) => {
          const reqUpdated = await tx.messageRechargeRequest.update({
            where: { id: rechargeId },
            data: {
              status: 'REJECTED',
              adminNotes: adminNotes || 'Payment reference could not be verified.',
              approvedBy: session.id,
              approvedAt: new Date(),
            },
          });

          if (recharge.propertyId) {
            await tx.notification.create({
              data: {
                propertyId: recharge.propertyId,
                title: 'Message Recharge Rejected',
                message: `Your message recharge request for ${recharge.messageCount} messages (₹${recharge.amount}) was rejected. Reason: ${adminNotes || 'Payment verification failed.'}`,
                type: 'MESSAGE_QUOTA_REJECTED',
                priority: 'HIGH',
              },
            });
          }

          return reqUpdated;
        });

        return NextResponse.json({
          success: true,
          message: 'Recharge request rejected.',
          data: updated,
        });
      }
    }

    if (action === 'UPDATE_ORG_QUOTA') {
      const { organizationId, freeMessageLimit, addPaidCredits, exactPaidBalance, freeMessagesUsed, resetFreeUsed } = body;
      if (!organizationId) {
        return NextResponse.json({ success: false, error: 'organizationId is required' }, { status: 400 });
      }

      const org = await prisma.organization.findUnique({
        where: { id: organizationId },
        include: { properties: { select: { id: true }, take: 1 } },
      });
      if (!org) {
        return NextResponse.json({ success: false, error: 'Organization not found' }, { status: 404 });
      }

      const creditsToAdd = Number(addPaidCredits) || 0;
      const hasExactPaid = exactPaidBalance !== undefined && exactPaidBalance !== null && exactPaidBalance !== '';
      const parsedExactPaid = hasExactPaid ? Math.max(0, Math.floor(Number(exactPaidBalance) || 0)) : null;

      const updatedOrg = await prisma.$transaction(async (tx) => {
        const data: any = {};

        if (freeMessageLimit === null || freeMessageLimit === '') {
          data.freeMessageLimit = null;
        } else if (freeMessageLimit !== undefined) {
          const nextFreeLimit = Math.max(0, Math.floor(Number(freeMessageLimit) || 0));
          data.freeMessageLimit = nextFreeLimit;
          if (nextFreeLimit > (org.freeMessagesUsed || 0)) {
            data.messageQuotaAlertSent = false;
          }
        }

        if (resetFreeUsed) {
          data.freeMessagesUsed = 0;
          data.messageQuotaAlertSent = false;
        } else if (freeMessagesUsed !== undefined && freeMessagesUsed !== null && freeMessagesUsed !== '') {
          data.freeMessagesUsed = Math.max(0, Math.floor(Number(freeMessagesUsed) || 0));
        }

        let grantedDelta = 0;
        if (parsedExactPaid !== null) {
          data.paidMessageBalance = parsedExactPaid;
          grantedDelta = parsedExactPaid - (org.paidMessageBalance || 0);
          if (parsedExactPaid > (org.paidMessageBalance || 0)) {
            data.messageQuotaAlertSent = false;
          }
        } else if (creditsToAdd !== 0) {
          const nextPaid = Math.max(0, (org.paidMessageBalance || 0) + Math.floor(creditsToAdd));
          data.paidMessageBalance = nextPaid;
          grantedDelta = nextPaid - (org.paidMessageBalance || 0);
          if (creditsToAdd > 0) {
            data.messageQuotaAlertSent = false;
          }
        }

        const res = await tx.organization.update({
          where: { id: organizationId },
          data,
        });

        if (grantedDelta > 0) {
          await tx.messageRechargeRequest.create({
            data: {
              organizationId,
              propertyId: org.properties[0]?.id || null,
              messageCount: grantedDelta,
              amount: 0,
              packName: 'Super Admin Bonus Credit',
              paymentReference: 'ADMIN_GRANT',
              paymentMode: 'ADMIN_GRANT',
              status: 'APPROVED',
              approvedBy: session.id,
              approvedAt: new Date(),
            },
          });
        }

        return res;
      });

      return NextResponse.json({
        success: true,
        message: 'Organization message quota updated successfully',
        data: updatedOrg,
      });
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('[Super Admin Message Credits POST Error]:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Server error' },
      { status: 500 }
    );
  }
}
