import { getSession } from '@/lib/session';
import { assertCanEditSupplier } from '@/lib/record-access';
import { PropertyAccessError } from '@/lib/property-access';
import { apiError } from '@/lib/api-utils';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const category = searchParams.get('category');

    if (id) {
      const supplier = await prisma.b2BSupplier.findUnique({
        where: { id },
        include: { _count: { select: { products: true, orders: true } } },
      });
      if (!supplier) {
        return NextResponse.json({ error: 'Supplier not found' }, { status: 404 });
      }
      return NextResponse.json(supplier);
    }

    const suppliers = await prisma.b2BSupplier.findMany({
      where: {
        isActive: true,
        approvalStatus: 'APPROVED',
        ...(category ? { category } : {}),
      },
      include: {
        _count: {
          select: { products: true }
        }
      }
    });

    return NextResponse.json(suppliers);
  } catch (error) {
    console.error('B2B Suppliers Error:', error);
    return NextResponse.json({ error: 'Failed to fetch suppliers' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    // SEC-11: sign-in required (was open to anyone on the internet)
    const __session = await getSession().catch(() => null);
    if (!__session) return NextResponse.json({ success: false, error: 'Unauthorized', message: 'Unauthorized' }, { status: 401 });
    const body = await request.json();
    const { id, name, email, phone, address, category, image, city, state, isShopOpen, minOrderAmount, deliveryNote, upiId, gstNumber } = body;

    if (!id) {
      return NextResponse.json({ error: 'Supplier ID is required' }, { status: 400 });
    }

    await assertCanEditSupplier(__session, id);
    const updatedSupplier = await prisma.b2BSupplier.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(email !== undefined ? { email } : {}),
        ...(phone !== undefined ? { phone } : {}),
        ...(address !== undefined ? { address } : {}),
        ...(category !== undefined ? { category } : {}),
        ...(image !== undefined ? { image } : {}),
        ...(city !== undefined ? { city } : {}),
        ...(state !== undefined ? { state } : {}),
        ...(isShopOpen !== undefined ? { isShopOpen: Boolean(isShopOpen) } : {}),
        ...(minOrderAmount !== undefined ? { minOrderAmount: Number(minOrderAmount) || 0 } : {}),
        ...(deliveryNote !== undefined ? { deliveryNote } : {}),
        ...(upiId !== undefined ? { upiId } : {}),
        ...(gstNumber !== undefined ? { gstNumber } : {}),
      }
    });

    return NextResponse.json(updatedSupplier);
  } catch (error) {
    if (error instanceof PropertyAccessError) return apiError(error);
    console.error('Update B2B Supplier Error:', error);
    return NextResponse.json({ error: 'Failed to update supplier profile' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    // SEC-11: sign-in required (was open to anyone on the internet)
    const __session = await getSession().catch(() => null);
    if (!__session) return NextResponse.json({ success: false, error: 'Unauthorized', message: 'Unauthorized' }, { status: 401 });
    const body = await request.json();
    const { name, email, phone, address, category, gstNumber } = body;

    if (!name || !email) {
      return NextResponse.json({ error: 'Name and Email are required' }, { status: 400 });
    }

    // Check if supplier already exists with this email
    const existing = await prisma.b2BSupplier.findUnique({
      where: { email }
    });

    if (existing) {
      return NextResponse.json({ error: 'A supplier with this email already exists' }, { status: 400 });
    }

    // Generate random QR token
    const qrToken = 'sup_' + Math.random().toString(36).substring(2, 15);

    const supplier = await prisma.b2BSupplier.create({
      data: {
        name,
        email,
        phone: phone || null,
        address: address || null,
        category: category || null,
        gstNumber: gstNumber || null,
        qrToken,
        qrEnabled: true,
      }
    });

    return NextResponse.json({ success: true, data: supplier });
  } catch (error: any) {
    console.error('Create B2B Supplier Error:', error);
    return NextResponse.json({ error: error.message || 'Failed to create supplier' }, { status: 500 });
  }
}
