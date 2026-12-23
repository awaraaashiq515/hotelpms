/**
 * Sends a bill with a key that belongs to this one sale.
 *
 * The server books a key only once. So a double tap, or a retry after the reply was lost,
 * returns the bill that already exists instead of charging the guest again. The same cart
 * sold again later is a new sale and gets a new key.
 */
const open = new Map<string, string>();

export function newRequestId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`;
}

export async function billFetch(url: string, init: RequestInit & { body: string }): Promise<Response> {
  const payload = JSON.parse(init.body);
  if (payload.clientRequestId) return fetch(url, init);
  const cart = `${url} ${init.body}`;
  const clientRequestId = open.get(cart) || newRequestId();
  open.set(cart, clientRequestId);
  const res = await fetch(url, { ...init, body: JSON.stringify({ ...payload, clientRequestId }) });
  // The server has decided (booked or refused). A lost reply or a server fault keeps the key for the retry.
  if (res.status < 500) open.delete(cart);
  return res;
}
