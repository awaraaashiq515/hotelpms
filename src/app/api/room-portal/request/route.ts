import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { jwtVerify } from 'jose';
import { getJwtKey } from '@/lib/jwt-secret';


async function verifyRoomPortalToken(request: NextRequest) {
  const authHeader = request.headers.get('Authorization') || '';
  const cookieToken = request.cookies.get('room_portal_session')?.value;
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : (cookieToken || authHeader);
  if (!token) {
    return null;
  }
  try {
    const { payload } = await jwtVerify(token, getJwtKey(), { algorithms: ['HS256'] });
    if ((payload as any).type !== 'ROOM_PORTAL') {
      return null;
    }
    return payload as any;
  } catch {
    return null;
  }
}

// POST: Submit a service request (housekeeping, front desk, etc.)
export async function POST(request: NextRequest) {
  try {
    const payload = await verifyRoomPortalToken(request);
    if (!payload) {
      return NextResponse.json({ success: false, message: 'Unauthorized.' }, { status: 401 });
    }

    const { roomId, guestId, reservationId, propertyId } = payload;
    const body = await request.json();
    const {
      type,
      category,
      notes,
      priority,
      scheduleMode,
      scheduledDate,
      scheduledTime,
      packagingType,
    } = body;

    // type: HOUSEKEEPING | FRONT_DESK | LAUNDRY | MAINTENANCE
    // category: CLEANING | TOWELS | AMENITIES | DND | OTHER
    if (!type) {
      return NextResponse.json({ success: false, message: 'Request type is required.' }, { status: 400 });
    }

    // Handle ROOM_SERVICE food orders: Create real PosOrder and post to Folio
    let createdPosOrder: any = null;
    let orderNo: string | null = null;
    let taskId: string | null = null;

    if (type === 'ROOM_SERVICE') {
      let roomNumber = (payload as any).roomNumber;
      if (!roomNumber && roomId) {
        const r = await prisma.room.findUnique({ where: { id: roomId }, select: { roomNumber: true } });
        roomNumber = r?.roomNumber || 'Unknown';
      }

      // Resolve Folio & Guest & Group Booking status
      let folioId: string | null = null;
      let resolvedGuestId: string | null = guestId || null;
      let isGroupBooking = false;

      if (reservationId) {
        const reservation = await prisma.reservation.findFirst({
          where: { deletedAt: null, id: reservationId },
          include: { guest: true },
        });
        if (reservation) {
          resolvedGuestId = resolvedGuestId || reservation.guestId;
          isGroupBooking = Boolean(
            reservation.addOnNotes && reservation.addOnNotes.includes('[GROUP BOOKING')
          );
          if (!isGroupBooking) {
            const openFolio = await prisma.folio.findFirst({
              where: { deletedAt: null, reservationId: reservation.id, status: 'OPEN' },
            });
            if (openFolio) {
              folioId = openFolio.id;
            } else {
              const newFolio = await prisma.folio.create({
                data: {
                  reservationId: reservation.id,
                  guestId: reservation.guestId,
                  folioNo: `FOL-${reservation.bookingNo || Date.now().toString().slice(-6)}`,
                  status: 'OPEN',
                  openingBalance: 0,
                  totalCharges: 0,
                  totalPayments: 0,
                  closingBalance: 0,
                },
              });
              folioId = newFolio.id;
            }
          }
        }
      }

      const isPrepaidOrder = Boolean(body.isPrepaid);
      const paymentMethod = String(body.paymentMethod || 'UPI').trim();
      const paymentReference = String(body.paymentReference || '').trim();
      const paymentScreenshot =
        typeof body.paymentScreenshot === 'string' && body.paymentScreenshot.startsWith('data:image/')
          ? body.paymentScreenshot
          : '';

      if (isGroupBooking && (!isPrepaidOrder || (paymentReference.length < 4 && !paymentScreenshot))) {
        return NextResponse.json(
          {
            success: false,
            code: 'GROUP_PREPAYMENT_REQUIRED',
            message: 'Group Booking rooms require advance payment (UTR / Transaction Ref or Payment Screenshot) before placing an order.',
          },
          { status: 402 }
        );
      }

      // Resolve Restaurant Property (e.g. RCH002)
      const baseHotelProp = await prisma.property.findUnique({
        where: { id: propertyId },
        select: { id: true, code: true, name: true, organizationId: true, type: true },
      });

      let targetPropertyId = propertyId;
      if (baseHotelProp?.organizationId) {
        const restaurantProp = await prisma.property.findFirst({
          where: {
            organizationId: baseHotelProp.organizationId,
            OR: [
              { type: 'RESTAURANT' },
              { code: 'RCH002' },
              { code: { contains: '002' } },
            ],
          },
          select: { id: true, code: true },
        });
        if (restaurantProp) {
          targetPropertyId = restaurantProp.id;
        }
      }

      // Resolve or create outlet for propertyId
      let outlet = await prisma.outlet.findFirst({
        where: { propertyId },
      });
      if (!outlet && targetPropertyId && propertyId !== targetPropertyId) {
        outlet = await prisma.outlet.findFirst({
          where: { propertyId: targetPropertyId },
        });
      }
      if (!outlet) {
        outlet = await prisma.outlet.create({
          data: {
            propertyId,
            name: 'Room Service Dining',
            type: 'RESTAURANT',
          },
        });
      }

      const items = Array.isArray(body.items) ? body.items : [];
      let subtotal = 0;
      const formattedItems = items.map((item: any) => {
        const unitPrice = Number(item.sellingPrice || item.unitPrice || 0);
        const qty = Number(item.qty || 1);
        const lineTotal = unitPrice * qty;
        subtotal += lineTotal;
        return {
          productId: item.id || item.productId || null,
          quantity: qty,
          unitPrice,
          totalAmount: lineTotal,
        };
      });

      const taxAmount = Math.round(subtotal * 0.05);
      const grandTotal = subtotal + taxAmount;
      orderNo = `RS-${Date.now().toString().slice(-6)}`;

      const isScheduled = scheduleMode === 'SCHEDULED';
      const serveTiming = isScheduled
        ? `${scheduledDate === 'TOMORROW' ? 'Tomorrow' : scheduledDate === 'TODAY' ? 'Today' : scheduledDate || 'Scheduled'} ${scheduledTime || '08:00 AM'}`
        : 'ASAP';
      const packaging = packagingType === 'TRAVEL_PACK'
        ? 'TRAVEL_PACK'
        : packagingType === 'PACK_IN_ROOM'
        ? 'PACK_IN_ROOM'
        : 'SERVE_IN_ROOM';

      const contactMobile = body.guestMobile || body.contactPhone || '';
      const deliveryInstructions = `SERVE_TIME:${serveTiming}|PACKAGING:${packaging}|TYPE:ROOM_SERVICE|ROOM:${roomNumber || 'Unknown'}${contactMobile ? `|PHONE:${contactMobile}` : ''}${notes ? `|NOTE:${notes}` : ''}`;

      if (contactMobile && resolvedGuestId) {
        try {
          await prisma.guest.update({
            where: { id: resolvedGuestId },
            data: { mobile: contactMobile },
          });
        } catch {}
      }

      createdPosOrder = await prisma.posOrder.create({
        data: {
          propertyId,
          outletId: outlet.id,
          guestId: resolvedGuestId,
          folioId,
          orderNo,
          orderType: 'ROOM_SERVICE',
          tableNo: roomNumber ? `Room ${roomNumber}` : 'Room Service',
          status: 'PENDING',
          subtotal,
          taxAmount,
          discountAmount: 0,
          grandTotal,
          deliveryInstructions,
          isPrepaid: isPrepaidOrder || isGroupBooking,
          onlinePaymentMethod: isPrepaidOrder || isGroupBooking ? paymentMethod : null,
          onlinePaymentReference:
            isPrepaidOrder || isGroupBooking
              ? paymentReference || (paymentScreenshot ? 'SCREENSHOT_ATTACHED' : null)
              : null,
          items: {
            create: formattedItems.map((fi: any) => ({
              productId: fi.productId,
              quantity: fi.quantity,
              unitPrice: fi.unitPrice,
              totalAmount: fi.totalAmount,
            })),
          },
        },
        include: {
          items: {
            include: { product: true },
          },
        },
      });

      // Post charge to Folio (skip for prepaid group orders)
      if (folioId && !isPrepaidOrder && !isGroupBooking) {
        try {
          await prisma.folioTransaction.create({
            data: {
              folioId,
              txnType: 'DEBIT',
              sourceModule: 'ROOM_SERVICE',
              sourceRefId: createdPosOrder.id,
              description: `Room Service Food Order #${orderNo} (Room ${roomNumber || ''})`,
              debitAmount: grandTotal,
              creditAmount: 0,
              taxAmount,
              netAmount: grandTotal,
            },
          });
          await prisma.folio.update({
            where: { id: folioId },
            data: {
              totalCharges: { increment: grandTotal },
              closingBalance: { increment: grandTotal },
            },
          });
        } catch (folioErr) {
          console.error('[Room Portal] Failed to post charge to folio:', folioErr);
        }
      }

      // Create staff task notification
      const task = await prisma.housekeepingTask.create({
        data: {
          propertyId,
          roomId,
          taskType: 'ROOM_SERVICE',
          priority: priority || 'HIGH',
          notes: `Food Order #${orderNo} placed from tablet kiosk. Room ${roomNumber}. Total: ₹${grandTotal}`,
          status: 'PENDING',
          requestedAt: new Date(),
          source: 'ROOM_PORTAL',
        },
      });
      taskId = task.id;

      // ── Create live notification for hotel staff & admin ──────────────────────
      try {
        const itemsSummary = items.map((i: any) => `${i.name || 'Item'} x${i.qty || 1}`).join(', ');
        const timingLabel = isScheduled ? `⏰ ${serveTiming}` : '⚡ ASAP';
        const packLabel = packaging === 'TRAVEL_PACK'
          ? '🎒 Travel Pack'
          : packaging === 'PACK_IN_ROOM'
          ? '📦 Pack in Room'
          : '🍽️ Room Plated';

        const notificationProps = Array.from(new Set([propertyId, targetPropertyId].filter(Boolean)));
        for (const pId of notificationProps) {
          await prisma.notification.create({
            data: {
              propertyId: pId,
              title: `Room ${roomNumber} — ${packLabel} [${timingLabel}]${isGroupBooking ? ' 💳 PREPAID' : ''}`,
              message: `${itemsSummary ? `${itemsSummary} — ` : ''}₹${grandTotal} (${packLabel} · ${timingLabel})${isGroupBooking ? ` · Paid via ${paymentMethod}${paymentReference ? ` (${paymentReference})` : ' (Screenshot Attached)'}` : ''}`,
              type: 'ROOM_SERVICE_ORDER',
              priority: isScheduled ? 'NORMAL' : 'HIGH',
              metadata: JSON.stringify({
                orderId: createdPosOrder.id,
                orderNo,
                roomNumber,
                totalAmount: grandTotal,
                serveTiming,
                packaging,
                isPrepaid: isPrepaidOrder || isGroupBooking,
                paymentMethod: isPrepaidOrder || isGroupBooking ? paymentMethod : null,
                paymentReference: isPrepaidOrder || isGroupBooking ? (paymentReference || 'SCREENSHOT_ATTACHED') : null,
                paymentScreenshot: paymentScreenshot || null,
                link: '/hotel/room-service',
                autoEscalate: !isScheduled,
                escalateAt: !isScheduled ? new Date(Date.now() + 3 * 60 * 1000).toISOString() : null,
              }),
            },
          });
        }
      } catch (notifErr) {
        console.error('[Room Portal] Failed to create live notification:', notifErr);
      }
    } else if (type === 'HOUSEKEEPING' || type === 'LAUNDRY') {
      const task = await prisma.housekeepingTask.create({
        data: {
          propertyId,
          roomId,
          taskType: category || type,
          priority: priority || 'NORMAL',
          notes: notes || '',
          status: 'PENDING',
          requestedAt: new Date(),
          source: 'ROOM_PORTAL',
        },
      });
      taskId = task.id;

      // ── Create live notification for service request ────────────────────────
      try {
        let roomNumber = (payload as any).roomNumber;
        if (!roomNumber && roomId) {
          const r = await prisma.room.findUnique({ where: { id: roomId }, select: { roomNumber: true } });
          roomNumber = r?.roomNumber || 'Unknown';
        }
        await prisma.notification.create({
          data: {
            propertyId,
            title: `Room ${roomNumber} — ${type.replace('_', ' ')} Request`,
            message: `${category || type}: ${notes || 'Service requested from room'}`,
            type: 'ROOM_SERVICE_ORDER',
            priority: priority === 'URGENT' || priority === 'HIGH' ? 'HIGH' : 'NORMAL',
            metadata: JSON.stringify({
              taskId,
              roomNumber,
              type,
              category,
              link: type === 'LAUNDRY' ? '/hotel/laundry' : '/hotel/guest-requests',
              autoEscalate: true,
              escalateAt: new Date(Date.now() + 3 * 60 * 1000).toISOString(),
            }),
          },
        });
      } catch (notifErr) {
        console.error('[Room Portal] Failed to create service notification:', notifErr);
      }

      // When laundry is requested from room portal, create actual LaundryRequest in database
      if (type === 'LAUNDRY' || category === 'LAUNDRY') {
        let roomNumber = (payload as any).roomNumber;
        if (!roomNumber && roomId) {
          const r = await prisma.room.findUnique({ where: { id: roomId }, select: { roomNumber: true } });
          roomNumber = r?.roomNumber || 'Unknown';
        }
        let guestName = 'In-House Guest';
        if (guestId) {
          const g = await prisma.guest.findUnique({ where: { id: guestId }, select: { firstName: true, lastName: true } });
          if (g) guestName = `${g.firstName} ${g.lastName || ''}`.trim();
        }
        const itemsCount = Number(body.itemsCount) || (Array.isArray(body.items) ? body.items.reduce((s: number, i: any) => s + (Number(i.qty) || 1), 0) : 1);
        const amount = Number(body.amount) || 0;
        const itemsDetail = body.itemsDetail || (Array.isArray(body.items) ? body.items.map((i: any) => `${i.name || i.title} (x${i.qty || 1})`).join(', ') : '');

        try {
          await prisma.laundryRequest.create({
            data: {
              propertyId,
              roomNumber: String(roomNumber),
              guestName,
              itemsCount,
              itemsDetail,
              amount,
              status: 'COLLECTED',
              collectedBy: 'Guest App Kiosk',
              notes: notes ? `${notes}${itemsDetail ? ` | Items: ${itemsDetail}` : ''}` : itemsDetail,
            },
          });
        } catch (e) {
          console.error('[Room Portal Laundry Request Sync Error]', e);
        }
      }
    }

    // Audit log
    await prisma.roomPortalActivityLog.create({
      data: {
        propertyId,
        roomId,
        guestId,
        reservationId,
        action: 'REQUEST',
        details: JSON.stringify({ type, category, notes, priority, taskId }),
      },
    });

    return NextResponse.json({
      success: true,
      message: type === 'ROOM_SERVICE' ? `Food Order #${orderNo} placed successfully!` : 'Your request has been submitted. Our team will attend to you shortly.',
      orderNo: orderNo || undefined,
      orderId: createdPosOrder?.id || undefined,
      order: createdPosOrder || undefined,
      data: { taskId, orderNo, orderId: createdPosOrder?.id, order: createdPosOrder },
    });
  } catch (error: any) {
    console.error('[Room Portal Request Error]:', error);
    return NextResponse.json({ success: false, message: 'Failed to submit request.' }, { status: 500 });
  }
}

// GET: Get status of submitted requests
export async function GET(request: NextRequest) {
  try {
    const payload = await verifyRoomPortalToken(request);
    if (!payload) {
      return NextResponse.json({ success: false, message: 'Unauthorized.' }, { status: 401 });
    }

    const { roomId } = payload;

    const tasks = await prisma.housekeepingTask.findMany({
      where: { roomId, source: 'ROOM_PORTAL' },
      orderBy: { requestedAt: 'desc' },
      take: 10,
    });

    return NextResponse.json({ success: true, data: tasks });
  } catch (error: any) {
    console.error('[Room Portal Request GET Error]:', error);
    return NextResponse.json({ success: false, message: 'Failed to fetch requests.' }, { status: 500 });
  }
}
