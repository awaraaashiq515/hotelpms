import { NextRequest } from 'next/server';
import { effectiveItemTax, NO_GST_TAX_TYPES } from '@/lib/hotel/fnb-tax';
import { specifiedPremisesFor } from '@/lib/hotel/fnb-tax-server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { getWTUserFromRequest } from '@/lib/walkie-talkie-auth';
import { createNotification } from '@/lib/notificationService';
import { getNextKotNumber } from '@/lib/kot-generator';
import { findOpenRoomFolio } from '@/lib/hotel/folio-post';
import { LOCK_TX, lockInTx } from '@/lib/db-lock';
import { BillInputError, OPEN_ORDER_STATUSES, resolveBillLines } from '@/lib/pos/billing';

/**
 * Saves an open order (Dine-In) and generates a KOT for NEW items only.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    const wtUser = await getWTUserFromRequest(request);
    if (!session && !wtUser) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { items: sentItems, restaurantTableId, orderType = 'DINE_IN', staffMemberId, driverId, roomNumber, postToFolio, propertyId: bodyPropertyId, propertyCode } = body;

    let targetPropertyId = session?.propertyId || wtUser?.propertyId || bodyPropertyId;
    if (!targetPropertyId && propertyCode) {
      const p = await prisma.property.findFirst({
        where: {
          OR: [
            { code: propertyCode },
            { code: propertyCode.toUpperCase() },
            { code: propertyCode.toLowerCase() },
          ]
        },
        select: { id: true }
      });
      if (p) targetPropertyId = p.id;
    }

    if (!targetPropertyId && restaurantTableId) {
      const tbl = await prisma.table.findUnique({
        where: { id: restaurantTableId },
        select: { propertyId: true }
      });
      if (tbl) targetPropertyId = tbl.propertyId;
    }

    if (!targetPropertyId) {
      return apiError(new Error('Property context could not be determined'), 400);
    }

    if (!restaurantTableId && orderType === 'DINE_IN') {
      return apiError(new Error('Table ID is required for Dine-In orders'), 400);
    }

    const currentUserId = session?.id || wtUser?.id || null;

    const result = await prisma.$transaction(async (tx: any) => {
      // Two devices saving the same table at once must end up on one order
      await lockInTx(tx, 'pos-bill', targetPropertyId, restaurantTableId);
      if (restaurantTableId) {
        const own = await tx.table.findFirst({ where: { id: restaurantTableId, propertyId: targetPropertyId }, select: { id: true } });
        if (!own) throw new BillInputError('Table not found in this outlet.', 404);
      }
      // 1. Find or create the PosOrder
      let order = await tx.posOrder.findFirst({
        where: {
          deletedAt: null,
          propertyId: targetPropertyId,
          restaurantTableId: restaurantTableId,
          status: { in: ['OPEN', 'PENDING', 'PLACED', 'ACCEPTED', 'IN_KITCHEN', 'READY', 'SERVED', 'BILL_PRINTED', 'KOT_RUNNING', 'HOLD', 'PAYMENT_AWAITING_APPROVAL'] },
          orderType: 'DINE_IN'
        },
        include: { items: true }
      });

      const lines = await resolveBillLines(tx, {
        propertyId: targetPropertyId, items: sentItems, orderLines: order?.items || [], role: session?.role || (wtUser as any)?.role,
      });
      const items = lines.map((l) => ({ ...l, quantity: l.qty, sellingPrice: l.unitPrice }));

      let outlet = await tx.outlet.findFirst({
        where: { propertyId: targetPropertyId }
      });
      
      if (!outlet) {
        outlet = await tx.outlet.create({
          data: {
            propertyId: targetPropertyId,
            name: 'Main Outlet',
            type: 'RESTAURANT',
          }
        });
      }

      const instructions = roomNumber ? `ROOM:${roomNumber}` : null;

      if (!order) {
        const table = await tx.table.findUnique({ where: { id: restaurantTableId } });

        // Auto-resolve Folio & Room if roomNumber is provided
        let resolvedFolioId = null;
        let resolvedRoomId: string | null = null;
        if (roomNumber) {
          let room = await tx.room.findFirst({
            where: { propertyId: targetPropertyId, roomNumber: String(roomNumber) }
          });
          if (!room && session?.organizationId) {
            const currentProp = await tx.property.findUnique({
              where: { id: targetPropertyId },
              select: { hmsEnabled: true, type: true, city: true, code: true, organization: { select: { businessType: true } } }
            });
            if (currentProp && !currentProp.hmsEnabled && currentProp.type !== 'HOTEL' && currentProp.organization?.businessType !== 'BOTH_SEPARATE') {
              const orgHotels = await tx.property.findMany({
                where: {
                  organizationId: session.organizationId,
                  OR: [{ hmsEnabled: true }, { type: 'HOTEL' }]
                },
                select: { id: true, city: true, code: true },
                orderBy: { createdAt: 'asc' }
              });
              const matchedHotel =
                orgHotels.find((h: any) => currentProp.city && h.city && h.city.toLowerCase() === currentProp.city.toLowerCase()) ||
                orgHotels.find((h: any) => currentProp.code && h.code && currentProp.code.toLowerCase().startsWith(h.code.toLowerCase())) ||
                orgHotels[0];
              if (matchedHotel) {
                room = await tx.room.findFirst({
                  where: { propertyId: matchedHotel.id, roomNumber: String(roomNumber) }
                });
              }
            }
          }
          if (room) {
            resolvedRoomId = room.id;
            // The guest staying now, not whoever booked this room last
            resolvedFolioId = (await findOpenRoomFolio(tx, room.propertyId, { roomId: room.id }))?.folio?.id || null;
          }
        }

        // Validate foreign keys so non-StaffMember IDs (e.g. User.id) never trigger FK violations
        let validStaffMemberId: string | null = null;
        if (staffMemberId) {
          const sm = await tx.staffMember.findUnique({ where: { id: staffMemberId }, select: { id: true } });
          if (sm) validStaffMemberId = sm.id;
        }
        let validServedById: string | null = null;
        if (currentUserId) {
          const usr = await tx.user.findUnique({ where: { id: currentUserId }, select: { id: true } });
          if (usr) validServedById = usr.id;
        }

        order = await tx.posOrder.create({
          data: {
            propertyId: targetPropertyId,
            outletId: outlet.id,
            folioId: resolvedFolioId,
            roomId: resolvedRoomId,
            orderNo: `POS-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            orderType: 'DINE_IN',
            status: 'OPEN',
            restaurantTableId: restaurantTableId,
            tableNo: table?.name ? (roomNumber ? `${table.name} (Room ${roomNumber})` : table.name) : (roomNumber ? `Room ${roomNumber}` : null),
            deliveryInstructions: instructions,
            staffMemberId: validStaffMemberId,
            driverId: driverId || null,
            servedById: validServedById, // Set the user placing the order
          },
          include: { items: true }
        });
      }

      // 2. Identify NEW items or INCREMENTS for KOT
      const newItemsForKot: any[] = [];
      
      for (const item of items) {
        const variantId = item.variantId || null;
        const portion = item.portion || 'FULL';

        const existingItem = (order as any).items.find((ei: any) => 
          ei.productId === item.id && 
          (ei.variantId || null) === variantId && 
          (ei.portion || 'FULL') === portion
        );

        const diffQty = item.quantity - (existingItem?.quantity || 0);

        if (diffQty > 0) {
          if (existingItem) {
            await tx.posOrderItem.update({
              where: { id: existingItem.id },
              data: { 
                quantity: item.quantity,
                totalAmount: item.quantity * (item.sellingPrice || item.unitPrice || 0)
              }
            });
            newItemsForKot.push({ 
              ...item, 
              quantity: diffQty, 
              orderItemId: existingItem.id,
              variantId,
              variantName: item.variantName,
              portion
            });
          } else {
            const newItem = await tx.posOrderItem.create({
              data: {
                posOrderId: order!.id,
                productId: item.id,
                quantity: item.quantity,
                unitPrice: item.sellingPrice || item.unitPrice || 0,
                totalAmount: item.quantity * (item.sellingPrice || item.unitPrice || 0),
                variantId,
                variantName: item.variantName,
                portion
              }
            });
            newItemsForKot.push({ 
              ...item, 
              quantity: diffQty, 
              orderItemId: newItem.id,
              variantId,
              variantName: item.variantName,
              portion
            });
          }
        }
      }

      // 3. Update Order Totals
      const allUpdatedItems = await tx.posOrderItem.findMany({
        where: { posOrderId: order!.id },
        include: { product: true }
      });
      
      let subtotal = 0;
      let taxAmount = 0;
      let grandTotal = 0;

      for (const i of allUpdatedItems) {
        const itemTotal = i.totalAmount;
        const __specifiedPremises = await specifiedPremisesFor(targetPropertyId);
        // G-04/G-06: restaurant-service rate follows the premises; NON_GST/EXEMPT and 0% stay untaxed
        const { rate: taxRate, taxType } = effectiveItemTax(i.product, __specifiedPremises);

        let itemSub = 0;
        let itemTax = 0;
        let itemGrand = 0;

        if ((NO_GST_TAX_TYPES.has(taxType) || taxRate === 0)) {
          itemSub = itemTotal;
          itemTax = 0;
          itemGrand = itemTotal;
        } else if (taxType === 'INCLUSIVE') {
          itemSub = itemTotal / (1 + (taxRate / 100));
          itemTax = itemTotal - itemSub;
          itemGrand = itemTotal;
        } else { // EXCLUSIVE
          itemSub = itemTotal;
          itemTax = itemTotal * (taxRate / 100);
          itemGrand = itemTotal + itemTax;
        }

        // Update item level tax in db
        await tx.posOrderItem.update({
          where: { id: i.id },
          data: { taxAmount: itemTax }
        });

        subtotal += itemSub;
        taxAmount += itemTax;
        grandTotal += itemGrand;
      }

      await tx.posOrder.update({
        where: { id: order!.id },
        data: { 
          subtotal, 
          taxAmount, 
          grandTotal, 
          ...(staffMemberId && { staffMemberId }),
          ...(driverId && { driverId }),
          servedById: currentUserId, // Update waiter/housekeeper context
        }
      });

      // 4. Generate KOT for the DIFFERENCE
      let kotTicket: any = null;
      if (newItemsForKot.length > 0) {
        const kotNo = await getNextKotNumber(targetPropertyId, tx);
        
        let staffName = null;
        if (staffMemberId) {
          const staff = await tx.staffMember.findUnique({ 
            where: { id: staffMemberId },
            select: { name: true } 
          });
          staffName = staff?.name;
        } else if (currentUserId) {
          const u = await tx.user.findUnique({
            where: { id: currentUserId },
            select: { fullName: true }
          });
          staffName = u?.fullName || (wtUser?.fullName as string) || null;
        }


        kotTicket = await (tx as any).kotTicket.create({
          data: {
            kotNo,
            orderId: order.id,
            propertyId: targetPropertyId,
            outletId: outlet.id,
            restaurantTableId: order.restaurantTableId || null,
            parkingSlotId: null,
            tableNo: order.tableNo || null,
            roomId: order.roomId || null,
            status: 'NEW',
            createdBy: staffName
          }
        });


        await (tx as any).kotItem.createMany({
          data: newItemsForKot.map((item: any) => {
            return {
              kotId: kotTicket.id,
              orderItemId: item.orderItemId,
              productId: item.id,
              itemName: item.name,
              quantity: item.quantity,
              status: 'NEW',
              variantId: item.variantId,
              variantName: item.variantName,
              portion: item.portion
            };
          }),
        });

        const addedProductIds = newItemsForKot.map((item: any) => item.id);
        const addedProducts = allUpdatedItems.filter((i: any) => addedProductIds.includes(i.productId));
        const hasBarItems = addedProducts.some((i: any) => i.product?.menuType === 'BAR');
        const hasKitchenItems = addedProducts.some((i: any) => i.product?.menuType !== 'BAR' && i.product?.menuType !== 'CAFE');

        const { resolveOrderSource } = await import('@/lib/order-source');
        const sourceInfo = resolveOrderSource({
          orderType: order.orderType,
          tableNo: order.tableNo,
          roomId: order.roomId,
          parkingSlotId: order.parkingSlotId,
        });

        const resolvedStaffName: string = staffName || body.staffName || wtUser?.fullName || (session as any)?.fullName || (session as any)?.name || '';
        const itemsSummary = newItemsForKot.map((i: any) => `${i.name} x${i.quantity}`).join(', ');
        const isDineIn = sourceInfo.category === 'DINE_IN';

        await createNotification({
          propertyId: targetPropertyId,
          title: isDineIn
            ? `🍽️ Table Order — ${sourceInfo.label}${resolvedStaffName ? ` (by ${resolvedStaffName})` : ''}`
            : `New KOT Generated – ${sourceInfo.label}${resolvedStaffName ? ` (by ${resolvedStaffName})` : ''}`,
          message: `${resolvedStaffName ? `Staff: ${resolvedStaffName} • ` : ''}${itemsSummary ? `${itemsSummary} • ` : ''}KOT ${kotNo}`,
          type: 'KITCHEN',
          priority: 'HIGH',
          tableId: order.restaurantTableId || null,
          metadata: {
            kotId: kotTicket.id,
            orderId: order.id,
            orderType: order.orderType,
            tableId: order.restaurantTableId || null,
            tableName: isDineIn ? sourceInfo.identifier : null,
            locationLabel: sourceInfo.label,
            kotNo: kotTicket.kotNo,
            staffName: resolvedStaffName || null,
            items: itemsSummary,
            hasBarItems,
            hasKitchenItems,
            link: sourceInfo.category === 'ROOM_SERVICE' ? '/hotel/room-service' : '/operations/tables'
          }
        }, tx);
      }

      // 5. Update Table Status to OCCUPIED
      if (restaurantTableId) {
        await (tx as any).table.update({
          where: { id: restaurantTableId },
          data: { status: 'OCCUPIED' }
        });
      }

      if (kotTicket) {
        kotTicket = await (tx as any).kotTicket.findUnique({
          where: { id: kotTicket.id },
          include: { items: true }
        });
      }

      return { order: { ...order, items: allUpdatedItems }, kot: kotTicket };
    }, LOCK_TX);

    return apiResponse(result, 'Order saved and KOT generated', 201);
  } catch (error) {
    console.error('Save Order Error:', error);
    return apiError(error);
  }
}
