import { prisma } from '@/lib/prisma';
import { autoNeedsRefresh, parseTaxDetails, previousFyBounds, SPECIFIED_PREMISES_THRESHOLD, specifiedPremisesStatus, SpecifiedPremisesStatus } from '@/lib/hotel/specified-premises';
import { financialYear } from '@/lib/time';

// Short cache: order routes ask once per item; the setting changes rarely.
const cache = new Map<string, { value: SpecifiedPremisesStatus; at: number }>();
const TTL_MS = 30_000;

/**
 * Highest booked per-night room rate among stays that ended in the previous FY (checked-out,
 * not complimentary). Above ₹7,500 → specified premises this FY (G-05).
 */
export async function computePriorYearMaxRate(propertyId: string, fy: string, db: any = prisma): Promise<number> {
  const { start, end } = previousFyBounds(fy);
  const top = await db.reservationRoom.findFirst({
    where: {
      ratePerNight: { gt: 0 },
      reservation: {
        propertyId, deletedAt: null, waiveBill: false,
        status: 'CHECKED_OUT',
        departureDate: { gte: start, lte: end },
      },
    },
    orderBy: { ratePerNight: 'desc' },
    select: { ratePerNight: true },
  });
  return Number(top?.ratePerNight) || 0;
}

/** Recomputes the automatic result for the current FY and stores it in taxDetails. */
export async function refreshSpecifiedPremises(propertyId: string, db: any = prisma): Promise<SpecifiedPremisesStatus> {
  const p = await db.property.findFirst({ where: { id: propertyId }, select: { taxDetails: true } });
  const td = parseTaxDetails(p?.taxDetails);
  // A non-JSON taxDetails holds just the GSTIN; keep it
  if (!Object.keys(td).length && p?.taxDetails && !String(p.taxDetails).trim().startsWith('{')) td.gstin = String(p.taxDetails).trim();
  const fy = financialYear();
  const maxRate = await computePriorYearMaxRate(propertyId, fy, db);
  td.specifiedPremisesAuto = { fy, value: maxRate > SPECIFIED_PREMISES_THRESHOLD, maxRate, computedAt: new Date().toISOString() };
  const json = JSON.stringify(td);
  await db.property.update({ where: { id: propertyId }, data: { taxDetails: json } });
  cache.delete(propertyId);
  return specifiedPremisesStatus(json);
}

/** Full status (FY, specified, reason). Computes the automatic test once per FY. */
export async function specifiedPremisesInfo(propertyId?: string | null, db: any = prisma): Promise<SpecifiedPremisesStatus | null> {
  if (!propertyId) return null;
  const hit = cache.get(propertyId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const p = await db.property.findFirst({ where: { id: propertyId }, select: { taxDetails: true } });
  let value = specifiedPremisesStatus(p?.taxDetails);
  if (autoNeedsRefresh(p?.taxDetails)) {
    try { value = await refreshSpecifiedPremises(propertyId, db); } catch (e) { console.error('[specified-premises] refresh failed', e); }
  }
  cache.set(propertyId, { value, at: Date.now() });
  return value;
}

/** The property's specified-premises status for the current FY (decides F&B GST 18% vs 5%). */
export async function specifiedPremisesFor(propertyId?: string | null, db: any = prisma): Promise<boolean> {
  return Boolean((await specifiedPremisesInfo(propertyId, db))?.specified);
}

export function forgetSpecifiedPremises(propertyId: string) {
  cache.delete(propertyId);
}
