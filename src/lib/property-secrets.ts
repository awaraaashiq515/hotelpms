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
