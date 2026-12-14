/**
 * Website CMS + travel-agent portal auth (audit Dec 2026).
 *
 * Defects these tests pin:
 *  - /api/website/settings returned the SMTP password and AI API keys to anyone.
 *  - Every /api/website/* write (settings, blog, slider, rooms, gallery, enquiries)
 *    accepted requests with no login — anyone could rewrite or take down the site.
 *  - The travel-agent API trusted ?agentId= / ?email= from the URL, so anyone could
 *    read an agent's bookings (guest names, phones, emails).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

let session: any = null;
let cookieJar: Record<string, string> = {};

vi.mock('../../src/lib/session', () => ({
  getSession: async () => session,
}));

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => (cookieJar[name] ? { value: cookieJar[name] } : undefined) }),
  headers: async () => new Headers(),
}));

process.env.JWT_SECRET = 'unit-test-secret-unit-test-secret-0123456789';

import {
  requirePlatformAdmin,
  isPlatformAdmin,
  stripWebsiteSecrets,
  WEBSITE_SECRET_FIELDS,
} from '../../src/lib/website-auth';
import { setAgentSession, getAgentSessionId, AGENT_COOKIE } from '../../src/lib/agent-session';
import { NextResponse } from 'next/server';

beforeEach(() => {
  session = null;
  cookieJar = {};
});

describe('website settings secrets', () => {
  const row = {
    id: 'w1', hotelName: 'OrderMint PMS', address: 'Mandi',
    smtpHost: 'smtp.x', smtpPort: '465', smtpEmail: 'a@b.c', smtpPassword: 'hunter2',
    contactReceiverEmail: 'owner@b.c', geminiApiKey: 'g-key', openAiApiKey: 'o-key',
  };

  it('removes every secret field for visitors', () => {
    const pub = stripWebsiteSecrets(row) as any;
    for (const f of WEBSITE_SECRET_FIELDS) expect(pub[f]).toBeUndefined();
    expect(pub.hotelName).toBe('OrderMint PMS');
    expect(pub.address).toBe('Mandi');
  });

  it('does not mutate the original row', () => {
    stripWebsiteSecrets(row);
    expect(row.smtpPassword).toBe('hunter2');
  });

  it('passes null through', () => {
    expect(stripWebsiteSecrets(null)).toBeNull();
  });
});

describe('platform-admin guard for /api/website/* writes', () => {
  it('rejects anonymous callers with 401', async () => {
    const res = await requirePlatformAdmin();
    expect(res?.status).toBe(401);
  });

  it('rejects hotel owners (customers) with 403', async () => {
    session = { id: 'u1', role: 'HOTEL_ADMIN', organizationId: 'o1' };
    expect((await requirePlatformAdmin())?.status).toBe(403);
    expect(await isPlatformAdmin()).toBe(false);
  });

  it('allows the platform owner', async () => {
    session = { id: 'u0', role: 'SUPER_ADMIN' };
    expect(await requirePlatformAdmin()).toBeNull();
    expect(await isPlatformAdmin()).toBe(true);
  });
});

describe('travel-agent session cookie', () => {
  it('has no agent without a cookie', async () => {
    expect(await getAgentSessionId()).toBeNull();
  });

  it('round-trips the agent id through a signed httpOnly cookie', async () => {
    const res = NextResponse.json({ ok: true });
    await setAgentSession(res, 'agent_123');
    const cookie = res.cookies.get(AGENT_COOKIE)!;
    expect(cookie.httpOnly).toBe(true);
    cookieJar[AGENT_COOKIE] = cookie.value;
    expect(await getAgentSessionId()).toBe('agent_123');
  });

  it('rejects a tampered token', async () => {
    const res = NextResponse.json({ ok: true });
    await setAgentSession(res, 'agent_123');
    const [h, p, sig] = res.cookies.get(AGENT_COOKIE)!.value.split('.');
    const forged = Buffer.from(JSON.stringify({ agentId: 'someone_else', kind: 'travel_agent' })).toString('base64url');
    cookieJar[AGENT_COOKIE] = [h, forged, sig].join('.');
    expect(p).not.toBe(forged);
    expect(await getAgentSessionId()).toBeNull();
  });

  it('rejects a normal staff session token used as an agent cookie', async () => {
    const { SignJWT } = await import('jose');
    const { getJwtKey } = await import('../../src/lib/jwt-secret');
    cookieJar[AGENT_COOKIE] = await new SignJWT({ id: 'u1', role: 'HOTEL_ADMIN' })
      .setProtectedHeader({ alg: 'HS256' }).setExpirationTime('1h').sign(getJwtKey());
    expect(await getAgentSessionId()).toBeNull();
  });
});
