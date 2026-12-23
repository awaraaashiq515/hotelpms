/**
 * Every hotel report except GST (r3) and dues (r4), built from the hotel's own records.
 *
 * Audit 24 Dec 2026: these reports printed random or fixed numbers (occupancy of 68-93%, revenue
 * of ₹28,000 a day with no bills, invented guests, staff, salaries and competitor hotels) under
 * the hotel's name. Rule here: a number is counted from a record, or it is shown as "—".
 */
import { prisma } from '@/lib/prisma';
import { businessDate, parseBusinessDate } from '@/lib/time';

type Cell = string | number;
export interface OperationalReport { title: string; category: string; headers: string[]; rows: Cell[][]; summaryCards: { label: string; value: string; subtext?: string }[] }
export interface ReportScope { where: { propertyId?: any; property?: any }; from: Date; to: Date; today: string }

const DAY = 86_400_000;
const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const inr = (n: number) => `₹${r2(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—');
const ymd = (d: Date | string) => businessDate(undefined, new Date(d));
const addDays = (day: string, n: number) => ymd(new Date(parseBusinessDate(day).getTime() + n * DAY + DAY / 2));
const weekday = (day: string) => new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
const guestName = (g?: { firstName?: string | null; lastName?: string | null } | null) => [g?.firstName, g?.lastName].filter(Boolean).join(' ').trim() || 'Guest';
const channelOf = (r: { companyName?: string | null }) => String(r.companyName || '').trim() || 'Direct / Walk-in';
const sum = <T,>(list: T[], f: (x: T) => number) => list.reduce((s, x) => s + (Number(f(x)) || 0), 0);

function daysBetween(from: Date, to: Date, max = 366): string[] {
  const out: string[] = [];
  for (let d = ymd(from); d <= ymd(to) && out.length < max; d = addDays(d, 1)) out.push(d);
  return out;
}

// ── Records ────────────────────────────────────────────────────────────────

/** Income before GST per day. Restaurant bills come from the orders, so their folio lines are skipped. */
async function income(s: ReportScope, from = s.from, to = s.to) {
  const range = { gte: from, lte: to };
  const [lines, orders, spa, spaBookings, laundry] = await Promise.all([
    prisma.folioTransaction.findMany({
      where: { txnDate: range, folio: { deletedAt: null, reservation: { ...s.where, deletedAt: null } } },
      select: { txnDate: true, txnType: true, sourceModule: true, debitAmount: true, creditAmount: true },
    }),
    prisma.posOrder.findMany({ where: { ...s.where, deletedAt: null, status: { in: ['SETTLED', 'COMPLETED', 'PAID'] }, createdAt: range }, select: { createdAt: true, grandTotal: true, taxAmount: true } }),
    prisma.spaAppointment.findMany({ where: { ...s.where, status: { notIn: ['CANCELLED', 'NO_SHOW'] }, bookingDate: { gte: ymd(from), lte: ymd(to) } }, select: { bookingDate: true, amount: true } }),
    prisma.spaBooking.findMany({ where: { spa: s.where as any, status: { notIn: ['CANCELLED', 'NO_SHOW'] }, scheduledAt: range }, select: { scheduledAt: true, amount: true } }),
    prisma.laundryRequest.findMany({ where: { ...s.where, status: { not: 'CANCELLED' }, collectedAt: range }, select: { collectedAt: true, amount: true } }),
  ]);
  const days = new Map<string, { room: number; food: number; spa: number; laundry: number; other: number }>();
  const at = (d: string) => days.get(d) || (days.set(d, { room: 0, food: 0, spa: 0, laundry: 0, other: 0 }), days.get(d)!);
  for (const l of lines) {
    const m = String(l.sourceModule || '').toUpperCase();
    const day = at(ymd(l.txnDate));
    if (String(l.txnType).toUpperCase() === 'DEBIT') {
      if (m === 'ROOM_RENT' || m === 'ROOM_CHARGE' || m === 'EXTRA_BED') day.room += l.debitAmount;
      // GST is not income; food, spa and laundry are counted from their own records
      else if (!['GST', 'POS', 'POS_ORDER', 'ROOM_SERVICE', 'SPA', 'LAUNDRY', 'INVOICE', 'INVOICE_REFUND'].includes(m)) day.other += l.debitAmount;
    } else if (m === 'DISCOUNT' || m === 'ROOM_DISCOUNT') day.room -= l.creditAmount;
  }
  for (const o of orders) at(ymd(o.createdAt)).food += (o.grandTotal || 0) - (o.taxAmount || 0);
  for (const x of spa) at(x.bookingDate).spa += x.amount;
  for (const x of spaBookings) at(ymd(x.scheduledAt)).spa += x.amount;
  for (const x of laundry) at(ymd(x.collectedAt)).laundry += x.amount;
  const list = [...days.values()];
  const total = { room: sum(list, (d) => d.room), food: sum(list, (d) => d.food), spa: sum(list, (d) => d.spa), laundry: sum(list, (d) => d.laundry), other: sum(list, (d) => d.other) };
  return { days, total, all: total.room + total.food + total.spa + total.laundry + total.other };
}

/** Rooms sold on each night, from actual check-ins. The rent of a stay is spread evenly over its nights. */
async function nights(s: ReportScope, from: string, to: string) {
  const [rooms, stays] = await Promise.all([
    prisma.room.count({ where: s.where }),
    prisma.checkIn.findMany({
      where: { reservation: { ...s.where, deletedAt: null }, checkedInAt: { lt: new Date(parseBusinessDate(to).getTime() + DAY) } },
      select: { roomId: true, status: true, checkedInAt: true, expectedCheckoutAt: true, checkOuts: { select: { checkedOutAt: true }, take: 1 }, reservation: { select: { id: true, totalAmount: true, arrivalDate: true, departureDate: true, waiveBill: true, _count: { select: { checkIns: true } } } } },
    }),
  ]);
  const sold = new Map<string, { rooms: Set<string>; rent: number }>();
  for (const c of stays) {
    const first = ymd(c.checkedInAt);
    const out = c.checkOuts[0]?.checkedOutAt;
    // Still in the house: sold up to tonight. Left the same day: one night was still sold.
    let last = out ? addDays(ymd(out), -1) : c.status === 'ACTIVE' ? s.today : addDays(ymd(c.expectedCheckoutAt), -1);
    if (last < first) last = first;
    if (last < from) continue;
    const planned = Math.max(1, Math.round((c.reservation.departureDate.getTime() - c.reservation.arrivalDate.getTime()) / DAY));
    const rent = c.reservation.waiveBill ? 0 : c.reservation.totalAmount / planned / Math.max(1, c.reservation._count.checkIns);
    for (let d = first < from ? from : first; d <= last && d <= to; d = addDays(d, 1)) {
      const n = sold.get(d) || { rooms: new Set<string>(), rent: 0 };
      if (!n.rooms.has(c.roomId)) { n.rooms.add(c.roomId); n.rent += rent; }
      sold.set(d, n);
    }
  }
  return { rooms, on: (d: string) => ({ sold: sold.get(d)?.rooms.size || 0, rent: sold.get(d)?.rent || 0 }) };
}

/** Money received: restaurant payments, and advances and payments entered on room bills. */
async function received(s: ReportScope) {
  const range = { gte: s.from, lte: s.to };
  const [payments, folio] = await Promise.all([
    prisma.payment.findMany({ where: { ...s.where, paymentDate: range }, select: { paymentDate: true, amount: true, paymentMode: { select: { type: true } } } }),
    prisma.folioTransaction.findMany({ where: { txnType: 'CREDIT', creditAmount: { gt: 0 }, sourceModule: { notIn: ['DISCOUNT', 'ROOM_DISCOUNT', 'INVOICE_REFUND'] }, txnDate: range, folio: { deletedAt: null, reservation: { ...s.where, deletedAt: null } } }, select: { txnDate: true, creditAmount: true, description: true } }),
  ]);
  return [
    ...payments.map((p) => ({ day: ymd(p.paymentDate), amount: p.amount, cash: String(p.paymentMode?.type || '').toUpperCase() === 'CASH' })),
    ...folio.map((t) => ({ day: ymd(t.txnDate), amount: t.creditAmount, cash: /\bcash\b/i.test(t.description || '') })),
  ];
}

const bookingsArriving = (s: ReportScope, extra: any = {}) =>
  prisma.reservation.findMany({ where: { ...s.where, deletedAt: null, arrivalDate: { gte: s.from, lte: s.to }, ...extra }, include: { guest: true, roomType: true, rooms: true }, orderBy: { arrivalDate: 'desc' } });
const stayNights = (r: { arrivalDate: Date; departureDate: Date }) => Math.max(1, Math.round((r.departureDate.getTime() - r.arrivalDate.getTime()) / DAY));
const NOT_A_STAY = ['CANCELLED', 'NO_SHOW', 'REJECTED'];

// ── Reports ────────────────────────────────────────────────────────────────

const REPORTS: Record<string, (s: ReportScope) => Promise<OperationalReport>> = {
  async r1(s) {
    const inc = await income(s);
    const days = daysBetween(s.from, s.to);
    const rows = days.map((d): Cell[] => {
      const x = inc.days.get(d) || { room: 0, food: 0, spa: 0, laundry: 0, other: 0 };
      return [d, weekday(d), r2(x.room), r2(x.food), r2(x.spa), r2(x.laundry + x.other), r2(x.room + x.food + x.spa + x.laundry + x.other)];
    });
    return {
      title: 'Daily Revenue Summary Report', category: 'Financial',
      headers: ['Date', 'Day', 'Room Revenue (INR)', 'POS F&B (INR)', 'Spa / Wellness (INR)', 'Laundry & Other (INR)', 'Total before GST (INR)'], rows,
      summaryCards: [
        { label: 'Total Revenue', value: inr(inc.all), subtext: 'Before GST. Room rent counts on the day it is posted to the bill' },
        { label: 'Avg Daily Revenue', value: inr(inc.all / Math.max(1, days.length)), subtext: `Over ${days.length} days` },
      ],
    };
  },

  async r2(s) {
    const [inc, expenses, runs] = await Promise.all([
      income(s),
      prisma.expense.findMany({ where: { ...s.where, status: 'ACTIVE', expenseDate: { gte: s.from, lte: s.to } }, include: { category: { select: { name: true } } } }),
      prisma.payrollRun.findMany({ where: { ...s.where, status: 'FINALIZED' }, include: { entries: true } }),
    ]);
    // A salary month counts when its last day is in the period, so no month counts twice
    const paid = runs.filter((r) => { const end = new Date(parseBusinessDate(r.month === 12 ? `${r.year + 1}-01-01` : `${r.year}-${String(r.month + 1).padStart(2, '0')}-01`).getTime() - 1); return end >= s.from && end <= s.to; });
    const salaries = sum(paid, (r) => sum(r.entries, (e) => e.netSalary));
    const byCat = new Map<string, number>();
    for (const e of expenses) byCat.set(e.category?.name || 'Uncategorised', (byCat.get(e.category?.name || 'Uncategorised') || 0) + e.amount);
    const spent = salaries + sum(expenses, (e) => e.amount);
    const incomeRow = (name: string, v: number): Cell[] => ['Revenue', name, r2(v), 0, r2(v), pct(v, inc.all)];
    const costRow = (name: string, v: number): Cell[] => ['Expenses', name, 0, r2(v), -r2(v), pct(v, inc.all)];
    return {
      title: 'Income & Expense Statement', category: 'Financial',
      headers: ['Account Category', 'Line Item Description', 'Income (INR)', 'Expense (INR)', 'Net (INR)', '% of Income'],
      rows: [
        incomeRow('Rooms', inc.total.room), incomeRow('Food & Beverage', inc.total.food), incomeRow('Spa & Wellness', inc.total.spa), incomeRow('Laundry & Other', inc.total.laundry + inc.total.other),
        ...[...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([n, v]) => costRow(n, v)),
        ...(salaries > 0 ? [costRow('Salaries (finalised payroll)', salaries)] : []),
      ],
      summaryCards: [
        { label: 'Total Income', value: inr(inc.all), subtext: 'Before GST' },
        { label: 'Total Expenses', value: inr(spent), subtext: 'Only expenses and finalised payroll entered here. If salaries are also entered as an expense, they count twice' },
        { label: 'Net', value: inr(inc.all - spent), subtext: inc.all > 0 ? `${pct(inc.all - spent, inc.all)} of income` : 'No income in this period' },
      ],
    };
  },

  async r5(s) {
    const range = { gte: s.from, lte: s.to };
    const [runs, ins, outs, inc, money, sold] = await Promise.all([
      prisma.nightAuditRun.findMany({ where: { ...s.where, businessDate: { gte: ymd(s.from), lte: ymd(s.to) } } }),
      prisma.checkIn.findMany({ where: { reservation: { ...s.where, deletedAt: null }, checkedInAt: range }, select: { checkedInAt: true } }),
      prisma.checkOut.findMany({ where: { checkIn: { reservation: { ...s.where, deletedAt: null } }, checkedOutAt: range }, select: { checkedOutAt: true } }),
      income(s), received(s), nights(s, ymd(s.from), ymd(s.to)),
    ]);
    const label: Record<string, string> = { COMPLETED: 'CLOSED', IN_PROGRESS: 'NOT FINISHED', FAILED: 'FAILED' };
    const days = daysBetween(s.from, s.to);
    return {
      title: 'Night Audit & Daily Closing', category: 'Financial',
      headers: ['Date', 'Audited By', 'Total Check-ins', 'Total Check-outs', 'Rooms Sold', 'Revenue before GST (INR)', 'Cash Received (INR)', 'All Money Received (INR)', 'Night Audit'],
      rows: days.map((d): Cell[] => {
        const run = runs.find((r) => r.businessDate === d);
        const x = inc.days.get(d);
        return [d, run?.performedBy || '—', ins.filter((c) => ymd(c.checkedInAt) === d).length, outs.filter((c) => ymd(c.checkedOutAt) === d).length, sold.on(d).sold,
          r2(x ? x.room + x.food + x.spa + x.laundry + x.other : 0), r2(sum(money.filter((m) => m.day === d && m.cash), (m) => m.amount)), r2(sum(money.filter((m) => m.day === d), (m) => m.amount)), run ? label[run.status] || run.status : 'NOT RUN'];
      }),
      summaryCards: [{ label: 'Night audits completed', value: `${runs.filter((r) => r.status === 'COMPLETED').length} of ${days.length} days` }],
    };
  },

  async r6(s) {
    const days = daysBetween(s.from, s.to);
    const n = await nights(s, days[0], days[days.length - 1]);
    const all = days.map((d) => ({ d, ...n.on(d) }));
    const sold = sum(all, (x) => x.sold), rent = sum(all, (x) => x.rent);
    return {
      title: 'Room Occupancy Performance Report', category: 'Occupancy',
      headers: ['Date', 'Day', 'Total Rooms', 'Rooms Sold', 'Occupancy (%)', 'ADR (INR)', 'RevPAR (INR)'],
      rows: all.map((x) => [x.d, weekday(x.d), n.rooms, x.sold, pct(x.sold, n.rooms), x.sold ? Math.round(x.rent / x.sold) : 0, n.rooms ? Math.round(x.rent / n.rooms) : 0]),
      summaryCards: [
        { label: 'Occupancy', value: pct(sold, n.rooms * days.length), subtext: `${sold} of ${n.rooms * days.length} room nights` },
        { label: 'ADR', value: sold ? inr(rent / sold) : '—', subtext: 'Rent before GST ÷ rooms sold' },
        { label: 'RevPAR', value: n.rooms ? inr(rent / (n.rooms * days.length)) : '—' },
      ],
    };
  },

  async r7(s) {
    const months: string[] = [];
    for (let i = 5, [y, m] = s.today.split('-').map(Number); i >= 0; i--) { const d = new Date(Date.UTC(y, m - 1 - i, 1)); months.push(d.toISOString().slice(0, 7)); }
    const n = await nights(s, `${months[0]}-01`, s.today);
    let previous = 0;
    const rows = months.map((month): Cell[] => {
      const days: string[] = [];
      for (let d = `${month}-01`; d.startsWith(month) && d <= s.today; d = addDays(d, 1)) days.push(d);
      const sold = sum(days, (d) => n.on(d).sold), rent = sum(days, (d) => n.on(d).rent);
      const growth = previous > 0 ? `${rent >= previous ? '+' : ''}${Math.round(((rent - previous) / previous) * 100)}%` : '—';
      previous = rent;
      return [month === s.today.slice(0, 7) ? `${month} (to date)` : month, sold, r2(rent), sold ? Math.round(rent / sold) : 0, pct(sold, n.rooms * days.length), n.rooms ? Math.round(rent / (n.rooms * days.length)) : 0, growth];
    });
    return { title: 'ADR and RevPAR Trend (last 6 months)', category: 'Occupancy', headers: ['Month', 'Rooms Sold', 'Room Revenue (INR)', 'ADR (INR)', 'Occupancy (%)', 'RevPAR (INR)', 'Change'], rows, summaryCards: [] };
  },

  async r8(s) {
    const list = (await bookingsArriving(s)).filter((r) => !NOT_A_STAY.includes(r.status));
    const segment = (r: (typeof list)[number]) => (r.gstNumber || r.guest?.gstNumber ? 'Business (GST number given)' : r.children > 0 ? 'Family with children' : r.adults <= 1 ? 'Single guest' : 'Two or more adults');
    const groups = new Map<string, typeof list>();
    for (const r of list) groups.set(segment(r), [...(groups.get(segment(r)) || []), r]);
    const nightsOf = (l: typeof list) => sum(l, (r) => stayNights(r) * Math.max(1, r.rooms.length));
    return {
      title: 'Average Length of Stay Analysis', category: 'Occupancy',
      headers: ['Guest Segment', 'Total Bookings', 'Total Room Nights', 'Average Stay (Nights)', 'ADR (INR)', 'Booking Value (INR)'],
      rows: [...groups.entries()].map(([k, l]) => { const v = sum(l, (r) => r.totalAmount); return [k, l.length, nightsOf(l), r2(sum(l, stayNights) / l.length), Math.round(v / nightsOf(l)), r2(v)]; }),
      summaryCards: [{ label: 'Average stay', value: list.length ? `${r2(sum(list, stayNights) / list.length)} nights` : '—', subtext: `${list.length} bookings arriving in this period` }],
    };
  },

  async r9(s) {
    const list = (await bookingsArriving(s)).filter((r) => !NOT_A_STAY.includes(r.status));
    const agent = await prisma.agentBooking.findMany({ where: { ...s.where, reservationId: { in: list.map((r) => r.id) } }, select: { reservationId: true, commission: true } });
    const commission = new Map(agent.map((a) => [a.reservationId, a.commission]));
    const groups = new Map<string, typeof list>();
    for (const r of list) groups.set(channelOf(r), [...(groups.get(channelOf(r)) || []), r]);
    const total = sum(list, (r) => r.totalAmount);
    return {
      title: 'Booking Source Report', category: 'Bookings',
      headers: ['Channel Name', 'Total Bookings', 'Room Nights', 'Booking Value (INR)', 'Share (%)', 'Agent Commission Recorded (INR)', 'After Commission (INR)'],
      rows: [...groups.entries()].map(([k, l]) => ({ k, l, v: sum(l, (r) => r.totalAmount), c: sum(l, (r) => commission.get(r.id) || 0) })).sort((a, b) => b.v - a.v)
        .map(({ k, l, v, c }) => [k, l.length, sum(l, (r) => stayNights(r) * Math.max(1, r.rooms.length)), r2(v), pct(v, total), r2(c), r2(v - c)]),
      summaryCards: [{ label: 'Bookings', value: String(list.length), subtext: `${inr(total)} in total. OTA commission is not recorded in the PMS, so it is not included` }],
    };
  },

  async r10(s) {
    // A cancellation has no date of its own; the last change to the booking is the closest record
    const list = await prisma.reservation.findMany({ where: { ...s.where, deletedAt: null, status: 'CANCELLED', updatedAt: { gte: s.from, lte: s.to } }, include: { guest: true }, orderBy: { updatedAt: 'desc' } });
    return {
      title: 'Cancelled Bookings', category: 'Bookings',
      headers: ['Booking No', 'Channel', 'Guest Name', 'Last Updated', 'Original Arrival', 'Booking Value (INR)', 'Advance Taken (INR)', 'Notes'],
      rows: list.map((r) => [r.bookingNo, channelOf(r), guestName(r.guest), ymd(r.updatedAt), ymd(r.arrivalDate), r2(r.totalAmount), r2(r.advanceAmount), r.addOnNotes || '—']),
      summaryCards: [{ label: 'Cancelled bookings', value: String(list.length), subtext: `${inr(sum(list, (r) => r.totalAmount))} booking value` }],
    };
  },

  async r11(s) {
    const list = await bookingsArriving(s, { status: 'NO_SHOW' });
    return {
      title: 'Guests Who Did Not Arrive', category: 'Bookings',
      headers: ['Booking No', 'Room Type', 'Guest Name', 'Arrival Date', 'Booking Value (INR)', 'Advance Taken (INR)'],
      rows: list.map((r) => [r.bookingNo, r.roomType?.name || '—', guestName(r.guest), ymd(r.arrivalDate), r2(r.totalAmount), r2(r.advanceAmount)]),
      summaryCards: [{ label: 'No-shows', value: String(list.length), subtext: `${inr(sum(list, (r) => r.advanceAmount))} advance taken` }],
    };
  },

  async r12(s) {
    const tasks = await prisma.housekeepingTask.findMany({ where: { ...s.where, OR: [{ requestedAt: { gte: s.from, lte: s.to } }, { completedAt: { gte: s.from, lte: s.to } }] } });
    const users = await prisma.user.findMany({ where: { id: { in: tasks.map((t) => t.assignedTo).filter(Boolean) as string[] } }, select: { id: true, fullName: true } });
    const staff = await prisma.staffMember.findMany({ where: { id: { in: tasks.map((t) => t.assignedTo).filter(Boolean) as string[] } }, select: { id: true, name: true } });
    const names = new Map<string, string>([...users.map((u) => [u.id, u.fullName || 'Staff'] as [string, string]), ...staff.map((u) => [u.id, u.name] as [string, string])]);
    const groups = new Map<string, typeof tasks>();
    for (const t of tasks) { const k = t.assignedTo ? names.get(t.assignedTo) || t.assignedTo : 'Not assigned'; groups.set(k, [...(groups.get(k) || []), t]); }
    const minutes = (l: typeof tasks) => { const t = l.filter((x) => x.startedAt && x.completedAt); return t.length ? Math.round(sum(t, (x) => (x.completedAt!.getTime() - x.startedAt!.getTime()) / 60_000) / t.length) : '—'; };
    const done = tasks.filter((t) => t.status === 'COMPLETED').length;
    return {
      title: 'Housekeeping Work Report', category: 'Operations',
      headers: ['Staff Name', 'Tasks', 'Completed', 'Still Open', 'Avg Time (Min)'],
      rows: [...groups.entries()].map(([k, l]) => { const c = l.filter((t) => t.status === 'COMPLETED').length; return [k, l.length, c, l.filter((t) => !['COMPLETED', 'CANCELLED'].includes(t.status)).length, minutes(l)]; }),
      summaryCards: [{ label: 'Completed', value: `${done} of ${tasks.length}`, subtext: 'Average time needs both a start and a finish time on the task' }],
    };
  },

  async r13(s) {
    const list = await prisma.maintenanceTicket.findMany({ where: { ...s.where, openedAt: { gte: s.from, lte: s.to } }, include: { room: true }, orderBy: { openedAt: 'desc' } });
    const closed = list.filter((m) => m.resolvedAt);
    return {
      title: 'Repair & Maintenance Report', category: 'Operations',
      headers: ['Ticket No', 'Room / Area', 'Issue', 'Details', 'Reported Date', 'Status', 'Hours to Fix'],
      rows: list.map((m) => [m.ticketNo, m.room ? `Room ${m.room.roomNumber}` : 'General', m.issueType, m.description || '—', ymd(m.openedAt), m.status, m.resolvedAt ? r2((m.resolvedAt.getTime() - m.openedAt.getTime()) / 3_600_000) : '—']),
      summaryCards: [{ label: 'Fixed', value: `${closed.length} of ${list.length}`, subtext: 'A ticket has no cost field. Repair spending is in the Income & Expense report' }],
    };
  },

  async r14(s) {
    const [staff, marks, leaves] = await Promise.all([
      prisma.staffMember.findMany({ where: { ...s.where, isActive: true }, orderBy: { name: 'asc' } }),
      prisma.attendance.findMany({ where: { ...s.where, clockIn: { gte: s.from, lte: s.to } } }),
      prisma.leaveRequest.findMany({ where: { ...s.where, status: 'APPROVED', fromDate: { lte: s.to }, toDate: { gte: s.from } } }),
    ]);
    const end = ymd(s.to) < s.today ? ymd(s.to) : s.today;
    const days = daysBetween(s.from, parseBusinessDate(end));
    return {
      title: 'Staff Attendance Register', category: 'HR',
      headers: ['Name', 'Role', 'Days Present', 'Days Late', 'Approved Leave Days', 'Days in Period', 'Attendance (%)'],
      rows: staff.map((m): Cell[] => {
        const own = marks.filter((a) => (a.staffMemberId === m.id || (m.userId && a.userId === m.userId)) && String(a.status).toUpperCase() !== 'ABSENT');
        const present = new Set(own.map((a) => ymd(a.clockIn))).size;
        const late = new Set(own.filter((a) => String(a.status).toUpperCase() === 'LATE').map((a) => ymd(a.clockIn))).size;
        const leave = days.filter((d) => leaves.some((l) => l.staffId === m.id && ymd(l.fromDate) <= d && ymd(l.toDate) >= d)).length;
        return [m.name, m.designation || '—', present, late, leave, days.length, pct(present, days.length)];
      }),
      summaryCards: [{ label: 'Staff', value: String(staff.length), subtext: 'From clock-ins. Weekly offs are not removed from the days in the period' }],
    };
  },

  async r15(s) {
    const first = ymd(s.from).slice(0, 7), last = ymd(s.to).slice(0, 7);
    const runs = (await prisma.payrollRun.findMany({ where: s.where as any, include: { entries: true }, orderBy: [{ year: 'desc' }, { month: 'desc' }] }))
      .filter((r) => { const k = `${r.year}-${String(r.month).padStart(2, '0')}`; return k >= first && k <= last; });
    const rows = runs.flatMap((r) => r.entries.map((e): Cell[] => [`${r.year}-${String(r.month).padStart(2, '0')}`, r.status, e.staffName, e.designation || '—', e.paidDays, r2(e.basicSalary), r2(e.grossSalary), r2(e.deductions), r2(e.netSalary), e.status]));
    return {
      title: 'Staff Salary Report', category: 'HR',
      headers: ['Month', 'Payroll', 'Name', 'Role', 'Paid Days', 'Basic (INR)', 'Gross (INR)', 'Deductions (INR)', 'Net Pay (INR)', 'Payment'], rows,
      summaryCards: [{ label: 'Net pay', value: inr(sum(runs, (r) => sum(r.entries, (e) => e.netSalary))), subtext: rows.length ? `${runs.length} payroll month(s)` : 'No payroll was run for these months' }],
    };
  },

  async r16(s) {
    // Bookings already made, against what the same weekday usually sold in the last 8 weeks
    const ahead = Array.from({ length: 30 }, (_, i) => addDays(s.today, i + 1));
    const back = 56;
    const [n, booked, firstStay] = await Promise.all([
      nights(s, addDays(s.today, -back), addDays(s.today, -1)),
      prisma.reservation.findMany({ where: { ...s.where, deletedAt: null, status: { notIn: [...NOT_A_STAY, 'CHECKED_OUT'] }, departureDate: { gt: parseBusinessDate(ahead[0]) }, arrivalDate: { lt: new Date(parseBusinessDate(ahead[29]).getTime() + DAY) } }, include: { rooms: { select: { id: true } } } }),
      prisma.checkIn.findFirst({ where: { reservation: { ...s.where, deletedAt: null } }, orderBy: { checkedInAt: 'asc' }, select: { checkedInAt: true } }),
    ]);
    const past = daysBetween(parseBusinessDate(addDays(s.today, -back)), parseBusinessDate(addDays(s.today, -1))).filter((d) => firstStay && d >= ymd(firstStay.checkedInAt));
    const enough = past.length >= 28;
    const soldPast = sum(past, (d) => n.on(d).sold), rentPast = sum(past, (d) => n.on(d).rent);
    const adr = soldPast ? rentPast / soldPast : 0;
    const rows = ahead.map((d): Cell[] => {
      const onBooks = Math.min(n.rooms, sum(booked.filter((r) => ymd(r.arrivalDate) <= d && ymd(r.departureDate) > d), (r) => Math.max(1, r.rooms.length)));
      const same = past.filter((p) => weekday(p) === weekday(d));
      const usual = same.length ? sum(same, (p) => n.on(p).sold) / same.length : 0;
      const expected = enough ? Math.min(n.rooms, Math.max(onBooks, Math.round(usual))) : onBooks;
      const share = n.rooms ? expected / n.rooms : 0;
      return [d, weekday(d), onBooks, enough ? r2(usual) : '—', pct(expected, n.rooms), adr ? Math.round(expected * adr) : '—', !enough ? 'Not enough history yet' : share >= 0.8 ? 'High demand: review the rate upwards' : share < 0.35 ? 'Low demand: consider an offer' : 'Keep the normal rate'];
    });
    return {
      title: 'Next 30 Days Forecast', category: 'AI',
      headers: ['Date', 'Day', 'Rooms Already Booked', 'Usual Sale (same weekday)', 'Expected Occupancy', 'Expected Room Revenue (INR)', 'Suggestion'], rows,
      summaryCards: [{ label: 'Based on', value: enough ? `${past.length} days of your own stays` : 'Bookings already made', subtext: enough ? 'An estimate: the higher of rooms already booked and the usual sale for that weekday. Festivals and local events are not known to it' : `Needs 28 days of stays to forecast; there are ${past.length} so far` }],
    };
  },

  async r17() {
    return {
      title: 'Competitor Hotel Rates', category: 'AI', headers: ['Hotel', 'Room', 'Rate (INR)', 'Checked On'], rows: [],
      summaryCards: [{ label: 'Not connected', value: 'No data', subtext: 'Other hotels\' rates need a rate-shopping service, which is not connected. This report used to show invented hotels and prices' }],
    };
  },

  async r18(s) {
    const range = { gte: s.from, lte: s.to };
    const [stays, tables, orders] = await Promise.all([
      prisma.reservation.findMany({ where: { ...s.where, deletedAt: null, updatedAt: range, OR: [{ feedbackCleanliness: { not: null } }, { feedbackFood: { not: null } }, { feedbackService: { not: null } }, { checkoutFeedback: { not: null } }] }, select: { feedbackCleanliness: true, feedbackFood: true, feedbackService: true, checkoutFeedback: true }, orderBy: { updatedAt: 'desc' } }),
      prisma.tableFeedback.findMany({ where: { ...s.where, createdAt: range }, orderBy: { createdAt: 'desc' } }),
      prisma.orderRating.findMany({ where: { order: s.where as any, createdAt: range }, orderBy: { createdAt: 'desc' } }),
    ]);
    const row = (name: string, scores: (number | null)[], comments: (string | null)[]): Cell[] | null => {
      const v = scores.filter((x): x is number => typeof x === 'number' && x > 0);
      if (!v.length) return null;
      const text = comments.filter(Boolean).slice(0, 3).map((c) => `"${String(c).slice(0, 120)}"`).join(' · ');
      return [name, v.length, v.filter((x) => x >= 4).length, v.filter((x) => x === 3).length, v.filter((x) => x <= 2).length, `${r2(sum(v, (x) => x) / v.length)} / 5`, text || '—'];
    };
    const rows = [
      row('Cleanliness', stays.map((x) => x.feedbackCleanliness), []),
      row('Food (hotel stay)', stays.map((x) => x.feedbackFood), []),
      row('Staff & Service', stays.map((x) => x.feedbackService), stays.map((x) => x.checkoutFeedback)),
      row('Restaurant tables', tables.map((x) => x.rating), tables.map((x) => x.comments)),
      row('Restaurant orders', orders.map((x) => x.rating), orders.map((x) => x.comments)),
    ].filter(Boolean) as Cell[][];
    return {
      title: 'Guest Feedback Analysis', category: 'AI',
      headers: ['Area', 'Ratings', 'Happy (4-5)', 'Okay (3)', 'Unhappy (1-2)', 'Average', 'Latest Comments'], rows,
      summaryCards: [{ label: 'Ratings received', value: String(sum(rows, (r) => Number(r[1]))), subtext: 'Given in the room portal and restaurant. Google and OTA reviews are not connected' }],
    };
  },
};

export async function buildOperationalReport(reportId: string, scope: ReportScope): Promise<OperationalReport | null> {
  return REPORTS[reportId] ? REPORTS[reportId](scope) : null;
}
