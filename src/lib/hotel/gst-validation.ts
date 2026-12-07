/**
 * Indian GSTIN validation (format + mod-36 checksum) and supplier GSTIN extraction.
 */

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * Computes the standard GSTIN 15th-character mod-36 check digit
 * from the first 14 characters.
 */
export function computeGstinChecksum(first14: string): string {
  let factor = 1;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const codePoint = GSTIN_CHARSET.indexOf(first14[i]);
    if (codePoint === -1) return '';
    let product = factor * codePoint;
    factor = factor === 2 ? 1 : 2;
    product = Math.floor(product / 36) + (product % 36);
    sum += product;
  }
  const remainder = sum % 36;
  const checkCodePoint = (36 - remainder) % 36;
  return GSTIN_CHARSET[checkCodePoint];
}

export function validateGstin(raw: string | null | undefined): { valid: boolean; normalized: string; error?: string } {
  const normalized = String(raw || '').trim().toUpperCase();
  if (!normalized) {
    return { valid: false, normalized: '', error: 'GSTIN is required' };
  }
  if (normalized.length !== 15) {
    return { valid: false, normalized, error: `GSTIN must be 15 characters (got ${normalized.length})` };
  }
  if (!GSTIN_REGEX.test(normalized)) {
    return { valid: false, normalized, error: 'Invalid GSTIN format (expected e.g. 07AAAAA0000A1Z5)' };
  }
  const expectedCheck = computeGstinChecksum(normalized.slice(0, 14));
  if (!expectedCheck || normalized[14] !== expectedCheck) {
    return { valid: false, normalized, error: 'Invalid GSTIN checksum character' };
  }
  return { valid: true, normalized };
}

export function isValidGstin(raw: string | null | undefined): boolean {
  return validateGstin(raw).valid;
}

/**
 * Extracts a registered supplier GSTIN from Property.taxDetails (plain string or JSON)
 * and/or Organization.gstNumber. Returns null if unregistered / empty.
 */
export function extractSupplierGstin(
  property?: { taxDetails?: string | null; organization?: { gstNumber?: string | null } | null } | null
): string | null {
  if (!property) return null;
  const rawTd = String(property.taxDetails || '').trim();
  if (rawTd.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawTd);
      const fromJson = String(parsed.gstin || parsed.gstNumber || '').trim().toUpperCase();
      if (fromJson && GSTIN_REGEX.test(fromJson)) return fromJson;
    } catch {}
  } else if (rawTd && !rawTd.toLowerCase().includes('not registered') && !rawTd.toLowerCase().includes('pending')) {
    const upper = rawTd.toUpperCase();
    if (GSTIN_REGEX.test(upper)) return upper;
  }
  const orgGstin = String(property.organization?.gstNumber || '').trim().toUpperCase();
  if (orgGstin && GSTIN_REGEX.test(orgGstin)) return orgGstin;
  return null;
}

/**
 * Parses declared specified-premises status from Property.taxDetails JSON.
 */
export function parseSpecifiedPremises(taxDetails?: string | null): boolean {
  if (!taxDetails) return false;
  const raw = String(taxDetails).trim();
  if (!raw.startsWith('{')) return false;
  try {
    const parsed = JSON.parse(raw);
    return Boolean(parsed.specifiedPremises);
  } catch {
    return false;
  }
}
