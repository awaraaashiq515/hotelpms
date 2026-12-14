import { prisma } from '@/lib/prisma';
import { parseSpecifiedPremises } from '@/lib/hotel/gst-validation';

// Short cache: order routes ask once per item; the setting changes rarely.
const cache = new Map<string, { value: boolean; at: number }>();
const TTL_MS = 30_000;

/** The property's declared "specified premises" status (Hotel Settings → GST). */
export async function specifiedPremisesFor(propertyId?: string | null, db: any = prisma): Promise<boolean> {
  if (!propertyId) return false;
  const hit = cache.get(propertyId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const p = await db.property.findFirst({ where: { id: propertyId }, select: { taxDetails: true } });
  const value = parseSpecifiedPremises(p?.taxDetails);
  cache.set(propertyId, { value, at: Date.now() });
  return value;
}

export function forgetSpecifiedPremises(propertyId: string) {
  cache.delete(propertyId);
}
