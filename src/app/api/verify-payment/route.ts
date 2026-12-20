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
import { createRazorpayClient, getRazorpayConfig, verifyRazorpaySignature } from '@/lib/razorpay';
import { rechargeFromPaidOrder } from '@/lib/razorpay-recharge';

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

    // If this is a message credit recharge for an organization, credit immediately.
    // PAY-01/02: what is credited comes from the order Razorpay holds (amount paid + notes
    // written at create-order), never from packId / customMessages in this request, and a
    // payment can be claimed once across all organisations.
    let creditedMessages = 0;
    if (session.organizationId && (packId || customMessages !== undefined)) {
      const existing = await prisma.messageRechargeRequest.findFirst({
        where: { paymentReference: String(razorpay_payment_id), status: 'APPROVED' },
      });

      if (existing) {
        if (existing.organizationId !== session.organizationId) {
          return NextResponse.json({ success: false, error: 'This payment has already been used.' }, { status: 409 });
        }
        return NextResponse.json({
          success: true,
          verified: true,
          message: `${existing.messageCount.toLocaleString()} messages already credited for this payment.`,
          data: existing,
        });
      }

      let rzpOrder: any = null;
      try {
        rzpOrder = await createRazorpayClient(rzpConfig.keyId, rzpConfig.keySecret).orders.fetch(String(razorpay_order_id));
      } catch (e: any) {
        console.error('[verify-payment] could not fetch Razorpay order', e?.message || e);
      }
      const paidRecharge = rechargeFromPaidOrder(rzpOrder, session.organizationId);
      if (!paidRecharge.ok) {
        return NextResponse.json({ success: false, error: paidRecharge.error }, { status: paidRecharge.status });
      }
      const messageCount = paidRecharge.messageCount;
      const amount = paidRecharge.amountInr;
      let packName = paidRecharge.packName;
      void getCategoryLabel; void getMessageQuotaConfig; void getRateForCategory; void normalizeMessageCategory; void category;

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
