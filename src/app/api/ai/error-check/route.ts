import { NextRequest } from 'next/server';
import { runErrorCheck, checkClaudeHealth, getAnthropicApiKey, getGeminiApiKey, type AIIssue } from '@/lib/claude';
import { apiResponse, apiError } from '@/lib/api-utils';
import { prisma } from '@/lib/prisma';
import { guardSession } from '@/lib/api-guard';
import { startOfBusinessDay } from '@/lib/time';

/**
 * POST /api/ai/error-check  { checkType: 'billing' | 'rooms' | 'inventory' | 'staff' | 'reservations' | 'health' }
 *
 * Audit 24 Dec 2026: four of the five checks asked for columns that do not exist, the error was
 * swallowed, and the empty result was reported as healthy. They also read every hotel's data.
 * Now: this hotel only, fixed rules always run, and the AI adds to them when it is set up.
 */
const MANAGERS = ['SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'ADMIN', 'OWNER', 'HOTEL_MANAGER', 'MANAGER'];

async function handle(checkType: string, requestedProperty: string | null) {
  const g = await guardSession({ propertyId: requestedProperty, roles: MANAGERS });
  if (g.denied) return g.denied;
  try {
    if (checkType === 'health') {
      if (!(await getAnthropicApiKey())) return apiError('Claude API key not configured. Add it in Super Admin Settings > Notifications or ANTHROPIC_API_KEY in .env', 400);
      return apiResponse(await checkClaudeHealth());
    }
    if (!g.propertyId) return apiError('Select a hotel first', 400);
    const check = await gather(checkType, g.propertyId);
    if (!check) return apiError(`Unknown check: ${checkType}`, 400);

    let extra: AIIssue[] = [];
    let summary = check.issues.length ? `${check.issues.length} thing(s) need attention.` : `Checked ${check.count} record(s): nothing wrong found.`;
    let aiUsed = false;
    if (check.count > 0 && ((await getAnthropicApiKey()) || (await getGeminiApiKey()))) {
      const ai = await runErrorCheck(checkType, { records: check.data, alreadyFound: check.issues }, `${check.context} Do not repeat what is in alreadyFound.`);
      aiUsed = !ai.issues?.some((i) => i.type === 'AI_UNAVAILABLE');
      if (aiUsed) { extra = ai.issues || []; summary = ai.summary || summary; }
    }
    const issues = [...check.issues, ...extra];
    return apiResponse({
      checkType, issues, summary, totalIssues: issues.length, isHealthy: !issues.some((i) => i.severity === 'critical'),
      recordsChecked: check.count, aiUsed, checkedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[AI Error Check]', error);
    return apiError('The check could not be completed', 500);
  }
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  return handle(String(body.checkType || ''), body.propertyId ?? null);
}

/** GET /api/ai/error-check?type=billing */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  return handle(searchParams.get('type') || 'health', searchParams.get('propertyId'));
}

interface Check { data: unknown[]; count: number; issues: AIIssue[]; context: string }

async function gather(checkType: string, propertyId: string): Promise<Check | null> {
  const issue = (severity: AIIssue['severity'], type: string, description: string, affectedRecord: string, suggestedFix: string): AIIssue => ({ severity, type, description, affectedRecord, suggestedFix });
  const hoursAgo = (n: number) => new Date(Date.now() - n * 3_600_000);

  if (checkType === 'billing') {
    const orders = await prisma.posOrder.findMany({
      where: { propertyId, deletedAt: null, folioId: null, items: { some: {} }, status: { notIn: ['SETTLED', 'COMPLETED', 'CANCELLED', 'VOID'] } },
      orderBy: { createdAt: 'asc' }, take: 100, select: { orderNo: true, status: true, orderType: true, grandTotal: true, createdAt: true },
    });
    return { data: orders, count: orders.length, context: 'Restaurant bills that are not settled.', issues: orders.filter((o) => o.createdAt < hoursAgo(12)).map((o) => issue('warning', 'UNSETTLED_BILL', `Bill of ₹${o.grandTotal} is open since ${o.createdAt.toLocaleString('en-IN')} (${o.status}).`, o.orderNo, 'Settle or cancel the bill.')) };
  }
  if (checkType === 'rooms') {
    const rooms = await prisma.room.findMany({ where: { propertyId }, select: { roomNumber: true, status: true, housekeepingStatus: true, checkIns: { where: { status: 'ACTIVE' }, select: { id: true, expectedCheckoutAt: true } } } });
    const issues: AIIssue[] = [];
    for (const r of rooms) {
      if (r.status === 'OCCUPIED' && !r.checkIns.length) issues.push(issue('critical', 'OCCUPIED_WITHOUT_GUEST', 'The room shows occupied but nobody is checked in.', `Room ${r.roomNumber}`, 'Check the room and correct its status.'));
      if (r.status !== 'OCCUPIED' && r.checkIns.length) issues.push(issue('critical', 'GUEST_IN_FREE_ROOM', `A guest is checked in but the room shows ${r.status}. It could be sold twice.`, `Room ${r.roomNumber}`, 'Set the room to occupied.'));
      if (r.checkIns.length > 1) issues.push(issue('critical', 'TWO_STAYS_IN_ROOM', `${r.checkIns.length} stays are open in one room.`, `Room ${r.roomNumber}`, 'Check out the stay that has ended.'));
    }
    return { data: rooms.map((r) => ({ room: r.roomNumber, status: r.status, housekeeping: r.housekeepingStatus, activeStays: r.checkIns.length })), count: rooms.length, context: 'Room status against active stays.', issues };
  }
  if (checkType === 'inventory') {
    const items = await prisma.inventoryItem.findMany({ where: { propertyId, isActive: true }, select: { name: true, currentQuantity: true, minThreshold: true, unit: true } });
    return { data: items, count: items.length, context: 'Stock against the minimum level.', issues: items.filter((i) => i.currentQuantity < 0 || i.currentQuantity <= i.minThreshold).map((i) => i.currentQuantity < 0
      ? issue('critical', 'NEGATIVE_STOCK', `Stock is ${i.currentQuantity} ${i.unit || ''}.`, i.name, 'Count the item and correct the stock.')
      : issue('warning', 'LOW_STOCK', `${i.currentQuantity} ${i.unit || ''} left; the minimum is ${i.minThreshold}.`, i.name, 'Reorder.')) };
  }
  if (checkType === 'staff') {
    const open = await prisma.attendance.findMany({ where: { propertyId, clockOut: null }, include: { staffMember: { select: { name: true } }, user: { select: { fullName: true } } }, orderBy: { clockIn: 'asc' }, take: 100 });
    const staff = await prisma.staffMember.count({ where: { propertyId, isActive: true } });
    const rows = open.map((a) => ({ name: a.staffMember?.name || a.user?.fullName || 'Staff', clockIn: a.clockIn }));
    return { data: rows, count: staff, context: 'Staff who have clocked in and not out.', issues: rows.filter((r) => r.clockIn < hoursAgo(16)).map((r) => issue('warning', 'NOT_CLOCKED_OUT', `Clocked in on ${r.clockIn.toLocaleString('en-IN')} and never clocked out.`, r.name, 'Enter the clock-out time.')) };
  }
  if (checkType === 'reservations') {
    const late = await prisma.reservation.findMany({ where: { propertyId, deletedAt: null, status: { in: ['CONFIRMED', 'PENDING'] }, arrivalDate: { lt: startOfBusinessDay() } }, orderBy: { arrivalDate: 'asc' }, take: 100, select: { bookingNo: true, status: true, arrivalDate: true, departureDate: true, totalAmount: true, advanceAmount: true } });
    return { data: late, count: late.length, context: 'Bookings whose arrival date has passed without check-in.', issues: late.map((r) => issue('warning', 'NOT_ARRIVED', `Arrival was ${r.arrivalDate.toLocaleDateString('en-IN')}; still ${r.status}.`, r.bookingNo, 'Check the guest in, or mark as no-show or cancelled.')) };
  }
  return null;
}
