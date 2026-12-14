/**
 * Bookings marked CHECKED_IN without an ACTIVE CheckIn record (audit Dec 2026).
 *
 * Defect: check-in record creation failures were swallowed with `.catch(() => null)`.
 * The booking showed "In-House" but the Night Audit (which reads CheckIn rows) never saw
 * the guest, so it skipped their nightly room rent and under-reported dues. Found live on
 * the DEMO09898 property: 2 rooms occupied, Night Audit listed 1 in-house guest.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { findBookingsMissingCheckIn, repairMissingCheckIns, assignedRoomIds } from '@/lib/hotel/checkin-repair';

const TAG = `cir-${Date.now()}`;
let propertyId = '';
let roomId = '';
let reservationId = '';
let guestId = '';
let roomTypeId = '';

beforeAll(async () => {
  const property = await prisma.property.findFirst({ select: { id: true, organizationId: true } });
  if (!property) throw new Error('No property seeded — run npm run db:seed');
  propertyId = property.id;

  const rt = await prisma.roomType.create({
    data: { propertyId, name: `Repair Test ${TAG}`, code: `RT${Date.now() % 100000}`, baseRate: 2000, maxOccupancy: 2 } as any,
  });
  roomTypeId = rt.id;
  const room = await prisma.room.create({
    data: { propertyId, roomTypeId, roomNumber: `R-${TAG}`, status: 'OCCUPIED', housekeepingStatus: 'CLEAN' } as any,
  });
  roomId = room.id;
  const guest = await prisma.guest.create({ data: { organizationId: property.organizationId, firstName: 'Repair', lastName: TAG } as any });
  guestId = guest.id;

  const arrival = new Date(Date.now() - 2 * 86400000);
  const departure = new Date(Date.now() - 1 * 86400000);
  const res = await prisma.reservation.create({
    data: {
      propertyId, guestId, bookingNo: `BK-${TAG}`, arrivalDate: arrival, departureDate: departure,
      adults: 1, children: 0, roomTypeId, status: 'CHECKED_IN', totalAmount: 2000,
      rooms: { create: [{ roomId, ratePerNight: 2000, adults: 1, children: 0 }] },
    } as any,
  });
  reservationId = res.id;
});

afterAll(async () => {
  await prisma.checkIn.deleteMany({ where: { reservationId } }).catch(() => null);
  await prisma.reservationRoom.deleteMany({ where: { reservationId } }).catch(() => null);
  await prisma.reservation.deleteMany({ where: { id: reservationId } }).catch(() => null);
  await prisma.guest.deleteMany({ where: { id: guestId } }).catch(() => null);
  await prisma.room.deleteMany({ where: { id: roomId } }).catch(() => null);
  await prisma.roomType.deleteMany({ where: { id: roomTypeId } }).catch(() => null);
});

describe('[AUD-CI-01] CHECKED_IN bookings without a check-in record', () => {
  it('are detected', async () => {
    const missing = await findBookingsMissingCheckIn(propertyId);
    expect(missing.map((r: any) => r.id)).toContain(reservationId);
  });

  it('get their ACTIVE check-in restored for the assigned room', async () => {
    const result = await repairMissingCheckIns(propertyId);
    expect(result.repaired.some((r) => r.reservationId === reservationId && r.roomId === roomId)).toBe(true);
    const active = await prisma.checkIn.findMany({ where: { reservationId, status: 'ACTIVE' } });
    expect(active).toHaveLength(1);
    expect(active[0].roomId).toBe(roomId);
  });

  it('is safe to run again (no duplicate check-ins)', async () => {
    await repairMissingCheckIns(propertyId);
    const active = await prisma.checkIn.findMany({ where: { reservationId, status: 'ACTIVE' } });
    expect(active).toHaveLength(1);
    const missing = await findBookingsMissingCheckIn(propertyId);
    expect(missing.map((r: any) => r.id)).not.toContain(reservationId);
  });
});

describe('assignedRoomIds', () => {
  it('merges multi-room and single assignment without duplicates', () => {
    expect(assignedRoomIds({ rooms: [{ roomId: 'a' }, { roomId: null }], assignedRoomId: 'a' })).toEqual(['a']);
    expect(assignedRoomIds({ rooms: [], assignedRoomId: null })).toEqual([]);
    expect(assignedRoomIds({ rooms: [{ roomId: 'a' }, { roomId: 'b' }] })).toEqual(['a', 'b']);
  });
});
