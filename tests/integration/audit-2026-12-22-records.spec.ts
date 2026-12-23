/**
 * Regression tests for the December 2026 audit: records opened by id.
 * A signed-in owner of hotel A tries to use the records of hotel B, then the owner of B does the same.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { prisma } from '@/lib/prisma';
import { api, current, Hotel, makeHotel, signIn } from '../helpers/audit-hotel';

vi.mock('@/lib/session', async (orig) => ({ ...(await orig<any>()), getSession: async () => current.session }));

import * as category from '@/app/api/categories/[id]/route';
import * as categories from '@/app/api/categories/route';
import * as product from '@/app/api/products/[id]/route';
import * as customer from '@/app/api/customers/[id]/route';
import * as profile from '@/app/api/customers/[id]/profile/route';
import * as floor from '@/app/api/floors/[id]/route';
import * as expenseCategory from '@/app/api/expense-categories/[id]/route';
import * as orderPrint from '@/app/api/orders/[id]/print/route';
import * as orderStatus from '@/app/api/orders/[id]/status/route';
import * as housekeeping from '@/app/api/hotel/housekeeping/route';
import * as pricing from '@/app/api/hotel/revenue/pricing-rules/route';
import * as payrollSettings from '@/app/api/payroll-settings/route';
import * as reports from '@/app/api/hotel/reports/generate/route';
import * as demoData from '@/app/api/hotel/demo-data/route';
import * as settings from '@/app/api/setup/properties/[id]/route';
import * as tables from '@/app/api/tables/route';
import * as smartHotel from '@/app/api/hotel/smart-hotel/route';
import * as mailbox from '@/app/api/hotel/email-bookings/debug/route';
import * as queries from '@/app/api/hotel/queries/route';

let A: Hotel, B: Hotel;
const db = prisma as any;
beforeAll(async () => {
  A = await makeHotel(); B = await makeHotel();
  const t = B.t;
  await db.expenseCategory.create({ data: { id: `ec-${t}`, name: 'Fuel', propertyId: B.prop } });
  await db.posOrder.create({ data: { id: `ord-${t}`, orderNo: `O-${t}`, orderType: 'DINE_IN', status: 'PENDING', propertyId: B.prop, outletId: B.outlet, restaurantTableId: B.tables[0] } });
  await db.housekeepingTask.create({ data: { id: `hk-${t}`, propertyId: B.prop, roomId: B.rooms[0], taskType: 'CLEANING', status: 'PENDING' } });
  await db.dynamicPricingRule.create({ data: { id: `rule-${t}`, propertyId: B.prop, name: 'Weekend', ruleType: 'WEEKEND', condition: '{}', adjustment: 10 } });
}, 60_000);

describe('[AUD-SEC-11] records of another hotel', () => {
  it('[AUD-SEC-11] cannot be opened, changed or deleted by id, while the own hotel still can', async () => {
    const t = B.t;
    const calls: Array<[string, () => Promise<{ status: number }>]> = [
      ['read category', () => api(category.GET, 'GET', undefined, '', { id: `cat-${t}` })],
      ['rename category', () => api(category.PUT, 'PUT', { name: 'Mains 2' }, '', { id: `cat-${t}` })],
      ['read menu item', () => api(product.GET, 'GET', undefined, '', { id: `pr-${t}-dal` })],
      ['read customer', () => api(customer.GET, 'GET', undefined, '', { id: B.guests[0] })],
      ['read customer profile', () => api(profile.GET, 'GET', undefined, '', { id: B.guests[0] })],
      ['edit customer', () => api(customer.PUT, 'PUT', { firstName: 'Changed', lastName: 'T' }, '', { id: B.guests[0] })],
      ['delete customer', () => api(customer.DELETE, 'DELETE', undefined, '', { id: B.guests[11] })],
      ['rename floor', () => api(floor.PATCH, 'PATCH', { name: 'First' }, '', { id: `fl-${t}` })],
      ['rename expense category', () => api(expenseCategory.PUT, 'PUT', { name: 'Diesel' }, '', { id: `ec-${t}` })],
      ['print order', () => api(orderPrint.GET, 'GET', undefined, '', { id: `ord-${t}` })],
      ['change order status', () => api(orderStatus.PATCH, 'PATCH', { status: 'READY' }, '', { id: `ord-${t}` })],
      ['close housekeeping task', () => api(housekeeping.PUT, 'PUT', { id: `hk-${t}`, status: 'DONE' })],
      ['change room price rule', () => api(pricing.PUT, 'PUT', { id: `rule-${t}`, adjustment: -90 })],
      ['change payroll settings', () => api(payrollSettings.POST, 'POST', { propertyId: B.prop, salaryDisbursementDay: 9 })],
      ['add category', () => api(categories.POST, 'POST', { propertyId: B.prop, name: `New ${t}` })],
      ['read sales report', () => api(reports.POST, 'POST', { propertyId: B.prop, reportType: 'GST', startDate: '2026-12-01', endDate: '2026-12-31' })],
    ];
    signIn(A);
    for (const [name, call] of calls) expect([name, (await call()).status]).toEqual([name, 404]);
    expect((await db.guest.findUnique({ where: { id: B.guests[0] } })).firstName).toBe('Guest0');
    expect((await db.dynamicPricingRule.findUnique({ where: { id: `rule-${t}` } })).adjustment).toBe(10);
    expect((await db.posOrder.findUnique({ where: { id: `ord-${t}` } })).status).toBe('PENDING');

    signIn(B);
    for (const [name, call] of calls) expect([name, (await call()).status < 300]).toEqual([name, true]);
  });

  it('[AUD-SEC-11] the demo data cleaner cannot be pointed at another hotel, nor used by staff', async () => {
    signIn(A);
    expect((await api(demoData.DELETE, 'DELETE', undefined, `?propertyId=${B.prop}`)).status).toBe(404);
    signIn(B, 'WAITER');
    expect((await api(demoData.DELETE, 'DELETE', undefined, `?propertyId=${B.prop}`)).status).toBe(403);
    expect(await db.room.count({ where: { propertyId: B.prop } })).toBe(12);
  });
});

describe('[AUD-SEC-12] hotel settings', () => {
  it('[AUD-SEC-12] only the owner and managers of the hotel can change them, and passwords are not sent back', async () => {
    const put = (body: any) => api(settings.PUT, 'PUT', body, '', { id: B.prop });
    signIn(A);
    expect((await put({ upiId: 'other@upi' })).status).toBe(404);
    expect((await api(settings.GET, 'GET', undefined, '', { id: B.prop })).status).toBe(404);
    signIn(B, 'WAITER');
    expect((await put({ upiId: 'waiter@upi' })).status).toBe(403);
    expect((await put({ thermalPrinterName: 'Counter 1' })).status).toBe(200);
    signIn(B);
    const saved = await put({ upiId: 'hotel@upi', gmailAppPassword: 'abcd efgh' });
    expect(saved.status).toBe(200);
    expect(JSON.stringify(saved.json)).not.toContain('abcdefgh');
    const row = await db.property.findUnique({ where: { id: B.prop } });
    expect([row.upiId, row.gmailAppPassword, row.thermalPrinterName]).toEqual(['hotel@upi', 'abcdefgh', 'Counter 1']);
  });
});

describe('[AUD-SEC-13] passwords and keys', () => {
  it('[AUD-SEC-13] never reach staff screens', async () => {
    await db.property.update({ where: { id: B.prop }, data: { gmailAppPassword: 'MAILSECRET', managerDiscountPin: 'PINSECRET' } });
    const key = `SMART_HOTEL_GATEWAY_${B.prop}`;
    await db.systemSetting.create({ data: { key, value: JSON.stringify({ ttlock: { clientSecret: 'LOCKSECRET' }, tuya: { accessSecret: 'LOCKSECRET' }, mqtt: { password: 'LOCKSECRET' } }) } });
    signIn(B, 'WAITER');
    const seen = JSON.stringify([
      (await api(tables.GET, 'GET', undefined, `?propertyId=${B.prop}`)).json,
      (await api(mailbox.GET, 'GET')).json,
      (await api(smartHotel.GET, 'GET')).json,
    ]);
    expect(seen).toContain(B.tables[0]);
    expect(seen).not.toMatch(/MAILSECRET|PINSECRET|LOCKSECRET/);
    expect((await api(smartHotel.POST, 'POST', {})).status).toBe(403);
    signIn(B);
    expect(JSON.stringify((await api(smartHotel.GET, 'GET')).json)).toContain('LOCKSECRET');
    expect(JSON.stringify((await api(mailbox.GET, 'GET')).json)).not.toContain('MAILSECRET');
  });
});

describe('[AUD-SEC-14] guest queries', () => {
  it('[AUD-SEC-14] stay inside the hotel that recorded them', async () => {
    const lead = await db.enquiry.create({ data: { name: 'Website lead', email: 'l@example.invalid', phone: '1', subject: 's', message: 'm' } });
    signIn(B);
    const mine = (await api(queries.POST, 'POST', { name: 'Caller', phone: '9000000009' })).json.data.id;
    const ids = async () => (await api(queries.GET, 'GET')).json.data.map((q: any) => q.id);
    expect(await ids()).toEqual([mine]);
    expect((await api(queries.PATCH, 'PATCH', { id: lead.id, status: 'CLOSED' })).status).toBe(404);
    expect((await api(queries.PATCH, 'PATCH', { id: mine, status: 'CLOSED' })).status).toBe(200);
    signIn(A);
    expect(await ids()).toEqual([]);
    expect((await api(queries.DELETE, 'DELETE', undefined, `?id=${mine}`)).status).toBe(404);
  });
});
