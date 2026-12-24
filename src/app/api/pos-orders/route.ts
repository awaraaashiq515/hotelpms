import { NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { apiError, apiResponse, getMultiTenantWhere } from '@/lib/api-utils'
import { getSession } from '@/lib/session'
import { createNotification } from '@/lib/notificationService'
import { getNextKotNumber } from '@/lib/kot-generator'
import { guardSession } from '@/lib/api-guard'
import { specifiedPremisesFor } from '@/lib/hotel/fnb-tax-server'
import { LOCK_TX, lockInTx } from '@/lib/db-lock'
import { BillInputError, computeBill, FINAL_ORDER_STATUSES, resolveBillLines } from '@/lib/pos/billing'

const orderItemSchema = z.object({
  productId: z.string().min(1, 'Product is required'),
  quantity: z.number().int().min(0, 'Quantity must be >= 0'),
  unitPrice: z.number().min(0),
  discountAmount: z.number().default(0),
  taxAmount: z.number().default(0),
  name: z.string().optional(),
  variantId: z.string().optional().nullable(),
  variantName: z.string().optional().nullable(),
  portion: z.string().optional().nullable(),
})

const posOrderSchema = z.object({
  propertyId: z.string().optional(),
  outletId: z.string().optional(),
  orderType: z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY', 'PARKING', 'ROOM_SERVICE']).optional().default('DINE_IN'),
  tableNo: z.string().optional(),
  restaurantTableId: z.string().optional(),
  parkingSlotId: z.string().optional(),
  vehicleNumber: z.string().optional(),
  roomId: z.string().optional(),
  roomServiceRoomNo: z.string().optional(),
  folioId: z.string().optional(),
  driverId: z.string().nullable().optional(),
  guestId: z.string().nullable().optional(),
  guestCount: z.number().int().optional().default(1),
  preparationTime: z.number().int().optional().default(15),
  deliveryCustomerName: z.string().nullable().optional(),
  deliveryPhone: z.string().nullable().optional(),
  deliveryAddress: z.string().nullable().optional(),
  deliveryInstructions: z.string().nullable().optional(),
  deliveryLat: z.number().nullable().optional(),
  deliveryLng: z.number().nullable().optional(),
  items: z.array(orderItemSchema).optional(),
  orderId: z.string().optional(),
  staffMemberId: z.string().nullable().optional(),
})

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    const body = await request.json()
    const tabletId = body.tabletId;

    let isAuthenticated = !!session;
    let tabletPropertyId: string | null = null;
    if (!session && tabletId) {
      const tablet = await prisma.tablet.findUnique({ where: { id: tabletId } });
      if (tablet) {
        isAuthenticated = true;
        tabletPropertyId = tablet.propertyId;
      }
    }

    if (!isAuthenticated) return apiError(new Error('Unauthorized'), 401);

    // Map PICKUP to TAKEAWAY for compatibility with the billing page
    if (body.orderType === 'PICKUP') body.orderType = 'TAKEAWAY';
    const parsed = posOrderSchema.parse(body)
    const { items = [], roomServiceRoomNo, ...parsedData } = parsed;

    // Auto-fill propertyId from session if not provided
    // A table tablet orders for its own hotel only; staff for a hotel they may act for
    let propertyId = tabletPropertyId || parsedData.propertyId || session?.propertyId;
    if (session) {
      const guard = await guardSession({ propertyId });
      if (guard.denied) return guard.denied;
      propertyId = guard.propertyId || propertyId;
    }
    if (!propertyId) return apiError(new Error('Property ID could not be determined'), 400);

    // Auto-fill outletId from DB if not provided
    let outletId = parsedData.outletId;
    if (!outletId) {
      const outlet = await prisma.outlet.findFirst({ where: { propertyId } });
      if (!outlet) return apiError(new Error('POS Outlet not found for this property'), 400);
      outletId = outlet.id;
    }

    // Clean up driverId — treat null as undefined
    const isDelivery = parsedData.orderType === 'DELIVERY';
    const driverId = parsedData.driverId || undefined;
    const deliveryRiderId = isDelivery ? (parsedData.driverId || undefined) : undefined;

    // Resolve tableNo for ROOM_SERVICE orders so room number is always persisted
    let resolvedTableNo = parsedData.tableNo;
    if (parsedData.orderType === 'ROOM_SERVICE' && !resolvedTableNo) {
      if (roomServiceRoomNo) {
        resolvedTableNo = /^Room\s+/i.test(roomServiceRoomNo) ? roomServiceRoomNo : `Room ${roomServiceRoomNo}`;
      } else if (parsedData.roomId) {
        const roomRec = await prisma.room.findUnique({
          where: { id: parsedData.roomId },
          select: { roomNumber: true },
        });
        if (roomRec?.roomNumber) {
          resolvedTableNo = `Room ${roomRec.roomNumber}`;
        }
      }
    }

    const orderData = {
      ...parsedData,
      tableNo: resolvedTableNo,
      propertyId,
      outletId,
      driverId,
      deliveryRiderId,
    };

    // ── VALIDATE FOREIGN KEYS before creation to prevent FK constraint errors ──
    // Verify guestId exists
    if (orderData.guestId) {
      const guestExists = await prisma.guest.findUnique({ where: { id: orderData.guestId }, select: { id: true } });
      if (!guestExists) {
        console.warn(`[POS Order] guestId ${orderData.guestId} not found — dropping to null`);
        orderData.guestId = null;
      }
    }
    // Verify driverId exists
    if (orderData.driverId) {
      const driverExists = await prisma.driver.findUnique({ where: { id: orderData.driverId }, select: { id: true } });
      if (!driverExists) {
        console.warn(`[POS Order] driverId ${orderData.driverId} not found — dropping to null`);
        orderData.driverId = undefined;
      }
    }
    // Verify staffMemberId exists
    if (orderData.staffMemberId) {
      const staffExists = await prisma.staffMember.findUnique({ where: { id: orderData.staffMemberId }, select: { id: true } });
      if (!staffExists) {
        console.warn(`[POS Order] staffMemberId ${orderData.staffMemberId} not found — dropping to null`);
        orderData.staffMemberId = null;
      }
    }

    // Prices come from the menu and GST is worked out here: nothing the browser sent is trusted
    const orderKey = parsedData.orderId || orderData.restaurantTableId || orderData.parkingSlotId || orderData.roomId;
    const linesBefore = parsedData.orderId || orderData.restaurantTableId
      ? await prisma.posOrderItem.findMany({
          where: { posOrder: { propertyId, deletedAt: null, status: { notIn: FINAL_ORDER_STATUSES }, ...(parsedData.orderId ? { id: parsedData.orderId } : { restaurantTableId: orderData.restaurantTableId }) } },
        })
      : [];
    const kept = items.filter((i) => i.quantity > 0);
    const bill = kept.length
      ? computeBill(await resolveBillLines(prisma, { propertyId, items: kept, orderLines: linesBefore, role: session?.role }), 0, await specifiedPremisesFor(propertyId))
      : null;
    const inclusive = new Set((bill?.lines || []).filter((l) => String(l.taxType).toUpperCase() === 'INCLUSIVE').map((l) => l.id));
    const sanitizedItems = (bill?.lines || []).map((l) => ({
      productId: l.id,
      quantity: l.qty,
      unitPrice: l.unitPrice,
      discountAmount: l.lineDiscount,
      taxAmount: l.lineTax,
      totalAmount: Math.round(l.qty * l.unitPrice * 100) / 100,
      variantId: l.variantId,
      variantName: l.variantName,
      portion: l.portion,
    }));

    // wrapping in a transaction to ensure Order, Items and KOT succeed or fail together
    const newOrder = await prisma.$transaction(async (tx: any) => {
      if (orderKey) await lockInTx(tx, 'pos-bill', propertyId, orderKey);
      // 1. Find or create the PosOrder
      let order = null;
      if (parsedData.orderId) {
        order = await (tx as any).posOrder.findFirst({
          where: { deletedAt: null, propertyId, id: parsedData.orderId },
          include: { items: true }
        });
        if (!order) throw new BillInputError('Order not found.', 404);
        if (FINAL_ORDER_STATUSES.includes(order.status)) throw new BillInputError('This order is already settled.', 409);
      } else if (orderData.restaurantTableId) {
        order = await (tx as any).posOrder.findFirst({
          where: {
            deletedAt: null,
            propertyId,
            restaurantTableId: orderData.restaurantTableId,
            status: { in: ['OPEN', 'PENDING', 'PLACED', 'ACCEPTED', 'IN_KITCHEN', 'READY', 'SERVED', 'BILL_PRINTED', 'KOT_RUNNING', 'HOLD', 'PAYMENT_AWAITING_APPROVAL'] },
            orderType: 'DINE_IN'
          },
          include: { items: true }
        });
      } else if (orderData.parkingSlotId) {
        order = await (tx as any).posOrder.findFirst({
          where: {
            deletedAt: null,
            propertyId,
            parkingSlotId: orderData.parkingSlotId,
            status: { in: ['OPEN', 'PENDING', 'PLACED', 'ACCEPTED', 'IN_KITCHEN', 'READY', 'SERVED', 'BILL_PRINTED', 'KOT_RUNNING', 'HOLD', 'PAYMENT_AWAITING_APPROVAL'] },
            orderType: 'PARKING'
          },
          include: { items: true }
        });
      } else if (orderData.roomId && orderData.orderType === 'ROOM_SERVICE') {
        order = await (tx as any).posOrder.findFirst({
          where: {
            deletedAt: null,
            propertyId,
            roomId: orderData.roomId,
            status: { in: ['OPEN', 'PENDING', 'PLACED', 'ACCEPTED', 'IN_KITCHEN', 'READY', 'SERVED', 'BILL_PRINTED', 'KOT_RUNNING', 'HOLD', 'PAYMENT_AWAITING_APPROVAL'] },
            orderType: 'ROOM_SERVICE'
          },
          include: { items: true }
        });
      }

      if (!order) {
        // Create new order
        order = await tx.posOrder.create({
          data: {
            ...orderData,
            orderNo: `POS-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            status: body.holdOrder ? 'HOLD' : (body.paymentMode === 'UPI' ? 'PAYMENT_AWAITING_APPROVAL' : 'KOT_RUNNING'),
            paymentRequested: body.paymentMode === 'UPI',
            onlinePaymentReference: body.transactionLast4 || null,
            onlinePaymentMethod: body.paymentMode || null,
            subtotal: 0,
            taxAmount: 0,
            discountAmount: 0,
            grandTotal: 0,
          },
          include: { items: true }
        })
      } else {
        // Update existing order status if it's a UPI payment request
        if (body.paymentMode === 'UPI') {
          await tx.posOrder.update({
            where: { id: order.id },
            data: {
              status: 'PAYMENT_AWAITING_APPROVAL',
              paymentRequested: true,
              onlinePaymentReference: body.transactionLast4 || order.onlinePaymentReference,
              onlinePaymentMethod: 'UPI'
            }
          });
        }
      }

      const createdItems = await Promise.all(
        sanitizedItems.map(async (item) => {
          const existingItem = order?.items?.find((ei: any) => 
            ei.productId === item.productId && 
            ei.variantId === item.variantId && 
            ei.portion === item.portion
          )
          if (existingItem) {
             return tx.posOrderItem.update({
               where: { id: existingItem.id },
               data: {
                 quantity: item.quantity,
                 totalAmount: item.totalAmount,
                 taxAmount: item.taxAmount, // was left at the old quantity's GST
                 discountAmount: item.discountAmount,
                 unitPrice: item.unitPrice // Update to latest price
               }
             })
          } else {
            return tx.posOrderItem.create({
              data: { ...item, posOrderId: order!.id }
            })
          }
        })
      )

      // Optional: Handle items that were removed from the cart but exist in the DB.
      if (order?.items) {
        const itemsToDelete = order.items.filter((ei: any) => 
          !sanitizedItems.some((si: any) => 
            si.productId === ei.productId && 
            si.variantId === ei.variantId && 
            si.portion === ei.portion
          )
        );
        for (const itemToDelete of itemsToDelete) {
          const kotCount = await (tx as any).kotItem.count({ where: { orderItemId: itemToDelete.id } });
          if (kotCount === 0) {
            await tx.posOrderItem.delete({ where: { id: itemToDelete.id } });
          } else {
            await tx.posOrderItem.update({
              where: { id: itemToDelete.id },
              data: { quantity: 0, totalAmount: 0, taxAmount: 0, discountAmount: 0 }
            });
          }
        }
      }

      // 3. Recalculate Order Totals
      const allItems = await tx.posOrderItem.findMany({
        where: { posOrderId: order.id }
      })
      const subtotal = allItems.reduce((sum: number, i: any) => sum + (i.unitPrice * i.quantity), 0)
      const taxAmount = allItems.reduce((sum: number, i: any) => sum + (i.taxAmount || 0), 0)
      const discountAmount = allItems.reduce((sum: number, i: any) => sum + (i.discountAmount || 0), 0)
      // GST inside an inclusive price is already part of the subtotal
      const taxInside = allItems.reduce((sum: number, i: any) => sum + (inclusive.has(i.productId) ? (i.taxAmount || 0) : 0), 0)
      const grandTotal = Math.round((subtotal - discountAmount + taxAmount - taxInside) * 100) / 100

      await tx.posOrder.update({
        where: { id: order.id },
        data: { 
          status: body.holdOrder ? 'HOLD' : (order.status === 'HOLD' ? 'KOT_RUNNING' : order.status),
          subtotal, 
          taxAmount, 
          discountAmount,
          grandTotal,
          guestId: orderData.guestId || undefined,
          guestCount: orderData.guestCount,
          driverId: orderData.driverId || undefined,
          deliveryCustomerName: orderData.deliveryCustomerName || undefined,
          deliveryPhone: orderData.deliveryPhone || undefined,
          deliveryAddress: orderData.deliveryAddress || undefined,
          deliveryInstructions: orderData.deliveryInstructions || undefined,
          deliveryLat: orderData.deliveryLat,
          deliveryLng: orderData.deliveryLng,
          staffMemberId: orderData.staffMemberId || undefined,
          tableNo: orderData.tableNo || undefined,
          roomId: orderData.roomId || undefined,
          folioId: orderData.folioId || undefined,
        }
      })

      // Sync folio transaction if this order is already linked to a hotel folio
      const currentFolioId = (order as any).folioId || orderData.folioId;
      if (currentFolioId && grandTotal > 0) {
        // Update existing folio transaction for this order reference
        const existingFolioTxn = await (tx as any).folioTransaction.findFirst({
          where: { folioId: currentFolioId, sourceRefId: order.id, sourceModule: 'POS' }
        });
        if (existingFolioTxn) {
          await (tx as any).folioTransaction.update({
            where: { id: existingFolioTxn.id },
            data: { debitAmount: grandTotal, taxAmount, netAmount: grandTotal }
          });
        } else {
          const outletInfo = await tx.outlet.findUnique({
            where: { id: order.outletId },
            select: { name: true }
          });
          const description = `${outletInfo?.name || 'Restaurant'} – Room Service Order #${order.orderNo}`;
          await (tx as any).folioTransaction.create({
            data: {
              folioId: currentFolioId,
              txnType: 'DEBIT',
              sourceModule: 'POS',
              sourceRefId: order.id,
              description,
              debitAmount: grandTotal,
              creditAmount: 0,
              taxAmount: taxAmount || 0,
              netAmount: grandTotal,
            }
          });
        }
        // Recalculate folio balances
        const allFolioTxns = await (tx as any).folioTransaction.findMany({ where: { folioId: currentFolioId } });
        const totalCharges = allFolioTxns.reduce((s: number, t: any) => s + t.debitAmount, 0);
        const totalPayments = allFolioTxns.reduce((s: number, t: any) => s + t.creditAmount, 0);
        await (tx as any).folio.update({
          where: { id: currentFolioId },
          data: { totalCharges, totalPayments, closingBalance: totalCharges - totalPayments }
        });
      }

      // 4. Update Table/Parking Status
      if (orderData.restaurantTableId) {
        await (tx as any).table.update({
          where: { id: orderData.restaurantTableId },
          data: { status: body.holdOrder ? 'HOLD' : 'KOT_RUNNING' }
        })
      } else if (orderData.parkingSlotId) {
        await (tx as any).parkingSlot.update({
          where: { id: orderData.parkingSlotId },
          data: { status: 'OCCUPIED' }
        })
      }

      // Fetch product names for KOT
      const products = await tx.product.findMany({
        where: { id: { in: sanitizedItems.map((i: any) => i.productId) } },
        select: { id: true, name: true }
      });

      // Calculate delta quantities for KOT
      const kotItemsToCreate: any[] = [];
      sanitizedItems.forEach((item: any) => {
        const product = products.find((p: any) => p.id === item.productId);
        const orderItem = createdItems.find((ci: any) => ci.productId === item.productId && ci.variantId === (item.variantId || null) && ci.portion === (item.portion || null));
        
        const existingItem = order?.items?.find((ei: any) => 
          ei.productId === item.productId && 
          ei.variantId === item.variantId && 
          ei.portion === item.portion
        );
        const previousQty = existingItem ? existingItem.quantity : 0;
        const newQty = item.quantity - previousQty;

        if (newQty > 0 && orderItem) {
          kotItemsToCreate.push({
            orderItemId: orderItem.id,
            productId: item.productId,
            itemName: product?.name || 'Unknown Product',
            quantity: newQty,
            notes: '', 
            status: 'NEW',
          });
        }
      });

      // 5. Create KOT Ticket ONLY if there are new items AND it's not a hold order
      let kotTicket: any = null;
      if (kotItemsToCreate.length > 0 && !body.holdOrder) {
        const kotNo = await getNextKotNumber(orderData.propertyId, tx);
        kotTicket = await (tx as any).kotTicket.create({
          data: {
            kotNo,
            orderId: order!.id,
            propertyId: orderData.propertyId,
            outletId: orderData.outletId,
            restaurantTableId: orderData.restaurantTableId || null,
            parkingSlotId: orderData.parkingSlotId || null,
            tableNo: orderData.tableNo || null,
            roomId: orderData.roomId,
            status: body.skipKitchen ? 'PRINTED_ONLY' : 'NEW',
          }
        });

        // 5b. Create KOT Items for the CURRENT placement
        await (tx as any).kotItem.createMany({
          data: kotItemsToCreate.map(kItem => ({
            ...kItem,
            kotId: kotTicket.id
          }))
        });
      }

      // 6. Handle Inventory Deduction (skip for hold orders - will deduct when KOT is cut)
      if (!body.holdOrder) {
      let warehouse = await tx.warehouse.findFirst({
        where: { propertyId: orderData.propertyId },
      });
      if (!warehouse) {
        warehouse = await tx.warehouse.create({
          data: { propertyId: orderData.propertyId, name: 'Main Store', code: 'MAIN' },
        });
      }

      for (const item of sanitizedItems) {
        const product = await tx.product.findUnique({
          where: { id: item.productId },
          include: { variants: true }
        });
        if (!product || !product.stockItemId || !product.trackInventory) continue;

        let deductionQty = 0;
        if (product.menuType === 'BAR') {
          const orderItem = items.find((i: any) => i.productId === item.productId);
          const variantNameMatch = orderItem?.name?.match(/\((.*?)\)$/);
          const variantName = variantNameMatch ? variantNameMatch[1] : null;

          if (variantName) {
            if (variantName.toLowerCase().includes('bottle')) {
              deductionQty = (product.bottleSize || 750) * item.quantity;
            } else {
              const mlMatch = variantName.match(/(\d+)/);
              const mlValue = mlMatch ? parseInt(mlMatch[1]) : 0;
              deductionQty = mlValue * item.quantity;
            }
          } else {
            deductionQty = (product.pegSize || 30) * item.quantity;
          }
        } else {
          deductionQty = item.quantity;
        }

        if (deductionQty > 0) {
          const agg = await tx.stockMovement.aggregate({
            where: { stockItemId: product.stockItemId, warehouseId: warehouse.id },
            _sum: { qtyIn: true, qtyOut: true },
          });
          const stockItem = await tx.stockItem.findUnique({ where: { id: product.stockItemId } });
          const openingStock = stockItem?.openingStock || 0;
          const currentBalance = openingStock + (agg._sum.qtyIn || 0) - (agg._sum.qtyOut || 0);
          const newBalance = currentBalance - deductionQty;

          await tx.stockMovement.create({
            data: {
              propertyId: orderData.propertyId,
              warehouseId: warehouse.id,
              stockItemId: product.stockItemId,
              movementType: 'SALE_OUT',
              referenceModule: 'POS_ORDER',
              referenceId: order.id,
              qtyIn: 0,
              qtyOut: deductionQty,
              balanceQty: newBalance,
              movementDate: new Date()
            }
          });
        }
      }
      }

      return await (tx as any).posOrder.findFirst({
        where: { deletedAt: null, id: order.id },
        include: { 
          items: { include: { product: true } },
          table: { include: { floor: true } },
          kotTickets: { 
            include: { 
              items: {
                include: { product: true }
              },
              table: { include: { floor: true } }
            } 
          }
        }
      })
    })

    // RECORD DRIVER ACTIVITY
    if (orderData.driverId) {
      try {
        const { recordDriverActivity } = await import('@/lib/incentive-utils');
        await recordDriverActivity(orderData.driverId, 'RIDE', orderData.guestCount || 1);
      } catch (incError) {
        console.error('[POS Order] Incentive recording error:', incError);
      }
    }

    // 7. AUTO-CHARGE TO ROOM FOLIO if this is a ROOM_SERVICE or room-linked order
    if (newOrder.roomId && !newOrder.folioId) {
      try {
        // Find active check-in for the room → get open folio
        const activeCheckIn = await prisma.checkIn.findFirst({
          where: { roomId: newOrder.roomId, status: 'ACTIVE' },
          orderBy: { checkedInAt: 'desc' },
          include: {
            reservation: {
              include: {
                folios: { where: { status: 'OPEN' } }
              }
            }
          }
        });

        const activeFolio = activeCheckIn?.reservation?.folios?.[0];
        if (activeFolio) {
          const outletInfo = await prisma.outlet.findUnique({
            where: { id: newOrder.outletId },
            select: { name: true }
          });
          const orderAmount = newOrder.grandTotal;
          const description = `${outletInfo?.name || 'Restaurant'} – Room Service Order #${newOrder.orderNo}`;

          // Link order to folio
          await prisma.posOrder.update({
            where: { id: newOrder.id },
            data: { folioId: activeFolio.id }
          });

          // Post DEBIT transaction to folio
          await prisma.folioTransaction.create({
            data: {
              folioId: activeFolio.id,
              txnType: 'DEBIT',
              sourceModule: 'POS',
              sourceRefId: newOrder.id,
              description,
              debitAmount: orderAmount,
              creditAmount: 0,
              taxAmount: newOrder.taxAmount || 0,
              netAmount: orderAmount,
            }
          });

          // Recalculate folio balances
          const allTxns = await prisma.folioTransaction.findMany({
            where: { folioId: activeFolio.id }
          });
          const totalCharges = allTxns.reduce((s: number, t: any) => s + t.debitAmount, 0);
          const totalPayments = allTxns.reduce((s: number, t: any) => s + t.creditAmount, 0);
          await prisma.folio.update({
            where: { id: activeFolio.id },
            data: { totalCharges, totalPayments, closingBalance: totalCharges - totalPayments }
          });

          console.log(`[HMS] Auto-charged ₹${orderAmount} from order ${newOrder.orderNo} to folio ${activeFolio.folioNo} (Room ${newOrder.roomId})`);
        }
      } catch (folioErr) {
        // Non-fatal — order still created, just folio charge failed
        console.error('[HMS] Auto-folio charge failed:', folioErr);
      }
    }

    // 8. Create Notification
    try {
      const { resolveOrderSource } = await import('@/lib/order-source');
      const sourceInfo = resolveOrderSource({
        orderType: newOrder.orderType,
        tableNo: newOrder.tableNo,
        roomId: newOrder.roomId,
        table: newOrder.table,
        parkingSlotId: newOrder.parkingSlotId,
        parkingSlot: newOrder.parkingSlot,
      });

      const notifTitle =
        sourceInfo.category === 'ROOM_SERVICE'
          ? `Room Service Order – ${sourceInfo.label}`
          : sourceInfo.category === 'TAKEAWAY'
          ? 'New Takeaway Order Received'
          : sourceInfo.category === 'DELIVERY'
          ? 'New Delivery Order Received'
          : sourceInfo.category === 'PARKING'
          ? `New Parking Order – ${sourceInfo.label}`
          : `New Table Order – ${sourceInfo.label}`;

      await createNotification({
        propertyId: orderData.propertyId,
        title: notifTitle,
        message: `Order ${newOrder.orderNo} created for ${sourceInfo.label}`,
        type: sourceInfo.category === 'ROOM_SERVICE' ? 'ROOM_SERVICE_ORDER' : 'ORDER',
        priority: 'HIGH',
        tableId: newOrder.restaurantTableId || null,
        metadata: {
          orderId: newOrder.id,
          orderNo: newOrder.orderNo,
          orderType: newOrder.orderType,
          roomId: newOrder.roomId || null,
          tableNo: newOrder.tableNo,
          tableName: sourceInfo.category === 'DINE_IN' ? (newOrder.table?.name || sourceInfo.identifier) : null,
          locationLabel: sourceInfo.label,
          grandTotal: newOrder.grandTotal,
          link: sourceInfo.category === 'ROOM_SERVICE' ? '/hotel/room-service' : `/billing?orderId=${newOrder.id}`
        }
      });
    } catch (notifError) {
      console.error('[POS Order] Notification error:', notifError);
    }

    return apiResponse(newOrder, 'POS Order and KOT created successfully', 201)
  } catch (error) {
    return apiError(error)
  }
}

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    console.log('[API GET /api/pos-orders] session resolved:', session ? { id: session.id, email: session.email, role: session.role, propertyId: session.propertyId } : 'null');
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url)
    const propertyIdParam = searchParams.get('propertyId')
    const outletId = searchParams.get('outletId')
    const status = searchParams.get('status')
    const restaurantTableId = searchParams.get('restaurantTableId')
    const parkingSlotId = searchParams.get('parkingSlotId')
    const orderId = searchParams.get('orderId')
    const roomId = searchParams.get('roomId')
    const roomNo = searchParams.get('roomNo') || searchParams.get('room')
    const bookingId = searchParams.get('bookingId')
    const folioId = searchParams.get('folioId')

    console.log('[API GET /api/pos-orders] query params:', { propertyIdParam, outletId, status, restaurantTableId, parkingSlotId, orderId, roomId, roomNo, bookingId, folioId });

    const where: any =
      (roomId || roomNo || bookingId || folioId) && session.organizationId
        ? { property: { organizationId: session.organizationId } }
        : getMultiTenantWhere(session, propertyIdParam);
    console.log('[API GET /api/pos-orders] where after getMultiTenantWhere:', where);

    // Filter orders by assigned tables for standard staff users
    const user = await prisma.user.findUnique({
      where: { id: session.id },
      include: {
        role: true,
        tableAssignments: true
      }
    });

    if (user) {
      const isManagerOrAdmin = user.role?.name?.toLowerCase().includes('manager') || 
                               user.role?.name?.toLowerCase().includes('admin');
      console.log('[API GET /api/pos-orders] user found:', { fullName: user.fullName, role: user.role?.name, isManagerOrAdmin, assignmentsCount: user.tableAssignments.length });

      if (!isManagerOrAdmin) {
        const assignedTableIds = user.tableAssignments.map((ta: any) => ta.tableId) || [];
        where.OR = [
          {
            orderType: 'DINE_IN',
            restaurantTableId: { in: assignedTableIds }
          },
          {
            orderType: { in: ['DELIVERY', 'TAKEAWAY', 'PARKING', 'ROOM_SERVICE'] }
          }
        ];
        console.log('[API GET /api/pos-orders] non-admin table assignment filter applied with delivery/takeaway/parking/room_service fallback:', assignedTableIds);
      }
    } else {
      console.log('[API GET /api/pos-orders] user not found in database for id:', session.id);
    }

    // Handle status filtering
    let statusFilter = undefined;
    if (status === 'in_progress') {
      statusFilter = { in: ['OPEN', 'PENDING', 'PLACED', 'ACCEPTED', 'IN_KITCHEN', 'PREPARING', 'READY', 'SERVED', 'BILL_PRINTED', 'KOT_RUNNING', 'HOLD', 'PAYMENT_AWAITING_APPROVAL'] };
    } else if (status?.includes(',')) {
      statusFilter = { in: status.split(',') };
    } else if (status) {
      statusFilter = status;
    }

    // Room Service / In-Room Order matching: Match ONLY active-stay orders (never checked-out / closed folios)
    let roomWhereClause: any = null;
    if (roomId || roomNo || bookingId || folioId) {
      const orList: any[] = [];
      let stayStart: Date | null = null;
      let activeFolioIds: string[] = [];

      if (bookingId) {
        try {
          const res = await prisma.reservation.findFirst({
            where: { deletedAt: null, id: bookingId },
            include: { folios: true, checkIns: true }
          });
          if (!res || res.status === 'CHECKED_OUT') {
            return apiResponse([], 'POS Orders fetched successfully');
          }
          const openFolios = (res.folios || []).filter((f: any) => f.status === 'OPEN');
          if (res.folios?.length && openFolios.length === 0) {
            return apiResponse([], 'POS Orders fetched successfully');
          }
          activeFolioIds = openFolios.map((f: any) => f.id);
          const ciTime = (res.checkIns?.[0] as any)?.checkedInAt;
          stayStart = ciTime ? new Date(ciTime) : (res.arrivalDate ? new Date(res.arrivalDate) : null);

          if (activeFolioIds.length > 0) {
            orList.push({ folioId: { in: activeFolioIds } });
          }
          if (res.assignedRoomId) {
            orList.push({ roomId: res.assignedRoomId, folioId: null });
          }
          if (res.checkIns?.length) {
            const cRoomIds = res.checkIns.map((c: any) => c.roomId).filter(Boolean) as string[];
            if (cRoomIds.length) {
              orList.push({ roomId: { in: cRoomIds }, folioId: null });
            }
          }
        } catch (e) {
          console.warn('[API GET /api/pos-orders] Failed to lookup booking folios:', e);
        }
      } else if (folioId) {
        const f = await prisma.folio.findFirst({
          where: { id: folioId, deletedAt: null },
          select: { id: true, status: true },
        });
        if (!f || f.status !== 'OPEN') {
          return apiResponse([], 'POS Orders fetched successfully');
        }
        activeFolioIds = [f.id];
        orList.push({ folioId: f.id });
      } else if (roomId || roomNo) {
        // Resolve the currently ACTIVE check-in for this room so checked-out guests' orders never leak
        const targetRoom = await prisma.room.findFirst({
          where: {
            ...(roomId ? { id: roomId } : { roomNumber: String(roomNo) }),
            ...(session.organizationId ? { property: { organizationId: session.organizationId } } : {}),
          },
          select: { id: true },
        });
        if (targetRoom) {
          const activeCheckIn = await prisma.checkIn.findFirst({
            where: { roomId: targetRoom.id, status: 'ACTIVE' },
            include: {
              reservation: {
                include: { folios: { where: { status: 'OPEN', deletedAt: null } } },
              },
            },
            orderBy: { checkedInAt: 'desc' },
          });
          if (activeCheckIn) {
            stayStart = activeCheckIn.checkedInAt ? new Date(activeCheckIn.checkedInAt) : null;
            activeFolioIds = (activeCheckIn.reservation?.folios || []).map((f: any) => f.id);
          }
        }
      }

      if (roomId) orList.push({ roomId, folioId: null });
      if (roomNo) {
        orList.push({ tableNo: roomNo, folioId: null });
        orList.push({ tableNo: `Room ${roomNo}`, folioId: null });
        orList.push({ tableNo: `Room #${roomNo}`, folioId: null });
        orList.push({ tableNo: `Room - ${roomNo}`, folioId: null });
      }
      if (activeFolioIds.length > 0 && !orList.some((c) => c.folioId)) {
        orList.push({ folioId: { in: activeFolioIds } });
      }

      if (orList.length > 0) {
        roomWhereClause = {
          OR: orList,
          ...(stayStart ? { createdAt: { gte: stayStart } } : {}),
          AND: [
            {
              OR: [
                { folioId: null },
                ...(activeFolioIds.length > 0
                  ? [{ folioId: { in: activeFolioIds } }]
                  : [{ folio: { status: 'OPEN' } }]),
              ],
            },
          ],
        };
      }
    }

    const andConditions: any[] = [];
    if (where.OR) {
      andConditions.push({ OR: where.OR });
    }
    if (roomWhereClause) {
      andConditions.push(roomWhereClause);
    }

    const { OR: _ignoredOr, ...whereWithoutOr } = where;
    const finalWhere = {
        ...whereWithoutOr,
        ...(orderId ? { id: orderId } : {}),
        ...(outletId ? { outletId } : {}),
        ...(restaurantTableId ? { restaurantTableId } : {}),
        ...(parkingSlotId ? { parkingSlotId } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(andConditions.length > 0 ? { AND: andConditions } : {}),
    };

    console.log('[API GET /api/pos-orders] finalWhere:', finalWhere);

    const orders = await prisma.posOrder.findMany({
      where: { ...(finalWhere), deletedAt: null },
      include: {
        items: {
          include: { product: true }
        },
        membershipCard: {
          include: { membershipPlan: true }
        },
        driver: true,
        deliveryRider: true,
        table: {
          include: {
            floor: true
          }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: (orderId || restaurantTableId || parkingSlotId || roomId || roomNo || folioId || bookingId) ? undefined : 50
    });

    console.log('[API GET /api/pos-orders] orders found count:', orders.length);


    return apiResponse(orders, 'POS Orders fetched successfully')
  } catch (error) {
    return apiError(error)
  }
}
