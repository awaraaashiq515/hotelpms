/**
 * Creates two small hotels in the TEST database and calls the real API route handlers.
 * Nothing about the business logic is mocked; only the signed-in user is chosen by the test.
 */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';

export const current: { session: any } = { session: null };
const uid = () => Math.random().toString(36).slice(2, 10);

export interface Hotel { t: string; org: string; prop: string; code: string; rooms: string[]; guests: string[]; tables: string[]; roomType: string; outlet: string }

async function roleId(name: string) {
  return (await prisma.role.upsert({ where: { name }, update: {}, create: { name, description: name } })).id;
}

export async function makeHotel(): Promise<Hotel> {
  const t = uid();
  const org = `t-org-${t}`, prop = `t-prop-${t}`, code = `T${t.toUpperCase()}`;
  const db = prisma as any;
  await db.organization.create({ data: { id: org, name: `Test ${t}`, email: `${t}@example.invalid`, phone: '+15550100', gstNumber: '27AAPFU0939F1ZV', businessType: 'BOTH' } });
  await db.property.create({ data: { id: prop, code, name: `Hotel ${t}`, type: 'HOTEL', hmsEnabled: true, organizationId: org, state: 'Maharashtra', stateCode: '27', taxDetails: JSON.stringify({ gstin: '27AAPFU0939F1ZV' }) } });
  for (const r of ['HOTEL_ADMIN', 'HOTEL_RECEPTIONIST', 'POSSYSTEM', 'WAITER', 'DELIVERY_RIDER']) {
    await db.user.create({ data: { id: `${r}-${t}`, email: `${r}-${t}@example.invalid`, fullName: r, passwordHash: 'x', roleId: await roleId(r), organizationId: org, propertyId: prop, isActive: true } });
  }
  await db.accountGroup.create({ data: { id: `ag-${t}`, name: 'Cash & Bank', nature: 'ASSET', organizationId: org } });
  for (const k of ['CASH', 'BANK']) await db.account.create({ data: { id: `acc-${t}-${k}`, name: `${k} Account`, accountType: k, openingBalanceType: 'DEBIT', accountGroupId: `ag-${t}`, propertyId: prop, organizationId: org } });
  for (const k of ['CASH', 'CARD']) await db.paymentMode.create({ data: { id: `pm-${t}-${k}`, name: k, type: k, propertyId: prop, isActive: true } });
  await db.outlet.create({ data: { id: `out-${t}`, name: 'Restaurant', type: 'RESTAURANT', propertyId: prop } });
  await db.category.create({ data: { id: `cat-${t}`, name: 'Mains', propertyId: prop } });
  const menu: any[] = [['dal', 200, 5, 'EXCLUSIVE'], ['thali', 315, 5, 'INCLUSIVE'], ['water', 20, 18, 'EXCLUSIVE'], ['beer', 300, 0, 'NON_GST']];
  for (const [k, price, rate, taxType] of menu) {
    await db.product.create({ data: { id: `pr-${t}-${k}`, name: k, productType: 'FOOD', sellingPrice: price, taxRate: rate, taxType, hsnCode: k === 'water' ? '2201' : null, propertyId: prop, categoryId: `cat-${t}` } });
  }
  await db.floor.create({ data: { id: `fl-${t}`, name: 'Ground', propertyId: prop } });
  const tables = [1, 2, 3].map((i) => `tb-${t}-${i}`);
  for (const id of tables) await db.table.create({ data: { id, name: id, floorId: `fl-${t}`, propertyId: prop, status: 'VACANT', capacity: 4 } });
  await db.roomType.create({ data: { id: `rt-${t}`, name: 'Standard', code: `S${t}`, baseRate: 4500, maxOccupancy: 3, propertyId: prop } });
  const rooms = Array.from({ length: 12 }, (_, i) => `rm-${t}-${i + 1}`);
  for (const [i, id] of rooms.entries()) await db.room.create({ data: { id, roomNumber: String(101 + i), roomTypeId: `rt-${t}`, propertyId: prop, status: 'AVAILABLE', housekeepingStatus: 'CLEAN' } });
  const guests = Array.from({ length: 12 }, (_, i) => `g-${t}-${i + 1}`);
  for (const [i, id] of guests.entries()) await db.guest.create({ data: { id, firstName: `Guest${i}`, lastName: 'T', mobile: `90000${String(10000 + i)}`, idType: 'PASSPORT', idNumber: `TEST${i}000`, organizationId: org } });
  return { t, org, prop, code, rooms, guests, tables, roomType: `rt-${t}`, outlet: `out-${t}` };
}

export function signIn(h: Hotel | null, role = 'HOTEL_ADMIN') {
  current.session = h && { id: `${role}-${h.t}`, email: `${role}@example.invalid`, role, organizationId: h.org, propertyId: h.prop, propertyCode: h.code };
}

/** Calls a route handler and returns { status, json }. */
export async function api(handler: any, method: string, body?: any, query = '', params?: any, headers: Record<string, string> = {}) {
  const req = new NextRequest(`http://localhost/api/test${query}`, { method, headers: { 'content-type': 'application/json', ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const res: Response = await handler(req, params ? { params: Promise.resolve(params) } : undefined);
  return { status: res.status, cookie: (res.headers.get('set-cookie') || '').split(';')[0], json: await res.json().catch(() => null) as any };
}

export const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
