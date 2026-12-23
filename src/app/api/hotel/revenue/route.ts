import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, getMultiTenantWhere, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { businessDate } from '@/lib/time';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const propertyIdParam = searchParams.get('propertyId');
    const timeRange = searchParams.get('timeRange') || '30d';
    const customStartParam = searchParams.get('startDate');
    const customEndParam = searchParams.get('endDate');

    const where = getMultiTenantWhere(session, propertyIdParam);

    let propertyId = propertyIdParam || session.propertyId;
    if (!propertyId && session.role === 'RESTAURANTS_ADMIN') {
      propertyId = await resolveAdminProperty(session, prisma);
    }
    if (!propertyId && where.propertyId) {
      propertyId = where.propertyId;
    }

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

    const yesterdayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0);
    const yesterdayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59);

    const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
    const yearStart = new Date(now.getFullYear(), 0, 1, 0, 0, 0);

    // Determine period start and end based on timeRange filter
    let periodStart: Date;
    let periodEnd: Date = todayEnd;
    let daysInPeriod = 30;

    if (timeRange === 'today') {
      periodStart = todayStart;
      daysInPeriod = 1;
    } else if (timeRange === '7d') {
      periodStart = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
      periodStart.setHours(0, 0, 0, 0);
      daysInPeriod = 7;
    } else if (timeRange === '30d') {
      periodStart = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);
      periodStart.setHours(0, 0, 0, 0);
      daysInPeriod = 30;
    } else if (timeRange === 'month') {
      periodStart = monthStart;
      daysInPeriod = Math.max(1, Math.ceil((now.getTime() - monthStart.getTime()) / (1000 * 60 * 60 * 24)));
    } else if (timeRange === 'year') {
      periodStart = yearStart;
      daysInPeriod = Math.max(1, Math.ceil((now.getTime() - yearStart.getTime()) / (1000 * 60 * 60 * 24)));
    } else if (timeRange === 'custom' && customStartParam) {
      periodStart = new Date(customStartParam);
      periodStart.setHours(0, 0, 0, 0);
      if (customEndParam) {
        periodEnd = new Date(customEndParam);
        periodEnd.setHours(23, 59, 59, 999);
      }
      daysInPeriod = Math.max(1, Math.ceil((periodEnd.getTime() - periodStart.getTime()) / (1000 * 60 * 60 * 24)));
    } else {
      periodStart = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);
      periodStart.setHours(0, 0, 0, 0);
      daysInPeriod = 30;
    }

    // Previous period for comparison
    const periodDurationMs = periodEnd.getTime() - periodStart.getTime();
    const prevPeriodEnd = new Date(periodStart.getTime() - 1);
    const prevPeriodStart = new Date(prevPeriodEnd.getTime() - periodDurationMs);

    // Parallel DB Queries
    const [
      rooms,
      roomTypes,
      allPayments,
      allReservations,
      posOrders,
      pricingRules,
      spaBookings,
      poolPasses,
      laundryReqs,
    ] = await Promise.all([
      // Rooms
      prisma.room.findMany({
        where,
        include: { roomType: true },
      }),

      // Room Types
      prisma.roomType.findMany({
        where,
        include: { rooms: true },
      }),

      // Payments
      prisma.payment.findMany({
        where,
        include: { paymentMode: true },
        orderBy: { paymentDate: 'desc' },
      }).catch(() => []),

      // Reservations
      prisma.reservation.findMany({
        where: { ...where, deletedAt: null },
        include: {
          roomType: true,
          rooms: { include: { room: true } },
          guest: true,
        },
        orderBy: { createdAt: 'desc' },
      }).catch(() => []),

      // POS Orders (Room Service / Restaurant Ancillary)
      prisma.posOrder.findMany({
        where: {
          ...where,
          status: { notIn: ['CANCELLED', 'VOID'] },
          deletedAt: null,
        },
        select: {
          id: true,
          grandTotal: true,
          createdAt: true,
          orderType: true,
          roomId: true,
        },
      }).catch(() => []),

      // Dynamic Pricing Rules
      prisma.dynamicPricingRule.findMany({
        where: propertyId ? { propertyId } : where,
        orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
      }).catch(() => []),

      // Spa
      prisma.spaBooking.findMany({ where: { spa: where } }),
      // Pool Passes
      (prisma as any).poolPass?.findMany({ where }).catch(() => []) || [],
      // Laundry Requests
      (prisma as any).laundryRequest?.findMany({ where }).catch(() => []) || [],
    ]);

    const totalRooms = rooms.length || 1;
    const occupiedRooms = rooms.filter((r) => r.status === 'OCCUPIED').length;
    const availableRooms = Math.max(0, totalRooms - occupiedRooms);
    const occupancyPct = Math.round((occupiedRooms / totalRooms) * 100);

    // ── Payment Aggregations ──────────────────────────────────────────
    // PMS-11: room money (advances, check-out and folio payments) is recorded as folio credit
    // lines, not Payment rows, so this screen showed ₹0 for rooms while Analytics and the
    // daily report showed the stays. Add folio payments in the Payment shape.
    if (propertyId) {
      const folioPayments = await prisma.folioTransaction.findMany({
        where: {
          txnType: 'CREDIT',
          creditAmount: { gt: 0 },
          sourceModule: { notIn: ['DISCOUNT', 'INVOICE_REFUND'] },
          folio: { deletedAt: null, reservation: { propertyId } },
        },
        select: { creditAmount: true, txnDate: true, description: true },
      }).catch(() => [] as any[]);
      for (const t of folioPayments as any[]) {
        const d = String(t.description || '').toUpperCase();
        const type = /\bUPI\b|QR/.test(d) ? 'UPI' : /\bCARD\b/.test(d) ? 'CARD' : /\bCASH\b/.test(d) ? 'CASH' : 'OTHER';
        (allPayments as any[]).push({ amount: t.creditAmount, paymentDate: t.txnDate, paymentMode: { type }, source: 'FOLIO' });
      }
    }

    const revenueToday = allPayments
      .filter((p) => {
        const pd = new Date(p.paymentDate);
        return pd >= todayStart && pd <= todayEnd;
      })
      .reduce((s, p) => s + (p.amount || 0), 0);

    const revenueYesterday = allPayments
      .filter((p) => {
        const pd = new Date(p.paymentDate);
        return pd >= yesterdayStart && pd <= yesterdayEnd;
      })
      .reduce((s, p) => s + (p.amount || 0), 0);

    const revenueWeek = allPayments
      .filter((p) => new Date(p.paymentDate) >= weekStart)
      .reduce((s, p) => s + (p.amount || 0), 0);

    const revenueMonth = allPayments
      .filter((p) => new Date(p.paymentDate) >= monthStart)
      .reduce((s, p) => s + (p.amount || 0), 0);

    const revenueYear = allPayments
      .filter((p) => new Date(p.paymentDate) >= yearStart)
      .reduce((s, p) => s + (p.amount || 0), 0);

    const totalAllTimeRevenue = allPayments.reduce((s, p) => s + (p.amount || 0), 0);

    // ── Accrued (booking-value) revenue for currently in-house stays ──
    // This mirrors /api/hotel/operations-dashboard's "totalActiveRevenue" (the
    // figure the live Dashboard's "Today's Room Revenue" card shows) so the two
    // screens describe the same day consistently. `revenueToday` above is cash
    // actually collected via recorded Payments — it stays ₹0 until a guest
    // checks out, even on a day with several in-house, paying guests. Exposing
    // both lets the UI show "Collected" and "Accrued" side by side instead of
    // the booking value silently vanishing into an unexplained ₹0.
    const activeReservations = allReservations.filter((r) => r.status === 'CHECKED_IN');
    const accruedRevenueToday = activeReservations.reduce((s, r) => s + (r.totalAmount || 0), 0);

    // ── Payment Mode Distribution (today's recorded payments) ──────────
    const todaysPayments = allPayments.filter((p) => {
      const pd = new Date(p.paymentDate);
      return pd >= todayStart && pd <= todayEnd;
    });
    const paymentBreakdown = todaysPayments.reduce(
      (acc, p) => {
        const modeType = (p.paymentMode?.type || '').toUpperCase();
        if (modeType === 'UPI') acc.upi += p.amount || 0;
        else if (modeType === 'CARD') acc.card += p.amount || 0;
        else acc.cash += p.amount || 0; // CASH and any unrecognized mode default to cash
        return acc;
      },
      { upi: 0, cash: 0, card: 0 }
    );

    // Period Revenue
    const periodPayments = allPayments.filter((p) => {
      const pd = new Date(p.paymentDate);
      return pd >= periodStart && pd <= periodEnd;
    });
    const periodRevenue = periodPayments.reduce((s, p) => s + (p.amount || 0), 0);

    // Previous Period Revenue
    const prevPeriodPayments = allPayments.filter((p) => {
      const pd = new Date(p.paymentDate);
      return pd >= prevPeriodStart && pd <= prevPeriodEnd;
    });
    const prevPeriodRevenue = prevPeriodPayments.reduce((s, p) => s + (p.amount || 0), 0);

    const growthPct = prevPeriodRevenue > 0
      ? Math.round(((periodRevenue - prevPeriodRevenue) / prevPeriodRevenue) * 100)
      : (periodRevenue > 0 ? 100 : 0);

    // ── Ancillary Revenue Calculation ──────────────────────────────────
    const periodPosOrders = posOrders.filter((o) => {
      const od = new Date(o.createdAt);
      return od >= periodStart && od <= periodEnd;
    });
    const fbRevenue = periodPosOrders.reduce((s, o) => s + (o.grandTotal || 0), 0);

    // Spa, Pool, Laundry Revenue
    const spaRevenue = allReservations
      .filter((r) => new Date(r.createdAt) >= periodStart && new Date(r.createdAt) <= periodEnd)
      .reduce((s, r) => s + (r.spaPackageCost || 0), 0);

    const poolRevenue = allReservations
      .filter((r) => new Date(r.createdAt) >= periodStart && new Date(r.createdAt) <= periodEnd)
      .reduce((s, r) => s + (r.poolPassCost || 0), 0);

    const laundryRevenue = laundryReqs
      .filter((l: any) => new Date(l.createdAt || new Date()) >= periodStart && new Date(l.createdAt || new Date()) <= periodEnd)
      .reduce((s: number, l: any) => s + (l.totalAmount || l.amount || 0), 0);

    const ancillaryRevenue = fbRevenue + spaRevenue + poolRevenue + laundryRevenue;
    const roomRevenue = Math.max(0, periodRevenue - ancillaryRevenue);

    // ── Performance Metrics (ADR, RevPAR, GOPPAR, TRevPAR, ALOS) ────────
    const periodReservations = allReservations.filter((r) => {
      const rd = new Date(r.arrivalDate || r.createdAt);
      return rd >= periodStart && rd <= periodEnd;
    });

    const totalBookings = periodReservations.length;
    let totalRoomNights = 0;
    let totalStayNights = 0;

    periodReservations.forEach((r) => {
      const arr = new Date(r.arrivalDate);
      const dep = new Date(r.departureDate);
      const nights = Math.max(1, Math.round((dep.getTime() - arr.getTime()) / (1000 * 60 * 60 * 24)));
      totalRoomNights += nights * (r.rooms?.length || 1);
      totalStayNights += nights;
    });

    const avgLengthOfStay = totalBookings > 0 ? Number((totalStayNights / totalBookings).toFixed(1)) : 0;
    const avgBookingValue = totalBookings > 0 ? Math.round(periodRevenue / totalBookings) : 0;

    // Room Nights Sold vs Available
    const totalAvailableRoomNights = totalRooms * daysInPeriod;
    const roomNightsSold = totalRoomNights > 0 ? totalRoomNights : (occupiedRooms * daysInPeriod);

    // ADR = Room Revenue / Room Nights Sold
    const adr = roomNightsSold > 0 ? Math.round(roomRevenue / roomNightsSold) : 0;

    // RevPAR = Total Room Revenue / Total Available Room Nights
    const revpar = totalAvailableRoomNights > 0 ? Math.round(roomRevenue / totalAvailableRoomNights) : Math.round((adr * occupancyPct) / 100);

    // TRevPAR = Total Gross Revenue / Available Rooms in Period
    const trevpar = totalAvailableRoomNights > 0 ? Math.round(periodRevenue / totalAvailableRoomNights) : revpar;

    // GOPPAR = (money received - expenses entered) / available room nights
    const periodExpenses = await prisma.expense.aggregate({ where: { ...where, status: 'ACTIVE', expenseDate: { gte: periodStart, lte: periodEnd } }, _sum: { amount: true } });
    const goppar = totalAvailableRoomNights > 0 ? Math.round((periodRevenue - (periodExpenses._sum.amount || 0)) / totalAvailableRoomNights) : 0;

    // ── Daily Trend Breakdown for the Filtered Time Range ─────────────
    const trendsCount = Math.min(30, daysInPeriod);
    const trends: any[] = [];

    for (let i = trendsCount - 1; i >= 0; i--) {
      const d = new Date(periodEnd.getTime() - i * 24 * 60 * 60 * 1000);
      const dStart = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0);
      const dEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);

      const dayPayments = allPayments.filter((p) => {
        const pd = new Date(p.paymentDate);
        return pd >= dStart && pd <= dEnd;
      });
      const dayTotalPay = dayPayments.reduce((s, p) => s + (p.amount || 0), 0);

      const dayPos = posOrders.filter((o) => {
        const od = new Date(o.createdAt);
        return od >= dStart && od <= dEnd;
      });
      const dayAncillary = dayPos.reduce((s, o) => s + (o.grandTotal || 0), 0);

      const dayReservations = allReservations.filter((r) => {
        const arr = new Date(r.arrivalDate);
        const dep = new Date(r.departureDate);
        // the night of departure is not sold
        return arr <= dEnd && dep > dEnd && ['CHECKED_IN', 'CHECKED_OUT'].includes(r.status);
      });

      const dayOccupiedRooms = Math.min(totalRooms, dayReservations.length);
      const dayOccupancy = totalRooms > 0 ? Math.round((dayOccupiedRooms / totalRooms) * 100) : 0;
      const dayRoomRev = Math.max(0, dayTotalPay - dayAncillary);
      const dayAdr = dayOccupiedRooms > 0 ? Math.round(dayRoomRev / dayOccupiedRooms) : 0;
      const dayRevpar = totalRooms > 0 ? Math.round(dayRoomRev / totalRooms) : 0;

      const dateStr = businessDate(undefined, d);
      const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });

      trends.push({
        date: dateStr,
        dayLabel: `${dayName} ${d.getDate()}`,
        roomRevenue: Math.round(dayRoomRev),
        ancillaryRevenue: Math.round(dayAncillary),
        totalRevenue: Math.round(dayTotalPay),
        occupancy: dayOccupancy,
        adr: dayAdr,
        revpar: dayRevpar,
        occupiedRooms: dayOccupiedRooms,
        availableRooms: totalRooms - dayOccupiedRooms,
      });
    }

    // ── Room Type Breakdown ───────────────────────────────────────────
    const roomTypeBreakdown = roomTypes.map((rt) => {
      const typeRooms = rooms.filter((r) => r.roomTypeId === rt.id);
      const typeCount = typeRooms.length || 1;
      const typeOccupied = typeRooms.filter((r) => r.status === 'OCCUPIED').length;
      const typeOccupancyPct = Math.round((typeOccupied / typeCount) * 100);

      const typeReservations = periodReservations.filter((r) => r.roomTypeId === rt.id);
      const typeRevenue = typeReservations.reduce((s, r) => s + (r.totalAmount || 0), 0);
      const typeNights = typeReservations.reduce((n, r) => n + Math.max(1, Math.round((new Date(r.departureDate).getTime() - new Date(r.arrivalDate).getTime()) / 86_400_000)) * (r.rooms?.length || 1), 0);
      const typeAdr = typeNights > 0 ? Math.round(typeRevenue / typeNights) : 0;
      const typeRevpar = Math.round((typeAdr * typeOccupancyPct) / 100);

      // Evaluate active dynamic rules on this room type
      const multiplier = 1.0;
      let totalAdj = 0;
      pricingRules.filter((r) => r.isActive).forEach((r) => {
        if (!r.roomTypeId || r.roomTypeId === rt.id) {
          if (r.ruleType === 'OCCUPANCY' && typeOccupancyPct > 75) {
            totalAdj += r.adjustment;
          } else if (r.ruleType === 'DAY_OF_WEEK') {
            const isWeekendNow = [0, 5, 6].includes(now.getDay());
            if (isWeekendNow) totalAdj += (r.adjustment * 0.7);
          }
        }
      });

      const suggestedRate = Math.round(rt.baseRate * (1 + totalAdj / 100));

      return {
        roomTypeId: rt.id,
        name: rt.name,
        code: rt.code,
        baseRate: rt.baseRate,
        rooms: typeCount,
        occupied: typeOccupied,
        vacant: Math.max(0, typeCount - typeOccupied),
        revenue: Math.round(typeRevenue),
        adr: typeAdr,
        revpar: typeRevpar,
        occupancyPct: typeOccupancyPct,
        suggestedRate: Math.max(rt.baseRate, suggestedRate),
        adjustmentPct: Math.round(totalAdj),
      };
    });

    // ── Channel Breakdown ─────────────────────────────────────────────
    // The channel is saved in companyName (a booking has no "source" column, so everything used to be
    // shown as "Direct Website", and an empty period showed 37 invented bookings).
    const channelCounts = new Map<string, { bookings: number; revenue: number }>();
    for (const r of periodReservations.filter((x) => !['CANCELLED', 'NO_SHOW'].includes(x.status))) {
      const name = String(r.companyName || '').trim() || 'Direct / Walk-in';
      const c = channelCounts.get(name) || { bookings: 0, revenue: 0 };
      c.bookings++; c.revenue += r.totalAmount || 0;
      channelCounts.set(name, c);
    }
    const totalChannelRev = [...channelCounts.values()].reduce((s, c) => s + c.revenue, 0);
    const channelColors = ['#10B981', '#6366F1', '#3B82F6', '#EC4899', '#F59E0B', '#8B5CF6', '#64748B'];
    const channelBreakdown = [...channelCounts.entries()]
      .sort((a, b) => b[1].revenue - a[1].revenue)
      .map(([channel, c], i) => ({
        channel, bookings: c.bookings, revenue: Math.round(c.revenue),
        pct: totalChannelRev > 0 ? Math.round((c.revenue / totalChannelRev) * 100) : 0,
        avgAdr: Math.round(c.revenue / c.bookings), color: channelColors[i % channelColors.length],
      }));

    // ── Ancillary Breakdown Matrix ─────────────────────────────────────
    const ancillaryBreakdown = [
      { category: 'Room Stay Revenue', revenue: Math.round(roomRevenue), ordersCount: totalBookings, sharePct: Math.round((roomRevenue / (periodRevenue || 1)) * 100), color: '#6366F1' },
      { category: 'Food & Room Service', revenue: Math.round(fbRevenue), ordersCount: periodPosOrders.length, sharePct: Math.round((fbRevenue / (periodRevenue || 1)) * 100), color: '#10B981' },
      { category: 'Spa & Wellness', revenue: Math.round(spaRevenue), ordersCount: spaBookings.length || 0, sharePct: Math.round((spaRevenue / (periodRevenue || 1)) * 100), color: '#EC4899' },
      { category: 'Pool Passes & Day Club', revenue: Math.round(poolRevenue), ordersCount: poolPasses.length || 0, sharePct: Math.round((poolRevenue / (periodRevenue || 1)) * 100), color: '#06B6D4' },
      { category: 'Laundry & Add-ons', revenue: Math.round(laundryRevenue), ordersCount: laundryReqs.length || 0, sharePct: Math.round((laundryRevenue / (periodRevenue || 1)) * 100), color: '#F59E0B' },
    ];

    // ── 7-Day & 14-Day Forward Forecast Calculation ───────────────────
    const forecastDays: any[] = [];
    const activeRules = pricingRules.filter((r) => r.isActive);

    for (let f = 0; f < 14; f++) {
      const fDate = new Date(todayStart.getTime() + f * 24 * 60 * 60 * 1000);
      const fStart = new Date(fDate.getFullYear(), fDate.getMonth(), fDate.getDate(), 0, 0, 0);
      const fEnd = new Date(fDate.getFullYear(), fDate.getMonth(), fDate.getDate(), 23, 59, 59);

      // Count future reservations booked on this date
      const futureResOnDay = allReservations.filter((r) => {
        const arr = new Date(r.arrivalDate);
        const dep = new Date(r.departureDate);
        return arr <= fEnd && dep >= fStart && r.status !== 'CANCELLED';
      });

      const futureBooked = futureResOnDay.length;
      const forecastOccPct = totalRooms > 0 ? Math.min(100, Math.round((futureBooked / totalRooms) * 100)) : 0;

      const dayOfWeek = fDate.getDay();
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 5 || dayOfWeek === 6;

      let multiplier = 1.0;
      const applied: string[] = [];

      for (const rule of activeRules) {
        if (rule.ruleType === 'DAY_OF_WEEK' && isWeekend) {
          multiplier += (rule.adjustment / 100);
          applied.push(rule.name);
        } else if (rule.ruleType === 'OCCUPANCY') {
          if (rule.condition.includes('>') && forecastOccPct >= 75) {
            multiplier += (rule.adjustment / 100);
            applied.push(rule.name);
          } else if (rule.condition.includes('<') && forecastOccPct < 40) {
            multiplier += (rule.adjustment / 100);
            applied.push(rule.name);
          }
        }
      }

      let demandLevel: 'LOW' | 'NORMAL' | 'HIGH' | 'PEAK' = 'NORMAL';
      if (forecastOccPct >= 85 || multiplier >= 1.25) demandLevel = 'PEAK';
      else if (forecastOccPct >= 65 || multiplier > 1.10) demandLevel = 'HIGH';
      else if (forecastOccPct < 35) demandLevel = 'LOW';

      forecastDays.push({
        date: businessDate(undefined, fDate),
        day: fDate.toLocaleDateString('en-US', { weekday: 'short' }),
        formattedDate: fDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        bookedRooms: futureBooked,
        totalRooms,
        occupancyPct: forecastOccPct,
        demandLevel,
        suggestedRateMultiplier: Number(multiplier.toFixed(2)),
        projectedRevenue: Math.round(futureBooked * (adr * multiplier)),
        activeRulesApplied: applied,
      });
    }

    const metrics = {
      revenueToday: Math.round(revenueToday),
      accruedToday: Math.round(accruedRevenueToday),
      paymentBreakdown,
      revenueYesterday: Math.round(revenueYesterday),
      revenueWeek: Math.round(revenueWeek),
      revenueMonth: Math.round(revenueMonth),
      revenueYear: Math.round(revenueYear),
      totalRevenue: Math.round(totalAllTimeRevenue),
      periodRevenue: Math.round(periodRevenue),
      prevPeriodRevenue: Math.round(prevPeriodRevenue),
      growthPct,
      adr: Math.round(adr),
      revpar: Math.round(revpar),
      goppar: Math.round(goppar),
      trevpar: Math.round(trevpar),
      occupancyPct,
      totalRooms,
      occupiedRooms,
      availableRooms,
      totalBookings,
      avgLengthOfStay,
      avgBookingValue,
      roomRevenue: Math.round(roomRevenue),
      ancillaryRevenue: Math.round(ancillaryRevenue),
      fbRevenue: Math.round(fbRevenue),
      spaRevenue: Math.round(spaRevenue),
      poolRevenue: Math.round(poolRevenue),
      laundryRevenue: Math.round(laundryRevenue),
    };

    return apiResponse({
      metrics,
      trends,
      roomTypeBreakdown,
      channelBreakdown,
      ancillaryBreakdown,
      forecastDays,
      pricingRules,
      timeRange,
    });
  } catch (error) {
    return apiError(error);
  }
}
