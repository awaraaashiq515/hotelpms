import { NextRequest } from 'next/server';
import { effectiveItemTax, NO_GST_TAX_TYPES, invoiceLineTax } from '@/lib/hotel/fnb-tax';
import { specifiedPremisesFor } from '@/lib/hotel/fnb-tax-server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { sendSMS, createNotification } from '@/lib/notificationService';
import { processDriverRide } from '@/lib/driverOfferEngine';
import { sendWhatsAppMessage, formatWhatsAppReceipt, sendMetaWhatsAppTemplate } from '@/lib/whatsapp';
import { isWhatsAppBillHidden } from '@/lib/bill-visibility';

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    let { items, paymentModeId, totalAmount, guestId, restaurantTableId, parkingSlotId, driverId, staffMemberId, orderType, membershipCardId, membershipDiscount, manualDiscount, sendWhatsApp, couponCode, loyaltyPointsRedeemed, guestCount, roomId, folioId } = body;

    // --- COMBO EXPANSION ---
    const expandedItems: any[] = [];
    for (const item of items) {
      if (item.isCombo) {
        const combo = await prisma.combo.findUnique({
          where: { id: item.id },
          include: { items: { include: { product: true } } }
        });
        if (combo) {
          // Distribute combo sellingPrice among its items
          const totalBasePrice = combo.items.reduce((sum: number, ci: any) => sum + (ci.product.sellingPrice * ci.quantity), 0);
          combo.items.forEach((ci: any, idx: number) => {
            const ratio = totalBasePrice > 0 ? (ci.product.sellingPrice * ci.quantity) / totalBasePrice : 1 / combo.items.length;
            expandedItems.push({
              id: ci.productId,
              name: `${ci.product.name} (from ${combo.name})`,
              quantity: ci.quantity * item.quantity,
              sellingPrice: (item.sellingPrice * ratio) / ci.quantity, // Price per unit
              isComboPart: true
            });
          });
        }
      } else {
        expandedItems.push(item);
      }
    }
    items = expandedItems;
    // -----------------------

    const result = await prisma.$transaction(async (tx: any) => {
      // 0. Find target account (Cash Account)
      const cashAccount = await tx.account.findFirst({
        where: {
          propertyId: session.propertyId!,
          accountType: 'CASH'
        }
      });

      if (!cashAccount) {
        throw new Error('Cash account not found. Please ensure accounts are set up.');
      }

      // 1. Find or Create PosOrder
      let posOrders: any[] = [];
      let posOrder: any = null;

      const orderId = body.orderId;
      if (orderId) {
        posOrder = await tx.posOrder.findFirst({
          where: { deletedAt: null, id: orderId }
        });
        if (posOrder) {
          posOrders = [posOrder];
        }
      } else if (restaurantTableId) {
        posOrders = await (tx as any).posOrder.findMany({
          where: {
            deletedAt: null,
            restaurantTableId,
            status: { in: ['OPEN', 'PENDING', 'PLACED', 'ACCEPTED', 'IN_KITCHEN', 'READY', 'SERVED', 'BILL_PRINTED', 'KOT_RUNNING', 'HOLD', 'PAYMENT_AWAITING_APPROVAL'] }
          }
        });
        posOrder = posOrders.length > 0 ? posOrders[0] : null;
      } else if (roomId) {
        posOrders = await (tx as any).posOrder.findMany({
          where: {
            deletedAt: null,
            roomId,
            status: { in: ['OPEN', 'PENDING', 'PLACED', 'ACCEPTED', 'IN_KITCHEN', 'READY', 'SERVED', 'BILL_PRINTED', 'KOT_RUNNING', 'HOLD', 'PAYMENT_AWAITING_APPROVAL'] }
          }
        });
        posOrder = posOrders.length > 0 ? posOrders[0] : null;
      }

      // Resolve active check-in folio if roomId/folioId is present
      let activeFolio = null;
      if (folioId) {
        activeFolio = await tx.folio.findFirst({ where: { deletedAt: null, id: folioId } });
      } else if (roomId) {
        const activeCheckIn = await tx.checkIn.findFirst({
          where: { roomId, status: 'ACTIVE' },
          include: {
            reservation: {
              include: {
                folios: { where: { status: 'OPEN' } }
              }
            }
          }
        });
        activeFolio = activeCheckIn?.reservation?.folios?.[0];
        if (activeFolio) {
          folioId = activeFolio.id;
        }
      }

      // Calculate true totals from items
      const productDetails = await tx.product.findMany({
        where: { id: { in: items.map((i: any) => i.id) } },
        select: { id: true, hsnCode: true, taxRate: true, taxType: true }
      });

      let subtotal = 0;
      let taxAmount = 0;
      let grandTotal = 0;
      const totalRaw = items.reduce((acc: number, item: any) => acc + ((item.sellingPrice || item.unitPrice || 0) * (item.quantity || item.qty || 1)), 0);

      // --- CRM CUSTOM DISCOUNTS ---
      let couponDiscountCalculated = 0;
      let couponRecord = null;
      if (couponCode) {
        couponRecord = await tx.coupon.findUnique({
          where: { code: couponCode.toUpperCase() }
        });
        if (couponRecord && couponRecord.isActive && new Date(couponRecord.expiryDate) >= new Date() && totalRaw >= couponRecord.minOrderValue) {
          if (!couponRecord.assignedGuestId || couponRecord.assignedGuestId === guestId) {
            if (couponRecord.discountType === 'PERCENTAGE') {
              couponDiscountCalculated = (totalRaw * couponRecord.discountValue) / 100;
              if (couponRecord.maxDiscount) {
                couponDiscountCalculated = Math.min(couponDiscountCalculated, couponRecord.maxDiscount);
              }
            } else {
              couponDiscountCalculated = couponRecord.discountValue;
            }
          }
        }
      }

      let loyaltyDiscountCalculated = 0;
      let redeemPoints = 0;
      let guestRecord = null;
      if (guestId) {
        guestRecord = await tx.guest.findUnique({ where: { id: guestId } });
        if (guestRecord && loyaltyPointsRedeemed > 0) {
          redeemPoints = Math.min(guestRecord.loyaltyPoints, Number(loyaltyPointsRedeemed));
          if (redeemPoints > 0) {
            const redeemRateSetting = await tx.systemSetting.findUnique({ where: { key: 'loyalty_redeem_value' } });
            const redeemRate = redeemRateSetting ? Number(redeemRateSetting.value) : 1.0;
            loyaltyDiscountCalculated = redeemPoints * redeemRate;
          }
        }
      }

      const totalDiscount = (membershipDiscount || 0) + (manualDiscount || 0) + (couponDiscountCalculated || 0) + (loyaltyDiscountCalculated || 0);

      // ── EXTRA DISCOUNT APPROVAL CHECK ──────────────────────
      if (manualDiscount && manualDiscount > 0) {
        const prop = await tx.property.findUnique({
          where: { id: session.propertyId! },
          select: {
            discountApprovalEnabled: true,
            maxStaffDiscountPercent: true,
            maxStaffDiscountAmount: true,
          },
        });

        if (prop?.discountApprovalEnabled) {
          const discountPercent = totalRaw > 0 ? (manualDiscount / totalRaw) * 100 : 0;
          const maxPercent = prop.maxStaffDiscountPercent ?? 10.0;
          const maxAmount = prop.maxStaffDiscountAmount ?? 200.0;

          const isExtraDiscount = discountPercent > (maxPercent + 0.01) || manualDiscount > (maxAmount + 0.01);

          if (isExtraDiscount) {
            const approvalId = body.discountApprovalId;
            if (!approvalId) {
              throw new Error(
                `Extra discount of ₹${manualDiscount.toFixed(0)} (${discountPercent.toFixed(1)}%) requires Admin approval. Allowed limit is ${maxPercent}% / ₹${maxAmount}.`
              );
            }

            const approval = await tx.discountApproval.findUnique({
              where: { id: approvalId },
            });

            if (!approval || approval.status !== 'APPROVED') {
              throw new Error('This extra discount has not been approved by Admin yet.');
            }
          }
        }
      }
      // ───────────────────────────────────────────────────────

      const __specifiedPremises = await specifiedPremisesFor(session.propertyId!, tx);
      const itemsWithTax = items.map((item: any) => {
        const detail = productDetails.find((p: any) => p.id === item.id);
        const unitPrice = item.sellingPrice || item.unitPrice || item.basePrice || 0;
        const qty = item.quantity || item.qty || 1;
        const lineTotalRaw = unitPrice * qty;

        const lineDiscount = totalRaw > 0 ? (lineTotalRaw / totalRaw) * totalDiscount : 0;
        const lineNetAfterDiscount = Math.max(0, lineTotalRaw - lineDiscount);

        // G-04/G-06: restaurant-service rate follows the premises; NON_GST/EXEMPT and 0% stay untaxed
        const { rate: taxRate, taxType } = effectiveItemTax(detail, __specifiedPremises);

        let lineTax = 0;
        let lineGrandTotal = 0;

        if ((NO_GST_TAX_TYPES.has(taxType) || taxRate === 0)) {
          lineTax = 0;
          lineGrandTotal = lineNetAfterDiscount;
        } else if (taxType === 'INCLUSIVE') {
          lineTax = lineNetAfterDiscount - (lineNetAfterDiscount / (1 + (taxRate / 100)));
          lineGrandTotal = lineNetAfterDiscount;
        } else {
          lineTax = lineNetAfterDiscount * (taxRate / 100);
          lineGrandTotal = lineNetAfterDiscount + lineTax;
        }

        subtotal += lineTotalRaw;
        taxAmount += lineTax;
        grandTotal += lineGrandTotal;

        return {
          ...item,
          qty,
          unitPrice,
          lineTax,
          lineDiscount,
          lineGrandTotal,
          lineNetAfterDiscount,
          taxRate,
          taxType,
          hsnCode: detail?.hsnCode
        };
      });

      // Calculate points earned (Standard Hotel Rule: 1 Point per ₹100 spent = 1% rate)
      let pointsEarned = 0;
      if (guestId) {
        const earnRateSetting = await tx.systemSetting.findUnique({ where: { key: 'loyalty_earn_rate' } });
        const earnRate = earnRateSetting ? Number(earnRateSetting.value) : 0.01;
        pointsEarned = Math.floor(grandTotal * earnRate);
      }

      if (posOrders.length > 0) {
        // Update all existing orders for this table to SETTLED
        await tx.posOrder.updateMany({
          where: { id: { in: posOrders.map((o: any) => o.id) } },
          data: {
            status: 'SETTLED',
            discountAmount: totalDiscount,
            ...(driverId && { driverId }),
            ...(staffMemberId && { staffMemberId }),
            ...(roomId && { roomId }),
            ...(folioId && { folioId }),
            ...(orderType === 'ROOM_SERVICE' && body.roomServiceRoomNo && { tableNo: `Room ${body.roomServiceRoomNo}` }),
            membershipCardId: membershipCardId || null,
            membershipDiscount: membershipDiscount || 0,
            couponId: couponRecord?.id || null,
            loyaltyPointsEarned: pointsEarned,
            loyaltyPointsRedeemed: redeemPoints,
            loyaltyDiscount: loyaltyDiscountCalculated,
          }
        });

        // Also update the primary order with the final totals for the invoice link
        posOrder = await tx.posOrder.update({
          where: { id: posOrder.id },
          data: {
            subtotal: subtotal,
            taxAmount: taxAmount,
            grandTotal: grandTotal,
            ...(roomId && { roomId }),
            ...(folioId && { folioId }),
            couponId: couponRecord?.id || null,
            loyaltyPointsEarned: pointsEarned,
            loyaltyPointsRedeemed: redeemPoints,
            loyaltyDiscount: loyaltyDiscountCalculated,
          }
        });
      } else {
        // Create new order (Fast Billing)
        const outlet = await (tx as any).outlet.findFirst({ where: { propertyId: session.propertyId! } });
        if (!outlet) {
          throw new Error('No POS outlet found for this property.');
        }

        const table = restaurantTableId ? await (tx as any).table.findUnique({ where: { id: restaurantTableId } }) : null;

        posOrder = await (tx as any).posOrder.create({
          data: {
            propertyId: session.propertyId!,
            outletId: outlet.id,
            guestCount: guestCount ? Number(guestCount) : 1,
            orderNo: `POS-${Date.now()}`,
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
            folioId: folioId || null,
            membershipCardId: membershipCardId || null,
            membershipDiscount: membershipDiscount || 0,
            couponId: couponRecord?.id || null,
            loyaltyPointsEarned: pointsEarned,
            loyaltyPointsRedeemed: redeemPoints,
            loyaltyDiscount: loyaltyDiscountCalculated,
            items: {
              create: items.map((item: any) => {
                const mappedItem = itemsWithTax.find((i: any) => i.id === item.id);
                return {
                  productId: item.id,
                  quantity: mappedItem.qty,
                  unitPrice: mappedItem.unitPrice,
                  taxAmount: mappedItem.lineTax,
                  discountAmount: mappedItem.lineDiscount,
                  totalAmount: mappedItem.qty * mappedItem.unitPrice,
                };
              })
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
      const now = new Date();
      const month = now.getMonth() + 1;
      const year = now.getFullYear();
      const fy = month >= 4 ? `${year}-${(year + 1).toString().slice(-2)}` : `${year - 1}-${year.toString().slice(-2)}`;

      const count = await tx.invoice.count({
        where: { deletedAt: null, propertyId: session.propertyId! }
      });
      // Use a more robust unique invoice number to avoid 409 Conflicts in concurrent requests
      const randomSuffix = Math.random().toString(36).substring(2, 5).toUpperCase();
      const invoiceNo = `PJ/${fy}/${(count + 1).toString().padStart(4, '0')}-${randomSuffix}`;

      const isPayLater = paymentModeId === 'PAY_LATER';

      // 3. Create Invoice linked to the order
      const invoice = await tx.invoice.create({
        data: {
          invoiceNo,
          propertyId: session.propertyId!,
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
        propertyId: session.propertyId!,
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
            totalAmount: item.qty * item.unitPrice,
            // G-27: what was charged, at sale time — taxable value after discount, the GST split
            // and whether the line was non-GST (liquor) or exempt, for GSTR-1 and credit notes
            ...invoiceLineTax(item),
          };
        }),
      });

      // 5. Create Settlement & Payment ( Financial Tracking )
      await tx.settlement.create({
        data: {
          propertyId: session.propertyId!,
          settlementNo: `SET-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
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
            propertyId: session.propertyId!,
            amount: grandTotal,
            paymentModeId: paymentModeId,
            paidToAccountId: cashAccount.id,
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
          where: { folioId: activeFolio.id, sourceRefId: posOrder.id, sourceModule: 'POS' }
        });

        if (existingTxn) {
          await tx.folioTransaction.update({
            where: { id: existingTxn.id },
            data: {
              debitAmount: grandTotal,
              taxAmount: taxAmount || 0,
              netAmount: grandTotal,
              description
            }
          });
        } else {
          await tx.folioTransaction.create({
            data: {
              folioId: activeFolio.id,
              txnType: 'DEBIT',
              sourceModule: 'POS',
              sourceRefId: posOrder.id,
              description,
              debitAmount: grandTotal,
              creditAmount: 0,
              taxAmount: taxAmount || 0,
              netAmount: grandTotal,
            }
          });
        }

        // Recalculate folio balances
        const allTxns = await tx.folioTransaction.findMany({
          where: { folioId: activeFolio.id }
        });
        const totalCharges = allTxns.reduce((s: number, t: any) => s + t.debitAmount, 0);
        const totalPayments = allTxns.reduce((s: number, t: any) => s + t.creditAmount, 0);
        await tx.folio.update({
          where: { id: activeFolio.id },
          data: { totalCharges, totalPayments, closingBalance: totalCharges - totalPayments }
        });
      }

      // 8. Inventory Deduction (Recipes)
      try {
        const warehouse = await tx.warehouse.findFirst({
          where: { propertyId: session.propertyId!, name: { contains: 'Kitchen' } }
        }) || await tx.warehouse.findFirst({
          where: { propertyId: session.propertyId! }
        });

        if (warehouse) {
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
                  propertyId: session.propertyId!,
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
                      propertyId: session.propertyId!,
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
    });

    // Check Driver Offer rule
    if (result.driverId) {
      processDriverRide(result.driverId, result.guestCount || 1).catch(err => console.error('Driver Engine Error:', err));
    }

    // Notifications (SMS & WhatsApp)
    if (guestId) {
      const guest = await prisma.guest.findUnique({ where: { id: guestId } });
      const property = await prisma.property.findUnique({ where: { id: session.propertyId! } });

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
            propertyId: session.propertyId!,
            trigger: 'orderBillReceipt',
          }).then(async (tRes) => {
            if (!tRes?.success && !tRes?.disabledByHotel) {
              const templateSetting = await prisma.systemSetting.findUnique({ where: { key: 'WHATSAPP_TEMPLATE_BILL' } });
              const message = formatWhatsAppReceipt({ ...result, items }, property, templateSetting?.value);
              sendWhatsAppMessage({
                mobile: guest.mobile!,
                message: message,
                propertyId: session.propertyId!,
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
