/**
 * Full PMS + POS audit, 20 Dec 2026. Each block pins one defect found in the audit;
 * every test fails on the code before the fix.
 *
 *  PAY-01/02  Razorpay top-up credited what the browser asked for, not what was paid; a payment
 *             could be claimed again by another organisation.
 *  SEC-09     /api/fix changed users' organisation on any anonymous GET (route removed).
 *  SEC-10     /api/hotel/ai-concierge listed every hotel's checked-in guests to anyone.
 *  SEC-11     /api/dashboard, /api/b2b/*, /api/tips, /api/orders/[id]/print open to anyone.
 *  SEC-12     Signup OTP readable inside the token returned to the browser; no attempt limit.
 *  SEC-13     Any tip could be marked paid (or flipped back) at any time.
 *  SEC-14     Spa portal login token was never checked; spa APIs open to anyone.
 *  SEC-16     /api/setup/properties/select switched the session to ANY hotel.
 *  SEC-18     Room-tablet config: any cookie named "session" counted as logged in.
 *  QA-13      Spa portal therapist edit called a route that did not exist.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync } from 'fs';
import { join } from 'path';

let session: any = null;
let cookieJar: Record<string, string> = {};

vi.mock('../../src/lib/session', async () => {
  const jose = await import('jose');
  const key = new TextEncoder().encode('unit-test-secret-unit-test-secret-0123456789');
  return {
    getSession: async () => session,
    encrypt: async (p: any) => new jose.SignJWT(p).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('8h').sign(key),
    decrypt: async (t: string) => { try { return (await jose.jwtVerify(t, key)).payload } catch { return null } },
  };
});
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar[name] ? { value: cookieJar[name] } : undefined),
    set: (name: string, value: string) => { cookieJar[name] = value },
  }),
  headers: async () => new Headers(),
}));

const db: any = {
  property: { findUnique: vi.fn(), findFirst: vi.fn() },
  reservation: { findMany: vi.fn(async () => []), findFirst: vi.fn() },
  checkIn: { findMany: vi.fn(async () => []) },
  systemSetting: { findUnique: vi.fn(async () => null) },
  roomPortalActivityLog: { findMany: vi.fn(async () => []), findFirst: vi.fn(), create: vi.fn() },
  spa: { findUnique: vi.fn() },
  spaService: { create: vi.fn(async ({ data }: any) => ({ id: 's1', ...data })) },
  tipTransaction: { findUnique: vi.fn(), update: vi.fn(async () => ({ id: 't1' })) },
  b2BProduct: { create: vi.fn() },
  invoice: { aggregate: vi.fn() },
  posOrder: { findFirst: vi.fn() },
  websiteSettings: { findFirst: vi.fn(async () => null) },
  roomPortalConfig: { findFirst: vi.fn(), upsert: vi.fn(), update: vi.fn(), create: vi.fn() },
};
vi.mock('../../src/lib/prisma', () => ({ prisma: db, default: db }));

process.env.JWT_SECRET = 'unit-test-secret-unit-test-secret-0123456789';

const req = (url: string, init: RequestInit = {}) => {
  const { NextRequest } = require('next/server');
  return new NextRequest(new URL(url, 'https://ordermintpms.in'), init);
};

beforeEach(() => {
  session = null;
  cookieJar = {};
  vi.clearAllMocks();
});

describe('PAY-01/02 Razorpay recharge comes from the paid order', async () => {
  const { rechargeFromPaidOrder } = await import('../../src/lib/razorpay-recharge');
  const order = { id: 'order_1', amount: 50000, amount_paid: 50000, status: 'paid', notes: { organizationId: 'org-A', messageCount: '1000', packId: 'p1', packName: 'Starter' } };

  it('credits the count Razorpay holds, whatever the browser sends', () => {
    const r = rechargeFromPaidOrder(order, 'org-A');
    expect(r).toMatchObject({ ok: true, messageCount: 1000, amountInr: 500 });
  });
  it('refuses an order made for another organisation', () => {
    expect(rechargeFromPaidOrder(order, 'org-B')).toMatchObject({ ok: false, status: 403 });
  });
  it('refuses an order that is not paid', () => {
    expect(rechargeFromPaidOrder({ ...order, status: 'attempted', amount_paid: 0 }, 'org-A')).toMatchObject({ ok: false, status: 400 });
  });
  it('refuses an order that is not a message recharge', () => {
    expect(rechargeFromPaidOrder({ ...order, notes: { organizationId: 'org-A' } }, 'org-A')).toMatchObject({ ok: false });
  });
  it('the verify route no longer reads packId / customMessages to decide the credit', async () => {
    const src = (await import('fs')).readFileSync(join(__dirname, '../../src/app/api/verify-payment/route.ts'), 'utf8');
    expect(src).toContain('rechargeFromPaidOrder(');
    expect(src).not.toMatch(/messageCount = pack\.messages/);
    expect(src).toMatch(/where: \{ paymentReference: String\(razorpay_payment_id\), status: 'APPROVED' \}/);
  });
});

describe('SEC-12 signup OTP', async () => {
  const { otpHash, sameHash } = await import('../../src/lib/signup-otp');
  const { hit } = await import('../../src/lib/rate-limit');
  it('stores only a keyed hash — the 6 digits are not in it', () => {
    const h = otpHash('919876500000', '482913');
    expect(h).not.toContain('482913');
    expect(sameHash(h, otpHash('919876500000', '482913'))).toBe(true);
    expect(sameHash(h, otpHash('919876500000', '482914'))).toBe(false);
    expect(sameHash(h, otpHash('919876500001', '482913'))).toBe(false);
  });
  it('the route no longer puts the OTP in the token or the log', async () => {
    const src = (await import('fs')).readFileSync(join(__dirname, '../../src/app/api/auth/signup-otp/route.ts'), 'utf8');
    expect(src).not.toMatch(/encrypt\(\{ phone: normalized, otp,/);
    expect(src).not.toMatch(/OTP=\$\{otp\}/);
  });
  it('five wrong tries, then blocked', () => {
    const k = `t-${Math.random()}`;
    const results = Array.from({ length: 6 }, () => hit(k, 5, 60_000).allowed);
    expect(results).toEqual([true, true, true, true, true, false]);
  });
});

describe('SEC-09 /api/fix removed', () => {
  it('route file is gone', () => {
    expect(existsSync(join(__dirname, '../../src/app/api/fix/route.ts'))).toBe(false);
  });
});

describe('SEC-10 AI concierge needs a staff login and stays in its hotel', () => {
  it('401 without a login', async () => {
    const { GET } = await import('../../src/app/api/hotel/ai-concierge/route');
    const res = await GET(req('/api/hotel/ai-concierge'));
    expect(res.status).toBe(401);
    expect(db.checkIn.findMany).not.toHaveBeenCalled();
  });
  it('reads only the signed-in hotel', async () => {
    session = { id: 'u1', role: 'HOTEL_ADMIN', propertyId: 'P1', organizationId: 'O1' };
    const { GET } = await import('../../src/app/api/hotel/ai-concierge/route');
    await GET(req('/api/hotel/ai-concierge'));
    expect(db.checkIn.findMany.mock.calls[0][0].where.reservation.propertyId).toBe('P1');
    expect(db.roomPortalActivityLog.findMany.mock.calls[0][0].where.propertyId).toBe('P1');
  });
});

describe('SEC-11 open routes now need a login', () => {
  it('/api/dashboard', async () => {
    const { GET } = await import('../../src/app/api/dashboard/route');
    expect((await GET(req('/api/dashboard?propertyId=P1'))).status).toBe(401);
    expect(db.invoice.aggregate).not.toHaveBeenCalled();
  });
  it('/api/b2b/products POST', async () => {
    const { POST } = await import('../../src/app/api/b2b/products/route');
    const res = await POST(req('/api/b2b/products', { method: 'POST', body: JSON.stringify({ supplierId: 's', name: 'x', price: 1, unit: 'kg' }) }) as any);
    expect(res.status).toBe(401);
    expect(db.b2BProduct.create).not.toHaveBeenCalled();
  });
  it('/api/orders/[id]/print', async () => {
    const { GET } = await import('../../src/app/api/orders/[id]/print/route');
    const res = await GET(req('/api/orders/o1/print') as any, { params: Promise.resolve({ id: 'o1' }) } as any);
    expect(res.status).toBe(401);
    expect(db.posOrder.findFirst).not.toHaveBeenCalled();
  });
});

describe('SEC-13 a tip can be settled once, while fresh', () => {
  const call = async () => {
    const { PATCH } = await import('../../src/app/api/tips/[id]/confirm/route');
    return PATCH(req('/api/tips/t1/confirm', { method: 'PATCH', body: JSON.stringify({ status: 'CONFIRMED' }) }), { params: Promise.resolve({ id: 't1' }) });
  };
  it('refuses a tip already settled', async () => {
    db.tipTransaction.findUnique.mockResolvedValue({ status: 'FAILED', createdAt: new Date() });
    expect((await call()).status).toBe(409);
    expect(db.tipTransaction.update).not.toHaveBeenCalled();
  });
  it('refuses an old tip', async () => {
    db.tipTransaction.findUnique.mockResolvedValue({ status: 'PENDING', createdAt: new Date(Date.now() - 3 * 3600_000) });
    expect((await call()).status).toBe(410);
  });
  it('settles a fresh pending tip', async () => {
    db.tipTransaction.findUnique.mockResolvedValue({ status: 'PENDING', createdAt: new Date() });
    expect((await call()).status).toBe(200);
  });
});

describe('SEC-14 spa portal APIs check the owner token', () => {
  const post = async (headers: Record<string, string> = {}) => {
    const { POST } = await import('../../src/app/api/spa/[spaId]/services/route');
    return POST(req('/api/spa/spa1/services', { method: 'POST', headers, body: JSON.stringify({ name: 'Massage', price: 1000, duration: 60 }) }), { params: Promise.resolve({ spaId: 'spa1' }) });
  };
  it('anonymous: refused', async () => {
    db.spa.findUnique.mockResolvedValue({ propertyId: 'P1' });
    expect((await post()).status).toBe(401);
    expect(db.spaService.create).not.toHaveBeenCalled();
  });
  it('another spa\'s token: refused', async () => {
    db.spa.findUnique.mockResolvedValue({ propertyId: 'P1' });
    const { signSpaToken } = await import('../../src/lib/spa-auth');
    expect((await post({ authorization: `Bearer ${await signSpaToken('spa2')}` })).status).toBe(401);
  });
  it('own token (cookie set at login): allowed', async () => {
    const { signSpaToken, SPA_COOKIE } = await import('../../src/lib/spa-auth');
    cookieJar[SPA_COOKIE] = await signSpaToken('spa1');
    expect((await post()).status).not.toBe(401);
    expect(db.spaService.create).toHaveBeenCalled();
  });
  it('QA-13 therapist edit route exists', () => {
    expect(existsSync(join(__dirname, '../../src/app/api/spa/[spaId]/therapists/[therapistId]/route.ts'))).toBe(true);
  });
});

describe('SEC-16 switching hotel is limited to your own organisation', () => {
  it('403 for another organisation\'s hotel', async () => {
    session = { id: 'u1', role: 'HOTEL_ADMIN', propertyId: 'P1', organizationId: 'O1' };
    db.property.findUnique.mockImplementation(async ({ where }: any) => (where.id === 'P9' ? { id: 'P9', organizationId: 'O9', code: 'X', name: 'Other', type: 'HOTEL' } : null));
    const { POST } = await import('../../src/app/api/setup/properties/select/route');
    const res = await POST(req('/api/setup/properties/select', { method: 'POST', body: JSON.stringify({ propertyId: 'P9' }) }));
    expect(res.status).toBe(403);
    expect(cookieJar.session).toBeUndefined();
  });
});

describe('SEC-18 room-tablet config needs a real login', () => {
  it('a made-up "session" cookie is not a login', async () => {
    const { PATCH } = await import('../../src/app/api/room-portal/config/route');
    const res = await PATCH(req('/api/room-portal/config', { method: 'PATCH', headers: { cookie: 'session=made-up' }, body: JSON.stringify({ wifiPassword: 'x' }) }));
    expect(res.status).toBe(401);
    expect(db.property.findFirst).not.toHaveBeenCalled();
  });
});

describe('G-42/G-43 restaurant sales are service at 5% without ITC', async () => {
  const { restaurantSac } = await import('../../src/lib/hotel/gstr1-export');
  const { turnoverSplit } = await import('../../src/lib/hotel/gst-period');
  it('a goods HSN on a menu item is reported as restaurant SAC 996331', () => {
    expect(restaurantSac('2106')).toBe('996331');
    expect(restaurantSac('')).toBe('996331');
    expect(restaurantSac('996332')).toBe('996332');
  });
  it('5% POS sales count as no-ITC turnover in the Rule 42 ratio', () => {
    const t = turnoverSplit([
      { docNo: 'B1', date: '2026-12-10', total: 105, source: 'POS', lines: [{ rate: 5, taxable: 100, tax: 5, sac: '2106' }] },
      { docNo: 'S1', date: '2026-12-10', total: 118, source: 'HOTEL', lines: [{ rate: 18, taxable: 100, tax: 18, sac: '999722' }] },
    ] as any)
    expect(t.noItc).toBe(100)
    expect(t.withItc).toBe(100)
  })
})

describe('PAY-03/04 no made-up payment details', async () => {
  const { publicPaymentSettings } = await import('../../src/lib/payment-settings');
  it('the old placeholder bank and UPI values count as not set', () => {
    const r = publicPaymentSettings({ upiId: 'pay@ordermint', upiName: 'OrderMint PMS', bankName: 'OrderMint Global Bank', bankAccount: '1200384819283', bankIfsc: 'ORDM0001092', bankSwift: 'ORDMININBB' });
    expect(r).toMatchObject({ upiId: null, bankAccount: null, bankIfsc: null, configured: false });
  });
  it('real details pass through; a malformed IFSC hides the bank block', () => {
    expect(publicPaymentSettings({ upiId: 'ordermint@okicici', bankName: 'HDFC Bank', bankAccount: '50200012345678', bankIfsc: 'HDFC0001234' })).toMatchObject({ upiId: 'ordermint@okicici', bankIfsc: 'HDFC0001234', configured: true });
    expect(publicPaymentSettings({ bankName: 'X', bankAccount: '1', bankIfsc: 'BAD' })).toMatchObject({ bankAccount: null, configured: false });
  });
  it('no guest or hotel payment screen falls back to pay@ordermint', async () => {
    const fs = await import('fs');
    for (const f of ['src/app/staff-portal/[propertyCode]/page.tsx', 'src/app/room-portal/dashboard/room-service/page.tsx', 'src/components/hotel/MessageCreditsPanel.tsx', 'src/app/payment-pending/PaymentPendingClient.tsx', 'src/app/api/super-admin/billing-settings/route.ts', 'src/app/api/public/billing-settings/route.ts']) {
      expect(fs.readFileSync(join(__dirname, '../../', f), 'utf8')).not.toMatch(/\|\| 'pay@ordermint'|ORDM0001092/);
    }
  });
});
