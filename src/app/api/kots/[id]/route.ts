import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { apiError, apiResponse } from '@/lib/api-utils'
import { createNotification } from '@/lib/notificationService'
import { getSession } from '@/lib/session'
import { canAccessProperty } from '@/lib/property-access'
import { refreshStoredTotals } from '@/lib/hotel/folio-service'

const KOT_STATUSES = ['NEW', 'ACCEPTED', 'IN_PROGRESS', 'PENDING', 'PLACED', 'PREPARING', 'READY', 'SERVED', 'CANCELLED', 'PRINTED_ONLY']

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session) return apiError(new Error('Unauthorized'), 401)
    const { id } = await params
    const kot = await prisma.kotTicket.findUnique({
      where: { id },
      include: {
        order: {
          select: {
            orderNo: true,
            orderType: true,
            tableNo: true,
            roomId: true,
            createdAt: true,
          }
        },
        table: {
          include: { floor: true }
        },
        items: {
          include: {
            product: {
              select: {
                name: true
              }
            }
          }
        },
        statusLogs: {
          orderBy: { changedAt: 'desc' }
        }
      }
    })

    if (!kot || !(await canAccessProperty(session, kot.propertyId, prisma))) {
      return apiError(new Error('KOT not found'), 404)
    }

    const rId = kot.roomId || kot.order?.roomId
    const room = rId
      ? await prisma.room.findUnique({
          where: { id: rId },
          select: { roomNumber: true, floor: true },
        })
      : null

    return apiResponse({ ...kot, room }, 'KOT fetched successfully')
  } catch (error) {
    return apiError(error)
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session) return apiError(new Error('Unauthorized'), 401)
    const { id } = await params
    const body = await request.json()
    const { status, remarks } = body
    if (!KOT_STATUSES.includes(status)) {
      return apiError(new Error('Invalid KOT status'), 400)
    }

    const oldKot = await prisma.kotTicket.findUnique({
      where: { id },
      include: {
        order: { select: { orderType: true, tableNo: true, roomId: true, parkingSlotId: true } },
        table: { select: { name: true } },
      }
    })

    if (!oldKot || !(await canAccessProperty(session, oldKot.propertyId, prisma))) {
      return apiError(new Error('KOT not found'), 404)
    }
    const changedBy = (session as any).name || (session as any).email || (session as any).username || (session as any).id || 'Staff'
    let voidedFolioId: string | null = null

    let hasBarItems = false;
    let hasKitchenItems = true;

    const updatedKot = await prisma.$transaction(async (tx: any) => {
      const kot = await tx.kotTicket.update({
        where: { id },
        data: { status }
      })

      await tx.kotStatusLog.create({
        data: {
          kotId: kot.id,
          oldStatus: oldKot.status,
          newStatus: status,
          remarks,
          changedBy: String(changedBy),
        }
      })

      // If KOT is cancelled, served, or ready, update all items too
      if (['CANCELLED', 'SERVED', 'READY'].includes(status)) {
        await tx.kotItem.updateMany({
          where: { 
            kotId: id,
            status: { not: 'CANCELLED' } // Don't revive cancelled items
          },
          data: { status: status }
        })
      }

      // ─── SYNC POS ORDER STATUS ─────────────────────────────────────────────
      const allKots = await tx.kotTicket.findMany({
        where: { orderId: oldKot.orderId }
      });

      const kotsForStatus = allKots.map((k: any) => k.id === id ? { ...k, status } : k);
      
      let finalStatus = 'PLACED';
      const activeKots = kotsForStatus.filter((k: any) => k.status !== 'CANCELLED');
      
      if (activeKots.length > 0) {
        if (activeKots.every((k: any) => k.status === 'SERVED')) {
          finalStatus = 'SERVED';
        } else if (activeKots.every((k: any) => k.status === 'READY' || k.status === 'SERVED')) {
          finalStatus = 'READY';
        } else if (activeKots.some((k: any) => ['PREPARING', 'READY', 'SERVED'].includes(k.status))) {
          finalStatus = 'KOT_RUNNING';
        }
      }

      // N13: when every KOT of an order is cancelled, the order is cancelled too,
      // and any charge it put on a guest's open folio is taken off again.
      const allCancelled = kotsForStatus.length > 0 && activeKots.length === 0
      const order = await tx.posOrder.findFirst({ where: { deletedAt: null, id: oldKot.orderId }, select: { id: true, folioId: true, status: true } })
      if (allCancelled && order && !['PAID', 'CLOSED', 'COMPLETED'].includes(order.status)) {
        if (order.folioId) {
          const folio = await tx.folio.findFirst({ where: { deletedAt: null, id: order.folioId }, select: { id: true, status: true } })
          if (folio?.status === 'OPEN') {
            await tx.folioTransaction.deleteMany({ where: { folioId: folio.id, sourceRefId: order.id, creditAmount: 0 } })
            voidedFolioId = folio.id
          }
        }
        await tx.posOrder.update({
          where: { id: oldKot.orderId },
          data: { status: 'CANCELLED', ...(voidedFolioId ? { folioId: null } : {}) }
        });
      } else {
        await tx.posOrder.update({
          where: { id: oldKot.orderId },
          data: { status: finalStatus }
        });
      }

      if (oldKot.restaurantTableId) {
        let tableStatus = 'OCCUPIED';
        if (finalStatus === 'READY') {
          tableStatus = 'READY';
        } else if (finalStatus === 'SERVED') {
          tableStatus = 'SERVED';
        } else if (finalStatus === 'KOT_RUNNING') {
          tableStatus = 'KOT_RUNNING';
        }

        const currentTable = await tx.table.findUnique({
          where: { id: oldKot.restaurantTableId },
          select: { status: true }
        });
        
        if (currentTable && !['VACANT', 'BILL_PRINTED', 'BILLING_PENDING', 'CLEANING'].includes(currentTable.status)) {
          await tx.table.update({
            where: { id: oldKot.restaurantTableId },
            data: { status: tableStatus }
          });
        }
      }

      if (oldKot.parkingSlotId) {
        let slotStatus = 'OCCUPIED';
        if (finalStatus === 'READY') {
          slotStatus = 'READY';
        } else if (finalStatus === 'SERVED') {
          slotStatus = 'SERVED';
        } else if (finalStatus === 'KOT_RUNNING') {
          slotStatus = 'KOT_RUNNING';
        }

        const currentSlot = await tx.parkingSlot.findUnique({
          where: { id: oldKot.parkingSlotId },
          select: { status: true }
        });
        
        if (currentSlot && !['VACANT', 'BILL_PRINTED'].includes(currentSlot.status)) {
          await tx.parkingSlot.update({
            where: { id: oldKot.parkingSlotId },
            data: { status: slotStatus }
          });
        }
      }

      const kotItems = await tx.kotItem.findMany({
        where: { kotId: id },
        include: { product: true }
      });
      hasBarItems = kotItems.some((i: any) => i.product?.menuType === 'BAR');
      hasKitchenItems = kotItems.some((i: any) => i.product?.menuType !== 'BAR' && i.product?.menuType !== 'CAFE');

      return kot
    }, {
      timeout: 10000 // 10s timeout for SQLite
    })

    if (voidedFolioId) {
      await refreshStoredTotals(prisma, voidedFolioId).catch((e: any) => console.error('[KOT cancel] folio refresh failed', e))
    }

    // ─── CREATE NOTIFICATION FOR KITCHEN STATUS (OUTSIDE TX) ──────────────
    try {
      if (['PREPARING', 'READY', 'SERVED'].includes(status)) {
        const { resolveOrderSource } = await import('@/lib/order-source');
        const sourceInfo = resolveOrderSource({
          orderType: (oldKot as any).order?.orderType,
          tableNo: oldKot.tableNo || (oldKot as any).order?.tableNo,
          roomId: (oldKot as any).roomId || (oldKot as any).order?.roomId,
          table: (oldKot as any).table,
          parkingSlotId: (oldKot as any).parkingSlotId || (oldKot as any).order?.parkingSlotId,
        });

        await createNotification({
          propertyId: oldKot.propertyId,
          title: `Kitchen: ${status.charAt(0) + status.slice(1).toLowerCase()} – ${sourceInfo.label}`,
          message: `${sourceInfo.label} KOT ${oldKot.kotNo} is now ${status.toLowerCase()}`,
          type: 'KITCHEN',
          priority: status === 'READY' ? 'HIGH' : 'MEDIUM',
          tableId: oldKot.restaurantTableId || null,
          metadata: {
            kotId: id,
            orderId: oldKot.orderId,
            orderType: (oldKot as any).order?.orderType || null,
            tableName: sourceInfo.category === 'DINE_IN' ? sourceInfo.identifier : null,
            locationLabel: sourceInfo.label,
            status,
            hasBarItems,
            hasKitchenItems,
            link: sourceInfo.category === 'ROOM_SERVICE' ? '/hotel/room-service' : '/operations/tables'
          }
        });
      }
    } catch (notifError) {
      console.error('[KOT Notification] error:', notifError);
    }

    return apiResponse(updatedKot, 'KOT status updated successfully')
  } catch (error) {
    return apiError(error)
  }
}
