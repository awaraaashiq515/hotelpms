/**
 * Brute-force guard for the 4-digit manager discount PIN.
 * After MAX_FAILURES wrong PINs for one property within WINDOW_MS, PIN
 * approval for that property is refused until the window passes.
 * In-memory per server instance: a speed bump, not a vault.
 */
const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;

const failures = new Map<string, number[]>();

function recent(key: string, now = Date.now()): number[] {
  const list = (failures.get(key) || []).filter((t) => now - t < WINDOW_MS);
  failures.set(key, list);
  return list;
}

/** Returns an error message when the property is locked out, otherwise null. */
export function checkPinLockout(propertyId: string, now = Date.now()): string | null {
  const list = recent(propertyId, now);
  if (list.length < MAX_FAILURES) return null;
  const waitMin = Math.ceil((WINDOW_MS - (now - list[0])) / 60000);
  return `Too many wrong manager PINs. Try again in ${waitMin} minute${waitMin === 1 ? '' : 's'} or approve from the admin dashboard.`;
}

export function recordPinFailure(propertyId: string, now = Date.now()): void {
  const list = recent(propertyId, now);
  list.push(now);
  failures.set(propertyId, list);
}

export function clearPinFailures(propertyId: string): void {
  failures.delete(propertyId);
}
