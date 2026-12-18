import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { dispatchPurchaseOrderWhatsApp } from '@/lib/b2b-po-whatsapp';

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const orderId = body?.orderId;
    if (!orderId || typeof orderId !== 'string') {
      return NextResponse.json({ success: false, error: 'orderId is required' }, { status: 400 });
    }

    const result = await dispatchPurchaseOrderWhatsApp(orderId);
    return NextResponse.json(result, { status: 200 });
  } catch (error: unknown) {
    console.error('[B2B PO WhatsApp] Error:', error);
    const message = error instanceof Error ? error.message : 'Failed to send PO WhatsApp';
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
