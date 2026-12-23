import { NextRequest, NextResponse } from 'next/server';
import { hit, release, reset } from './rate-limit';

const WINDOW = 10 * 60_000;
const PER_ACCOUNT = 10; // wrong tries on one account
const PER_IP = 60; // wrong tries from one address (a whole hotel can share one)
const PIN_ONLY_PER_IP = 10; // a PIN without a name is matched against all staff, so it gets fewer tries

type Handler = (request: NextRequest, ctx?: any) => Promise<Response>;

/**
 * Stops password and PIN guessing on a sign-in route. Every try is counted before the password is
 * checked, so parallel guesses cannot slip through; tries that did not fail are given back.
 * `account` picks what is being signed in to from the request body; nothing means PIN only.
 */
export function limitLogin(scope: string, account: (body: any) => unknown, handler: Handler): Handler {
  return async (request, ctx) => {
    let body: any = {};
    try { body = (await request.clone().json()) || {}; } catch { /* the route answers for a broken body */ }
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
    const who = String(account(body) ?? '').toLowerCase().trim().slice(0, 200);
    const accountKey = `login:${scope}:${who || `pin:${ip}`}`;
    const ipKey = `login-ip:${ip}`;
    const byIp = hit(ipKey, PER_IP, WINDOW);
    const byAccount = hit(accountKey, who ? PER_ACCOUNT : PIN_ONLY_PER_IP, WINDOW);
    if (!byIp.allowed || !byAccount.allowed) {
      const wait = Math.max(byIp.allowed ? 0 : byIp.retryAfterMs, byAccount.allowed ? 0 : byAccount.retryAfterMs);
      const message = `Too many wrong tries. Please wait ${Math.ceil(wait / 60_000)} minutes and try again.`;
      return NextResponse.json({ success: false, message, error: message }, { status: 429, headers: { 'Retry-After': String(Math.ceil(wait / 1000)) } });
    }
    const response = await handler(request, ctx);
    if (response.status < 400) { reset(accountKey); release(ipKey); }
    else if (![401, 403, 404].includes(response.status)) { release(accountKey); release(ipKey); }
    return response;
  };
}
