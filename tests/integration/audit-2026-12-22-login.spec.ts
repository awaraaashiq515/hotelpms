/** Sign-in protection found in the audit of 22 Dec 2026. Only the cookie store of Next.js is replaced. */
import { beforeAll, describe, expect, it, vi } from 'vitest';

const jar = new Map<string, string>();
const head = new Headers();
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { name: k, value: jar.get(k)! } : undefined),
    set: (k: string, v: string) => void jar.set(k, v),
    delete: (k: string) => void jar.delete(k),
  }),
  headers: async () => head,
}));

import * as OTPAuth from 'otpauth';
import bcrypt from 'bcryptjs';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { encrypt, getSession } from '@/lib/session';
import { proxy } from '@/proxy';
import * as login from '@/app/api/auth/login/route';
import * as verify from '@/app/api/auth/2fa/login-verify/route';
import * as staffApp from '@/app/api/staff-app/auth/route';
import * as captcha from '@/app/api/auth/captcha/route';
import { api, Hotel, makeHotel } from '../helpers/audit-hotel';

const PASSWORD = 'Test-only-7q';
let h: Hotel;
const mail = () => `HOTEL_ADMIN-${h.t}@example.invalid`.toLowerCase();
const signIn = async (password: string, email = mail(), ip = '192.0.2.1') =>
  api(login.POST, 'POST', { email, password, captchaText: '7', captchaToken: await encrypt({ text: '7' }) }, '', undefined, { 'x-forwarded-for': ip });

beforeAll(async () => {
  h = await makeHotel();
  await prisma.user.update({ where: { id: `HOTEL_ADMIN-${h.t}` }, data: { email: mail(), passwordHash: await bcrypt.hash(PASSWORD, 4) } });
});

describe('[AUD-SEC] sign-in', () => {
  it('[AUD-SEC-07] only a login token is a login: captcha, guest and driver tokens are refused', async () => {
    const fromLoginPage = (await (await captcha.GET(new Request('http://localhost/api/auth/captcha?json=true'))).json()).token;
    const others = [fromLoginPage, await encrypt({ type: 'GUEST_PORTAL', guestId: 'g' }), await encrypt({ kind: 'bike-vendor', vendorId: 'v' }), await encrypt({ id: 'x' }), await encrypt({ type: 'X', id: 'x', role: 'SUPER_ADMIN' })];
    for (const token of others) {
      for (const name of ['session', 'staff_session']) {
        jar.clear(); jar.set(name, token);
        expect(await getSession()).toBeNull();
      }
      const page = await proxy(new NextRequest('http://localhost/hotel/guests', { headers: { cookie: `session=${token}` } }));
      expect(page.headers.get('location')).toContain('/login');
      jar.clear(); head.set('authorization', `Bearer ${token}`);
      expect(await getSession()).toBeNull();
      head.delete('authorization');
    }
    jar.set('session', await encrypt({ id: 'u', role: 'HOTEL_ADMIN', email: 'e', organizationId: 'o' }));
    expect((await getSession())?.id).toBe('u');
    jar.clear();
  });

  it('[AUD-SEC-08] the two-step code works only after the password', async () => {
    const id = `HOTEL_ADMIN-${h.t}`;
    const secret = new OTPAuth.Secret({ size: 20 });
    const code = () => new OTPAuth.TOTP({ secret, algorithm: 'SHA1', digits: 6, period: 30 }).generate();
    await prisma.user.update({ where: { id }, data: { twoFactorEnabled: true, twoFactorSecret: secret.base32 } });
    expect((await api(verify.POST, 'POST', { userId: id, token: code() })).status).toBe(401);
    jar.clear();
    const first = await signIn(PASSWORD);
    expect(first.json.data.twoFactorRequired).toBe(true);
    expect(jar.has('session')).toBe(false);
    const second = await api(verify.POST, 'POST', { userId: first.json.data.userId, token: code() });
    expect(second.status).toBe(200);
    expect((await getSession())?.id).toBe(id);
    expect(JSON.stringify(second.json)).not.toMatch(/passwordHash|twoFactorSecret|posPin/);
    await prisma.user.update({ where: { id }, data: { twoFactorEnabled: false } });
  });

  it('[AUD-SEC-09] password and PIN guessing is stopped, and a right password is never counted', async () => {
    for (let i = 0; i < 12; i++) expect((await signIn(PASSWORD)).status).toBe(200);
    const wrong = await Promise.all(Array.from({ length: 14 }, () => signIn('wrong', mail(), '192.0.2.9')));
    expect(wrong.filter((r) => r.status === 401)).toHaveLength(10);
    expect(wrong.filter((r) => r.status === 429)).toHaveLength(4);
    expect((await signIn(PASSWORD, mail(), '192.0.2.10')).status).toBe(429);
    const pins = [];
    for (let i = 0; i < 12; i++) pins.push((await api(staffApp.POST, 'POST', { pin: `no-${i}` }, '', undefined, { 'x-forwarded-for': '192.0.2.20' })).status);
    expect(pins.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(pins.slice(10)).toEqual([429, 429]);
  });
});
