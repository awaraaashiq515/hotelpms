import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { resolveAdminProperty } from '@/lib/api-utils';
import {
  getCategoryLabel,
  getMessageQuotaConfig,
  getRateForCategory,
  normalizeMessageCategory,
} from '@/lib/message-quota';
import { getRazorpayConfig, verifyRazorpaySignature } from '@/lib/razorpay';

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      razorpay_payment_id,
      razorpay_order_id,
      razorpay_signature,
      packId,
      customMessages,
      category,
    } = body;

    if (!razorpay_payment_id || !razorpay_order_id || !razorpay_signature) {
      return NextResponse.json(
        {
          success: false,
          error: 'Missing required fields: razorpay_payment_id, razorpay_order_id, razorpay_signature',
        },
        { status: 400 }
      );
    }

    const rzpConfig = await getRazorpayConfig();
    if (!rzpConfig.keySecret) {
      return NextResponse.json(
        { success: false, error: 'Razorpay secret is not configured.' },
        { status: 500 }
      );
    }

    const isValid = verifyRazorpaySignature(
      String(razorpay_order_id),
      String(razorpay_payment_id),
      String(razorpay_signature),
      rzpConfig.keySecret
    );

    if (!isValid) {
      return NextResponse.json(
        { success: false, error: 'Invalid payment signature. Payment not verified.' },
        { status: 400 }
      );
    }

    // If this is a message credit recharge for an organization, credit immediately
    let creditedMessages = 0;
    if (session.organizationId && (packId || customMessages !== undefined)) {
      const existing = await prisma.messageRechargeRequest.findFirst({
        where: {
          organizationId: session.organizationId,
          paymentReference: String(razorpay_payment_id),
          status: 'APPROVED',
        },
      });

      if (existing) {
        return NextResponse.json({
          success: true,
          verified: true,
          message: `${existing.messageCount.toLocaleString()} messages already credited for this payment.`,
          data: existing,
        });
      }

      const quotaConfig = await getMessageQuotaConfig();
      let messageCount = 0;
      let amount = 0;
      let packName = 'Razorpay Top-Up';

      if (packId) {
        const pack = quotaConfig.packs.find((p) => p.id === packId);
        if (!pack) {
          return NextResponse.json(
            { success: false, error: 'Selected message pack not found.' },
            { status: 400 }
          );
        }
        messageCount = pack.messages;
        amount = pack.price;
        const catLabel = getCategoryLabel(pack.category || category);
        packName = pack.category && pack.category !== 'ALL' ? `${pack.name} [${catLabel}]` : pack.name;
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
        amount = Math.round(messageCount * unitRate * 100) / 100;
        packName = `${getCategoryLabel(normalizedCat)} · Custom (${messageCount.toLocaleString()} Messages)`;
      }

      const propertyId = await resolveAdminProperty(session, prisma);

      await prisma.$transaction(async (tx) => {
        await tx.messageRechargeRequest.create({
          data: {
            organizationId: session.organizationId,
            propertyId: propertyId || null,
            requestedByUserId: session.id,
            messageCount,
            amount,
            packName,
            paymentReference: String(razorpay_payment_id),
            paymentMode: 'RAZORPAY',
            status: 'APPROVED',
            adminNotes: `Instant Razorpay Checkout (Order: ${razorpay_order_id})`,
            approvedBy: 'RAZORPAY_AUTO',
            approvedAt: new Date(),
          },
        });

        await tx.organization.update({
          where: { id: session.organizationId },
          data: {
            paidMessageBalance: { increment: messageCount },
            messageQuotaAlertSent: false,
          },
        });

        if (propertyId) {
          await tx.notification.create({
            data: {
              propertyId,
              title: 'Message Credits Added Instantly!',
              message: `Razorpay payment verified! ${messageCount.toLocaleString()} messages (₹${amount}) have been credited to your account.`,
              type: 'MESSAGE_QUOTA_RECHARGED',
              priority: 'HIGH',
            },
          });
        }
      });

      creditedMessages = messageCount;
    }

    return NextResponse.json({
      success: true,
      verified: true,
      creditedMessages,
      message:
        creditedMessages > 0
          ? `Payment verified! ${creditedMessages.toLocaleString()} messages credited immediately.`
          : 'Payment signature verified successfully.',
    });
  } catch (error: any) {
    console.error('[Razorpay verify-payment Error]:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to verify payment' },
      { status: 500 }
    );
  }
}
