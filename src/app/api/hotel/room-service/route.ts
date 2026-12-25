import { buildRoomOrder } from '@/lib/pos/billing';
import { postToFolioTx, findOpenRoomFolio } from '@/lib/hotel/folio-post';
import { guardSession } from '@/lib/api-guard';
import { LOCK_TX } from '@/lib/db-lock';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { getWTUserFromRequest } from '@/lib/walkie-talkie-auth';
import { getNextKotNumber } from '@/lib/kot-generator';

// ── GET — Fetch today's room service orders ────────────────────────────────────
export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    const wtUser = await getWTUserFromRequest(request);
    if (!session && !wtUser) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const paramPropertyId = searchParams.get('propertyId');
    const paramPropertyCode = searchParams.get('propertyCode');
    const roomNumber = searchParams.get('roomNumber');
    const dateParam = searchParams.get('date');
    const status = searchParams.get('status');

    const orgId = session?.organizationId || wtUser?.organizationId || (wtUser?.property as any)?.organizationId || null;
    const isSuperAdmin = session?.role === 'SUPER_ADMIN';

    let resolvedPropertyId: string | null = null;

    if (paramPropertyCode) {
      const codeProp = await prisma.property.findFirst({
        where: {
          OR: [
            { code: paramPropertyCode },
            { code: paramPropertyCode.toUpperCase() },
            { code: paramPropertyCode.toLowerCase() },
          ],
          ...(orgId && !isSuperAdmin ? { organizationId: orgId } : {}),
        },
        select: { id: true },
      });
      if (codeProp) resolvedPropertyId = codeProp.id;
    } else if (
      paramPropertyId &&
      paramPropertyId !== 'all' &&
      paramPropertyId !== 'null' &&
      paramPropertyId !== 'undefined'
    ) {
      if (orgId && !isSuperAdmin) {
        const prop = await prisma.property.findFirst({
          where: { id: paramPropertyId, organizationId: orgId },
          select: { id: true },
        });
        if (prop) resolvedPropertyId = prop.id;
      } else {
        resolvedPropertyId = paramPropertyId;
      }
    }

    if (!resolvedPropertyId) {
      resolvedPropertyId =
        session?.propertyId ||
        wtUser?.propertyId ||
        (session ? await resolveAdminProperty(session, prisma) : null);
    }

    if (!resolvedPropertyId) return apiError(new Error('No property context'), 400);
    const propertyIds = [resolvedPropertyId];

    // Include linked Hotel / Restaurant property IDs when organization is attached (not BOTH_SEPARATE)
    const resolvedProperty = await prisma.property.findUnique({
      where: { id: resolvedPropertyId },
      include: { organization: { select: { businessType: true } } },
    }).catch(() => null);

    if (resolvedProperty && resolvedProperty.organizationId && resolvedProperty.organization?.businessType !== 'BOTH_SEPARATE') {
      const isHotel = resolvedProperty.hmsEnabled || resolvedProperty.type === 'HOTEL';
      if (!isHotel) {
        const orgHotels = await prisma.property.findMany({
          where: {
            organizationId: resolvedProperty.organizationId,
            OR: [{ hmsEnabled: true }, { type: 'HOTEL' }],
          },
          orderBy: { createdAt: 'asc' },
          select: { id: true, city: true, code: true },
        });
        const matchedHotel =
          orgHotels.find((h) => resolvedProperty.city && h.city && h.city.toLowerCase() === resolvedProperty.city.toLowerCase()) ||
          orgHotels.find((h) => resolvedProperty.code && h.code && resolvedProperty.code.toLowerCase().startsWith(h.code.toLowerCase())) ||
          orgHotels[0];
        if (matchedHotel && !propertyIds.includes(matchedHotel.id)) {
          propertyIds.push(matchedHotel.id);
        }
      } else {
        const orgRestaurants = await prisma.property.findMany({
          where: {
            organizationId: resolvedProperty.organizationId,
            hmsEnabled: false,
            type: { not: 'HOTEL' },
          },
          select: { id: true, city: true, code: true },
        });
        for (const r of orgRestaurants) {
          const cityMatch = resolvedProperty.city && r.city && r.city.toLowerCase() === resolvedProperty.city.toLowerCase();
          const codeMatch = resolvedProperty.code && r.code && r.code.toLowerCase().startsWith(resolvedProperty.code.toLowerCase());
          if (cityMatch || codeMatch || orgRestaurants.length === 1) {
            if (!propertyIds.includes(r.id)) propertyIds.push(r.id);
          }
        }
      }
    }

    // Resolve status filter
    let statusFilter: any = undefined;
    if (status) {
      if (status.includes(',')) {
        statusFilter = { in: status.split(',').map((s) => s.trim()) };
      } else if (status === 'PENDING' || status === 'active' || status === 'UNFULFILLED') {
        // Room portal and tablet orders default to CONFIRMED / PENDING / OPEN
        statusFilter = { in: ['PENDING', 'CONFIRMED', 'OPEN', 'KOT_RUNNING'] };
      } else {
        statusFilter = status;
      }
    } else {
      statusFilter = { notIn: ['COMPLETED', 'PAID', 'SETTLED', 'CANCELLED'] };
    }

    // Date filter — default today unless date=all or querying active/pending unfulfilled orders
    const isQueryingPending = status === 'PENDING' || status === 'active' || status === 'UNFULFILLED';
    let createdAtFilter: any = undefined;
    if (dateParam !== 'all' && !isQueryingPending) {
      const targetDate = dateParam ? new Date(dateParam) : new Date();
      if (!isNaN(targetDate.getTime())) {
        const startOfDay = new Date(targetDate);
        startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = new Date(targetDate);
        endOfDay.setHours(23, 59, 59, 999);
        createdAtFilter = { gte: startOfDay, lte: endOfDay };
      }
    }

    // Query active room service & guest pre-orders
    const orders = await prisma.posOrder.findMany({
      where: {
        propertyId: { in: propertyIds },
        ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
        OR: [
          { orderType: 'ROOM_SERVICE' },
          { roomId: { not: null } },
          { tableNo: { contains: 'Room' } },
          { deliveryInstructions: { contains: 'ROOM:' } },
          { deliveryInstructions: { contains: 'SERVE_TIME' } },
          { guestId: { not: null } },
        ],
        ...(roomNumber ? {
          OR: [
            { deliveryInstructions: { contains: `ROOM:${roomNumber}` } },
            { tableNo: `Room ${roomNumber}` },
          ]
        } : {}),
        status: statusFilter,
        deletedAt: null,
      },
      include: {
        items: {
          include: { product: { select: { name: true, isVeg: true } } }
        },
        guest: { select: { firstName: true, lastName: true } },
        staffMember: true,
        servedBy: { include: { staffMember: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Lookup room numbers by roomId as fallback when tableNo / deliveryInstructions don't include it
    const roomIds = Array.from(new Set(orders.map((o: any) => o.roomId).filter(Boolean))) as string[];
    const roomMap = new Map<string, string>();
    if (roomIds.length > 0) {
      const rooms = await prisma.room.findMany({
        where: { id: { in: roomIds } },
        select: { id: true, roomNumber: true },
      });
      rooms.forEach((r) => roomMap.set(r.id, r.roomNumber));
    }

    // Lookup amount edit audit logs for these orders
    const orderIds = orders.map((o: any) => o.id);
    const editLogsMap = new Map<string, any[]>();
    if (orderIds.length > 0) {
      const editLogs = await prisma.auditLog.findMany({
        where: {
          moduleName: 'ROOM_ORDER_AMOUNT',
          recordId: { in: orderIds },
        },
        orderBy: { createdAt: 'asc' },
      });
      editLogs.forEach((log) => {
        try {
          const parsedNew = log.newData ? JSON.parse(log.newData) : {};
          const parsedOld = log.oldData ? JSON.parse(log.oldData) : {};
          const list = editLogsMap.get(log.recordId) || [];
          list.push({
            id: log.id,
            originalTotal: parsedNew.originalTotal ?? parsedOld.grandTotal ?? 0,
            previousTotal: parsedNew.previousTotal ?? parsedOld.grandTotal ?? 0,
            newTotal: parsedNew.newTotal ?? 0,
            editedBy: parsedNew.editedBy || 'Staff',
            reason: parsedNew.reason || '',
            editedAt: parsedNew.editedAt || log.createdAt,
          });
          editLogsMap.set(log.recordId, list);
        } catch {}
      });
    }

    // Shape response into RoomServiceOrder format
    const shaped = orders.map((o: any) => {
      const sm = o.staffMember || o.servedBy?.staffMember;
      const resolvedRoomNumber =
        extractRoomFromInstructions(o.deliveryInstructions, o.tableNo) ||
        (o.roomId ? roomMap.get(o.roomId) || '' : '');
      const editHistory = editLogsMap.get(o.id) || [];
      const latestEdit = editHistory.length > 0 ? editHistory[editHistory.length - 1] : null;
      const firstEdit = editHistory.length > 0 ? editHistory[0] : null;
      return {
        id: o.id,
        orderNo: o.orderNo || o.id.slice(-6).toUpperCase(),
        roomId: o.roomId || null,
        roomNumber: resolvedRoomNumber,
        guestName: o.guest ? `${o.guest.firstName} ${o.guest.lastName || ''}`.trim() : null,
        orderType: o.orderType || 'ROOM_SERVICE',
        tableNo: o.tableNo || null,
        deliveryInstructions: o.deliveryInstructions || null,
        status: o.status || 'PENDING',
        items: (o.items || []).map((item: any) => ({
          id: item.id,
          productId: item.productId,
          name: item.product?.name || item.name || 'Item',
          qty: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.totalAmount || item.unitPrice * item.quantity,
          note: item.note,
        })),
        subtotal: o.subtotal || 0,
        taxAmount: o.taxAmount || 0,
        totalAmount: o.grandTotal || 0,
        amountEdit: latestEdit
          ? {
              originalTotal: firstEdit?.originalTotal ?? latestEdit.originalTotal,
              previousTotal: latestEdit.previousTotal,
              newTotal: latestEdit.newTotal,
              editedBy: latestEdit.editedBy,
              reason: latestEdit.reason,
              editedAt: latestEdit.editedAt,
              editCount: editHistory.length,
            }
          : null,
        amountEditHistory: editHistory,
        specialNote: extractSpecialNoteFromInstructions(o.deliveryInstructions),
        serveTiming: extractServeTimeFromInstructions(o.deliveryInstructions),
        packagingType: extractPackagingFromInstructions(o.deliveryInstructions),
        postedToFolio: o.folioId != null,
        folioTxnId: o.folioId,
        staffMember: sm ? { id: sm.id, name: sm.name, designation: sm.designation } : null,
        servedBy: o.servedBy ? { id: o.servedBy.id, name: o.servedBy.fullName } : null,
        servedById: o.servedById,
        staffMemberId: o.staffMemberId || sm?.id || null,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
      };
    });

    return apiResponse(shaped, 'Room service orders fetched');
  } catch (error) {
    return apiError(error);
  }
}

// ── POST — Create a new room service order ─────────────────────────────────────
export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    const wtUser = await getWTUserFromRequest(request);
    if (!session && !wtUser) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const {
      roomNumber,
      orderType = 'ROOM_SERVICE',
      items: sentItems, // [{ productId?, name, qty, unitPrice, lineTotal, note }]
      postToFolio = true,
      specialNote = '',
      guestId,
      folioId,         // if postToFolio — pass folioId from room lookup
      servedById: bodyServedById,
      staffMemberId: bodyStaffMemberId,
    } = body;

    const propertyId = body.propertyId || wtUser?.propertyId || (session ? await resolveAdminProperty(session, prisma) : null);
    if (!propertyId) return apiError(new Error('No property context'), 400);

    if (session) {
      const guard = await guardSession({ propertyId });
      if (guard.denied) return guard.denied;
    } else if (propertyId !== wtUser?.propertyId) {
      return apiError(new Error('You do not have access to this hotel.'), 403);
    }
    if (!Array.isArray(sentItems) || sentItems.length === 0) {
      return apiError(new Error('Items are required'), 400);
    }
    // Menu prices and GST worked out here, not taken from the screen
    const { subtotal, taxAmount, grandTotal: totalAmount, items } = await buildRoomOrder(prisma, propertyId, sentItems);

    // Resolve server POS User and StaffMember
    const currentUserId = bodyServedById || session?.id || null;
    let resolvedStaffMemberId = bodyStaffMemberId || null;

    // Build deliveryInstructions string to encode room metadata safely without unmapped fields
    const instructions = [
      roomNumber ? `ROOM:${roomNumber}` : '',
      specialNote ? `NOTE:${specialNote}` : '',
    ].filter(Boolean).join('|');

    // Generate order number
    const orderNo = `RS-${Date.now().toString().slice(-6)}`;

    // Create PosOrder and automatically attach to active Room Folio
    const order = await prisma.$transaction(async (tx: any) => {
      let outlet = await tx.outlet.findFirst({ where: { propertyId } });
      if (!outlet) {
        outlet = await tx.outlet.create({
          data: {
            propertyId,
            name: 'Main Outlet',
            type: 'RESTAURANT',
          }
        });
      }

      if (currentUserId && !resolvedStaffMemberId) {
        const sm = await tx.staffMember.findFirst({
          where: { userId: currentUserId },
          select: { id: true }
        });
        if (sm) resolvedStaffMemberId = sm.id;
      }

      // Auto-resolve Room & Folio
      let resolvedFolioId = folioId || null;
      let resolvedGuestId = guestId || null;
      let resolvedRoomId: string | null = body.roomId || null;

      if (!resolvedRoomId && roomNumber) {
        const room = await tx.room.findFirst({
          where: { propertyId, roomNumber: String(roomNumber) },
          select: { id: true },
        });
        if (room) resolvedRoomId = room.id;
      }

      if (postToFolio && !resolvedFolioId && roomNumber) {
        if (!resolvedRoomId) {
          throw new Error(`Room ${roomNumber} not found.`);
        }

        // C9 & C15: Strictly verify active stay and open folio — never post to previous occupants or vacant rooms
        const stay = await findOpenRoomFolio(tx, propertyId, { roomId: resolvedRoomId });
        if (!stay?.folio) {
          throw new Error(`Cannot charge to Room ${roomNumber}: Room does not have an active guest with an open folio.`);
        }
        resolvedGuestId = stay.checkIn.guestId;
        resolvedFolioId = stay.folio.id;
      } else if (resolvedFolioId) {
        const own = await tx.folio.findFirst({ where: { id: resolvedFolioId, reservation: { propertyId } }, select: { id: true } });
        if (!own) throw new Error('Room bill not found.');
      }

      const formattedTableNo = roomNumber
        ? (/^Room\s+/i.test(String(roomNumber)) ? String(roomNumber) : `Room ${roomNumber}`)
        : undefined;

      const posOrder = await tx.posOrder.create({
        data: {
          propertyId,
          outletId: outlet.id,
          guestId: resolvedGuestId,
          folioId: postToFolio && resolvedFolioId ? resolvedFolioId : null,
          orderNo,
          orderType: 'ROOM_SERVICE',
          tableNo: formattedTableNo,
          roomId: resolvedRoomId,
          status: 'CONFIRMED',
          servedById: currentUserId,
          staffMemberId: resolvedStaffMemberId,
          subtotal: Number(subtotal) || 0,
          taxAmount: Number(taxAmount) || 0,
          discountAmount: 0,
          grandTotal: Number(totalAmount) || 0,
          deliveryInstructions: instructions,
          items: {
            create: items.map(({ name: _name, ...line }) => line),
          },
        },
        include: { items: true },
      });

      // Create KOT Ticket immediately so Room Orders appear on /kots and Kitchen Display
      if (posOrder.items && posOrder.items.length > 0) {
        const kotNo = await getNextKotNumber(propertyId, tx);
        const createdByName =
          body.staffName || wtUser?.fullName || (session as any)?.fullName || (session as any)?.name || 'Front Desk';
        await (tx as any).kotTicket.create({
          data: {
            kotNo,
            orderId: posOrder.id,
            propertyId,
            outletId: outlet.id,
            tableNo: formattedTableNo || 'Room Service',
            roomId: resolvedRoomId,
            status: 'NEW',
            createdBy: String(createdByName),
            items: {
              create: posOrder.items.map((it: any, idx: number) => ({
                orderItemId: it.id,
                productId: it.productId,
                itemName: items[idx]?.name || 'Dish Item',
                quantity: it.quantity,
                notes: sentItems[idx]?.note || specialNote || null,
                status: 'NEW',
              })),
            },
            statusLogs: {
              create: {
                oldStatus: 'PENDING',
                newStatus: 'NEW',
                changedBy: String(createdByName),
                remarks: roomNumber ? `Room Order placed (Room ${roomNumber})` : 'Room Service order placed',
              },
            },
          },
        });
      }

      // Post charge to room folio if requested & resolved
      if (postToFolio && resolvedFolioId) {
        await postToFolioTx(tx, resolvedFolioId, {
          txnType: 'DEBIT', amount: totalAmount, taxAmount, sourceModule: 'POS', sourceRefId: posOrder.id,
          description: `Room Service — ${items.map((i) => i.name).join(', ')} (Order #${orderNo})`,
        });
      }

      return posOrder;
    }, LOCK_TX);

    // ── Create live notification for hotel staff ──────────────────────────────
    try {
      const itemsSummary = items.map((i) => `${i.name} x${i.quantity}`).join(', ');
      const escalateAt = new Date(Date.now() + 3 * 60 * 1000).toISOString();
      let staffName: string = body.staffName || wtUser?.fullName || (session as any)?.fullName || (session as any)?.name || '';
      if (!staffName && currentUserId) {
        const u = await prisma.user.findUnique({ where: { id: currentUserId }, select: { fullName: true } });
        if (u?.fullName) staffName = u.fullName;
      }

      await prisma.notification.create({
        data: {
          propertyId,
          title: `🛎️ Room Service — Room ${roomNumber || 'N/A'}${staffName ? ` (by ${staffName})` : ''}`,
          message: `${staffName ? `Staff: ${staffName} • ` : ''}${itemsSummary} — ₹${totalAmount}${specialNote ? ` | Note: ${specialNote}` : ''}`,
          type: 'ROOM_SERVICE_ORDER',
          priority: 'HIGH',
          status: 'UNREAD',
          metadata: JSON.stringify({
            orderId: order.id,
            orderNo,
            roomNumber: roomNumber || '',
            staffName: staffName || null,
            totalAmount: Number(totalAmount),
            items: itemsSummary,
            link: '/hotel/room-service',
            escalateAt,
            autoEscalate: true,
            escalateAfterMinutes: 3,
          }),
        },
      });
    } catch (notifErr) {
      console.error('[RoomService] Notification create failed (non-blocking):', notifErr);
    }

    return NextResponse.json({
      success: true,
      data: {
        id: order.id,
        orderNo,
        postedToFolio: postToFolio && !!folioId,
        message: postToFolio && folioId
          ? `Order placed & ₹${totalAmount} posted to Room ${roomNumber} folio`
          : `Order placed successfully (Order #${orderNo})`,
      },
    }, { status: 201 });

  } catch (error) {
    return apiError(error);
  }
}

// ── PATCH — Update room service order status ─────────────────────────────────
export async function PATCH(request: NextRequest) {
  try {
    const session = await getSession();
    const wtUser = await getWTUserFromRequest(request);
    if (!session && !wtUser) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { id, orderId, status, action, newAmount, reason } = body;
    const targetId = id || orderId;

    if (!targetId) {
      return apiError(new Error('Order ID is required'), 400);
    }

    // ── Handle Order Amount Edit with Audit Trail & Folio Sync ──
    if (action === 'EDIT_AMOUNT') {
      const parsedAmount = Number(newAmount);
      const trimmedReason = String(reason || '').trim();
      if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
        return apiError(new Error('Valid non-negative amount is required'), 400);
      }
      if (!trimmedReason) {
        return apiError(new Error('Reason is required to edit order amount'), 400);
      }

      const sessionUserId = (session as any)?.userId || (session as any)?.id || null;
      let editorName =
        (session as any)?.fullName ||
        (session as any)?.user?.fullName ||
        (session as any)?.user?.name ||
        (session as any)?.name ||
        (wtUser as any)?.name ||
        '';
      if (!editorName && sessionUserId) {
        const userRec = await prisma.user.findUnique({
          where: { id: sessionUserId },
          select: { fullName: true, email: true },
        }).catch(() => null);
        editorName = userRec?.fullName || userRec?.email || '';
      }
      if (!editorName) {
        editorName = (session as any)?.username || (session as any)?.role || 'Staff';
      }

      const editResult = await prisma.$transaction(async (tx: any) => {
        const existingOrder = await tx.posOrder.findUnique({
          where: { id: targetId },
          select: {
            id: true,
            orderNo: true,
            propertyId: true,
            folioId: true,
            subtotal: true,
            taxAmount: true,
            grandTotal: true,
          },
        });
        if (!existingOrder) {
          throw new Error('Order not found');
        }

        const firstEditLog = await tx.auditLog.findFirst({
          where: { moduleName: 'ROOM_ORDER_AMOUNT', recordId: targetId },
          orderBy: { createdAt: 'asc' },
          select: { oldData: true, newData: true },
        });
        let originalTotal = existingOrder.grandTotal || 0;
        if (firstEditLog) {
          try {
            const parsedFirstNew = firstEditLog.newData ? JSON.parse(firstEditLog.newData) : {};
            const parsedFirstOld = firstEditLog.oldData ? JSON.parse(firstEditLog.oldData) : {};
            originalTotal = parsedFirstNew.originalTotal ?? parsedFirstOld.grandTotal ?? originalTotal;
          } catch {}
        }

        const previousTotal = existingOrder.grandTotal || 0;
        const basePlusTax = (existingOrder.subtotal || 0) + (existingOrder.taxAmount || 0);
        const computedDiscount = parsedAmount < basePlusTax ? Math.max(0, basePlusTax - parsedAmount) : 0;

        const updatedOrder = await tx.posOrder.update({
          where: { id: targetId },
          data: {
            grandTotal: parsedAmount,
            discountAmount: computedDiscount,
          },
        });

        // Sync linked FolioTransaction & Folio totals if posted to folio
        if (existingOrder.folioId) {
          const existingFolioTxn = await tx.folioTransaction.findFirst({
            where: {
              folioId: existingOrder.folioId,
              sourceRefId: targetId,
              sourceModule: 'POS',
            },
          });
          if (existingFolioTxn) {
            const baseDesc = (existingFolioTxn.description || `Room Service Order #${existingOrder.orderNo}`).split(' [Edited:')[0];
            await tx.folioTransaction.update({
              where: { id: existingFolioTxn.id },
              data: {
                debitAmount: parsedAmount,
                netAmount: parsedAmount,
                description: `${baseDesc} [Edited: ₹${previousTotal} → ₹${parsedAmount} by ${editorName}]`,
              },
            });
            const allFolioTxns = await tx.folioTransaction.findMany({
              where: { folioId: existingOrder.folioId },
            });
            const totalCharges = allFolioTxns.reduce((s: number, t: any) => s + (t.debitAmount || 0), 0);
            const totalPayments = allFolioTxns.reduce((s: number, t: any) => s + (t.creditAmount || 0), 0);
            await tx.folio.update({
              where: { id: existingOrder.folioId },
              data: {
                totalCharges,
                totalPayments,
                closingBalance: totalCharges - totalPayments,
              },
            });
          }
        }

        const editedAt = new Date().toISOString();
        await tx.auditLog.create({
          data: {
            propertyId: existingOrder.propertyId,
            userId: sessionUserId,
            moduleName: 'ROOM_ORDER_AMOUNT',
            actionType: 'EDIT_AMOUNT',
            recordId: targetId,
            oldData: JSON.stringify({ grandTotal: previousTotal }),
            newData: JSON.stringify({
              originalTotal,
              previousTotal,
              newTotal: parsedAmount,
              editedBy: editorName,
              reason: trimmedReason,
              editedAt,
            }),
          },
        });

        return {
          order: updatedOrder,
          amountEdit: {
            originalTotal,
            previousTotal,
            newTotal: parsedAmount,
            editedBy: editorName,
            reason: trimmedReason,
            editedAt,
          },
        };
      });

      return NextResponse.json({
        success: true,
        message: 'Order amount updated successfully',
        data: editResult,
      });
    }

    const updated = await prisma.posOrder.update({
      where: { id: targetId },
      data: {
        ...(status ? { status } : {}),
      },
    });

    // ── Sync / Generate KOT ticket for Kitchen Display ──
    const KOT_SYNC_MAP: Record<string, string> = {
      CONFIRMED: 'NEW',
      PENDING: 'NEW',
      OPEN: 'NEW',
      PREPARING: 'PREPARING',
      IN_PROGRESS: 'PREPARING',
      KOT_RUNNING: 'PREPARING',
      READY: 'READY',
      SERVED: 'SERVED',
      DELIVERED: 'SERVED',
      COMPLETED: 'SERVED',
      CANCELLED: 'CANCELLED',
    };
    const kotTargetStatus = status ? KOT_SYNC_MAP[String(status).toUpperCase()] : undefined;

    if (kotTargetStatus) {
      try {
        const existingKot = await (prisma as any).kotTicket.findFirst({
          where: { orderId: targetId }
        });

        if (existingKot) {
          if (existingKot.status !== kotTargetStatus) {
            await (prisma as any).kotTicket.update({
              where: { id: existingKot.id },
              data: { status: kotTargetStatus },
            });
            if (['PREPARING', 'READY', 'SERVED', 'CANCELLED'].includes(kotTargetStatus)) {
              await (prisma as any).kotItem.updateMany({
                where: { kotId: existingKot.id, status: { not: 'CANCELLED' } },
                data: { status: kotTargetStatus },
              });
            }
            await (prisma as any).kotStatusLog.create({
              data: {
                kotId: existingKot.id,
                oldStatus: existingKot.status,
                newStatus: kotTargetStatus,
                changedBy: (session as any)?.user?.name || (session as any)?.name || 'Front Desk',
                remarks: 'Synced from Room Service / Notifications',
              },
            });
          }
        } else if (['NEW', 'PREPARING'].includes(kotTargetStatus)) {
          const fullOrder = await prisma.posOrder.findFirst({
            where: { deletedAt: null, id: targetId },
            include: {
              items: {
                include: { product: true }
              }
            }
          });

          if (fullOrder && fullOrder.items && fullOrder.items.length > 0) {
            const kotNo = await getNextKotNumber(fullOrder.propertyId);

            await (prisma as any).kotTicket.create({
              data: {
                kotNo,
                orderId: fullOrder.id,
                propertyId: fullOrder.propertyId,
                outletId: fullOrder.outletId,
                tableNo: fullOrder.tableNo || 'Room Service',
                roomId: fullOrder.roomId || null,
                status: kotTargetStatus,
                items: {
                  create: fullOrder.items.map((it: any) => ({
                    orderItemId: it.id,
                    productId: it.productId,
                    itemName: it.product?.name || 'Dish Item',
                    quantity: it.quantity,
                    status: kotTargetStatus,
                  }))
                },
                statusLogs: {
                  create: {
                    oldStatus: 'PENDING',
                    newStatus: kotTargetStatus,
                    changedBy: (session as any)?.user?.name || (session as any)?.name || 'Front Desk',
                    remarks: 'Order accepted by Front Desk and sent to Kitchen Display',
                  }
                }
              }
            });
          }
        }
      } catch (kotErr) {
        console.error('[Room Service] Failed to sync KOT ticket for kitchen display:', kotErr);
      }
    }

    // Mark pending notification read
    try {
      await prisma.notification.updateMany({
        where: {
          type: 'ROOM_SERVICE_ORDER',
          metadata: { contains: targetId },
          status: 'UNREAD',
        },
        data: { status: 'READ' },
      });
    } catch {}

    return NextResponse.json({
      success: true,
      message: `Order status updated to ${status || updated.status}`,
      data: updated,
    });
  } catch (error) {
    return apiError(error);
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function extractRoomFromInstructions(instructions?: string | null, tableNo?: string | null): string {
  if (instructions) {
    const match = instructions.match(/ROOM:([^|]+)/);
    if (match) return match[1];
  }
  if (tableNo) {
    return tableNo.replace(/^Room\s*/i, '');
  }
  return '';
}

function extractSpecialNoteFromInstructions(instructions?: string | null): string {
  if (!instructions) return '';
  const match = instructions.match(/NOTE:([^|]+)/);
  return match ? match[1] : '';
}

function extractServeTimeFromInstructions(instructions?: string | null): string {
  if (!instructions) return 'ASAP';
  const match = instructions.match(/SERVE_TIME:([^|]+)/);
  return match ? match[1] : 'ASAP';
}

function extractPackagingFromInstructions(instructions?: string | null): string {
  if (!instructions) return 'SERVE_IN_ROOM';
  const match = instructions.match(/PACKAGING:([^|]+)/);
  return match ? match[1] : 'SERVE_IN_ROOM';
}
