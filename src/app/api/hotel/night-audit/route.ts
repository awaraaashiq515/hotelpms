import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { getCanonicalHotelStatus, getHotelBusinessDate } from '@/lib/hotel/room-status-service';
import { resolveAuthorizedPropertyId, PropertyAccessError } from '@/lib/property-access';
import { executeNightAudit, lastAuditInfo, NIGHT_AUDIT_ROLES } from '@/lib/hotel/night-audit-runner';
import { findBookingsMissingCheckIn } from '@/lib/hotel/checkin-repair';

// Security: the hotel comes from the login, never from the address (was: any propertyId, or the
// first hotel in the whole database when none was given).
async function getPropertyContext(request: NextRequest) {
  const session: any = await getSession();
  if (!session) throw new PropertyAccessError('Unauthorized', 401);
  const { searchParams } = new URL(request.url);
  const propertyId = await resolveAuthorizedPropertyId(session, {
    propertyId: searchParams.get('propertyId') || undefined,
    propertyCode: searchParams.get('propertyCode') || undefined,
  }, prisma);
  if (!propertyId) throw new PropertyAccessError('No hotel found for this login', 404);
  return { session, propertyWhere: { propertyId }, propertyId };
}

export async function GET(request: NextRequest) {
  try {
    const { propertyWhere, propertyId } = await getPropertyContext(request);
    const { todayStart, dateString } = getHotelBusinessDate();

    // 1. Fetch canonical single source of truth
    const canonical = await getCanonicalHotelStatus(propertyId);

    const totalRoomsCount = canonical.summary.totalRooms;
    const occupiedRoomsCount = canonical.summary.occupiedCount;
    const vacantRoomsCount = canonical.summary.vacantCount;
    const maintenanceRoomsCount = canonical.summary.maintenanceCount;
    const occupancyPct = canonical.summary.occupancyPct;

    // 2. Fetch Active CheckIns & In-House Guests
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
            folios: {
              where: { status: 'OPEN' },
              include: {
                transactions: true,
              },
            },
          },
        },
      },
    });

    let ratesPostedTodayCount = 0;
    let ratesPendingPostCount = 0;
    let pendingDuesTotal = 0;

    const checkInsWithStatus = activeCheckIns.map((ci) => {
      const folio = ci.reservation?.folios?.[0];
      const roomRate = ci.room?.customRate || ci.room?.roomType?.baseRate || ci.reservation?.roomType?.baseRate || 0;

      const hasPostedToday = folio?.transactions?.some((t) => {
        const tDate = new Date(t.txnDate);
        return (
          tDate >= todayStart &&
          (t.sourceModule === 'ROOM_RENT' ||
            t.description?.toLowerCase().includes('room charge') ||
            t.description?.toLowerCase().includes('night audit'))
        );
      });

      if (hasPostedToday) ratesPostedTodayCount++;
      else ratesPendingPostCount++;

      if (folio) {
        pendingDuesTotal += Math.max(0, folio.closingBalance);
      }

      return {
        checkInId: ci.id,
        guestName: `${ci.guest?.firstName || ''} ${ci.guest?.lastName || ''}`.trim() || 'Guest',
        roomNumber: ci.room?.roomNumber || 'N/A',
        roomType: ci.room?.roomType?.name || ci.reservation?.roomType?.name || 'Standard',
        roomRate,
        folioId: folio?.id || null,
        folioNo: folio?.folioNo || 'N/A',
        currentBalance: folio?.closingBalance || 0,
        ratePostedToday: Boolean(hasPostedToday),
      };
    });

    // 3b. In-house bookings with no check-in record (were invisible here and got no nightly rent).
    //     Shown read-only; running the audit restores their check-in record (checkin-repair.ts).
    const missingCheckIn = await findBookingsMissingCheckIn(propertyId as string);
    for (const res of missingCheckIn) {
      const folio = res.folios?.[0];
      const rr = res.rooms?.find((x: any) => x.room) as any;
      if (folio) pendingDuesTotal += Math.max(0, folio.closingBalance);
      ratesPendingPostCount++;
      checkInsWithStatus.push({
        checkInId: `missing-${res.id}`,
        guestName: `${res.guest?.firstName || ''} ${res.guest?.lastName || ''}`.trim() || 'Guest',
        roomNumber: rr?.room?.roomNumber || 'N/A',
        roomType: rr?.room?.roomType?.name || res.roomType?.name || 'Standard',
        roomRate: rr?.ratePerNight || res.roomType?.baseRate || 0,
        folioId: folio?.id || null,
        folioNo: folio?.folioNo || 'N/A',
        currentBalance: folio?.closingBalance || 0,
        ratePostedToday: false,
        missingCheckInRecord: true,
      } as any);
    }

    // 4. Pending No-Shows & Overdue Overstays
    const pendingNoShows = await prisma.reservation.findMany({
      where: {
        ...propertyWhere,
        status: 'CONFIRMED',
        arrivalDate: { lt: todayStart },
        checkIns: { none: { status: 'ACTIVE' } },
        deletedAt: null,
      },
      include: { guest: true, roomType: true },
    });

    const overdueGuests = canonical.overdueDepartures;

    // 5. Total Transactions Today
    const todayTransactions = await prisma.folioTransaction.findMany({
      where: {
        txnDate: { gte: todayStart },
        folio: { reservation: propertyWhere },
      },
    });

    const totalDebitsToday = todayTransactions.reduce((acc, t) => acc + (t.debitAmount || 0), 0);
    const totalCreditsToday = todayTransactions.reduce((acc, t) => acc + (t.creditAmount || 0), 0);
    const totalTaxToday = todayTransactions.reduce((acc, t) => acc + (t.taxAmount || 0), 0);

    // 6. Audit Steps List — "done" only when that step really ran today (N7)
    const audit = await lastAuditInfo(propertyId);
    const ran = (k: string) => audit.stepStatus[k] === 'SUCCESS';
    const auditSteps = [
      {
        id: 1,
        key: 'ROOM_STATUS',
        label: 'Verify Room Status & Occupancy',
        desc: `Auditing ${totalRoomsCount} rooms: ${occupiedRoomsCount} occupied, ${vacantRoomsCount} vacant, ${maintenanceRoomsCount} in maintenance.`,
        done: ran('ROOM_STATUS'),
        count: occupiedRoomsCount,
        metric: `${occupancyPct}% Occupancy`,
      },
      {
        id: 2,
        key: 'RECONCILE_PAYMENTS',
        label: 'Reconcile Folio Balances & Payments',
        desc: `Verified ${todayTransactions.length} transactions today (₹${totalCreditsToday.toLocaleString('en-IN')} payments collected).`,
        done: ran('RATE_POSTING') && pendingDuesTotal === 0,
        count: activeCheckIns.length,
        metric: `₹${pendingDuesTotal.toLocaleString('en-IN')} Dues`,
      },
      {
        id: 3,
        key: 'NO_SHOW',
        label: 'No-Show & Overdue Processing',
        desc:
          pendingNoShows.length > 0 || overdueGuests.length > 0
            ? `Found ${pendingNoShows.length} no-shows and ${overdueGuests.length} overdue overstays past expected checkout.`
            : 'No pending no-show or overdue reservations detected.',
        done: ran('NO_SHOW') && pendingNoShows.length === 0,
        count: pendingNoShows.length + overdueGuests.length,
        metric: `${pendingNoShows.length + overdueGuests.length} Overdue / No-Shows`,
      },
      {
        id: 4,
        key: 'RATE_POSTING',
        label: 'Automatic Daily Room Rate Posting',
        desc:
          ratesPendingPostCount > 0
            ? `${ratesPendingPostCount} occupied rooms need room rent posted to folios.`
            : `All ${ratesPostedTodayCount} occupied rooms have daily rates posted.`,
        done: ran('RATE_POSTING') && ratesPendingPostCount === 0,
        count: ratesPendingPostCount,
        metric: `${ratesPendingPostCount} Pending`,
      },
      {
        id: 5,
        key: 'TAX_COMPUTATION',
        label: 'Tax & GST Computation (2025/2026 Slabs)',
        desc: `Total GST calculated for today: ₹${totalTaxToday.toLocaleString('en-IN')}`,
        done: ran('RATE_POSTING'),
        count: 1,
        metric: `₹${totalTaxToday.toLocaleString('en-IN')} Tax`,
      },
      {
        id: 6,
        key: 'REVENUE_ROLLUP',
        label: 'Daily Revenue Rollup & Trial Balance',
        desc: `Total debits: ₹${totalDebitsToday.toLocaleString('en-IN')} | Total payments: ₹${totalCreditsToday.toLocaleString('en-IN')}`,
        done: audit.todayStatus === 'COMPLETED',
        count: todayTransactions.length,
        metric: `₹${totalDebitsToday.toLocaleString('en-IN')} Debits`,
      },
      {
        id: 7,
        key: 'CLOSE_BUSINESS_DAY',
        label: 'Rollover Hotel Business Date',
        desc: `Active Hotel Business Date: ${dateString}`,
        done: audit.todayStatus === 'COMPLETED',
        count: 1,
        metric: dateString,
      },
      {
        id: 8,
        key: 'GM_REPORT',
        label: 'Generate Manager Flash Report',
        desc: 'Daily Flash Report ready with occupancy, revenue, ADR and tax totals.',
        done: audit.todayStatus === 'COMPLETED',
        count: 1,
        metric: 'Ready',
      },
    ];

    const summaryData = {
      totalRooms: totalRoomsCount,
      occupiedRooms: occupiedRoomsCount,
      vacantRooms: vacantRoomsCount,
      maintenanceRooms: maintenanceRoomsCount,
      occupancyPct,
      activeCheckInsCount: activeCheckIns.length,
      ratesPostedTodayCount,
      ratesPendingPostCount,
      pendingDues: pendingDuesTotal,
      pendingDuesTotal,
      todayDebits: totalDebitsToday,
      totalDebitsToday,
      todayCredits: totalCreditsToday,
      totalCreditsToday,
      todayTax: totalTaxToday,
      totalTaxToday,
      pendingNoShowsCount: pendingNoShows.length,
      noShowsCount: pendingNoShows.length,
      overdueCount: overdueGuests.length,
      businessDate: dateString,
    };

    return apiResponse({
      summary: summaryData,
      stats: summaryData,
      roomsSummary: {
        total: totalRoomsCount,
        occupied: occupiedRoomsCount,
        vacant: vacantRoomsCount,
        maintenance: maintenanceRoomsCount,
        occupancyPct,
      },
      inHouseGuests: checkInsWithStatus,
      checkInsWithStatus,
      pendingNoShows: pendingNoShows.map((ns) => ({
        id: ns.id,
        bookingNo: ns.bookingNo,
        guestName: `${ns.guest?.firstName || ''} ${ns.guest?.lastName || ''}`.trim() || 'Guest',
        phone: ns.guest?.mobile || '',
        roomType: ns.roomType?.name || 'Standard',
        arrivalDate: ns.arrivalDate,
        totalAmount: ns.totalAmount,
      })),
      overdueGuests: overdueGuests.map((og) => ({
        id: og.id,
        bookingNo: og.bookingNo,
        guestName: `${og.guest?.firstName || ''} ${og.guest?.lastName || ''}`.trim() || 'Guest',
        phone: og.guest?.mobile || '',
        departureDate: og.departureDate,
        totalAmount: og.totalAmount,
      })),
      steps: auditSteps,
      auditSteps,
      businessDate: dateString,
      auditRun: {
        status: audit.todayStatus,
        lastCompletedDate: audit.lastCompletedDate,
        daysSinceLastAudit: audit.daysSinceLastAudit,
        warning: audit.daysSinceLastAudit === null
          ? 'Night audit has never been completed for this hotel.'
          : audit.daysSinceLastAudit > 1 ? `Night audit was last completed ${audit.daysSinceLastAudit} days ago (${audit.lastCompletedDate}).` : null,
        runsAutomatically: 'Every night (IST)',
      },
    });
  } catch (error) {
    if (error instanceof PropertyAccessError) return apiError(error, error.status);
    console.error('Error in GET /api/hotel/night-audit:', error);
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { session, propertyId } = await getPropertyContext(request);
    if (!NIGHT_AUDIT_ROLES.includes(session.role)) {
      return apiError(new Error('Only the owner, manager or night auditor can run the night audit.'), 403);
    }
    const body = await request.json().catch(() => ({}));
    const { action, stepKey } = body;
    const staff = session.fullName || session.name || session.email || session.role;
    const result = await executeNightAudit(propertyId, { action, stepKey, performedBy: staff });
    const logs = [...result.logs, `Night Audit ${result.completed ? 'completed' : 'step done'} at ${new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`];
    return apiResponse({ success: true, logs, businessDate: result.businessDate, completed: result.completed, message: 'Night audit executed successfully' });
  } catch (error) {
    if (error instanceof PropertyAccessError) return apiError(error, error.status);
    console.error('Error in POST /api/hotel/night-audit:', error);
    return apiError(error);
  }
}
