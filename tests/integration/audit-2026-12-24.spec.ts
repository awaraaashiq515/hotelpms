/**
 * Regression tests for the audit of 24 December 2026: AI features, GST and reports.
 * The real route handlers run against the test database. Only the login and Google's
 * AI service are replaced; the fake AI refuses the models Google has shut down.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignJWT } from 'jose';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getJwtKey } from '@/lib/jwt-secret';
import { api, current, day, Hotel, makeHotel, signIn } from '../helpers/audit-hotel';

const ai = vi.hoisted(() => ({ calls: [] as { key: string; model: string; content: any }[], reply: '{}' }));
vi.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: class {
    constructor(private key: string) {}
    getGenerativeModel({ model }: { model: string }) {
      return {
        generateContent: async (content: any) => {
          ai.calls.push({ key: this.key, model, content });
          if (/^gemini-(1\.|2\.0)/.test(model)) throw Object.assign(new Error(`[404 Not Found] models/${model} is not found`), { status: 404 });
          return { response: { text: () => ai.reply } };
        },
      };
    }
  },
}));
vi.mock('@/lib/session', async (orig) => ({ ...(await orig<any>()), getSession: async () => current.session }));

import * as concierge from '@/app/api/hotel/ai-concierge/route';
import * as guestChat from '@/app/api/room-portal/chat/route';
import * as review from '@/app/api/room-portal/feedback/ai-generate/route';
import * as aiSettings from '@/app/api/admin/settings/ai/route';
import * as blog from '@/app/api/ai/blog-generate/route';
import * as errorCheck from '@/app/api/ai/error-check/route';
import * as scanMenu from '@/app/api/ai/scan-menu/route';
import * as saveMenu from '@/app/api/ai/scan-menu/save/route';
import * as security from '@/app/api/admin/security-monitor/route';
import * as whatsapp from '@/app/api/webhooks/whatsapp/route';
import * as reports from '@/app/api/hotel/reports/generate/route';
import * as revenue from '@/app/api/hotel/revenue/route';
import * as taxReport from '@/app/api/reports/tax/route';
import * as gstGenerate from '@/app/api/gst/generate/route';

const db = prisma as any;
const setKey = (value: string | null) => value === null
  ? db.systemSetting.deleteMany({ where: { key: 'GEMINI_API_KEY' } })
  : db.systemSetting.upsert({ where: { key: 'GEMINI_API_KEY' }, update: { value }, create: { key: 'GEMINI_API_KEY', value } });

/** A guest staying in room `i` of the hotel, and their room-tablet login. */
async function stay(h: Hotel, i: number, over: { status?: string; nights?: number; total?: number; company?: string; from?: number } = {}) {
  const n = over.nights ?? 2, from = over.from ?? 0, id = `res-${h.t}-${i}-${Math.random().toString(36).slice(2, 7)}`;
  await db.reservation.create({ data: { id, propertyId: h.prop, guestId: h.guests[i], bookingNo: id, arrivalDate: new Date(day(from)), departureDate: new Date(day(from + n)), adults: 1, children: 0, roomTypeId: h.roomType, assignedRoomId: h.rooms[i], status: over.status ?? 'CHECKED_IN', totalAmount: over.total ?? 9000, companyName: over.company } });
  if ((over.status ?? 'CHECKED_IN') === 'CHECKED_IN') await db.checkIn.create({ data: { reservationId: id, guestId: h.guests[i], roomId: h.rooms[i], checkedInAt: new Date(day(from)), expectedCheckoutAt: new Date(day(from + n)), status: 'ACTIVE' } });
  const token = await new SignJWT({ type: 'ROOM_PORTAL', guestId: h.guests[i], roomId: h.rooms[i], reservationId: id, propertyId: h.prop }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('1h').sign(getJwtKey());
  return { id, auth: { authorization: `Bearer ${token}` } };
}
const say = (auth: any, message: string) => api(guestChat.POST, 'POST', { message }, '', undefined, auth);
const report = async (reportId: string, over: any = {}) => (await api(reports.POST, 'POST', { reportId, timeRange: '30d', ...over })).json.data;

let A: Hotel, B: Hotel;
beforeAll(async () => { A = await makeHotel(); B = await makeHotel(); }, 60_000);
beforeEach(async () => {
  ai.calls.length = 0; ai.reply = '{}';
  delete process.env.GEMINI_API_KEY; delete process.env.GOOGLE_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  await setKey(null);
});

describe('[AI-CHAT] room concierge', () => {
  it('[AI-01] a guest sees only the chat of their own stay', async () => {
    const other = await stay(B, 0), before = await stay(A, 0, { status: 'CHECKED_OUT' }), now = await stay(A, 0);
    await say(other.auth, 'secret of another hotel'); // same room number, 101
    await say(before.auth, 'secret of the guest before');
    await say(now.auth, 'need towels');
    const chat = JSON.stringify((await api(guestChat.GET, 'GET', undefined, '', undefined, now.auth)).json);
    expect(chat).toContain('need towels');
    expect(chat).not.toContain('secret');
  });

  it('[AI-02] ordinary words do not raise false tickets, and a greeting does not hide a request', async () => {
    const g = await stay(A, 1);
    const count = () => Promise.all([db.maintenanceTicket.count({ where: { propertyId: A.prop, roomId: A.rooms[1] } }), db.housekeepingTask.count({ where: { propertyId: A.prop, roomId: A.rooms[1] } })]);
    await say(g.auth, 'What places can I visit, and is there a table for dinner?'); // "ac" and "tab" inside other words
    expect(await count()).toEqual([0, 0]);
    await say(g.auth, 'Hi, I need towels please');
    expect(await count()).toEqual([0, 1]);
    const r = await say(g.auth, 'AC not working');
    expect(await count()).toEqual([1, 1]);
    const ticket = await db.maintenanceTicket.findFirst({ where: { roomId: A.rooms[1] } });
    expect(r.json.aiMessage.action.ticketNo).toBe(ticket.ticketNo);
  });

  it('[AI-03] an emergency alerts the desk as urgent and tells the guest to call 112', async () => {
    const g = await stay(A, 2);
    const r = await say(g.auth, 'please call a doctor, my father has chest pain');
    expect(r.json.aiMessage.content).toContain('112');
    expect(await db.notification.count({ where: { propertyId: A.prop, priority: 'URGENT' } })).toBe(1);
  });

  it('[AI-04] answers come from the hotel, never from an invented resort', async () => {
    const g = await stay(A, 3);
    await db.property.update({ where: { id: A.prop }, data: { hotelWifiName: 'RealNet', hotelWifiPassword: 'real-pass-1' } });
    const wifi = (await say(g.auth, 'wifi password?')).json.aiMessage.content;
    expect(wifi).toContain('RealNet');
    const all = [wifi, ...(await Promise.all(['spa timings', 'taxi to airport', 'hello', 'what to see nearby'].map(async (m) => (await say(g.auth, m)).json.aiMessage.content)))].join(' ');
    expect(all).not.toMatch(/OrderMint Grand|Spice Garden|₹|Sanctuary|minutes/);
  });

  it('[AI-05] the staff screen shows real guests only, and saved hotel details stay saved', async () => {
    signIn(B);
    const list = (await api(concierge.GET, 'GET')).json;
    expect(list.sessions.map((s: any) => s.guest).join()).not.toMatch(/Priya Mehta|Ramesh Sharma|John Smith|Ananya Roy/);
    expect(list.sessions).toHaveLength(1);
    await api(concierge.PATCH, 'PATCH', { action: 'SAVE_KNOWLEDGE', knowledgeSettings: { spaHours: '10 AM - 6 PM' } });
    expect((await api(concierge.GET, 'GET')).json.knowledge.spaHours).toBe('10 AM - 6 PM');
    signIn(A);
    expect((await api(concierge.GET, 'GET')).json.knowledge.spaHours).not.toBe('10 AM - 6 PM');
  });

  it('[AI-06] a staff reply goes to the guest staying now, and fails for an empty room', async () => {
    const old = await stay(A, 4, { status: 'CHECKED_OUT' });
    await say(old.auth, 'message of the old guest');
    const now = await stay(A, 4);
    signIn(A);
    expect((await api(concierge.POST, 'POST', { action: 'STAFF_MESSAGE', roomNumber: '105', message: 'for you only' })).status).toBe(200);
    expect(JSON.stringify((await api(guestChat.GET, 'GET', undefined, '', undefined, now.auth)).json)).toContain('for you only');
    expect(await db.roomPortalActivityLog.count({ where: { reservationId: old.id, details: { contains: 'for you only' } } })).toBe(0);
    expect((await api(concierge.POST, 'POST', { action: 'STAFF_MESSAGE', roomNumber: '112', message: 'nobody here' })).status).toBe(404);
  });
});

describe('[AI-KEY] the saved key and current models are used', () => {
  it('[AI-07] blog writing uses the key saved on the admin screen', async () => {
    await setKey('saved-key'); ai.reply = '```json\n{"title":"T"}\n```';
    signIn(A, 'SUPER_ADMIN');
    const r = await api(blog.POST, 'POST', { topic: 'hotels', type: 'blog' });
    expect(r.json.data?.title).toBe('T');
    expect(ai.calls[0].key).toBe('saved-key');
  });

  it('[AI-08] the review writer reaches a live model, needs a guest login, and is honest', async () => {
    const g = await stay(A, 5), body = { ratings: { overall: 1, cleanliness: 1, food: 1, service: 1 }, hotelName: 'H' };
    expect((await api(review.POST, 'POST', body)).status).toBe(401);
    const bad = (await api(review.POST, 'POST', body, '', undefined, g.auth)).json.reviewText;
    expect(bad).not.toMatch(/exceptional|5-star|top-tier/i);
    await setKey('saved-key'); ai.reply = 'Written by AI';
    expect((await api(review.POST, 'POST', body, '', undefined, g.auth)).json.reviewText).toBe('Written by AI');
  });

  it('[AI-09] a hotel cannot read or replace the platform AI key', async () => {
    await setKey('platform-key');
    signIn(A, 'RESTAURANTS_ADMIN');
    expect(JSON.stringify((await api(aiSettings.GET, 'GET')).json)).not.toContain('platform-key');
    await api(aiSettings.POST, 'POST', { geminiApiKey: 'mine' });
    expect((await db.systemSetting.findUnique({ where: { key: 'GEMINI_API_KEY' } })).value).toBe('platform-key');
  });
});

describe('[AI-CHK] checks and tools', () => {
  it('[AI-10] the AI check finds real problems in this hotel, with or without an AI key', async () => {
    await db.inventoryItem.create({ data: { propertyId: A.prop, name: 'Rice', currentQuantity: -2, minThreshold: 5 } });
    await db.inventoryItem.create({ data: { propertyId: B.prop, name: 'Hidden item', currentQuantity: -9, minThreshold: 5 } });
    signIn(A);
    const r = (await api(errorCheck.POST, 'POST', { checkType: 'inventory' })).json.data;
    expect(r.isHealthy).toBe(false);
    expect(JSON.stringify(r)).toContain('Rice');
    expect(JSON.stringify(r)).not.toContain('Hidden item');
  });

  it('[AI-11] a menu photo is read without the scanner on the developer\'s computer; liquor carries no GST', async () => {
    await setKey('saved-key');
    ai.reply = JSON.stringify({ categories: [{ category_name: 'Bar', items: [{ name: 'Beer', price: 300, is_alcohol: true }, { name: 'Paneer Tikka', price: '₹ 220', half_price: 130 }] }] });
    signIn(A);
    const form = new FormData();
    form.append('file', new File([new Uint8Array([1, 2, 3])], 'menu.jpg', { type: 'image/jpeg' }));
    const res = await scanMenu.POST(new NextRequest('http://localhost/x', { method: 'POST', body: form }));
    const { categories } = (await res.json()).data;
    expect(categories[0].items[1]).toMatchObject({ name: 'Paneer Tikka', sellingPrice: 220, halfPrice: 130, taxRate: 5 });
    expect((await api(saveMenu.POST, 'POST', { categories })).status).toBe(201);
    expect(await db.product.findFirst({ where: { propertyId: A.prop, name: 'Beer' } })).toMatchObject({ taxRate: 0, taxType: 'NON_GST' });
    expect(await db.product.findFirst({ where: { propertyId: A.prop, name: 'Paneer Tikka' } })).toMatchObject({ taxRate: 5, taxType: 'EXCLUSIVE' });
  });

  it('[AI-12] "auto-fix" never marks an uncleaned room as clean', async () => {
    await db.room.update({ where: { id: A.rooms[10] }, data: { housekeepingStatus: 'DIRTY' } });
    signIn(A, 'SUPER_ADMIN');
    await api(security.POST, 'POST', { action: 'auto_fix', fixType: 'FIX_STUCK_ROOMS', targetId: A.rooms[10] });
    expect((await db.room.findUnique({ where: { id: A.rooms[10] } })).housekeepingStatus).toBe('DIRTY');
    expect(await db.housekeepingTask.count({ where: { roomId: A.rooms[10], status: 'PENDING' } })).toBe(1);
  });
});

describe('[AI-WA] WhatsApp ordering', () => {
  const meta = (from: string, body: string, phoneId: string) => api(whatsapp.POST, 'POST', { entry: [{ changes: [{ value: { metadata: { display_phone_number: '15550001111', phone_number_id: phoneId }, messages: [{ from, text: { body } }] } }] }] });
  it('[AI-13] an order goes to the hotel whose number was used, and an unknown number to nobody', async () => {
    await db.property.update({ where: { id: B.prop }, data: { metaPhoneId: `ph-${B.t}` } });
    const from = `91${Date.now().toString().slice(-10)}`;
    await meta(from, 'add 2 dal', `ph-${B.t}`);
    await meta(from, 'checkout', `ph-${B.t}`);
    await meta(from, 'confirm', `ph-${B.t}`);
    const orders = await db.posOrder.findMany({ where: { deliveryPhone: from } });
    expect(orders.map((o: any) => o.propertyId)).toEqual([B.prop]);
    expect(orders[0].grandTotal).toBeCloseTo(420, 1);
    const stranger = `92${Date.now().toString().slice(-10)}`;
    await meta(stranger, 'add 1 dal', 'unknown-number');
    expect((await db.whatsAppSession.findUnique({ where: { phone: stranger } }))?.propertyId ?? null).toBeNull();
  });
  it('[AI-14] dish names with brackets do not break the bot; any "EAAP..." text is not a valid token', async () => {
    await db.product.create({ data: { name: 'Paneer (Half)', productType: 'FOOD', sellingPrice: 90, taxRate: 5, propertyId: B.prop, categoryId: `cat-${B.t}` } });
    expect((await meta(`93${Date.now().toString().slice(-10)}`, 'add 1 paneer (half)', `ph-${B.t}`)).status).toBe(200);
    expect((await api(whatsapp.GET, 'GET', undefined, '?hub.mode=subscribe&hub.verify_token=EAAPanything&hub.challenge=1')).status).toBe(403);
  });
});

describe('[RPT] reports are counted from records', () => {
  let E: Hotel;
  beforeAll(async () => { E = await makeHotel(); });

  it('[RPT-A1] a hotel with no business gets zeros, not invented figures', async () => {
    signIn(E);
    for (const id of ['r1', 'r2', 'r5', 'r6', 'r7', 'r8', 'r9', 'r10', 'r11', 'r12', 'r13', 'r14', 'r15', 'r16', 'r17', 'r18']) {
      const d = await report(id);
      const text = JSON.stringify(d.rows);
      expect(text, id).not.toMatch(/Rajesh Sharma|Vikram Malhotra|Ramesh Kumar|Ankit Verma|Grand Palace|CLOSED & BALANCED|fragrance/);
      for (const row of d.rows) for (const [i, c] of row.entries()) {
        if (typeof c === 'number' && !/Total Rooms|Days in Period/.test(d.headers[i])) expect(c, `${id} ${d.headers[i]}`).toBeCloseTo(0);
      }
    }
    const rev = (await api(revenue.GET, 'GET')).json.data;
    expect(rev.channelBreakdown).toEqual([]);
    expect(rev.metrics).toMatchObject({ adr: 0, roomRevenue: 0, avgLengthOfStay: 0 });
  });

  it('[RPT-A2] income, occupancy and channels match what was recorded', async () => {
    const F = await makeHotel();
    signIn(F);
    const s = await stay(F, 0, { from: -3, nights: 3, total: 9000, company: 'Booking.com' });
    await db.checkIn.updateMany({ where: { reservationId: s.id }, data: { status: 'CHECKED_OUT' } });
    const ci = await db.checkIn.findFirst({ where: { reservationId: s.id } });
    await db.checkOut.create({ data: { checkInId: ci.id, checkedOutAt: new Date(), finalBillAmount: 9450, settlementStatus: 'SETTLED' } });
    const folio = await db.folio.create({ data: { reservationId: s.id, guestId: F.guests[0], folioNo: `F-${F.t}`, status: 'CLOSED' } });
    await db.folioTransaction.create({ data: { folioId: folio.id, txnType: 'DEBIT', sourceModule: 'ROOM_RENT', debitAmount: 9000, netAmount: 9000 } });
    await db.folioTransaction.create({ data: { folioId: folio.id, txnType: 'DEBIT', sourceModule: 'GST', debitAmount: 450, netAmount: 450 } });
    await db.posOrder.create({ data: { propertyId: F.prop, outletId: F.outlet, orderNo: `O-${F.t}`, orderType: 'DINE_IN', status: 'SETTLED', subtotal: 200, taxAmount: 10, grandTotal: 210 } });
    await db.expense.create({ data: { propertyId: F.prop, expenseNo: `E-${F.t}`, amount: 1200, paymentMode: 'CASH' } });

    const r1 = await report('r1', { timeRange: 'today' });
    expect(r1.rows[0].slice(2)).toEqual([9000, 200, 0, 0, 9200]);
    const r2 = await report('r2', { timeRange: 'today' });
    expect(r2.summaryCards.map((c: any) => c.value)).toEqual(['₹9,200', '₹1,200', '₹8,000']);
    const r6 = await report('r6', { timeRange: '7d' });
    expect(r6.rows.map((r: any) => r[3])).toEqual([0, 0, 0, 1, 1, 1, 0]);
    expect(r6.rows[3].slice(4)).toEqual(['8%', 3000, 250]);
    expect((await report('r9', { timeRange: '7d' })).rows).toEqual([['Booking.com', 1, 3, 9000, '100%', 0, 9000]]);
  });

  it('[RPT-A3] a user without a hotel does not get every hotel\'s figures', async () => {
    current.session = { id: 'x', role: 'HOTEL_ADMIN', organizationId: null, propertyId: null };
    expect((await api(reports.POST, 'POST', { reportId: 'r1' })).status).toBe(400);
  });
});

describe('[GST] tax reports', () => {
  it('[GST-D1] a bill at 1 AM India time is in that day\'s tax report on a UTC server', async () => {
    const G = await makeHotel(); signIn(G);
    const at = new Date('2026-12-10T01:00:00+05:30');
    await db.posOrder.create({ data: { propertyId: G.prop, outletId: G.outlet, orderNo: `N-${G.t}`, orderType: 'DINE_IN', status: 'SETTLED', subtotal: 200, taxAmount: 10, grandTotal: 210, createdAt: at, items: { create: [{ productId: `pr-${G.t}-dal`, quantity: 1, unitPrice: 200, totalAmount: 200, taxAmount: 10 }] } } });
    const zone = process.env.TZ;
    process.env.TZ = 'UTC';
    try {
      const on = async (d: string) => (await api(taxReport.GET, 'GET', undefined, `?propertyId=${G.prop}&startDate=${d}&endDate=${d}`)).json.data.summary.totalTax;
      expect([await on('2026-12-09'), await on('2026-12-10')]).toEqual([0, 10]);
    } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
    const r3 = await report('r3', { timeRange: 'custom', startDate: '2026-12-10', endDate: '2026-12-10' });
    expect(r3.rows[0][1]).toBe('2026-12-10');
  });

  it('[GST-D2] an order taken on the 31st and billed after midnight is filed in the month of the bill', async () => {
    const G = await makeHotel(); signIn(G);
    const o = await db.posOrder.create({ data: { propertyId: G.prop, outletId: G.outlet, orderNo: `M-${G.t}`, orderType: 'DINE_IN', status: 'SETTLED', subtotal: 200, taxAmount: 10, grandTotal: 210, createdAt: new Date('2026-10-31T23:50:00+05:30'), items: { create: [{ productId: `pr-${G.t}-dal`, quantity: 1, unitPrice: 200, totalAmount: 200, taxAmount: 10 }] } } });
    const inv = { propertyId: G.prop, subtotal: 200, taxAmount: 10, totalAmount: 210, paymentStatus: 'PAID' };
    await db.invoice.create({ data: { ...inv, invoiceNo: `PJ/26-27/${G.t.slice(0, 3)}00001`, posOrderId: o.id, invoiceStatus: 'ISSUED', invoiceDate: new Date('2026-11-01T00:10:00+05:30') } });
    const file = async (month: string) => (await api(gstGenerate.POST, 'POST', { month, year: '2026' })).json.data;
    expect((await file('10')).summary.totalInvoices).toBe(0);
    expect((await file('11')).summary).toMatchObject({ totalInvoices: 1, totalTaxableValue: 200 });
  });
});
