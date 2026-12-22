/**
 * Night audit runner — used by the Night Audit screen AND the nightly scheduler (N7).
 * Every run is stored in NightAuditRun / NightAuditStep for its business date, so a
 * step shows "Verified" only after it really ran (before, steps were marked Verified
 * from guesses, and the audit never ran by itself).
 */
import { nightAuditRoom } from '@/lib/hotel/stay-service';
import { prisma } from '@/lib/prisma';
import { isPlannedStayRentLine } from './stay-posting';
import { getCanonicalHotelStatus, getHotelBusinessDate } from '@/lib/hotel/room-status-service';
import { computeRoomGst } from '@/lib/hotel/gst-service';
import { isComplimentaryStay, perNightRate } from '@/lib/hotel/folio-ledger';
import { refreshStoredTotals } from '@/lib/hotel/folio-service';
import { repairMissingCheckIns } from '@/lib/hotel/checkin-repair';

export const NIGHT_AUDIT_ROLES = ['SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'ADMIN', 'OWNER', 'HOTEL_MANAGER', 'MANAGER', 'NIGHT_AUDITOR', 'GM'];

const STEP_FOR_ACTION: Record<string, string[]> = {
  RUN_ALL: ['RATE_POSTING', 'NO_SHOW', 'ROOM_STATUS'],
  POST_ROOM_RATES: ['RATE_POSTING'],
  PROCESS_NO_SHOWS: ['NO_SHOW'],
  SYNC_ROOM_STATUSES: ['ROOM_STATUS'],
};

async function runSteps(propertyId: string, action: string | undefined, stepKey: string | undefined) {
  const propertyWhere = { propertyId };
  const { todayStart } = getHotelBusinessDate();
    const logs: string[] = [];

  // ACTION: POST_ROOM_RATES / RUN_ALL / RATE_POSTING
  if (action === 'POST_ROOM_RATES' || action === 'RUN_ALL' || stepKey === 'RATE_POSTING') {
    // In-house bookings without a check-in record were invisible to the audit (no nightly rent).
    const repair = await repairMissingCheckIns(propertyId);
    for (const r of repair.repaired) logs.push(`Restored missing check-in record for booking ${r.bookingNo} so its room rent is posted`);
    for (const r of repair.skipped) logs.push(`Could not restore check-in for booking ${r.bookingNo}: ${r.reason}`);

    const activeCheckIns = await prisma.checkIn.findMany({
      where: {
        status: 'ACTIVE',
        reservation: propertyWhere,
      },
      include: {
        guest: true,
        room: { include: { roomType: true } },
        reservation: {
          include: {
            roomType: true,
            rooms: true,
            folios: { where: { status: 'OPEN' }, include: { transactions: true } },
          },
        },
      },
    });

    let postedCount = 0;
    for (const ci of activeCheckIns) {
      const folio = ci.reservation?.folios?.[0];
      if (!folio) continue;

      // Skip complimentary stays
      if (isComplimentaryStay(ci.reservation as any)) {
        logs.push(`Skipped room charge for Complimentary Stay - Room ${ci.room?.roomNumber || 'N/A'}`);
        continue;
      }

      // Agreed per-night rate of this booking (not the room's list price, never a made-up 3500)
      // G-21: in a multi-room booking each room posts its OWN booked rate (was always rooms[0]'s)
      const ownRate = Number((ci.reservation as any)?.rooms?.find((r: any) => r.roomId === ci.roomId)?.ratePerNight) || 0;
      const roomRate = ownRate || perNightRate(ci.reservation as any) || ci.room?.customRate || ci.room?.roomType?.baseRate || 0;
      if (!roomRate) {
        logs.push(`Skipped Room ${ci.room?.roomNumber || 'N/A'}: no room rate on the booking`);
        continue;
      }
      // Nights up to the planned departure were already charged at check-in ("stay" posting).
      // Only nights after that (overstay) are charged here. Before: every night was charged twice.
      const stayPosting = folio.transactions?.some((t: any) => isPlannedStayRentLine(t));
      const plannedDeparture = ci.reservation?.departureDate ? new Date(ci.reservation.departureDate) : null;
      const coveredUntil = stayPosting && plannedDeparture
        ? new Date(plannedDeparture.getFullYear(), plannedDeparture.getMonth(), plannedDeparture.getDate())
        : null;
      const taxComp = computeRoomGst(roomRate, 1, false);
      const tax = taxComp.totalTax;
      const totalDebit = roomRate + tax;

      // Reconcile all calendar nights between check-in and today (catch missed/overstay nights)
      const checkInDate = new Date(ci.checkedInAt || ci.reservation?.arrivalDate || todayStart);
      const curDate = new Date(checkInDate.getFullYear(), checkInDate.getMonth(), checkInDate.getDate());
      let postedForStay = 0;

      while (curDate <= todayStart) {
        const curDayStart = new Date(curDate.getFullYear(), curDate.getMonth(), curDate.getDate(), 0, 0, 0);
        const curDayEnd = new Date(curDate.getFullYear(), curDate.getMonth(), curDate.getDate(), 23, 59, 59);
        const curDayStr = curDayStart.toISOString().split('T')[0];

        const hasPostedForDay = folio.transactions?.some((t) => {
          const tDate = new Date(t.txnDate);
          // Rooms of a group booking share one bill: another room's night is not this room's night
          const lineRoom = nightAuditRoom(t.description);
          if (lineRoom && ci.room?.roomNumber && lineRoom !== ci.room.roomNumber) return false;
          return (
            tDate >= curDayStart &&
            tDate <= curDayEnd &&
            (t.sourceModule === 'ROOM_RENT' ||
              t.description?.toLowerCase().includes('room charge') ||
              t.description?.toLowerCase().includes('night audit'))
          );
        });

        const coveredByStay = coveredUntil ? curDayStart < coveredUntil : false;
        if (!hasPostedForDay && !coveredByStay) {
          await prisma.folioTransaction.create({
            data: {
              folioId: folio.id,
              txnType: 'DEBIT',
              sourceModule: 'ROOM_RENT',
              description: `Night Audit Room Charge (${curDayStr}, ${taxComp.taxRate}% GST) - Room ${ci.room?.roomNumber || 'N/A'}`,
              debitAmount: roomRate,
              creditAmount: 0,
              taxAmount: tax,
              netAmount: totalDebit,
              txnDate: curDayStart,
            },
          });

          folio.totalCharges += totalDebit;
          folio.closingBalance += totalDebit;
          postedCount++;
          postedForStay++;
          logs.push(`Posted Room Rent ₹${roomRate} (+₹${tax} GST @ ${taxComp.taxRate}%) for ${curDayStr} to Room ${ci.room?.roomNumber || 'N/A'}`);
        }

        curDate.setDate(curDate.getDate() + 1);
      }

      if (postedForStay > 0) {
        await refreshStoredTotals(prisma, folio.id).catch(() => null);
      }

      // Auto-mark occupied room as DIRTY for daily stay-over cleaning
      if (ci.roomId) {
        await prisma.room.update({
          where: { id: ci.roomId },
          data: { housekeepingStatus: 'DIRTY' },
        }).catch(() => null);
      }
    }

    if (postedCount === 0) {
      logs.push("All in-house folios already had daily room rates posted up to today.");
    }
  }

  // ACTION: PROCESS_NO_SHOWS
  if (action === 'PROCESS_NO_SHOWS' || action === 'RUN_ALL' || stepKey === 'NO_SHOW') {
    const noShows = await prisma.reservation.findMany({
      where: {
        ...propertyWhere,
        status: 'CONFIRMED',
        arrivalDate: { lt: todayStart },
        checkIns: { none: { status: 'ACTIVE' } },
        deletedAt: null,
      },
    });

    if (noShows.length > 0) {
      await prisma.reservation.updateMany({
        where: { id: { in: noShows.map((n) => n.id) } },
        data: { status: 'NO_SHOW' },
      });
      logs.push(`Processed ${noShows.length} no-show reservations.`);
    } else {
      logs.push('No pending no-show reservations to process.');
    }
  }

  // ACTION: SYNC_ROOM_STATUSES
  if (action === 'SYNC_ROOM_STATUSES' || action === 'RUN_ALL' || stepKey === 'ROOM_STATUS') {
    if (propertyId) {
      await getCanonicalHotelStatus(propertyId);
      logs.push('Verified room inventory and reconciled single source of truth.');
    }
  }

  return logs;
}

/** Runs the audit (or one step) for a property and records it for the business date. */
export async function executeNightAudit(propertyId: string, opts: { action?: string; stepKey?: string; performedBy?: string }) {
  const { dateString } = getHotelBusinessDate();
  const action = opts.action || (opts.stepKey ? undefined : 'RUN_ALL');
  const stepKeys = action ? (STEP_FOR_ACTION[action] || []) : [opts.stepKey as string];

  const run = await prisma.nightAuditRun.upsert({
    where: { propertyId_businessDate: { propertyId, businessDate: dateString } },
    create: { propertyId, businessDate: dateString, status: 'IN_PROGRESS', performedBy: opts.performedBy || 'SYSTEM' },
    update: { performedBy: opts.performedBy || undefined },
  });

  try {
    const logs = await runSteps(propertyId, action, opts.stepKey);
    for (const key of stepKeys) {
      await prisma.nightAuditStep.create({
        data: { runId: run.id, stepIndex: stepKeys.indexOf(key) + 1, stepName: key, status: 'SUCCESS', message: logs.filter(Boolean).slice(-3).join(' | ').slice(0, 500) },
      });
    }
    const done = await prisma.nightAuditStep.findMany({ where: { runId: run.id, status: 'SUCCESS' }, select: { stepName: true } });
    const doneSet = new Set(done.map((d: any) => d.stepName));
    const complete = STEP_FOR_ACTION.RUN_ALL.every((k) => doneSet.has(k));
    await prisma.nightAuditRun.update({
      where: { id: run.id },
      data: complete ? { status: 'COMPLETED', completedAt: new Date() } : { status: 'IN_PROGRESS' },
    });
    return { logs, businessDate: dateString, completed: complete };
  } catch (e: any) {
    for (const key of stepKeys) {
      await prisma.nightAuditStep.create({ data: { runId: run.id, stepIndex: 0, stepName: key, status: 'FAILED', message: String(e?.message || e).slice(0, 500) } }).catch(() => {});
    }
    await prisma.nightAuditRun.update({ where: { id: run.id }, data: { status: 'FAILED' } }).catch(() => {});
    throw e;
  }
}

/** Nightly: run the full audit for every hotel that has not completed today's business date. */
export async function runScheduledNightAudits(log = console) {
  const { dateString } = getHotelBusinessDate();
  const hotels = await prisma.property.findMany({ where: { OR: [{ type: 'HOTEL' }, { hmsEnabled: true }] }, select: { id: true, code: true } }) as any[];
  let ok = 0, failed = 0, skipped = 0;
  for (const h of hotels) {
    const existing = await prisma.nightAuditRun.findUnique({ where: { propertyId_businessDate: { propertyId: h.id, businessDate: dateString } } }).catch(() => null);
    if (existing?.status === 'COMPLETED') { skipped++; continue; }
    try { await executeNightAudit(h.id, { action: 'RUN_ALL', performedBy: 'AUTO (nightly)' }); ok++; }
    catch (e: any) { failed++; log.error?.(`[night-audit] ${h.code} failed: ${e?.message || e}`); }
  }
  log.log?.(`[night-audit] ${dateString}: ${ok} done, ${failed} failed, ${skipped} already done`);
  return { ok, failed, skipped };
}

/** Last audit info for the screen: days since the last completed audit. */
export async function lastAuditInfo(propertyId: string) {
  const { dateString } = getHotelBusinessDate();
  const today = await prisma.nightAuditRun.findUnique({
    where: { propertyId_businessDate: { propertyId, businessDate: dateString } },
    include: { steps: { orderBy: { createdAt: 'desc' } } },
  }).catch(() => null) as any;
  const lastDone = await prisma.nightAuditRun.findFirst({ where: { propertyId, status: 'COMPLETED' }, orderBy: { businessDate: 'desc' } }).catch(() => null) as any;
  const daysSince = lastDone ? Math.round((new Date(dateString).getTime() - new Date(lastDone.businessDate).getTime()) / 86_400_000) : null;
  const stepStatus: Record<string, string> = {};
  for (const st of today?.steps || []) if (!stepStatus[st.stepName]) stepStatus[st.stepName] = st.status;
  return { today, todayStatus: today?.status || 'NOT_RUN', stepStatus, lastCompletedDate: lastDone?.businessDate || null, daysSinceLastAudit: daysSince };
}
