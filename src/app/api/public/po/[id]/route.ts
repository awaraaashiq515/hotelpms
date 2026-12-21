import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ success: false, error: 'PO ID is required' }, { status: 400 });
    }

    const order = await prisma.b2BOrder.findFirst({
      where: {
        OR: [
          { id },
          { orderNo: id },
          { orderNo: id.toUpperCase() },
          { orderNo: id.toLowerCase() },
        ],
      },
      include: {
        property: {
          select: {
            id: true,
            name: true,
            code: true,
            address: true,
            city: true,
            state: true,
            phone: true,
          },
        },
        supplier: {
          select: {
            id: true,
            name: true,
            phone: true,
            email: true,
            address: true,
            gstNumber: true,
          },
        },
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                unit: true,
                category: true,
              },
            },
          },
        },
      },
    });

    if (!order) {
      return NextResponse.json({ success: false, error: 'Purchase Order not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      data: {
        id: order.id,
        orderNo: order.orderNo,
        status: order.status,
        totalAmount: order.totalAmount,
        deliveryDate: order.deliveryDate,
        comments: order.comments,
        createdAt: order.createdAt,
        property: order.property,
        supplier: order.supplier,
        items: order.items.map((item) => ({
          id: item.id,
          name: item.product?.name || 'Item',
          category: item.product?.category || null,
          quantity: item.quantity,
          unit: item.product?.unit || 'units',
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice,
        })),
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to load Purchase Order' },
      { status: 500 }
    );
  }
}
