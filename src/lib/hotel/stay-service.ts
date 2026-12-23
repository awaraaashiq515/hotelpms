/**
 * Checking a guest in — one place for the check-in screen, "book and check in now"
 * and the status button on the bookings list.
 *
 * A booking has ONE bill, however many rooms it holds. The rent and the advance are put on
 * that bill once, when the first room is checked in. Further rooms join the same bill, and
 * the bill closes when the last room leaves (see hotel/checkout).
 */
import { lockInTx } from '@/lib/db-lock';
import { splitAdvanceByMode } from '@/lib/hotel/advance-mode';
import { isComplimentaryStay } from '@/lib/hotel/folio-ledger';
import { refreshStoredTotals } from '@/lib/hotel/folio-service';

export class StayError extends Error {
  constructor(message: string, public status = 409) { super(message); }
}

/** Bookings, check-ins and check-outs of one hotel wait for each other, so a room is never given twice. */
export const lockRoomInventory = (tx: any, propertyId: string) => lockInTx(tx, 'inventory', propertyId);

const CLOSED_BOOKINGS: Record<string, string> = {
  CANCELLED: 'cancelled',
  CHECKED_OUT: 'already checked out',
  NO_SHOW: 'marked as no-show',
};

export function newFolioNo(): string {
  return `FOL-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
}

/** Room number written on a night-audit rent line ("... - Room 101"), or null. */
export function nightAuditRoom(description?: string | null): string | null {
  return /night audit room charge.*- room (\S+)\s*$/i.exec(String(description || ''))?.[1] || null;
}

/** The booking's open bill, with rent and advance on it. Creates what is missing; never charges the rent twice. */
export async function ensureStayFolio(tx: any, reservationId: string, opts: { roomLabel?: string; advanceMode?: string } = {}) {
  const res = await tx.reservation.findUnique({ where: { id: reservationId } });
  let folio = await tx.folio.findFirst({
    where: { deletedAt: null, reservationId, status: 'OPEN' },
    include: { transactions: true },
    orderBy: { id: 'asc' },
  });
  if (!folio) {
    folio = await tx.folio.create({
      data: { reservationId, guestId: res.guestId, folioNo: newFolioNo(), openingBalance: 0, totalCharges: 0, totalPayments: 0, closingBalance: 0, status: 'OPEN' },
      include: { transactions: true },
    });
  }
  const rentPosted = (folio.transactions || []).some((t: any) => t.sourceModule === 'ROOM_RENT');
  const rent = Number(res.totalAmount) || 0;
  if (!rentPosted && !isComplimentaryStay(res) && rent > 0) {
    await tx.folioTransaction.create({
      data: {
        folioId: folio.id, txnType: 'DEBIT', sourceModule: 'ROOM_RENT',
        // "stay:" marks the planned nights as charged, so the night audit does not charge them again.
        // GST on this line is added automatically (src/lib/hotel/folio-ledger.ts).
        sourceRefId: `stay:${reservationId}`,
        description: `Room Rent (${opts.roomLabel || 'Room'}) — planned stay`,
        debitAmount: rent, creditAmount: 0, netAmount: rent,
      },
    });
    // One credit line per payment mode, so cash and online advances are reported apart (E2E-17)
    for (const part of splitAdvanceByMode(Number(res.advanceAmount) || 0, res.addOnNotes, opts.advanceMode)) {
      await tx.folioTransaction.create({
        data: {
          folioId: folio.id, txnType: 'CREDIT', sourceModule: 'HMS',
          description: part.mode === 'UNSPECIFIED' ? 'Advance Deposit Payment' : `Advance Deposit Payment (${part.mode})`,
          debitAmount: 0, creditAmount: part.amount, netAmount: -part.amount,
        },
      });
    }
  }
  // Store totals incl. GST so lists, folio screen and checkout show the same due (N6)
  await refreshStoredTotals(tx, folio.id);
  return tx.folio.findUnique({ where: { id: folio.id } });
}

/** Checks one or more rooms of a booking in. Call inside a transaction, after lockRoomInventory. */
export async function checkInRooms(tx: any, args: {
  reservationId: string;
  guestId: string;
  roomIds: string[];
  expectedCheckoutAt: Date;
  wifiPassword?: string | null;
  advanceMode?: string;
}) {
  const { reservationId, roomIds } = args;
  const res = await tx.reservation.findFirst({
    where: { id: reservationId, deletedAt: null },
    include: { rooms: { orderBy: { id: 'asc' } }, checkIns: true },
  });
  if (!res) throw new StayError('Reservation not found.', 404);
  if (CLOSED_BOOKINGS[res.status]) {
    throw new StayError(`Booking ${res.bookingNo} is ${CLOSED_BOOKINGS[res.status]} and cannot be checked in.`);
  }

  // Rooms of this booking that a guest already has or had
  const used = new Set<string>(res.checkIns.map((c: any) => c.roomId));
  const rows = [...res.rooms];
  const created: any[] = [];
  const labels: string[] = [];

  for (const roomId of roomIds) {
    const room = await tx.room.findUnique({ where: { id: roomId } });
    if (!room || room.propertyId !== res.propertyId) throw new StayError('Selected room not found.', 404);
    const occupant = await tx.checkIn.findFirst({ where: { roomId, status: 'ACTIVE' } });
    if (occupant?.reservationId === reservationId) throw new StayError(`Room ${room.roomNumber} of this booking is already checked in.`);
    if (occupant || room.status === 'OCCUPIED') {
      throw new StayError(`Room ${room.roomNumber} is already occupied. A second guest cannot be checked in.`);
    }

    if (rows.length) {
      // Its own row, else a row with no room yet, else (room swapped at the desk) a row not checked in yet
      const row = rows.find((r) => r.roomId === roomId)
        || rows.find((r) => !r.roomId)
        || rows.find((r) => !used.has(r.roomId));
      if (!row || used.has(roomId)) throw new StayError(`All rooms of booking ${res.bookingNo} are already checked in.`);
      if (row.roomId !== roomId) {
        await tx.reservationRoom.update({ where: { id: row.id }, data: { roomId } });
        row.roomId = roomId;
      }
    } else if (used.size) {
      throw new StayError(`Booking ${res.bookingNo} is already checked in.`);
    }
    used.add(roomId);
    labels.push(room.roomNumber);

    created.push(await tx.checkIn.create({
      data: {
        reservationId, guestId: args.guestId, roomId, checkedInAt: new Date(),
        expectedCheckoutAt: args.expectedCheckoutAt, status: 'ACTIVE',
      },
    }));
    await tx.room.update({ where: { id: roomId }, data: { status: 'OCCUPIED' } });
  }

  const firstRooms = res.checkIns.length === 0;
  await tx.reservation.update({
    where: { id: reservationId },
    data: {
      status: 'CHECKED_IN',
      wifiStatus: 'ACTIVE',
      ...(firstRooms ? { assignedRoomId: roomIds[0] } : {}),
      ...(args.wifiPassword && !(res.wifiPassword && !firstRooms) ? { wifiPassword: args.wifiPassword } : {}),
    },
  });
  // The rent line covers every room of the booking, so it names all of them
  const all = await tx.reservationRoom.findMany({ where: { reservationId }, include: { room: { select: { roomNumber: true } } } });
  const roomLabel = [...new Set([...labels, ...all.map((r: any) => r.room?.roomNumber).filter(Boolean)])].join(', ');
  const folio = await ensureStayFolio(tx, reservationId, { roomLabel, advanceMode: args.advanceMode });
  return { checkIns: created, folio };
}
