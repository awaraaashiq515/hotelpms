import { hasPlaceholderPaymentValues } from '@/lib/payment-settings';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const settings = await prisma.paymentSetting.findUnique({
      where: { id: 'system' }
    });

    // PAY-03: no made-up bank/UPI defaults; flag the old placeholder values so the owner replaces them
    return NextResponse.json({ success: true, data: settings ?? { id: 'system', upiId: '', upiName: '', bankName: '', bankAccount: '', bankIfsc: '', bankSwift: '' }, placeholder: hasPlaceholderPaymentValues(settings) });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { upiId, upiName, bankName, bankAccount, bankIfsc, bankSwift } = body;

    const settings = await prisma.paymentSetting.upsert({
      where: { id: 'system' },
      create: {
        id: 'system',
        upiId: String(upiId ?? '').trim(),
        upiName: String(upiName ?? '').trim(),
        bankName: String(bankName ?? '').trim(),
        bankAccount: String(bankAccount ?? '').trim(),
        bankIfsc: String(bankIfsc ?? '').trim(),
        bankSwift: String(bankSwift ?? '').trim()
      },
      update: {
        upiId: String(upiId ?? '').trim(),
        upiName: String(upiName ?? '').trim(),
        bankName: String(bankName ?? '').trim(),
        bankAccount: String(bankAccount ?? '').trim(),
        bankIfsc: String(bankIfsc ?? '').trim(),
        bankSwift: String(bankSwift ?? '').trim()
      }
    });

    return NextResponse.json({ success: true, message: 'Payment settings updated successfully', data: settings });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Server error' }, { status: 500 });
  }
}
