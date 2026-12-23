/**
 * Small in-memory fixed-window limiter (per server process).
 * Good enough for the single-container deploy; swap for Redis if the app is scaled out.
 *
 *   const r = hit(`otp-verify:${phone}`, 5, 10 * 60_000)
 *   if (!r.allowed) return 429
 */
type Bucket = { count: number; resetAt: number }
const buckets = new Map<string, Bucket>()

export function hit(key: string, limit: number, windowMs: number, now = Date.now()) {
  let b = buckets.get(key)
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + windowMs }
    buckets.set(key, b)
  }
  b.count += 1
  if (buckets.size > 50_000) {
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k)
  }
  return { allowed: b.count <= limit, remaining: Math.max(0, limit - b.count), retryAfterMs: Math.max(0, b.resetAt - now) }
}

export function reset(key: string) {
  buckets.delete(key)
}

/** Gives one counted try back. */
export function release(key: string) {
  const b = buckets.get(key)
  if (b && b.count > 0) b.count -= 1
}
