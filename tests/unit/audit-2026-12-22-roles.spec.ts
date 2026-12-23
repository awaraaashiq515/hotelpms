import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { SignJWT } from 'jose';
import { mayCallApi } from '@/lib/api-role-rules';
import { getJwtKey } from '@/lib/jwt-secret';
import { proxy } from '@/proxy';

const can = (role: string, method: string, path: string, permissions: string[] = []) => mayCallApi({ role, permissions }, method, path);

describe('[AUD-SEC-15] management APIs inside one hotel', () => {
  const managerOnly: [string, string][] = [
    ['PUT', '/api/products/x'], ['DELETE', '/api/categories/x'], ['PUT', '/api/combos/x'], ['PUT', '/api/expenses/x'],
    ['GET', '/api/expenses/x'], ['DELETE', '/api/gst/return-dues'], ['PUT', '/api/hotel/revenue/pricing-rules'],
    ['DELETE', '/api/hotel/pool-passes'], ['POST', '/api/day-closing/shift/x'], ['DELETE', '/api/floors/x'],
    ['PUT', '/api/memberships/plans/x'], ['POST', '/api/customers/x/loyalty-logs'], ['PUT', '/api/inventory/stock-items/x'],
    ['PATCH', '/api/leave-requests/x'], ['POST', '/api/waste'], ['PATCH', '/api/b2b/orders'],
  ];

  it('[AUD-SEC-15] refuses waiter, kitchen and housekeeping, and keeps managers working', () => {
    for (const [method, path] of managerOnly) {
      for (const role of ['WAITER', 'KITCHEN', 'HOUSEKEEPING', '']) expect([role, method, path, can(role, method, path)]).toEqual([role, method, path, false]);
      for (const role of ['HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'HOTEL_MANAGER', 'SUPER_ADMIN']) expect(can(role, method, path)).toBe(true);
    }
  });

  it('[AUD-SEC-15] keeps what the menus show to the desks, to granted modules and to floor staff', () => {
    expect(can('POSSYSTEM', 'PUT', '/api/products/x')).toBe(true);
    expect(can('POSSYSTEM', 'POST', '/api/day-closing/shift')).toBe(true);
    expect(can('HOTEL_RECEPTIONIST', 'POST', '/api/hotel/pool-passes')).toBe(true);
    expect(can('HOTEL_RECEPTIONIST', 'PUT', '/api/products/x')).toBe(false);
    expect(can('B2B_SUPPLIER', 'PATCH', '/api/b2b/orders')).toBe(true);
    expect(can('CHEF', 'PUT', '/api/products/x', ['Inventory'])).toBe(true);
    for (const [m, p] of [['GET', '/api/products'], ['POST', '/api/orders/save'], ['PATCH', '/api/kots/items/x'], ['PUT', '/api/hotel/housekeeping'], ['POST', '/api/inventory/requests'], ['POST', '/api/leave-requests']])
      expect(can('WAITER', m, p)).toBe(true);
  });

  it('[AUD-SEC-15] is applied by the proxy, also on addresses that skip the session logic', async () => {
    const send = async (role: string, path: string) => {
      const token = await new SignJWT({ id: 'u1', role, propertyId: 'p1', organizationId: 'o1' }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('5m').sign(getJwtKey());
      return (await proxy(new NextRequest(`http://localhost${path}`, { method: 'PUT', headers: { cookie: `session=${token}` } })))!.status;
    };
    for (const path of ['/api/products/x', '/api/inventory/stock-items/x']) {
      expect(await send('WAITER', path)).toBe(403);
      expect(await send('HOTEL_ADMIN', path)).not.toBe(403);
    }
  });
});
