/**
 * Repair for bookings that are CHECKED_IN but have no ACTIVE CheckIn record.
 *
 * How it happened: booking creation and status updates created the CheckIn row with
 * `.catch(() => null)`, so any failure there was silently swallowed. The booking showed
 * "In-House" and the room "Occupied", but the Night Audit (which reads CheckIn rows)
 * never saw the guest — so it skipped their nightly room rent and under-reported dues.
 *
 * This creates the missing ACTIVE CheckIn for each assigned room, unless that room is
 * already held by another guest's active check-in. Safe to run repeatedly.
 */
import { prisma as defaultPrisma } from '@/lib/prisma';

export interface CheckInRepairResult {
  repaired: { reservationId: string; bookingNo: string; roomId: string }[];
  skipped: { reservationId: string; bookingNo: string; reason: string }[];
}

/** CHECKED_IN bookings of this property that have no ACTIVE check-in at all. */
export async function findBookingsMissingCheckIn(propertyId: string, db: any = defaultPrisma) {
  return db.reservation.findMany({
    where: {
      propertyId,
      status: 'CHECKED_IN',
      deletedAt: null,
      checkIns: { none: { status: 'ACTIVE' } },
    },
    include: {
      guest: true,
      roomType: true,
      rooms: { include: { room: { include: { roomType: true } } } },
      folios: { where: { status: 'OPEN' }, include: { transactions: true } },
    },
  });
}

/** Room ids a booking is assigned to (multi-room first, then the single assigned room). */
export function assignedRoomIds(res: { rooms?: { roomId?: string | null }[] | null; assignedRoomId?: string | null }): string[] {
  const ids = (res.rooms || []).map((r) => r.roomId).filter(Boolean) as string[];
  if (res.assignedRoomId) ids.push(res.assignedRoomId);
  return Array.from(new Set(ids));
}

export async function repairMissingCheckIns(propertyId: string, db: any = defaultPrisma): Promise<CheckInRepairResult> {
  const result: CheckInRepairResult = { repaired: [], skipped: [] };
  const bookings = await findBookingsMissingCheckIn(propertyId, db);

  for (const res of bookings) {
    const roomIds = assignedRoomIds(res);
    if (roomIds.length === 0) {
      result.skipped.push({ reservationId: res.id, bookingNo: res.bookingNo, reason: 'no room assigned' });
      continue;
    }
    for (const roomId of roomIds) {
      const heldByOther = await db.checkIn.findFirst({
        where: { roomId, status: 'ACTIVE', reservationId: { not: res.id } },
        select: { id: true },
      });
      if (heldByOther) {
        result.skipped.push({ reservationId: res.id, bookingNo: res.bookingNo, reason: `room ${roomId} is occupied by another booking` });
        continue;
      }
      await db.checkIn.create({
        data: {
          reservationId: res.id,
          guestId: res.guestId,
          roomId,
          checkedInAt: res.arrivalDate,
          expectedCheckoutAt: res.departureDate,
          status: 'ACTIVE',
        },
      });
      result.repaired.push({ reservationId: res.id, bookingNo: res.bookingNo, roomId });
    }
  }
  return result;
}
