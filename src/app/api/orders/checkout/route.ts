import { NextRequest } from 'next/server';
import { invoiceLineTax } from '@/lib/hotel/fnb-tax';
import { specifiedPremisesFor } from '@/lib/hotel/fnb-tax-server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { sendSMS, createNotification } from '@/lib/notificationService';
import { processDriverRide } from '@/lib/driverOfferEngine';
import { sendWhatsAppMessage, formatWhatsAppReceipt, sendMetaWhatsAppTemplate } from '@/lib/whatsapp';
import { isWhatsAppBillHidden } from '@/lib/bill-visibility';
import { LOCK_TX, lockInTx } from '@/lib/db-lock';
import { canAccessProperty } from '@/lib/property-access';
import { assertDiscountAllowed } from '@/lib/discount-guard';
import { findOpenRoomFolio, postToFolioTx } from '@/lib/hotel/folio-post';
import { refreshStoredTotals } from '@/lib/hotel/folio-service';
import { getNextPosInvoiceNumber } from '@/lib/hotel/invoice-sequence';
import { menuPropertyIds } from '@/lib/pos/menu-price';
import { assertMembershipDiscount, BillInputError, computeBill, FINAL_ORDER_STATUSES, OPEN_ORDER_STATUSES, resolveBillLines, resolvePaymentTarget } from '@/lib/pos/billing';

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { items, paymentModeId, guestId, restaurantTableId, parkingSlotId, driverId, staffMemberId, orderType, membershipCardId, sendWhatsApp, couponCode, loyaltyPointsRedeemed, guestCount, roomId } = body;
    const propertyId = session.propertyId;
    if (!propertyId) return apiError(new Error('Property ID missing'), 400);
    const isPayLater = paymentModeId === 'PAY_LATER';
    const membershipDiscount = Math.max(0, Number(body.membershipDiscount) || 0);
    const manualDiscount = Math.max(0, Number(body.manualDiscount) || 0);
    // Same key = same press of the button (double click, or an offline bill sent twice)
    const requestKey = typeof body.clientRequestId === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(body.clientRequestId) ? body.clientRequestId : null;

    const result = await prisma.$transaction(async (tx: any) => {
      // One bill at a time for the same order, table or room
      if (requestKey) {
        await lockInTx(tx, 'pos-request', propertyId, requestKey);
        const done = await tx.settlement.findUnique({ where: { settlementNo: `SET-${requestKey}` } });
        if (done) {
          const invoice = await tx.invoice.findFirst({ where: { id: done.sourceId, propertyId } });
          const order = invoice?.posOrderId ? await tx.posOrder.findFirst({ where: { id: invoice.posOrderId } }) : null;
          if (!invoice) throw new BillInputError('This bill was already sent.', 409);
          return { invoice, orderId: order?.id, orderNo: order?.orderNo, grandTotal: invoice.totalAmount, alreadySettled: true };
        }
      }
      await lockInTx(tx, 'pos-bill', propertyId, body.orderId || restaurantTableId || roomId || requestKey || `new-${session.id}`);

      // 0. The account that receives the money: cash drawer for cash, bank for card, UPI and transfer
      const target = isPayLater ? null : await resolvePaymentTarget(tx, propertyId, paymentModeId);

      // 1. Find or Create PosOrder
      let posOrders: any[] = [];
      const orderId = body.orderId;
      if (orderId) {
        const found = await tx.posOrder.findFirst({ where: { deletedAt: null, id: orderId, propertyId } });
        if (!found) throw new BillInputError('Order not found.', 404);
        if (FINAL_ORDER_STATUSES.includes(found.status)) {
          throw new BillInputError(`Order ${found.orderNo} is already ${found.status === 'CANCELLED' ? 'cancelled' : 'settled'}. It cannot be billed again.`, 409);
        }
        posOrders = [found];
      } else if (restaurantTableId) {
        posOrders = await tx.posOrder.findMany({
          where: { deletedAt: null, propertyId, restaurantTableId, status: { in: OPEN_ORDER_STATUSES } },
          orderBy: { createdAt: 'asc' },
        });
      } else if (roomId) {
        posOrders = await tx.posOrder.findMany({
          where: { deletedAt: null, propertyId, roomId, status: { in: OPEN_ORDER_STATUSES } },
          orderBy: { createdAt: 'asc' },
        });
      }
      let posOrder: any = posOrders[0] || null;
      const table = restaurantTableId ? await tx.table.findFirst({ where: { id: restaurantTableId, propertyId } }) : null;
      if (restaurantTableId && !table) throw new BillInputError('Table not found in this outlet.', 404);
      if (guestId) {
        const g = await tx.guest.findUnique({ where: { id: guestId }, select: { organizationId: true } });
        if (!g || (g.organizationId && g.organizationId !== session.organizationId)) throw new BillInputError('Customer not found.', 404);
      }

      // The guest's room bill. A meal paid here and now stays on the restaurant bill only:
      // it goes to the room bill when the guest chose to pay at checkout.
      let activeFolio: any = null;
      if (isPayLater && (body.folioId || roomId)) {
        if (body.folioId) {
          activeFolio = await tx.folio.findFirst({
            where: { deletedAt: null, id: body.folioId },
            include: { reservation: { select: { propertyId: true } } },
          });
          if (!activeFolio || !(await canAccessBillingHotel(session, activeFolio.reservation?.propertyId, tx))) throw new BillInputError('Room bill not found.', 404);
        } else {
          const room = await tx.room.findUnique({ where: { id: roomId }, select: { propertyId: true } });
          if (!room || !(await canAccessBillingHotel(session, room.propertyId, tx))) throw new BillInputError('Room not found.', 404);
          activeFolio = (await findOpenRoomFolio(tx, room.propertyId, { roomId }))?.folio;
          if (!activeFolio) throw new BillInputError('No guest with an open bill is staying in this room.');
        }
        if (activeFolio.status !== 'OPEN') throw new BillInputError('This room bill is closed. Take the payment here instead.');
      }
      const folioId: string | null = activeFolio?.id || null;

      // Prices come from the menu, or from the order when the dish was ordered at an older price
      const orderLines = posOrders.length ? await tx.posOrderItem.findMany({ where: { posOrderId: { in: posOrders.map((o: any) => o.id) } } }) : [];
      const billLines = await resolveBillLines(tx, { propertyId, items, orderLines, role: session.role });
      const totalRaw = billLines.reduce((s, l) => s + l.unitPrice * l.qty, 0);

      // --- CRM CUSTOM DISCOUNTS ---
      let couponDiscountCalculated = 0;
      let couponRecord: any = null;
      if (couponCode) {
        const coupon = await tx.coupon.findUnique({ where: { code: String(couponCode).toUpperCase() } });
        const usable = coupon && coupon.propertyId === propertyId && coupon.isActive && new Date(coupon.expiryDate) >= new Date()
          && totalRaw >= coupon.minOrderValue && (!coupon.assignedGuestId || coupon.assignedGuestId === guestId);
        if (!usable) throw new BillInputError('This coupon cannot be used on this bill.');
        couponRecord = coupon;
        couponDiscountCalculated = coupon.discountType === 'PERCENTAGE'
          ? Math.min((totalRaw * coupon.discountValue) / 100, coupon.maxDiscount || Infinity)
          : coupon.discountValue;
      }

      let loyaltyDiscountCalculated = 0;
      let redeemPoints = 0;
      let guestRecord: any = null;
      if (guestId) {
        await lockInTx(tx, 'guest-points', guestId);
        guestRecord = await tx.guest.findUnique({ where: { id: guestId } });
        const wanted = Math.floor(Number(loyaltyPointsRedeemed) || 0);
        if (guestRecord && wanted > 0) {
          redeemPoints = Math.max(0, Math.min(guestRecord.loyaltyPoints, wanted));
          const redeemRateSetting = await tx.systemSetting.findUnique({ where: { key: 'loyalty_redeem_value' } });
          loyaltyDiscountCalculated = redeemPoints * (redeemRateSetting ? Number(redeemRateSetting.value) : 1.0);
        }
      }

      // A membership discount needs a real card, and is not more than the card gives
      if (membershipDiscount > 0) await assertMembershipDiscount(tx, await menuPropertyIds(tx, propertyId), membershipCardId, membershipDiscount, totalRaw);

      const __specifiedPremises = await specifiedPremisesFor(propertyId, tx);
      const bill = computeBill(billLines, membershipDiscount + manualDiscount + couponDiscountCalculated + loyaltyDiscountCalculated, __specifiedPremises);
      // Items given free of charge count towards the same limit as a discount
      await assertDiscountAllowed(tx, {
        session, propertyId, amount: manualDiscount + bill.freeValue, base: totalRaw + bill.freeValue,
        approvalId: body.discountApprovalId, staffId: body.discountStaffId || null,
      });
      const { subtotal, taxAmount, grandTotal, discount: totalDiscount, lines: itemsWithTax } = bill;

      // Calculate points earned (Standard Hotel Rule: 1 Point per ₹100 spent = 1% rate)
      let pointsEarned = 0;
      if (guestId) {
        const earnRateSetting = await tx.systemSetting.findUnique({ where: { key: 'loyalty_earn_rate' } });
        const earnRate = earnRateSetting ? Number(earnRateSetting.value) : 0.01;
        pointsEarned = Math.floor(grandTotal * earnRate);
      }

      if (posOrders.length > 0) {
        // Several open orders on one table become one bill: their dishes move to the first
        // order, so the same sale is not counted once per order.
        const others = posOrders.slice(1).map((o: any) => o.id);
        if (others.length) {
          await tx.posOrderItem.updateMany({ where: { posOrderId: { in: others } }, data: { posOrderId: posOrder.id } });
          await tx.posOrder.updateMany({
            where: { id: { in: others } },
            data: { status: 'SETTLED', subtotal: 0, taxAmount: 0, discountAmount: 0, grandTotal: 0 },
          });
        }
        posOrder = await tx.posOrder.update({
          where: { id: posOrder.id },
          data: {
            status: 'SETTLED',
            paymentRequested: false,
            subtotal, taxAmount, grandTotal,
            discountAmount: totalDiscount,
            folioId,
            ...(driverId && { driverId }),
            ...(staffMemberId && { staffMemberId }),
            ...(roomId && { roomId }),
            ...(guestId && { guestId }),
            ...(orderType === 'ROOM_SERVICE' && body.roomServiceRoomNo && { tableNo: `Room ${body.roomServiceRoomNo}` }),
            membershipCardId: membershipCardId || null,
            membershipDiscount,
            couponId: couponRecord?.id || null,
            loyaltyPointsEarned: pointsEarned,
            loyaltyPointsRedeemed: redeemPoints,
            loyaltyDiscount: loyaltyDiscountCalculated,
          }
        });
      } else {
        // Create new order (Fast Billing)
        const outlet = await (tx as any).outlet.findFirst({ where: { propertyId: propertyId } });
        if (!outlet) {
          throw new Error('No POS outlet found for this property.');
        }

        posOrder = await (tx as any).posOrder.create({
          data: {
            propertyId: propertyId,
            outletId: outlet.id,
            guestCount: guestCount ? Number(guestCount) : 1,
            orderNo: `POS-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            orderType: orderType || 'DINE_IN',
            status: 'SETTLED',
            subtotal: subtotal,
            taxAmount: taxAmount,
            discountAmount: totalDiscount,
            grandTotal: grandTotal,
            restaurantTableId: restaurantTableId || null,
            tableNo: table?.name || (orderType === 'ROOM_SERVICE' && body.roomServiceRoomNo ? `Room ${body.roomServiceRoomNo}` : null) || null,
            driverId: driverId || null,
            staffMemberId: staffMemberId || null,
            roomId: roomId || null,
            folioId,
            guestId: guestId || null,
            membershipCardId: membershipCardId || null,
            membershipDiscount: membershipDiscount || 0,
            couponId: couponRecord?.id || null,
            loyaltyPointsEarned: pointsEarned,
            loyaltyPointsRedeemed: redeemPoints,
            loyaltyDiscount: loyaltyDiscountCalculated,
            items: {
              create: itemsWithTax.map((line) => ({
                productId: line.id,
                quantity: line.qty,
                unitPrice: line.unitPrice,
                taxAmount: line.lineTax,
                discountAmount: line.lineDiscount,
                totalAmount: Math.round(line.qty * line.unitPrice * 100) / 100,
                variantId: line.variantId,
                variantName: line.variantName,
                portion: line.portion,
              })),
            }
          }
        });
      }

      // --- LOGIC FOR UPDATING COUPON & LOYALTY & REFERRALS ---
      if (couponRecord) {
        if (couponRecord.assignedGuestId) {
          // One-time personalized coupon, deactivate it
          await tx.coupon.update({
            where: { id: couponRecord.id },
            data: { isActive: false }
          });
        }
      }

      if (guestId) {
        // 1. Loyalty updates
        const pointsDiff = pointsEarned - redeemPoints;
        if (pointsDiff !== 0) {
          await tx.guest.update({
            where: { id: guestId },
            data: {
              loyaltyPoints: {
                increment: pointsDiff
              }
            }
          });

          if (redeemPoints > 0) {
            await tx.loyaltyLog.create({
              data: {
                guestId,
                points: -redeemPoints,
                reason: `Redeemed on Order #${posOrder.orderNo}`
              }
            });
          }
          if (pointsEarned > 0) {
            await tx.loyaltyLog.create({
              data: {
                guestId,
                points: pointsEarned,
                reason: `Earned from Order #${posOrder.orderNo}`
              }
            });
          }
        }

        // 2. Referral system check
        // Count previous settled orders for this guest
        const prevOrders = await tx.posOrder.count({
          where: {
            deletedAt: null,
            guestId,
            status: 'SETTLED',
            id: { not: posOrder.id } // Exclude current order
          }
        });

        if (prevOrders === 0 && guestRecord?.referredById) {
          const bonusSetting = await tx.systemSetting.findUnique({ where: { key: 'referral_bonus_points' } });
          const referralBonus = bonusSetting ? Number(bonusSetting.value) : 50;

          // Credit points to referrer
          await tx.guest.update({
            where: { id: guestRecord.referredById },
            data: {
              loyaltyPoints: {
                increment: referralBonus
              }
            }
          });

          // Log loyalty log for referrer
          await tx.loyaltyLog.create({
            data: {
              guestId: guestRecord.referredById,
              points: referralBonus,
              reason: `Referral reward for inviting ${guestRecord.firstName}`
            }
          });
        }
      }


      // 2. Generate Professional Invoice Number
      const invoiceNo = await getNextPosInvoiceNumber(propertyId, tx);

      // 3. Create Invoice linked to the order
      const invoice = await tx.invoice.create({
        data: {
          invoiceNo,
          propertyId: propertyId,
          guestId: guestId || null,
          subtotal: subtotal,
          discountAmount: totalDiscount,
          taxAmount: taxAmount,
          totalAmount: grandTotal,
          paymentStatus: isPayLater ? 'UNPAID' : 'PAID',
          invoiceStatus: isPayLater ? 'PENDING' : 'SETTLED',
          tableNo: posOrder?.tableNo || null,
          orderType: orderType || posOrder?.orderType || 'DINE_IN',
          posOrderId: posOrder?.id || null,
          membershipCardId: membershipCardId || null,
          membershipDiscount: membershipDiscount || 0,
        },
      });

      const tableIdForNotif = restaurantTableId || posOrder?.restaurantTableId;

      await createNotification({
        propertyId: propertyId,
        title: isPayLater ? 'Credit Bill Generated' : 'Payment Received',
        message: isPayLater
          ? `Invoice ${invoice.invoiceNo} generated (Pay Later). Amount: ₹${grandTotal.toFixed(2)}`
          : `Payment of ₹${grandTotal.toFixed(2)} received for Invoice ${invoice.invoiceNo}`,
        type: 'PAYMENT',
        priority: 'MEDIUM',
        tableId: tableIdForNotif || null,
        metadata: {
          invoiceId: invoice.id,
          invoiceNo: invoice.invoiceNo,
          amount: grandTotal,
          tableId: tableIdForNotif || null,
          link: `/invoices`
        }
      }, tx);

      // 4. Create Invoice Items
      await tx.invoiceItem.createMany({
        data: itemsWithTax.map((item: any) => {
          return {
            invoiceId: invoice.id,
            productId: item.id,
            hsnCode: item.hsnCode || null,
            qty: item.qty,
            unitPrice: item.unitPrice,
            taxAmount: item.lineTax,
            totalAmount: Math.round(item.qty * item.unitPrice * 100) / 100,
            // G-27: what was charged, at sale time — taxable value after discount, the GST split
            // and whether the line was non-GST (liquor) or exempt, for GSTR-1 and credit notes
            ...invoiceLineTax(item),
          };
        }),
      });

      // 5. Create Settlement & Payment ( Financial Tracking )
      await tx.settlement.create({
        data: {
          propertyId: propertyId,
          settlementNo: requestKey ? `SET-${requestKey}` : `SET-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          sourceId: invoice.id,
          sourceType: 'INVOICE',
          guestId: guestId || null,
          grossAmount: grandTotal,
          paidAmount: isPayLater ? 0 : grandTotal,
          balanceAmount: isPayLater ? grandTotal : 0,
          status: isPayLater ? 'PENDING' : 'COMPLETED',
          settlementDate: new Date(),
          paymentModeId: isPayLater ? null : paymentModeId,
        }
      });

      if (!isPayLater) {
        await tx.payment.create({
          data: {
            paymentNo: `PAY-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
            propertyId: propertyId,
            amount: grandTotal,
            paymentModeId: paymentModeId,
            paidToAccountId: target!.account.id,
            sourceModule: 'INVOICE',
            sourceRefId: invoice.id,
          },
        });
      }

      // 6. Record Membership Usage
      if (membershipCardId) {
        await tx.membershipUsage.create({
          data: {
            membershipCardId,
            posOrderId: posOrder.id,
            discountApplied: membershipDiscount || 0,
          }
        });
      }

      // 7. Update Table/Parking Status to VACANT
      const targetTableId = restaurantTableId || posOrder?.restaurantTableId;
      const targetParkingSlotId = parkingSlotId || posOrder?.parkingSlotId;

      if (targetTableId) {
        await (tx as any).table.update({
          where: { id: targetTableId },
          data: { status: 'VACANT' }
        });
        // console.log('table order'targetTableId)
      }
      if (targetParkingSlotId) {
        await (tx as any).parkingSlot.update({
          where: { id: targetParkingSlotId },
          data: { status: 'VACANT' }
        });
      }

      // 7.5. POST DEBIT CHARGE TO GUEST FOLIO
      if (activeFolio) {
        const outletInfo = await tx.outlet.findUnique({
          where: { id: posOrder.outletId },
          select: { name: true }
        });
        const description = `${outletInfo?.name || 'Restaurant'} – Bill #${posOrder.orderNo}`;

        const existingTxn = await tx.folioTransaction.findFirst({
          where: { folioId: activeFolio.id, sourceRefId: posOrder.id, sourceModule: { in: ['POS', 'ROOM_SERVICE'] } }
        });
        if (existingTxn) {
          await lockInTx(tx, 'folio', activeFolio.id);
          await tx.folioTransaction.update({
            where: { id: existingTxn.id },
            data: { debitAmount: grandTotal, taxAmount, netAmount: grandTotal, description }
          });
        } else {
          await postToFolioTx(tx, activeFolio.id, { txnType: 'DEBIT', amount: grandTotal, description, sourceModule: 'POS', sourceRefId: posOrder.id, taxAmount });
        }
        await refreshStoredTotals(tx, activeFolio.id);
      }

      // 8. Inventory Deduction (Recipes)
      try {
        const warehouse = await tx.warehouse.findFirst({
          where: { propertyId: propertyId, name: { contains: 'Kitchen' } }
        }) || await tx.warehouse.findFirst({
          where: { propertyId: propertyId }
        });

        if (warehouse) {
          await lockInTx(tx, 'stock', warehouse.id);
          for (const item of itemsWithTax) {
            const ingredients = await tx.productIngredient.findMany({
              where: { productId: item.id }
            });

            for (const ing of ingredients) {
              const lastMovement = await tx.stockMovement.findFirst({
                where: { stockItemId: ing.stockItemId, warehouseId: warehouse.id },
                orderBy: { movementDate: 'desc' }
              });

              const currentBalance = lastMovement?.balanceQty || 0;
              const qtyOut = ing.quantity * item.qty;

              await tx.stockMovement.create({
                data: {
                  propertyId: propertyId,
                  warehouseId: warehouse.id,
                  stockItemId: ing.stockItemId,
                  movementType: 'SALE_OUT',
                  referenceModule: 'POS_ORDER',
                  referenceId: posOrder.id,
                  qtyIn: 0,
                  qtyOut: qtyOut,
                  balanceQty: currentBalance - qtyOut,
                  movementDate: new Date(),
                }
              });
            }

            // Handle Inventory Deduction
            const product = await tx.product.findUnique({
              where: { id: item.id },
              include: { variants: true }
            });

            if (product?.trackInventory && product.stockItemId) {
              const alreadyHandled = ingredients.some((i: any) => i.stockItemId === product.stockItemId);
              if (!alreadyHandled) {
                let deductionQty = 0;

                if (product.menuType === 'BAR') {
                  // Extract variant name from item name like "Royal Stag (30ml)"
                  const variantNameMatch = item.name?.match(/\((.*?)\)$/);
                  const variantName = variantNameMatch ? variantNameMatch[1] : null;

                  if (variantName) {
                    if (variantName.toLowerCase().includes('bottle')) {
                      deductionQty = (product.bottleSize || 750) * item.qty;
                    } else {
                      const mlMatch = variantName.match(/(\d+)/);
                      const mlValue = mlMatch ? parseInt(mlMatch[1]) : 0;
                      deductionQty = mlValue * item.qty;
                    }
                  } else {
                    deductionQty = (product.pegSize || 30) * item.qty;
                  }
                } else {
                  // Restaurant product
                  deductionQty = item.qty;
                }

                if (deductionQty > 0) {
                  const lastMovement = await tx.stockMovement.findFirst({
                    where: { stockItemId: product.stockItemId, warehouseId: warehouse.id },
                    orderBy: { movementDate: 'desc' }
                  });

                  const currentBalance = lastMovement?.balanceQty || 0;

                  await tx.stockMovement.create({
                    data: {
                      propertyId: propertyId,
                      warehouseId: warehouse.id,
                      stockItemId: product.stockItemId,
                      movementType: 'SALE_OUT',
                      referenceModule: 'POS_ORDER',
                      referenceId: posOrder.id,
                      qtyIn: 0,
                      qtyOut: deductionQty,
                      balanceQty: currentBalance - deductionQty,
                      movementDate: new Date(),
                    }
                  });
                }
              }
            }
          }
        }
      } catch (invErr) {
        console.error('Inventory Deduction Error (Non-blocking):', invErr);
      }

      return { invoice, orderId: posOrder.id, orderNo: posOrder.orderNo, grandTotal, driverId: posOrder.driverId || driverId, guestCount: posOrder.guestCount || (guestCount ? Number(guestCount) : 1) };
    }, LOCK_TX);
    if (result.alreadySettled) return apiResponse(result, 'This bill was already saved', 200);

    // Check Driver Offer rule
    if (result.driverId) {
      processDriverRide(result.driverId, result.guestCount || 1).catch(err => console.error('Driver Engine Error:', err));
    }

    // Notifications (SMS & WhatsApp)
    if (guestId) {
      const guest = await prisma.guest.findUnique({ where: { id: guestId } });
      const property = await prisma.property.findUnique({ where: { id: propertyId } });

      if (guest?.mobile) {
        const billsHidden = await isWhatsAppBillHidden(session.propertyId);
        // 1. WhatsApp Receipt (Template first, then fallback to text) — respect setup ON/OFF toggle
        const receiptToggle = await prisma.systemSetting.findUnique({
          where: { key: `WHATSAPP_ORDER_RECEIPT_${session.propertyId}` },
        });
        const shouldSendReceipt = !billsHidden && receiptToggle?.value !== 'false';

        if (sendWhatsApp && shouldSendReceipt) {
          const totalAmountFormatted = Number(result.grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });
          sendMetaWhatsAppTemplate({
            mobile: guest.mobile,
            templateName: 'hotel_order_receipt',
            parameters: [
              guest.firstName || 'Customer',
              property?.name || 'OrderMint',
              result.orderNo,
              totalAmountFormatted,
              'Paid',
            ],
            buttonUrlParameter: result.orderId || result.orderNo, // random id: order numbers are guessable
            propertyId: propertyId,
            trigger: 'orderBillReceipt',
          }).then(async (tRes) => {
            if (!tRes?.success && !tRes?.disabledByHotel) {
              const templateSetting = await prisma.systemSetting.findUnique({ where: { key: 'WHATSAPP_TEMPLATE_BILL' } });
              const message = formatWhatsAppReceipt({ ...result, items }, property, templateSetting?.value);
              sendWhatsAppMessage({
                mobile: guest.mobile!,
                message: message,
                propertyId: propertyId,
                trigger: 'orderBillReceipt',
              }).catch(err => console.error('Failed to trigger WhatsApp fallback:', err));
            }
          }).catch(err => console.error('Failed to trigger WhatsApp template:', err));
        }

        // 2. Standard SMS (blocked when bills are hidden everywhere)
        if (!billsHidden) {
          sendSMS(guest.mobile, 'TEMPLATE_BILL_PAID', {
            NAME: guest.firstName || 'Guest',
            AMOUNT: result.grandTotal.toString(),
            HOTEL: property?.name || 'OrderMint PMS',
            ORDER_NO: result.orderNo
          }).catch(err => console.error('Failed to trigger SMS:', err));
        }
      }
    }

    return apiResponse(result, 'Checkout successful', 201);
  } catch (error: any) {
    console.error('Checkout Error:', error);
    return apiError(error, 400);
  }
}

/** The till's own hotel, or a hotel of the same owner: an outlet can post to the hotel next door. */
async function canAccessBillingHotel(session: any, hotelId: string | null | undefined, db: any): Promise<boolean> {
  if (!hotelId) return false;
  if (await canAccessProperty(session, hotelId, db)) return true;
  const hotel = await db.property.findUnique({ where: { id: hotelId }, select: { organizationId: true } });
  return Boolean(hotel?.organizationId && hotel.organizationId === session.organizationId);
}
