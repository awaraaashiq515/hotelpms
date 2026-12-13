/**
 * The PMS holds guest KYC, so the one thing that must not regress is Sentry
 * sending a guest identifier off-property. These tests pin the redaction.
 */
import { describe, expect, it } from 'vitest';
import type { ErrorEvent } from '@sentry/nextjs';
import { scrubEvent, scrubQueryString, scrubUrl } from '../../sentry.shared';

describe('scrubQueryString', () => {
  it('redacts a guest email but keeps the key', () => {
    expect(scrubQueryString('email=ritesh%40example.com&page=2')).toBe(
      'email=[redacted]&page=2',
    );
  });

  it('redacts every sensitive key in one string', () => {
    expect(scrubQueryString('phone=9876543210&aadhaar=1111&status=INHOUSE')).toBe(
      'phone=[redacted]&aadhaar=[redacted]&status=INHOUSE',
    );
  });

  it('matches keys that merely contain a sensitive word', () => {
    expect(scrubQueryString('guestName=Priya&roomNo=204')).toBe(
      'guestName=[redacted]&roomNo=204',
    );
  });

  it('is case insensitive', () => {
    expect(scrubQueryString('GSTIN=02ABCDE1234F1Z5')).toBe('GSTIN=[redacted]');
  });

  it('leaves operational parameters alone', () => {
    const q = 'from=2026-12-01&to=2026-12-07&propertyCode=AATMAYOG&status=PAID';
    expect(scrubQueryString(q)).toBe(q);
  });

  it('passes through an empty string and a bare flag', () => {
    expect(scrubQueryString('')).toBe('');
    expect(scrubQueryString('debug')).toBe('debug');
  });
});

describe('scrubUrl', () => {
  it('keeps the path so the route is still identifiable', () => {
    expect(scrubUrl('https://ordermintpms.in/hotel/guests?email=a@b.com')).toBe(
      'https://ordermintpms.in/hotel/guests?email=[redacted]',
    );
  });

  it('leaves a URL without a query string untouched', () => {
    expect(scrubUrl('https://ordermintpms.in/hotel/dashboard')).toBe(
      'https://ordermintpms.in/hotel/dashboard',
    );
  });
});

describe('scrubEvent', () => {
  it('redacts the url, the query string, cookies and auth headers', () => {
    const event = {
      request: {
        url: 'https://ordermintpms.in/hotel/guests?phone=9876543210',
        query_string: 'phone=9876543210&page=1',
        cookies: { session: 'abc123' },
        headers: {
          cookie: 'session=abc123',
          authorization: 'Bearer secret',
          'user-agent': 'Chrome',
        },
      },
    } as unknown as ErrorEvent;

    const out = scrubEvent(event);

    expect(out.request?.url).toBe(
      'https://ordermintpms.in/hotel/guests?phone=[redacted]',
    );
    expect(out.request?.query_string).toBe('phone=[redacted]&page=1');
    expect(out.request?.cookies).toBeUndefined();
    expect(out.request?.headers?.cookie).toBeUndefined();
    expect(out.request?.headers?.authorization).toBeUndefined();
    // Non-identifying headers survive, so the event stays useful.
    expect(out.request?.headers?.['user-agent']).toBe('Chrome');
  });

  it('handles query_string given as an object', () => {
    const event = {
      request: { query_string: { email: 'a@b.com', status: 'PAID' } },
    } as unknown as ErrorEvent;

    const out = scrubEvent(event);
    const q = out.request?.query_string as unknown as Record<string, string>;

    expect(q.email).toBe('[redacted]');
    expect(q.status).toBe('PAID');
  });

  it('does not throw on an event with no request', () => {
    const event = { message: 'boom' } as ErrorEvent;
    expect(() => scrubEvent(event)).not.toThrow();
    expect(scrubEvent(event).message).toBe('boom');
  });
});
