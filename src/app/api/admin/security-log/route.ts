/**
 * Internal sink for security alerts.
 *
 * This endpoint used to accept unauthenticated POSTs. Every field it stores —
 * type, severity, message, ip, userAgent, path, method, payload, userId,
 * propertyId — comes from the request body, and the rows it writes are what
 * /admin/security-monitor shows a SUPER_ADMIN. So anyone on the internet could
 * fill the security dashboard with noise, fabricate alerts naming a particular
 * user or IP, or simply write to the database without limit.
 *
 * The comment it carried said "middleware calls this internally". There is no
 * middleware in this project and nothing in the codebase calls this route, so
 * that was never true. It is kept rather than deleted because the reader and
 * the SecurityAlert model are real and in use, and a future middleware is the
 * obvious caller — but it now requires a shared secret and fails closed
 * without one.
 *
 * Set INTERNAL_SERVICE_TOKEN and send it as x-internal-token.
 */
import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { saveSecurityAlert, ThreatType, Severity } from '@/lib/security-monitor';

/** Constant-time compare, so the token cannot be recovered a byte at a time. */
function tokenMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  try {
    const expected = process.env.INTERNAL_SERVICE_TOKEN;
    if (!expected) {
      console.error(
        '[security-log] INTERNAL_SERVICE_TOKEN is not set; refusing alert writes. ' +
          'Set it to enable this endpoint.',
      );
      return NextResponse.json({ success: false }, { status: 503 });
    }

    const provided = req.headers.get('x-internal-token');
    if (!provided || !tokenMatches(provided, expected)) {
      return NextResponse.json({ success: false }, { status: 401 });
    }

    const body = await req.json();
    const { type, severity, message, ip, userAgent, path, method, payload, userId, propertyId } = body;

    if (!type || !severity || !message) {
      return NextResponse.json({ success: false }, { status: 400 });
    }

    await saveSecurityAlert({
      type: type as ThreatType,
      severity: severity as Severity,
      message,
      ip,
      userAgent,
      path,
      method,
      payload,
      userId,
      propertyId,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
