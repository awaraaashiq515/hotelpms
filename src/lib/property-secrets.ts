/**
 * Hotel (Property) columns that hold credentials. They must never be sent to
 * the browser in records that front-desk screens load (folios, bookings...).
 * Settings screens that edit them load them through their own admin-only routes.
 */
export const PROPERTY_SECRET_FIELDS = [
  'gmailAppPassword',
  'metaAccessToken',
  'metaVerifyToken',
  'twilioAuthToken',
  'whatsAppApiKey',
  'whatsAppInstanceId',
  'youtubeApiKey',
  'bookingEmailParserApiKey',
  'posTerminalPin',
  'managerDiscountPin',
] as const;

/** Returns a copy of a property record without credential columns. */
export function withoutPropertySecrets<T extends Record<string, any> | null | undefined>(property: T): T {
  if (!property || typeof property !== 'object') return property;
  const copy: Record<string, any> = { ...property };
  for (const k of PROPERTY_SECRET_FIELDS) delete copy[k];
  return copy as T;
}

const SECRET_SET = new Set<string>(PROPERTY_SECRET_FIELDS);

/**
 * Deep copy of an API payload with every credential column removed, wherever a
 * hotel record is nested (reservation.property, user.property, tablet.property...).
 * Use on responses that reach guests, tablets or staff apps.
 */
export function scrubPropertySecrets<T>(value: T): T {
  const seen = new WeakMap<object, any>();
  const walk = (v: any): any => {
    if (v === null || typeof v !== 'object') return v;
    if (v instanceof Date || (typeof Buffer !== 'undefined' && Buffer.isBuffer(v))) return v;
    if (typeof (v as any).toJSON === 'function' && !Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype) {
      // Decimal and similar: serialise as they would be
      return v;
    }
    if (seen.has(v)) return seen.get(v);
    if (Array.isArray(v)) {
      const out: any[] = []; seen.set(v, out);
      for (const x of v) out.push(walk(x));
      return out;
    }
    const out: Record<string, any> = {}; seen.set(v, out);
    for (const [k, x] of Object.entries(v)) {
      if (SECRET_SET.has(k)) continue;
      out[k] = walk(x);
    }
    return out;
  };
  return walk(value);
}
