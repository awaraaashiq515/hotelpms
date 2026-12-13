/**
 * Options shared by every Sentry runtime (server, edge, client).
 *
 * This PMS stores guest KYC, contact details and payment records, so the
 * defaults here are deliberately conservative: `sendDefaultPii` stays off, and
 * `scrubEvent` redacts guest identifiers that can end up in a URL through the
 * search boxes on the guests, bookings and invoices screens.
 *
 * Required environment variables:
 *   NEXT_PUBLIC_SENTRY_DSN   the project DSN (safe to expose; it is write-only)
 *   SENTRY_AUTH_TOKEN        build-time only, for uploading source maps in CI
 *   SENTRY_RELEASE           optional; falls back to the commit SHA when present
 */
import type { ErrorEvent } from '@sentry/nextjs';

/** Query-string and form keys whose values must never reach Sentry. */
const SENSITIVE_KEYS = [
  'email',
  'phone',
  'mobile',
  'contact',
  'aadhaar',
  'aadhar',
  'passport',
  'pan',
  'gstin',
  'guestname',
  'name',
  'address',
  'dob',
  'card',
  'token',
  'password',
];

const REDACTED = '[redacted]';

function isSensitive(key: string): boolean {
  const k = key.toLowerCase();
  return SENSITIVE_KEYS.some((s) => k.includes(s));
}

/** Redacts sensitive values from a `a=1&b=2` style string, keeping the shape. */
export function scrubQueryString(query: string): string {
  if (!query) return query;
  return query
    .split('&')
    .map((pair) => {
      const eq = pair.indexOf('=');
      if (eq === -1) return pair;
      const key = pair.slice(0, eq);
      return isSensitive(decodeURIComponent(key)) ? `${key}=${REDACTED}` : pair;
    })
    .join('&');
}

/** Redacts sensitive values from a URL's query string, leaving the path intact. */
export function scrubUrl(url: string): string {
  const q = url.indexOf('?');
  if (q === -1) return url;
  return `${url.slice(0, q)}?${scrubQueryString(url.slice(q + 1))}`;
}

/**
 * Last line of defence before an event leaves the process. `sendDefaultPii` is
 * already false, so cookies, headers and IP addresses are not attached; this
 * handles the one channel that survives — identifiers in the URL.
 */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const request = event.request;
  if (request) {
    if (typeof request.url === 'string') request.url = scrubUrl(request.url);
    if (typeof request.query_string === 'string') {
      request.query_string = scrubQueryString(request.query_string);
    } else if (request.query_string && typeof request.query_string === 'object') {
      const q = request.query_string as Record<string, string>;
      for (const key of Object.keys(q)) {
        if (isSensitive(key)) q[key] = REDACTED;
      }
    }
    // Belt and braces: these are omitted while sendDefaultPii is false.
    delete request.cookies;
    if (request.headers) {
      delete request.headers.cookie;
      delete request.headers.authorization;
    }
  }
  return event;
}

export const sharedOptions = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,

  environment: process.env.NODE_ENV,
  release: process.env.SENTRY_RELEASE || process.env.VERCEL_GIT_COMMIT_SHA,

  // Guest data must not leave the property. Do not turn this on.
  sendDefaultPii: false,

  // Everything in development, a tenth in production.
  tracesSampleRate: process.env.NODE_ENV === 'development' ? 1.0 : 0.1,

  beforeSend: scrubEvent,
} as const;
