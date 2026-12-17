import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import {
  getCategoryLabel,
  getMessageQuotaConfig,
  getRateForCategory,
  normalizeMessageCategory,
} from '@/lib/message-quota';
import { createRazorpayClient, getRazorpayConfig } from '@/lib/razorpay';

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const rzpConfig = await getRazorpayConfig();
    if (!rzpConfig.enabled) {
      return NextResponse.json(
        { success: false, error: 'Razorpay payment gateway is currently disabled by Super Admin.' },
        { status: 400 }
      );
    }

    if (!rzpConfig.keyId || !rzpConfig.keySecret) {
      return NextResponse.json(
        { success: false, error: 'Razorpay credentials are not configured.' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const { packId, customMessages, category, amount: rawAmount, currency = 'INR', receipt } = body;

    let amountPaise = 0;
    let messageCount = 0;
    let packName = 'Message Credits';

    if (packId || customMessages !== undefined) {
      const quotaConfig = await getMessageQuotaConfig();

      if (packId) {
        const pack = quotaConfig.packs.find((p) => p.id === packId);
        if (!pack) {
          return NextResponse.json(
            { success: false, error: 'Selected message pack not found.' },
            { status: 400 }
          );
        }
        messageCount = pack.messages;
        const catLabel = getCategoryLabel(pack.category || category);
        packName = pack.category && pack.category !== 'ALL' ? `${pack.name} [${catLabel}]` : pack.name;
        amountPaise = Math.round(pack.price * 100);
      } else {
        messageCount = Math.floor(Number(customMessages) || 0);
        if (messageCount < quotaConfig.minRechargeCount) {
          return NextResponse.json(
            {
              success: false,
              error: `Minimum custom recharge is ${quotaConfig.minRechargeCount} messages.`,
            },
            { status: 400 }
          );
        }
        const normalizedCat = normalizeMessageCategory(category);
        const unitRate = getRateForCategory(quotaConfig, normalizedCat);
        const inr = Math.round(messageCount * unitRate * 100) / 100;
        packName = `${getCategoryLabel(normalizedCat)} · Custom (${messageCount.toLocaleString()} Messages)`;
        amountPaise = Math.round(inr * 100);
      }
    } else {
      amountPaise = Math.floor(Number(rawAmount) || 0);
    }

    if (!Number.isFinite(amountPaise) || amountPaise < 100) {
      return NextResponse.json(
        { success: false, error: 'Amount must be at least 100 paise (₹1.00).' },
        { status: 400 }
      );
    }

    const razorpay = createRazorpayClient(rzpConfig.keyId, rzpConfig.keySecret);
    const orderReceipt =
      receipt || `msg_${session.organizationId?.slice(-8) || 'ord'}_${Date.now()}`.slice(0, 40);

    const order = await razorpay.orders.create({
      amount: amountPaise,
      currency: String(currency || 'INR').toUpperCase(),
      receipt: orderReceipt,
      notes: {
        organizationId: session.organizationId || '',
        packId: packId || '',
        messageCount: String(messageCount || 0),
        packName,
      },
    });

    return NextResponse.json({
      success: true,
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      key_id: rzpConfig.keyId,
      messageCount,
      packName,
    });
  } catch (error: any) {
    console.error('[Razorpay create-order Error]:', error);
    const statusCode = error?.statusCode === 401 ? 401 : 500;
    return NextResponse.json(
      {
        success: false,
        error:
          error?.error?.description ||
          error?.message ||
          'Failed to create Razorpay order',
      },
      { status: statusCode }
    );
  }
}
