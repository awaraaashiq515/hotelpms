import { publicPaymentSettings } from '@/lib/payment-settings';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

/**
 * Public endpoint — returns only safe payment fields needed for the checkout screen.
 * Does NOT expose sensitive admin settings.
 */
export async function GET(req: NextRequest) {
  try {
    const settings = await prisma.paymentSetting.findUnique({
      where: { id: 'system' }
    });

    // Only expose what the customer needs to see
    return NextResponse.json({ success: true, data: publicPaymentSettings(settings) });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Server error' }, { status: 500 });
  }
}
