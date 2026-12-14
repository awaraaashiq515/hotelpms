/**
 * /api/admin/security-log must not accept unauthenticated writes.
 *
 * The defect these tests pin: the route took a POST from anyone and wrote the
 * body straight into SecurityAlert — the table /admin/security-monitor shows a
 * SUPER_ADMIN. That let a stranger flood the security dashboard, fabricate
 * alerts naming a chosen user or IP, and write to the database without limit.
 * The route's own comment claimed middleware called it internally; there is no
 * middleware in this project and nothing calls the route.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const saveSecurityAlert = vi.fn();

vi.mock('../../src/lib/security-monitor', () => ({
  saveSecurityAlert: (...args: unknown[]) => saveSecurityAlert(...args),
  ThreatType: {},
  Severity: {},
}));

const ORIGINAL_ENV = { ...process.env };
const TOKEN = 'internal-token-for-tests-0123456789';

const VALID_BODY = {
  type: 'SQL_INJECTION',
  severity: 'HIGH',
  message: 'probe detected',
  ip: '198.51.100.7',
  userId: 'someone-elses-user-id',
};

/** Builds a request the route can read, with optional internal token. */
function request(body: unknown, token?: string) {
  return new Request('https://example.invalid/api/admin/security-log', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token === undefined ? {} : { 'x-internal-token': token }),
    },
    body: JSON.stringify(body),
  });
}

async function loadRoute() {
  vi.resetModules();
  return import('../../src/app/api/admin/security-log/route');
}

beforeEach(() => {
  saveSecurityAlert.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('security alert writes', () => {
  it('rejects a request with no token and writes nothing', async () => {
    process.env.INTERNAL_SERVICE_TOKEN = TOKEN;
    const { POST } = await loadRoute();

    const res = await POST(request(VALID_BODY) as never);

    expect(res.status).toBe(401);
    expect(saveSecurityAlert).not.toHaveBeenCalled();
  });

  it('rejects a wrong token and writes nothing', async () => {
    process.env.INTERNAL_SERVICE_TOKEN = TOKEN;
    const { POST } = await loadRoute();

    const res = await POST(request(VALID_BODY, 'not-the-token') as never);

    expect(res.status).toBe(401);
    expect(saveSecurityAlert).not.toHaveBeenCalled();
  });

  it('rejects a token of the right length but wrong bytes', async () => {
    process.env.INTERNAL_SERVICE_TOKEN = TOKEN;
    const { POST } = await loadRoute();

    const nearMiss = 'X'.repeat(TOKEN.length);
    const res = await POST(request(VALID_BODY, nearMiss) as never);

    expect(res.status).toBe(401);
    expect(saveSecurityAlert).not.toHaveBeenCalled();
  });

  it('fails closed when no internal token is configured', async () => {
    delete process.env.INTERNAL_SERVICE_TOKEN;
    const { POST } = await loadRoute();

    // Even presenting a token must not work: there is nothing to compare it to.
    const res = await POST(request(VALID_BODY, 'anything') as never);

    expect(res.status).toBe(503);
    expect(saveSecurityAlert).not.toHaveBeenCalled();
  });

  it('accepts a correctly signed internal request', async () => {
    process.env.INTERNAL_SERVICE_TOKEN = TOKEN;
    const { POST } = await loadRoute();

    const res = await POST(request(VALID_BODY, TOKEN) as never);

    expect(res.status).toBe(200);
    expect(saveSecurityAlert).toHaveBeenCalledTimes(1);
    expect(saveSecurityAlert).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'SQL_INJECTION', severity: 'HIGH' }),
    );
  });

  it('still validates the body on an authorised request', async () => {
    process.env.INTERNAL_SERVICE_TOKEN = TOKEN;
    const { POST } = await loadRoute();

    const res = await POST(request({ severity: 'HIGH' }, TOKEN) as never);

    expect(res.status).toBe(400);
    expect(saveSecurityAlert).not.toHaveBeenCalled();
  });
});
