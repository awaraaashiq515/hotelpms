import { NextRequest } from 'next/server';
import { assertOwnsRecord } from '@/lib/record-access';
import { prisma } from '@/lib/prisma';
import { apiError, apiResponse } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { createNotification } from '@/lib/notificationService';

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !session.id) {
      return apiError(new Error('Unauthorized'), 401);
    }

    const body = await request.json();
    const { action } = body;
    for (const t of [body.tableId, body.fromTableId, body.toTableId]) await assertOwnsRecord(session, 'table', t, 'Table not found');
    await assertOwnsRecord(session, 'posOrder', body.orderId, 'Order not found');
    await assertOwnsRecord(session, 'user', body.userId, 'Waiter not found');

    if (action === 'ASSIGN_TABLE_WAITER') {
      const { tableId, userId, orderId } = body;
      if (!tableId || !userId) {
        return apiError(new Error('tableId and userId are required'), 400);
      }

      const table = await prisma.table.findUnique({ where: { id: tableId } });
      if (!table) return apiError(new Error('Table not found'), 404);

      await prisma.$transaction(async (tx) => {
        await tx.tableAssignment.deleteMany({ where: { tableId } });
        await tx.tableAssignment.create({ data: { tableId, userId, propertyId: table.propertyId } });
        if (orderId) {
          await tx.posOrder.update({
            where: { id: orderId },
            data: { servedById: userId },
          });
        }
      });

      return apiResponse({ tableId, userId }, 'Waiter assigned to table');
    }

    if (action === 'SHIFT_TABLE') {
      const { orderId, fromTableId, toTableId } = body;
      if (!orderId || !toTableId) {
        return apiError(new Error('orderId and toTableId are required'), 400);
      }

      const [order, targetTable] = await Promise.all([
        prisma.posOrder.findUnique({ where: { id: orderId } }),
        prisma.table.findUnique({ where: { id: toTableId } }),
      ]);
      if (!order || !targetTable) {
        return apiError(new Error('Order or target table not found'), 404);
      }

      await prisma.$transaction(async (tx) => {
        await tx.posOrder.update({
          where: { id: orderId },
          data: {
            restaurantTableId: targetTable.id,
            tableNo: targetTable.name,
          },
        });
        await tx.kotTicket.updateMany({
          where: { orderId },
          data: {
            restaurantTableId: targetTable.id,
            tableNo: targetTable.name,
          },
        });
        if (fromTableId) {
          await tx.table.update({
            where: { id: fromTableId },
            data: { status: 'AVAILABLE' },
          });
        }
        await tx.table.update({
          where: { id: targetTable.id },
          data: { status: 'OCCUPIED' },
        });
      });

      return apiResponse({ orderId, toTableId }, `Shifted order to Table ${targetTable.name}`);
    }

    if (action === 'UPDATE_GUEST_COUNT') {
      const { orderId, guestCount } = body;
      if (!orderId || !guestCount || Number(guestCount) < 1) {
        return apiError(new Error('Valid orderId and guestCount are required'), 400);
      }
      await prisma.posOrder.update({
        where: { id: orderId },
        data: { guestCount: Number(guestCount) },
      });
      return apiResponse({ orderId, guestCount: Number(guestCount) }, 'Guest count updated');
    }

    if (action === 'REQUEST_BILL') {
      const { orderId } = body;
      if (!orderId) return apiError(new Error('orderId is required'), 400);
      const order = await prisma.posOrder.update({
        where: { id: orderId },
        data: { paymentRequested: true },
      });
      await createNotification({
        propertyId: order.propertyId,
        type: 'BILL_REQUEST',
        title: `Bill Requested — ${order.tableNo || order.orderNo}`,
        message: `Captain requested bill settlement for ${order.tableNo || order.orderNo}.`,
        tableId: order.restaurantTableId,
      }).catch(() => {});
      return apiResponse({ orderId }, 'Bill requested at counter');
    }

    if (action === 'ASSIGN_ROOM_RUNNER') {
      const { orderId, runnerUserId, runnerStaffId } = body;
      if (!orderId || (!runnerUserId && !runnerStaffId)) {
        return apiError(new Error('orderId and runner id are required'), 400);
      }
      await prisma.posOrder.update({
        where: { id: orderId },
        data: {
          servedById: runnerUserId || undefined,
          staffMemberId: runnerStaffId || undefined,
        },
      });
      return apiResponse({ orderId }, 'Runner assigned to room order');
    }

    if (action === 'UPDATE_ROOM_ORDER_STATUS') {
      const { orderId, status } = body;
      const allowed = ['PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'TRAY_CLEARED'];
      if (!orderId || !allowed.includes(status)) {
        return apiError(new Error('Valid orderId and status are required'), 400);
      }
      const updated = await prisma.posOrder.update({
        where: { id: orderId },
        data: { status },
      });
      return apiResponse(updated, `Order marked ${status.replace(/_/g, ' ')}`);
    }

    return apiError(new Error('Unknown action'), 400);
  } catch (error) {
    console.error('[Captain Portal Actions Error]:', error);
    return apiError(error);
  }
}
