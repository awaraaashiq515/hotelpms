import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { canAccessProperty } from '@/lib/property-access';

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { reservationId, checkInId, folioId, reason } = body;

    if (!reservationId && !checkInId && !folioId) {
      return apiError(new Error('reservationId, checkInId, or folioId is required'), 400);
    }

    // Resolve target reservationId
    let targetReservationId = reservationId as string | undefined;
    if (!targetReservationId && checkInId) {
      const ci = await prisma.checkIn.findUnique({
        where: { id: checkInId },
        select: { reservationId: true },
      });
      targetReservationId = ci?.reservationId;
    }
    if (!targetReservationId && folioId) {
      const f = await prisma.folio.findFirst({
        where: { id: folioId, deletedAt: null },
        select: { reservationId: true },
      });
      targetReservationId = f?.reservationId;
    }

    if (!targetReservationId) {
      return apiError(new Error('Reservation not found'), 404);
    }

    const reservation = await prisma.reservation.findFirst({
      where: { id: targetReservationId, deletedAt: null },
      include: {
        rooms: true,
        checkIns: { orderBy: { checkedInAt: 'desc' } },
        folios: { where: { deletedAt: null }, orderBy: { id: 'desc' } },
      },
    });

    if (!reservation) {
      return apiError(new Error('Reservation not found'), 404);
    }
    if (!(await canAccessProperty(session, reservation.propertyId, prisma))) {
      return apiError(new Error('Forbidden'), 403);
    }
    if (reservation.status !== 'CHECKED_OUT') {
      return apiError(
        new Error(`Only CHECKED_OUT reservations can be re-checked in (current status: ${reservation.status}).`),
        400
      );
    }

    const latestCheckIn =
      (checkInId ? reservation.checkIns.find((c) => c.id === checkInId) : null) ||
      reservation.checkIns[0];
    const targetFolio =
      (folioId ? reservation.folios.find((f) => f.id === folioId) : null) ||
      reservation.folios[0];

    const roomIdsToOccupy = Array.from(
      new Set(
        // Only the stay that is reopened gets its room back, not every room of a group booking
        (latestCheckIn
          ? [latestCheckIn.roomId]
          : [reservation.assignedRoomId, ...reservation.rooms.map((r) => r.roomId)]
        ).filter(Boolean) as string[]
      )
    );

    // Ensure none of the rooms are currently occupied by a different active guest
    if (roomIdsToOccupy.length > 0) {
      const conflictingCheckIn = await prisma.checkIn.findFirst({
        where: {
          roomId: { in: roomIdsToOccupy },
          status: 'ACTIVE',
          reservationId: { not: reservation.id },
        },
        include: {
          room: { select: { roomNumber: true } },
        },
      });
      if (conflictingCheckIn) {
        return apiError(
          new Error(
            `Room ${conflictingCheckIn.room?.roomNumber || ''} is currently occupied by another active guest. Please move or check out that guest first.`
          ),
          409
        );
      }
    }

    const staffName = (session as any).name || (session as any).email || 'Staff';

    await prisma.$transaction(async (tx) => {
      // 1. Re-open CheckIn and remove accidental CheckOut record
      if (latestCheckIn) {
        await tx.checkOut.deleteMany({ where: { checkInId: latestCheckIn.id } });
        await tx.checkIn.update({
          where: { id: latestCheckIn.id },
          data: { status: 'ACTIVE' },
        });
      }

      // 2. Re-open Folio & void any checkout-generated invoice so a fresh one is issued on real checkout
      if (targetFolio) {
        await tx.folio.update({
          where: { id: targetFolio.id },
          data: { status: 'OPEN' },
        });
        await tx.invoice.updateMany({
          where: { folioId: targetFolio.id, invoiceStatus: 'SETTLED' },
          data: { invoiceStatus: 'VOID' },
        });
        await tx.folioTransaction.create({
          data: {
            folioId: targetFolio.id,
            txnType: 'NOTE',
            sourceModule: 'HMS',
            description: `Re-checked in (accidental checkout undone) by ${staffName}${reason ? `: ${String(reason).slice(0, 150)}` : ''}`,
            debitAmount: 0,
            creditAmount: 0,
            netAmount: 0,
          },
        });
      }

      // 3. Restore Reservation status to CHECKED_IN
      await tx.reservation.update({
        where: { id: reservation.id },
        data: {
          status: 'CHECKED_IN',
          wifiStatus: 'ACTIVE',
        },
      });

      // 4. Mark assigned room(s) back to OCCUPIED
      if (roomIdsToOccupy.length > 0) {
        await tx.room.updateMany({
          where: { id: { in: roomIdsToOccupy } },
          data: { status: 'OCCUPIED' },
        });
      }

      // 5. Sync linked AgentBooking if present
      await tx.agentBooking.updateMany({
        where: { reservationId: reservation.id, status: { in: ['COMPLETED', 'CHECKED_OUT'] } },
        data: { status: 'CHECKED_IN' },
      });
    });

    return apiResponse(
      {
        reservationId: reservation.id,
        checkInId: latestCheckIn?.id || null,
        folioId: targetFolio?.id || null,
      },
      'Guest re-checked in successfully! Folio is now open again.'
    );
  } catch (error) {
    return apiError(error);
  }
}
