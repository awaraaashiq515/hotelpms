import { assertOrderParty } from '@/lib/record-access';
import { guardSession } from '@/lib/api-guard';
import { PropertyAccessError } from '@/lib/property-access';
import { apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { syncOrderToInventory } from '@/lib/b2b-inventory-sync';
import { dispatchPurchaseOrderWhatsApp } from '@/lib/b2b-po-whatsapp';

// Place a new B2B Order
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      propertyId,
      supplierId,
      items,
      totalAmount,
      deliveryDate,
      comments,
      orderNo: customOrderNo,
      stockRequestIds,
      assignedStaffName,
      assignedStaffPhone,
      status: requestedStatus,
      autoReceive,
      sendWhatsApp,
    } = body;

    if (!propertyId || !supplierId || !items || items.length === 0) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }
    // SEC-11: only staff of that hotel may place its purchase orders
    const g = await guardSession({ propertyId });
    if (g.denied) return g.denied;

    const isInstantDelivery = requestedStatus === 'DELIVERED' || autoReceive === true;
    const initialStatus = isInstantDelivery ? 'DELIVERED' : 'PENDING';

    // Generate a unique order number
    const orderNo = customOrderNo || `PO-${Date.now().toString().slice(-6)}`;

    // Prepare valid B2BProduct IDs for each item
    const preparedItems = [];
    for (const item of items) {
      let validProductId = item.productId;
      let existingProduct = null;

      if (validProductId && !validProductId.startsWith('p_') && !validProductId.startsWith('restock-')) {
        existingProduct = await prisma.b2BProduct.findUnique({ where: { id: validProductId } });
      }

      if (!existingProduct) {
        // Find existing product by name & supplierId or create a new one
        const productName = item.name || 'Order Item';
        const found = await prisma.b2BProduct.findFirst({
          where: { supplierId, name: productName },
        });

        if (found) {
          validProductId = found.id;
          if (item.description && !found.description) {
            await prisma.b2BProduct.update({
              where: { id: found.id },
              data: { description: item.description },
            }).catch(() => null);
          }
        } else {
          const createdProduct = await prisma.b2BProduct.create({
            data: {
              supplierId,
              name: productName,
              description: item.description || null,
              price: Number(item.unitPrice) || 0,
              unit: item.unit || 'pcs',
              stockQuantity: 500,
              category: item.category || 'Kitchen & Grocery',
            },
          });
          validProductId = createdProduct.id;
        }
      }

      preparedItems.push({
        productId: validProductId,
        quantity: Number(item.quantity) || 1,
        unitPrice: Number(item.unitPrice) || 0,
        totalPrice: (Number(item.quantity) || 1) * (Number(item.unitPrice) || 0),
      });
    }

    const order = await prisma.b2BOrder.create({
      data: {
        propertyId,
        supplierId,
        orderNo,
        totalAmount: Number(totalAmount) || 0,
        status: initialStatus,
        deliveryDate: deliveryDate ? new Date(deliveryDate) : null,
        comments: comments || null,
        buyerPhone: assignedStaffPhone || null,
        buyerRestaurant: assignedStaffName || null,
        items: {
          create: preparedItems,
        },
        statusLogs: {
          create: {
            status: initialStatus,
            note: isInstantDelivery
              ? `PO Created & Received immediately into Inventory by Hotel.`
              : (assignedStaffName
                ? `PO Created by Hotel. Assigned Receiver: ${assignedStaffName}${assignedStaffPhone ? ` (${assignedStaffPhone})` : ''}`
                : (comments ? `PO Created: ${comments}` : 'PO Created via Hotel Purchasing')),
          },
        },
      },
      include: {
        items: { include: { product: true } },
        statusLogs: true,
        supplier: true,
        property: true,
      },
    });

    // If stock was received immediately, sync to InventoryItem and StockItem right away!
    if (isInstantDelivery) {
      await syncOrderToInventory(prisma, order.id);
    }

    // If stockRequestIds were converted from Kitchen Requisitions, mark them as APPROVED/COMPLETED
    if (Array.isArray(stockRequestIds) && stockRequestIds.length > 0) {
      try {
        await prisma.stockRequest.updateMany({
          where: { id: { in: stockRequestIds } },
          data: {
            status: isInstantDelivery ? 'COMPLETED' : 'APPROVED',
            remarks: `PO Generated: ${orderNo}`,
            resolvedAt: new Date(),
          },
        });
      } catch (err) {
        console.warn('Failed to update linked stock requests:', err);
      }
    }

    // Dispatch Meta WhatsApp PO template if requested (and not an instant walk-in receipt)
    let whatsappStatus: any = null;
    if (sendWhatsApp === true && !isInstantDelivery) {
      whatsappStatus = await dispatchPurchaseOrderWhatsApp(order.id).catch((err) => ({
        success: false,
        error: err?.message || 'WhatsApp dispatch failed',
      }));
    }

    return NextResponse.json({ ...order, whatsappStatus });
  } catch (error) {
    console.error('Place B2B Order Error:', error);
    return NextResponse.json({ error: 'Failed to place order' }, { status: 500 });
  }
}

