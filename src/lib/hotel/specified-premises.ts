/**
 * "Specified premises" for a financial year (Notification 11/2017-CT(R) para 4(xxxvi),
 * substituted by 05/2025-CT(R) from 1 Apr 2025). A premises is specified premises for FY X if
 *   (a) in FY X-1 it supplied hotel accommodation at a value above ₹7,500 per unit per day, or
 *   (b) the hotel filed an opt-in declaration for FY X (Annexure VII, 1 Jan–31 Mar of FY X-1;
 *       Annexure VIII for a new registration, within 15 days).
 * Restaurant service there is 18% with ITC; elsewhere 5% without ITC.
 *
 * Before (G-05) this was only a tick-box, so a hotel whose rooms went above ₹7,500 last year
 * kept billing restaurant food at 5%. Pure helpers here; the database part is in fnb-tax-server.
 */
import { financialYear } from '@/lib/time';

export const SPECIFIED_PREMISES_THRESHOLD = 7500;

export interface SpecifiedPremisesAuto { fy: string; value: boolean; maxRate: number; computedAt: string }
export interface SpecifiedPremisesStatus {
  fy: string; specified: boolean; reason: 'AUTO_PRIOR_YEAR' | 'DECLARATION' | 'NONE';
  auto?: SpecifiedPremisesAuto | null; declared: boolean;
}

/** IST bounds of the financial year before `fy` ("2026-27" → 1 Apr 2025 … 31 Mar 2026). */
export function previousFyBounds(fy: string) {
  const start = Number(fy.slice(0, 4)) - 1;
  return { start: new Date(`${start}-04-01T00:00:00+05:30`), end: new Date(`${start + 1}-03-31T23:59:59.999+05:30`), label: `${start}-${String(start + 1).slice(2)}` };
}

export function parseTaxDetails(taxDetails?: string | null): Record<string, any> {
  const raw = String(taxDetails || '').trim();
  if (!raw.startsWith('{')) return {};
  try { return JSON.parse(raw) || {}; } catch { return {}; }
}

/** Status for a FY from stored tax details. `specifiedPremises: true` = opt-in declaration filed. */
export function specifiedPremisesStatus(taxDetails?: string | null, date: Date = new Date()): SpecifiedPremisesStatus {
  const td = parseTaxDetails(taxDetails);
  const fy = financialYear(date);
  const auto: SpecifiedPremisesAuto | null = td.specifiedPremisesAuto && td.specifiedPremisesAuto.fy === fy ? td.specifiedPremisesAuto : null;
  const declared = Boolean(td.specifiedPremises);
  const specified = Boolean(auto?.value) || declared;
  return { fy, specified, reason: auto?.value ? 'AUTO_PRIOR_YEAR' : declared ? 'DECLARATION' : 'NONE', auto, declared };
}

/** True when the cached automatic result is missing or for another FY. */
export const autoNeedsRefresh = (taxDetails?: string | null, date: Date = new Date()) =>
  !specifiedPremisesStatus(taxDetails, date).auto;
