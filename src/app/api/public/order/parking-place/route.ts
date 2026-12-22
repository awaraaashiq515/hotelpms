import { priceGuestItems } from '@/lib/pos/menu-price';
import { NextRequest } from 'next/server';
import { effectiveItemTax, NO_GST_TAX_TYPES } from '@/lib/hotel/fnb-tax';
import { specifiedPremisesFor } from '@/lib/hotel/fnb-tax-server';
import { prisma } from '@/lib/prisma';
import { secureJson } from '@/lib/secure-json';
import { getNextKotNumber } from '@/lib/kot-generator';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { slotId, items, customerName, customerPhone, vehicleNumber, guestCount, serviceMode } = body;

    if (!slotId || !items || !Array.isArray(items) || items.length === 0) {
      return secureJson({ success: false, message: 'Invalid order data' }, { status: 400 });
    }

    // Find the parking slot and its property
    const slot = await (prisma as any).parkingSlot.findUnique({
      where: { id: slotId },
      include: { property: true },
    });

    if (!slot) {
      return secureJson({ success: false, message: 'Parking slot not found' }, { status: 404 });
    }

    const propertyId = slot.propertyId;

    // Get default outlet
    let outletId: string | null = null;
    const defaultOutlet = await prisma.outlet.findFirst({ where: { propertyId } });
    outletId = defaultOutlet?.id || null;

    if (!outletId) {
      return secureJson(
        { success: false, message: 'Outlet not configured for this restaurant' },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx: any) => {
      // Find or create active order for this slot
      let order = await tx.posOrder.findFirst({
        where: {
          deletedAt: null,
          parkingSlotId: slotId,
          status: { in: ['OPEN', 'PENDING', 'PLACED', 'IN_KITCHEN', 'READY', 'SERVED', 'BILL_PRINTED', 'KOT_RUNNING', 'PAYMENT_AWAITING_APPROVAL'] },
          orderType: { in: ['PARKING', 'TAKEAWAY'] },
        },
        include: { items: true },
      });

      let guestId = null;
      if (customerPhone) {
        let guest = await tx.guest.findFirst({
          where: { mobile: customerPhone, organizationId: slot.property.organizationId }
        });
        if (!guest) {
          guest = await tx.guest.create({
            data: { firstName: customerName || 'Guest', mobile: customerPhone, organizationId: slot.property.organizationId }
          });
        }
        guestId = guest.id;
      }

      if (!order) {
        order = await tx.posOrder.create({
          data: {
            propertyId,
            outletId,
            orderNo: `PARK-${Date.now()}`,
            orderType: serviceMode === 'PACKED' ? 'TAKEAWAY' : 'PARKING',
            status: 'OPEN',
            parkingSlotId: slotId,
            tableNo: customerName || 'Parking Customer',
            vehicleNumber: vehicleNumber || null,
            guestCount: guestCount || 1,
            guestId: guestId,
          },
          include: { items: true },
        });
      } else {
        if (guestId && !order.guestId) {
          await tx.posOrder.update({ where: { id: order.id }, data: { guestId } });
        }
      }

      // Process items
      const newItemsForKot: any[] = [];
      let subtotalIncrease = 0;
      let taxAmountIncrease = 0;
      let grandTotalIncrease = 0;

      // Menu prices only: the price sent by the guest's phone is never used
      for (const item of await priceGuestItems(tx, propertyId, items)) {
        const productId = item.productId || item.id;
        if (!productId) continue;

        const product = await tx.product.findUnique({ where: { id: productId } });
        if (!product) continue;

        const unitPrice = item.unitPrice;
        const totalAmountRaw = unitPrice * item.quantity;
        const __specifiedPremises = await specifiedPremisesFor(propertyId);
        // G-04/G-06: restaurant-service rate follows the premises; NON_GST/EXEMPT and 0% stay untaxed
        const { rate: taxRate, taxType } = effectiveItemTax(product, __specifiedPremises);

        let lineSubtotal = 0;
        let lineTax = 0;
        let lineGrandTotal = 0;

        if ((NO_GST_TAX_TYPES.has(taxType) || taxRate === 0)) {
          lineSubtotal = totalAmountRaw;
          lineTax = 0;
          lineGrandTotal = totalAmountRaw;
        } else if (taxType === 'INCLUSIVE') {
          lineSubtotal = totalAmountRaw / (1 + taxRate / 100);
          lineTax = totalAmountRaw - lineSubtotal;
          lineGrandTotal = totalAmountRaw;
        } else {
          lineSubtotal = totalAmountRaw;
          lineTax = totalAmountRaw * (taxRate / 100);
          lineGrandTotal = totalAmountRaw + lineTax;
        }

        subtotalIncrease += lineSubtotal;
        taxAmountIncrease += lineTax;
        grandTotalIncrease += lineGrandTotal;

        const orderItem = await tx.posOrderItem.create({
          data: {
            posOrderId: order.id,
            productId: product.id,
            quantity: item.quantity,
            unitPrice,
            taxAmount: lineTax,
            totalAmount: totalAmountRaw,
          },
        });

        newItemsForKot.push({
          productId: product.id,
          itemName: product.name,
          quantity: item.quantity,
          orderItemId: orderItem.id,
        });
      }

      // Update order totals
      const updatedOrder = await tx.posOrder.update({
        where: { id: order.id },
        data: {
          subtotal: { increment: subtotalIncrease },
          taxAmount: { increment: taxAmountIncrease },
          grandTotal: { increment: grandTotalIncrease },
        },
      });

      // Create KOT
      const kotNo = await getNextKotNumber(propertyId, tx);
      const kotTicket = await tx.kotTicket.create({
        data: {
          kotNo,
          orderId: order.id,
          propertyId,
          outletId,
          parkingSlotId: slotId,
          tableNo: `PARK: ${slot.name} (${serviceMode === 'PACKED' ? 'PACKED' : 'IN-CAR'})`,
          status: 'NEW',
          createdBy: customerName ? `QR: ${customerName}` : 'Parking Customer',
        },
      });

      await tx.kotItem.createMany({
        data: newItemsForKot.map((item) => ({
          kotId: kotTicket.id,
          orderItemId: item.orderItemId,
          productId: item.productId,
          itemName: item.itemName,
          quantity: item.quantity,
          status: 'NEW',
        })),
      });

      // Update slot status
      await tx.parkingSlot.update({
        where: { id: slotId },
        data: { status: 'OCCUPIED' },
      });

      return { order: updatedOrder, kot: kotTicket };
    });

    return secureJson({ success: true, message: 'Parking order placed successfully', data: result });
  } catch (error: any) {
    console.error('Parking Order Placement Error:', error);
    return secureJson({ success: false, message: error?.status ? error.message : 'Internal server error' }, { status: error?.status || 500 });
  }
}
