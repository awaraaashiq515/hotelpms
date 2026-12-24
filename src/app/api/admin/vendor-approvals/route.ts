import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { sendWhatsAppMessage } from '@/lib/whatsapp';
import { toWhatsAppNumber } from '@/lib/phone';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || 'ALL';

    const suppliers = await prisma.b2BSupplier.findMany({
      where: status !== 'ALL' ? { approvalStatus: status } : undefined,
      include: {
        _count: { select: { products: true, orders: true } },
        users: {
          select: { id: true, fullName: true, email: true, phone: true },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const data = suppliers.map((s) => ({
      id: s.id,
      name: s.name,
      email: s.email,
      phone: s.phone,
      address: s.address,
      city: s.city,
      state: s.state,
      category: s.category || 'General',
      gstNumber: s.gstNumber,
      upiId: s.upiId,
      minOrderAmount: s.minOrderAmount,
      deliveryNote: s.deliveryNote,
      phoneVerified: s.phoneVerified,
      approvalStatus: s.approvalStatus,
      rejectionReason: s.rejectionReason,
      approvedAt: s.approvedAt,
      isActive: s.isActive,
      isShopOpen: s.isShopOpen,
      productCount: s._count.products,
      orderCount: s._count.orders,
      ownerName: s.users[0]?.fullName || s.name,
      createdAt: s.createdAt,
    }));

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error('Admin Vendor Approvals GET Error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Failed to fetch vendors' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { supplierId, action, rejectionReason } = body;

    if (!supplierId || !action) {
      return NextResponse.json({ success: false, error: 'supplierId and action are required' }, { status: 400 });
    }

    const existing = await prisma.b2BSupplier.findUnique({ where: { id: supplierId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Vendor not found' }, { status: 404 });
    }

    let updateData: any = {};
    if (action === 'APPROVE') {
      updateData = {
        approvalStatus: 'APPROVED',
        isActive: true,
        rejectionReason: null,
        approvedAt: new Date(),
        approvedById: session.id,
      };
    } else if (action === 'REJECT') {
      updateData = {
        approvalStatus: 'REJECTED',
        isActive: false,
        rejectionReason: rejectionReason?.trim() || 'Details could not be verified by Super Admin.',
      };
    } else if (action === 'TOGGLE_ACTIVE') {
      updateData = {
        isActive: !existing.isActive,
      };
    } else {
      return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
    }

    const updated = await prisma.b2BSupplier.update({
      where: { id: supplierId },
      data: updateData,
    });

    // Notify vendor via WhatsApp when approved or rejected
    if ((action === 'APPROVE' || action === 'REJECT') && existing.phone) {
      const targetMobile = toWhatsAppNumber(existing.phone) || existing.phone;
      const msg =
        action === 'APPROVE'
          ? `Congratulations ${existing.name}! Your OrderMint B2B Vendor Shop has been APPROVED by Super Admin. Log in to /b2b/supplier to add your products and receive hotel orders.`
          : `Hello ${existing.name}, your OrderMint B2B Vendor registration was not approved. Reason: ${updateData.rejectionReason}`;
      await sendWhatsAppMessage({ mobile: targetMobile, message: msg }).catch(() => null);
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    console.error('Admin Vendor Approvals PATCH Error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Failed to update vendor' }, { status: 500 });
  }
}
