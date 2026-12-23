/**
 * N13 / kitchen times: the app serves Indian hotels, but browsers on phones set to
 * another zone, and the server (UTC), printed times hours off. Any toLocale*String
 * call that does not name a time zone now uses the hotel zone (default Asia/Kolkata).
 * Calls that pass their own timeZone are left alone.
 */
const ZONE = (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_HOTEL_TIMEZONE) || 'Asia/Kolkata'
const FLAG = '__istLocaleShim'

export function installIstLocaleShim() {
  const proto: any = Date.prototype
  if (proto[FLAG]) return
  for (const name of ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'] as const) {
    const original = proto[name]
    proto[name] = function (this: Date, locales?: any, options?: Intl.DateTimeFormatOptions) {
      if (options && options.timeZone) return original.call(this, locales, options)
      return original.call(this, locales, { ...(options || {}), timeZone: ZONE })
    }
  }
  Object.defineProperty(proto, FLAG, { value: true, enumerable: false })
}

installIstLocaleShim()

/**
 * Servers run in UTC, so "today" (setHours(0,0,0,0), new Date(y, m, d)) started at 5:30 AM India
 * time in about 50 places: until 5:30 every morning dashboards, bills and tax reports showed the
 * previous day. The server's own clock zone is now the hotel zone. Stored times do not change.
 * A zone set on the server other than UTC is respected.
 */
if (typeof window === 'undefined' && typeof process !== 'undefined' && process.env?.NEXT_RUNTIME !== 'edge') {
  const env = process.env
  if (!env.TZ || /^(UTC|Etc\/UTC|GMT)$/i.test(env.TZ)) env['TZ'] = ZONE
}
