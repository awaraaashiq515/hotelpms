import { describe, it, expect } from 'vitest';
import { apiResponse, apiResponseWithSecrets } from '@/lib/api-utils';

describe('apiResponse credential scrub', () => {
  it('removes hotel credentials nested anywhere in data', async () => {
    const res = apiResponse({ folio: { reservation: { property: { name: 'H', metaAccessToken: 't', posTerminalPin: '1234' } } } });
    const body = await res.json();
    expect(body.data.folio.reservation.property).toEqual({ name: 'H' });
  });
  it('keeps them only in the explicit settings variant', async () => {
    const body = await apiResponseWithSecrets({ metaAccessToken: 't' }).json();
    expect(body.data.metaAccessToken).toBe('t');
  });
});
