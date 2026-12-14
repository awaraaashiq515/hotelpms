/**
 * Travel-agent portal session.
 *
 * Before: the portal remembered the agent only in localStorage and the API trusted
 * any `?agentId=` / `?email=` it was given, so anyone could read an agent's
 * bookings (guest names, phones, emails). Now a successful login sets a signed,
 * httpOnly cookie and the API reads the agent id from that cookie only.
 */
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';
import { getJwtKey } from '@/lib/jwt-secret';

export const AGENT_COOKIE = 'agent_session';
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days

export async function setAgentSession(res: NextResponse, agentId: string) {
  const token = await new SignJWT({ agentId, kind: 'travel_agent' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(getJwtKey());
  res.cookies.set(AGENT_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE_SECONDS,
  });
}

export function clearAgentSession(res: NextResponse) {
  res.cookies.set(AGENT_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
}

/** The signed-in travel agent's id, or null. */
export async function getAgentSessionId(): Promise<string | null> {
  try {
    const token = (await cookies()).get(AGENT_COOKIE)?.value;
    if (!token) return null;
    const { payload } = await jwtVerify(token, getJwtKey(), { algorithms: ['HS256'] });
    if (payload.kind !== 'travel_agent' || typeof payload.agentId !== 'string') return null;
    return payload.agentId;
  } catch {
    return null;
  }
}
