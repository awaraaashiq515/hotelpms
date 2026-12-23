/**
 * Regression tests for the bugs fixed in the December 2026 audit.
 * They run the real route handlers against the test database, including at the same moment.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { prisma } from '@/lib/prisma';
import { businessDate } from '@/lib/time';
import { api, current, day, Hotel, makeHotel, signIn } from '../helpers/audit-hotel';

vi.mock('@/lib/session', async (orig) => ({ ...(await orig<any>()), getSession: async () => current.session }));
vi.mock('@/lib/whatsapp', async (orig) => ({ ...(await orig<any>()), sendMetaWhatsAppTemplate: async () => null, sendWhatsAppMessage: async () => null }));
vi.mock('@/lib/mail', async (orig) => ({ ...(await orig<any>()), sendBookingConfirmationEmail: async () => null }));

import { executeNightAudit } from '@/lib/hotel/night-audit-runner';
import { getHotelBusinessDate } from '@/lib/hotel/room-status-service';
import * as bookings from '@/app/api/hotel/bookings/route';
import * as checkin from '@/app/api/hotel/checkin/route';
import * as checkout from '@/app/api/hotel/checkout/route';
import * as folios from '@/app/api/hotel/folios/route';
import * as pos from '@/app/api/orders/checkout/route';
import * as save from '@/app/api/orders/save/route';
import * as refund from '@/app/api/invoices/[id]/refund/route';
import * as users from '@/app/api/users/route';
import * as staffMembers from '@/app/api/staff-members/route';
import * as adminUsers from '@/app/api/admin/users/route';
import * as housekeeping from '@/app/api/housekeeping-rooms/route';
import * as tables from '@/app/api/tables/route';
import * as taxReport from '@/app/api/reports/tax/route';
import * as dailyReport from '@/app/api/hotel/daily-report/route';
import * as stockItems from '@/app/api/inventory/stock-items/route';
import * as driver from '@/app/api/public/driver/route';
import * as handovers from '@/app/api/admin/handovers/route';
import * as archive from '@/app/api/backup/billing/download/route';
import * as captain from '@/app/api/captain-portal/overview/route';
import * as roomConfig from '@/app/api/room-portal/config/route';
import * as wifi from '@/app/api/hotel/wifi/authenticate/route';
import * as qrOrder from '@/app/api/public/order/place/route';

let A: Hotel, B: Hotel;
beforeAll(async () => { A = await makeHotel(); B = await makeHotel(); }, 60_000);

const book = (h: Hotel, i: number, over: any = {}) => api(bookings.POST, 'POST', {
  propertyId: h.prop, guestId: h.guests[i], arrivalDate: day(0), departureDate: day(2), adults: 1, children: 0,
  roomTypeId: h.roomType, assignedRoomId: h.rooms[i], totalAmount: 9000, advanceAmount: 0, ...over,
});
const arrive = (h: Hotel, reservationId: string | null, room: number, guest = room, over: any = {}) => api(checkin.POST, 'POST', {
  propertyId: h.prop, reservationId, guestId: h.guests[guest], roomId: h.rooms[room], expectedCheckoutAt: day(2),
  idType: 'PASSPORT', idNumber: 'TEST12345', mobile: '9000000001', ...over,
});
const leave = (checkInId: string, over: any = {}) => api(checkout.POST, 'POST', { checkInId, ...over });
const bill = (h: Hotel, items: any[], over: any = {}) => api(pos.POST, 'POST', { items, paymentModeId: `pm-${h.t}-CASH`, orderType: 'TAKEAWAY', ...over });
const dish = (h: Hotel, k: string, quantity: number, sellingPrice: number) => ({ id: `pr-${h.t}-${k}`, name: k, quantity, sellingPrice });
const stays = (reservationId: string) => prisma.checkIn.findMany({ where: { reservationId }, orderBy: { checkedInAt: 'asc' } });
const together = <T,>(n: number, fn: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => fn(i)));

describe('[AUD-PMS] stay', () => {
  it('[AUD-PMS-01] five checkout presses give one invoice and one payment', async () => {
    signIn(A, 'HOTEL_RECEPTIONIST');
    const id = (await book(A, 0, { advanceAmount: 2000 })).json.data.id;
    expect((await arrive(A, id, 0)).status).toBe(201);
    expect((await arrive(A, id, 1, 0)).status).toBeGreaterThanOrEqual(400); // same booking, second room
    const [ci] = await stays(id);
    const refused = await leave(ci.id);
    expect(refused.status).toBe(400);
    expect(refused.json.amountToCollect).toBe(7450); // 9,000 + 5% - 2,000
    const all = await together(5, () => leave(ci.id, { paymentAmount: 7450 }));
    expect(all.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409]);
    const invoices = await prisma.invoice.findMany({ where: { folio: { reservationId: id } } });
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({ totalAmount: 9450, taxAmount: 450, subtotal: 9000, paymentStatus: 'PAID' });
    const late = await api(folios.POST, 'POST', { folioId: invoices[0].folioId, txnType: 'DEBIT', description: 'late', amount: 100 });
    expect(late.status).toBe(400); // closed bill
  });

  it('[AUD-PMS-02] a booking of two rooms: rent once, both rooms kept, one invoice when the last room leaves', async () => {
    signIn(A, 'HOTEL_RECEPTIONIST');
    const id = (await book(A, 2, { totalAmount: 18000, rooms: [2, 3].map((i) => ({ roomId: A.rooms[i], ratePerNight: 4500 })) })).json.data.id;
    expect((await arrive(A, id, 2)).status).toBe(201);
    expect((await arrive(A, id, 3, 2)).status).toBe(201);
    expect((await prisma.reservationRoom.findMany({ where: { reservationId: id } })).map((r) => r.roomId).sort()).toEqual([A.rooms[2], A.rooms[3]].sort());
    const rent = await prisma.folioTransaction.aggregate({ where: { folio: { reservationId: id }, sourceModule: 'ROOM_RENT' }, _sum: { debitAmount: true } });
    expect(rent._sum.debitAmount).toBe(18000);
    const [first, second] = await stays(id);
    const one = await leave(first.id);
    expect(one.status).toBe(200);
    expect(one.json.data.groupBillOpen).toBe(true);
    expect((await prisma.reservation.findUnique({ where: { id } }))?.status).toBe('CHECKED_IN');
    expect((await leave(second.id)).json.amountToCollect).toBe(18900);
    expect((await leave(second.id, { paymentAmount: 18900 })).status).toBe(200);
    expect((await prisma.reservation.findUnique({ where: { id } }))?.status).toBe('CHECKED_OUT');
    const invoices = await prisma.invoice.findMany({ where: { folio: { reservationId: id } } });
    expect(invoices.map((i) => i.totalAmount)).toEqual([18900]);
  });

  it('[AUD-PMS-03] cancelled bookings cannot be checked in; one room takes one guest at a time', async () => {
    signIn(A, 'HOTEL_RECEPTIONIST');
    const id = (await book(A, 4)).json.data.id;
    await prisma.reservation.update({ where: { id }, data: { status: 'CANCELLED' } });
    expect((await arrive(A, id, 4)).status).toBe(409);
    const walkIns = await together(5, (i) => arrive(A, null, 5, i));
    expect(walkIns.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await prisma.checkIn.count({ where: { roomId: A.rooms[5], status: 'ACTIVE' } })).toBe(1);
    const row = await prisma.reservationRoom.findFirst({ where: { roomId: A.rooms[5] } });
    expect(row?.ratePerNight).toBe(4500); // no typed rate: the room type's price, not 1,000
  });

  it('[AUD-PMS-04] "book and check in now" puts rent and advance on the bill', async () => {
    signIn(A, 'HOTEL_RECEPTIONIST');
    const r = await book(A, 6, { advanceAmount: 1000, checkInImmediately: true, idType: 'PASSPORT', idNumber: 'TEST9999', mobile: '9000000017' });
    const [ci] = await stays(r.json.data.id);
    expect((await leave(ci.id)).json.amountToCollect).toBe(8450);
  });

  it('[AUD-PMS-05] eight desks booking one room for the same nights: one booking', async () => {
    signIn(A, 'HOTEL_RECEPTIONIST');
    const all = await together(8, (i) => book(A, 7, { guestId: A.guests[i], arrivalDate: day(20), departureDate: day(21) }));
    expect(all.filter((r) => r.status < 300)).toHaveLength(1);
  });

  it('[AUD-PMS-07] two overstayed nights are charged as two, whatever hour the stay was typed in', async () => {
    signIn(A, 'HOTEL_RECEPTIONIST');
    const r = await book(A, 8, { checkInImmediately: true, idType: 'PASSPORT', idNumber: 'TEST9999', mobile: '9000000016' });
    const id = r.json.data.id;
    // Due out two hotel days ago at 02:00 India time, which is still the day before in UTC
    const { dateString } = getHotelBusinessDate();
    const at = (daysAgo: number) => new Date(new Date(`${dateString}T02:00:00+05:30`).getTime() - daysAgo * 864e5);
    await prisma.reservation.update({ where: { id }, data: { arrivalDate: at(3), departureDate: at(2) } });
    await prisma.checkIn.updateMany({ where: { reservationId: id }, data: { checkedInAt: at(3) } });
    const nights = () => prisma.folioTransaction.count({ where: { folio: { reservationId: id }, description: { startsWith: 'Night Audit' } } });
    await executeNightAudit(A.prop, { action: 'POST_ROOM_RATES' });
    expect(await nights()).toBe(2);
    await executeNightAudit(A.prop, { action: 'POST_ROOM_RATES' });
    expect(await nights()).toBe(2);
  });
});

describe('[AUD-POS] restaurant bill', () => {
  it('[AUD-POS-01] settle pressed five times: one invoice, right total, number within 16 characters', async () => {
    signIn(A, 'WAITER');
    const items = [dish(A, 'dal', 2, 200), dish(A, 'thali', 1, 315), dish(A, 'water', 1, 20), dish(A, 'beer', 1, 300)];
    const saved = await api(save.POST, 'POST', { propertyId: A.prop, restaurantTableId: A.tables[0], items });
    const orderId = saved.json.data.order.id;
    signIn(A, 'POSSYSTEM');
    await together(5, () => bill(A, items, { orderId, restaurantTableId: A.tables[0], orderType: 'DINE_IN' }));
    const invoices = await prisma.invoice.findMany({ where: { posOrderId: orderId } });
    expect(invoices).toHaveLength(1);
    expect(invoices[0].totalAmount).toBeCloseTo(420 + 315 + 23.6 + 300, 2);
    expect(invoices[0].taxAmount).toBeCloseTo(20 + 15 + 3.6, 2);
    expect(invoices[0].invoiceNo.length).toBeLessThanOrEqual(16);
    expect((await bill(A, items, { orderId })).status).toBe(409);
  });

  it('[AUD-POS-02] ten bills at once get ten consecutive numbers', async () => {
    signIn(A, 'POSSYSTEM');
    const all = await together(10, () => bill(A, [dish(A, 'dal', 1, 200)]));
    const serials = all.map((r) => Number(r.json.data.invoice.invoiceNo.split('/').pop())).sort((a, b) => a - b);
    expect(serials).toEqual(Array.from({ length: 10 }, (_, i) => serials[0] + i));
  });

  it('[AUD-POS-03] the cashier and the guest cannot change menu prices; bad quantities are refused', async () => {
    signIn(A, 'POSSYSTEM');
    const cheap = await bill(A, [dish(A, 'dal', 1, 1)]);
    expect(cheap.status >= 400 || cheap.json.data.grandTotal === 210).toBe(true);
    for (const items of [[dish(A, 'dal', -1, 200)], [dish(A, 'dal', 1, -200)], []]) expect((await bill(A, items)).status).toBe(400);
    signIn(null);
    await api(qrOrder.POST, 'POST', { tableId: A.tables[1], propertyId: A.prop, customerName: 'A', customerPhone: '9999999999', items: [{ productId: `pr-${A.t}-dal`, id: `pr-${A.t}-dal`, name: 'dal', quantity: 1, unitPrice: 1 }] });
    const lines = await prisma.posOrderItem.findMany({ where: { posOrder: { restaurantTableId: A.tables[1] } } });
    expect(lines.every((l) => l.unitPrice === 200)).toBe(true);
  });

  it('[AUD-POS-04] an offline bill sent by two replayers at once is booked once', async () => {
    signIn(A, 'POSSYSTEM');
    const all = await together(4, () => bill(A, [dish(A, 'dal', 3, 200)], { clientRequestId: `offline-${A.t}` }));
    expect(new Set(all.map((r) => r.json.data.invoice.id)).size).toBe(1);
  });

  it('[AUD-POS-05] card money goes to the bank account, cash to the cash box', async () => {
    signIn(A, 'POSSYSTEM');
    const r = await bill(A, [dish(A, 'dal', 1, 200)], { paymentModeId: `pm-${A.t}-CARD` });
    const p = await prisma.payment.findFirst({ where: { propertyId: A.prop, paymentModeId: `pm-${A.t}-CARD` } });
    expect(r.status).toBeLessThan(300);
    expect(p?.paidToAccountId).toBe(`acc-${A.t}-BANK`);
  });

  it('[AUD-POS-06] five refund presses pay back once; a waiter cannot refund', async () => {
    signIn(A, 'POSSYSTEM');
    const id = (await bill(A, [dish(A, 'dal', 1, 200)])).json.data.invoice.id;
    signIn(A, 'WAITER');
    expect((await api(refund.POST, 'POST', { reason: 't' }, '', { id })).status).toBe(403);
    signIn(A);
    await together(5, () => api(refund.POST, 'POST', { reason: 't' }, '', { id }));
    const back = await prisma.payment.findMany({ where: { sourceModule: 'INVOICE_REFUND', sourceRefId: id } });
    expect(back.map((p) => p.amount)).toEqual([-210]);
    expect(await prisma.creditNote.count({ where: { invoiceId: id } })).toBe(1);
  });
});

describe('[AUD-REP] reports', () => {
  const today = businessDate(); // the India date: the UTC date is yesterday until 5:30 AM
  const q = (h: Hotel) => `?propertyId=${h.prop}&startDate=${today}&endDate=${today}&date=${today}`;

  it('[AUD-REP-01] food on a room bill is counted once in sales and tax', async () => {
    signIn(B, 'HOTEL_RECEPTIONIST');
    const id = (await book(B, 0, { departureDate: day(1), totalAmount: 4500 })).json.data.id;
    await arrive(B, id, 0, 0, { expectedCheckoutAt: day(1) });
    const folio = await prisma.folio.findFirst({ where: { reservationId: id } });
    signIn(B, 'POSSYSTEM');
    const food = await bill(B, [dish(B, 'dal', 1, 200)], { paymentModeId: 'PAY_LATER', orderType: 'ROOM_SERVICE', roomId: B.rooms[0], folioId: folio!.id, guestId: B.guests[0] });
    await bill(B, [dish(B, 'thali', 1, 315)]);
    signIn(B, 'HOTEL_RECEPTIONIST');
    const [ci] = await stays(id);
    expect((await leave(ci.id)).json.amountToCollect).toBe(4935);
    expect((await leave(ci.id, { paymentAmount: 4935 })).status).toBe(200);
    expect((await prisma.invoice.findUnique({ where: { id: food.json.data.invoice.id } }))?.paymentStatus).toBe('PAID');

    signIn(B);
    const tax = (await api(taxReport.GET, 'GET', undefined, q(B))).json.data.summary;
    expect(tax.totalTaxable).toBeCloseTo(4500 + 200 + 300, 1);
    expect(tax.totalTax).toBeCloseTo(225 + 10 + 15, 1);
    const daily = (await api(dailyReport.GET, 'GET', undefined, q(B))).json.data.salesSummary;
    expect(daily.taxDetail.total.today).toBeCloseTo(250, 1);
    expect(daily.totalRevenue.today).toBeCloseTo(4500 + 210 + 315, 1);
  });
});

describe('[AUD-SEC] access', () => {
  it('[AUD-SEC-01] nobody can give a role above their own, or in another hotel', async () => {
    signIn(A);
    const role = async (name: string) => (await prisma.role.upsert({ where: { name }, update: {}, create: { name, description: name } })).id;
    const mk = (roleId: string, mail: string, over = {}) => api(users.POST, 'POST', { roleId, fullName: 'Test Person', email: `${mail}-${A.t}@example.invalid`, password: 'Test-only-9x', ...over });
    expect((await mk(await role('SUPER_ADMIN'), 'x1')).status).toBe(403);
    expect([400, 403]).toContain((await mk(await role('HOTEL_ADMIN'), 'x2', { organizationId: B.org, propertyId: B.prop })).status);
    signIn(A, 'HOTEL_RECEPTIONIST');
    const mail = `x3-${A.t}@example.invalid`;
    await api(staffMembers.POST, 'POST', { name: 'E', designation: 'SUPER_ADMIN', phone: '9000000099', email: mail, password: 'Test-only-9x', createLogin: true, propertyId: A.prop });
    expect((await prisma.user.findFirst({ where: { email: mail }, include: { role: true } }))?.role?.name).not.toBe('SUPER_ADMIN');
  });

  it('[AUD-SEC-02] one hotel cannot read or change another hotel', async () => {
    signIn(A, 'HOTEL_RECEPTIONIST');
    expect((await api(housekeeping.GET, 'GET', undefined, `?propertyId=${B.prop}`)).status).toBe(403);
    expect((await api(housekeeping.PATCH, 'PATCH', { roomId: B.rooms[1], housekeepingStatus: 'DIRTY' })).status).toBe(404);
    expect((await api(tables.GET, 'GET', undefined, `?propertyId=${B.prop}`)).status).toBe(403);
    expect((await api(stockItems.GET, 'GET', undefined, `?propertyId=${B.prop}`)).status).toBe(403);
    signIn(null);
    expect((await api(stockItems.GET, 'GET', undefined, `?propertyId=${B.prop}`)).status).toBe(401);
    signIn(A, 'WAITER');
    expect((await api(save.POST, 'POST', { propertyId: A.prop, restaurantTableId: B.tables[2], items: [dish(A, 'dal', 1, 200)] })).status).toBeGreaterThanOrEqual(400);
  });

  it('[AUD-SEC-03] staff lists never contain password, 2FA or PIN data', async () => {
    signIn(A);
    const text = JSON.stringify([(await api(adminUsers.GET, 'GET')).json, (await api(users.GET, 'GET')).json]);
    for (const secret of ['passwordHash', 'twoFactorSecret', 'posPin', 'fcmToken']) expect(text).not.toContain(`"${secret}"`);
  });

  it('[AUD-SEC-04] the rider service never acts on an id sent by the phone, and never returns secrets', async () => {
    signIn(null);
    const admin = `HOTEL_ADMIN-${B.t}`;
    for (const body of [
      { action: 'update-duty', driverId: admin, status: 'online' },
      { action: 'update-location', driverId: admin, lat: 1, lng: 1 },
      { action: 'update-profile', driverId: admin, propertyId: A.prop },
      { action: 'earnings', driverId: `DELIVERY_RIDER-${B.t}` },
    ]) expect((await api(driver.POST, 'POST', body)).status).toBe(401);
    expect((await prisma.user.findUnique({ where: { id: admin } }))?.propertyId).toBe(B.prop);
    for (const q of ['active-orders', 'order-history']) expect((await api(driver.GET, 'GET', undefined, `?action=${q}&driverId=DELIVERY_RIDER-${B.t}`)).status).toBe(401);
    expect((await api(driver.GET, 'GET', undefined, '?action=list-drivers')).status).toBe(401);
  });

  it('[AUD-SEC-05] a signed-in rider delivers an order of their own company once, with a GST bill', async () => {
    const bcrypt = (await import('bcryptjs')).default;
    const id = `DELIVERY_RIDER-${A.t}`;
    await prisma.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash('Test-only-9x', 4) } });
    const login = await api(driver.POST, 'POST', { action: 'login', phoneOrEmail: `${id}@example.invalid`, password: 'Test-only-9x' });
    expect(login.status).toBe(200);
    const as = (body: any) => api(driver.POST, 'POST', body, '', undefined, { cookie: login.cookie });
    const mk = async (h: Hotel, n: string) => (await prisma.posOrder.create({ data: { orderNo: `D${n}-${h.t}`, propertyId: h.prop, outletId: h.outlet, orderType: 'DELIVERY', status: 'READY', subtotal: 200, taxAmount: 10, grandTotal: 210, items: { create: [{ productId: `pr-${h.t}-dal`, quantity: 1, unitPrice: 200, totalAmount: 200 }] } } as any })).id;
    const [mine, theirs] = [await mk(A, '1'), await mk(B, '2')];
    expect((await as({ action: 'accept-order', orderId: theirs })).status).toBe(404);
    expect((await as({ action: 'confirm-contactless', orderId: mine })).status).toBe(404); // not assigned yet
    expect((await as({ action: 'accept-order', orderId: mine })).status).toBe(200);
    const done = await together(4, () => as({ action: 'confirm-contactless', orderId: mine, paymentMethod: 'CASH' }));
    expect(done.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
    expect((await prisma.invoice.findMany({ where: { posOrderId: mine } })).map((i) => i.totalAmount)).toEqual([210]);
    await together(3, () => as({ action: 'submit-handover', amount: 210 }));
    expect(await prisma.riderCashHandover.count({ where: { riderId: id } })).toBe(1);
    const duty = await as({ action: 'update-duty', status: 'online' });
    expect(JSON.stringify(duty.json)).not.toContain('passwordHash');
    expect((await as({ action: 'update-profile', propertyId: B.prop })).status).toBe(403);
  });

  it('[AUD-SEC-06] backups, cash hand-overs, captain screen and Wi-Fi settings stay inside the hotel', async () => {
    signIn(null);
    expect((await api(archive.GET, 'GET', undefined, '?name=../../../../../home/user/package')).status).toBe(401);
    expect((await api(roomConfig.GET, 'GET', undefined, `?adminMode=true&propertyId=${B.prop}`)).status).toBe(401);
    signIn(A);
    expect((await api(archive.GET, 'GET', undefined, '?name=../../../../../home/user/package')).status).toBe(400);
    expect((await api(roomConfig.GET, 'GET', undefined, `?adminMode=true&propertyId=${B.prop}`)).status).toBe(403);
    expect((await api(captain.GET, 'GET', undefined, `?propertyCode=${B.code}`)).status).toBe(403);
    signIn(A, 'RESTAURANTS_ADMIN');
    expect((await api(handovers.GET, 'GET', undefined, `?propertyId=${B.prop}`)).status).toBe(403);
  });

  it('[AUD-PMS-06] a checked-in guest can sign in to the Wi-Fi with the password of the stay', async () => {
    signIn(A, 'HOTEL_RECEPTIONIST');
    await arrive(A, null, 9);
    const stay = await prisma.checkIn.findFirst({ where: { roomId: A.rooms[9], status: 'ACTIVE' }, include: { reservation: true } });
    const roomNumber = (await prisma.room.findUnique({ where: { id: A.rooms[9] } }))!.roomNumber;
    await prisma.reservation.update({ where: { id: stay!.reservationId! }, data: { wifiPassword: 'test-wifi-1', wifiStatus: 'ACTIVE' } });
    signIn(null);
    const ok = await api(wifi.POST, 'POST', { roomNumber, password: 'test-wifi-1', propertyCode: A.code });
    expect(ok.json.authenticated).toBe(true);
    expect((await api(wifi.POST, 'POST', { roomNumber, password: 'wrong', propertyCode: A.code })).json.authenticated).toBe(false);
  });
});