// Get orders for a property or supplier
export async function GET(request: Request) {
  try {
    // SEC-11: sign-in required (was open to anyone on the internet)
    const __session = await getSession().catch(() => null);
    if (!__session) return NextResponse.json({ success: false, error: 'Unauthorized', message: 'Unauthorized' }, { status: 401 });
    const { searchParams } = new URL(request.url);
    const supplierId = searchParams.get('supplierId');
    // The purchasing screen asks without naming a hotel: it means the hotel of the signed-in user.
    const propertyId = searchParams.get('propertyId') || (supplierId ? null : __session.propertyId);
    const orderId = searchParams.get('orderId');

    if (orderId) {
      const order = await prisma.b2BOrder.findUnique({
        where: { id: orderId },
        include: {
          items: {
            include: { product: true }
          },
          statusLogs: {
            orderBy: { createdAt: 'desc' }
          },
          supplier: true,
          property: true
        }
      });
      // QA-12: the WhatsApp dispatch that was here used POST-only variables and threw on every order lookup
      if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
      if (order.propertyId) {
        const og = await guardSession({ propertyId: order.propertyId });
        if (og.denied && !['SUPPLIER', 'B2B_SUPPLIER', 'SUPER_ADMIN'].includes(String(__session?.role))) return og.denied;
      }
      return NextResponse.json(order);
    }

    if (!propertyId && !supplierId) {
      return NextResponse.json({ error: 'propertyId or supplierId is required' }, { status: 400 });
    }
    if (propertyId) {
      const pg = await guardSession({ propertyId });
      if (pg.denied) return pg.denied;
    }

    const orders = await prisma.b2BOrder.findMany({
      where: {
        ...(propertyId ? { propertyId } : {}),
        ...(supplierId ? { supplierId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        supplier: {
          select: {
            id: true,
            name: true,
            phone: true,
            email: true,
            category: true,
            address: true,
          },
        },
        property: {
          select: {
            id: true,
            name: true,
            code: true,
            phone: true,
          },
        },
        items: { include: { product: true } }
      }
    });

    return NextResponse.json(orders);
  } catch (error) {
    console.error('Fetch B2B Orders Error:', error);
    return NextResponse.json({ error: 'Failed to fetch orders' }, { status: 500 });
  }
}

// Update order status (used by hotel receiver or supplier)
export async function PATCH(request: Request) {
  try {
    // SEC-11: sign-in required (was open to anyone on the internet)
    const __session = await getSession().catch(() => null);
    if (!__session) return NextResponse.json({ success: false, error: 'Unauthorized', message: 'Unauthorized' }, { status: 401 });
    const body = await request.json();
    const { orderId, status, note, rating, reviewNote, comments, items, paymentStatus, paidAmount, paymentMode } = body;

    if (!orderId) {
      return NextResponse.json({ error: 'Order ID is required' }, { status: 400 });
    }

    // Handle Restaurant rating and feedback submission
    await assertOrderParty(__session, orderId);
    if (rating !== undefined) {
      const updatedOrder = await prisma.b2BOrder.update({
        where: { id: orderId },
        data: {
          rating: Number(rating),
          reviewNote: reviewNote || comments || null,
          ...(comments !== undefined ? { comments } : {}),
        }
      });
      return NextResponse.json(updatedOrder);
    }

    // Handle payment status / khata update
    if (paymentStatus !== undefined && !status && !items) {
      const updatedOrder = await prisma.b2BOrder.update({
        where: { id: orderId },
        data: {
          paymentStatus,
          ...(paidAmount !== undefined ? { paidAmount: Number(paidAmount) || 0 } : {}),
          ...(paymentMode !== undefined ? { paymentMode } : {}),
        },
      });
      return NextResponse.json(updatedOrder);
    }

    if (!status && (!Array.isArray(items) || items.length === 0)) {
      return NextResponse.json({ error: 'Status or item updates required' }, { status: 400 });
    }

    const updatedOrder = await prisma.$transaction(async (tx: any) => {
      let recalculatedTotal: number | undefined = undefined;

      if (Array.isArray(items) && items.length > 0) {
        for (const itemUpdate of items) {
          if (!itemUpdate.id) continue;
          const qty = Math.max(0, Number(itemUpdate.quantity) || 0);
          const rate = Math.max(0, Number(itemUpdate.unitPrice) || 0);
          await tx.b2BOrderItem.update({
            where: { id: itemUpdate.id },
            data: {
              quantity: qty,
              unitPrice: rate,
              totalPrice: qty * rate,
            },
          });
        }
        const allItems = await tx.b2BOrderItem.findMany({ where: { orderId } });
        recalculatedTotal = allItems.reduce((sum: number, it: any) => sum + Number(it.totalPrice || 0), 0);
      }

      const order = await tx.b2BOrder.update({
        where: { id: orderId },
        data: {
          ...(status ? { status } : {}),
          ...(recalculatedTotal !== undefined ? { totalAmount: recalculatedTotal } : {}),
          ...(paymentStatus !== undefined ? { paymentStatus } : {}),
          ...(paidAmount !== undefined ? { paidAmount: Number(paidAmount) || 0 } : {}),
          ...(paymentMode !== undefined ? { paymentMode } : {}),
          ...(comments !== undefined ? { comments } : {}),
        },
        include: { items: { include: { product: true } }, supplier: true, property: true },
      });

      await tx.b2BOrderLog.create({
        data: {
          orderId,
          status: status || order.status,
          note: note || (recalculatedTotal !== undefined ? `Rates/quantities updated (New Total: ₹${recalculatedTotal})` : `Status updated to ${status}`)
        }
      });

      // Synchronize full inventory when DELIVERED
      if (status === 'DELIVERED') {
        await syncOrderToInventory(tx, orderId);
      }

      return order;
    });

    return NextResponse.json(updatedOrder);
  } catch (error) {
    if (error instanceof PropertyAccessError) return apiError(error);
    console.error('Update B2B Order Error:', error);
    return NextResponse.json({ error: 'Failed to update order' }, { status: 500 });
  }
}
