/**
 * A13: wa.me links need the country code — a bare 10-digit Indian mobile number
 * opens WhatsApp with no chat selected on many devices. Guests and staff records
 * are overwhelmingly Indian mobiles, so a 10-digit number is given the +91 country
 * code; a number that already has a country code (11+ digits) is left as is.
 */
export function toWhatsAppNumber(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.length === 10) return `91${digits}`
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`
  return digits
}
