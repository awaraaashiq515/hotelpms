/**
 * Which hotel an enquiry belongs to.
 *
 * The Enquiry table has no hotel column, and also holds the sales leads of the OrderMint website.
 * Until a column is added, the hotel is kept beside it in SystemSetting. An enquiry without a
 * hotel is a platform lead, so only the platform admin sees it.
 */
import { prisma } from '@/lib/prisma';
import { PropertyAccessError } from '@/lib/property-access';

const PREFIX = 'ENQUIRY_HOTEL_';

export async function linkEnquiryToHotel(enquiryId: string, propertyId?: string | null): Promise<void> {
  if (!propertyId) return;
  const key = PREFIX + enquiryId;
  await prisma.systemSetting.upsert({ where: { key }, create: { key, value: propertyId }, update: { value: propertyId } });
}

export async function hotelEnquiryIds(session: { propertyId?: string | null; organizationId?: string | null }): Promise<string[]> {
  const hotels = session.organizationId
    ? (await prisma.property.findMany({ where: { organizationId: session.organizationId }, select: { id: true } })).map((p) => p.id)
    : [session.propertyId || '__none__'];
  const links = await prisma.systemSetting.findMany({
    where: { key: { startsWith: PREFIX }, value: { in: hotels } },
    select: { key: true },
  });
  return links.map((l) => l.key.slice(PREFIX.length));
}

export async function assertHotelEnquiry(session: any, enquiryId: string): Promise<void> {
  if (session.role === 'SUPER_ADMIN') return;
  if (!(await hotelEnquiryIds(session)).includes(enquiryId)) throw new PropertyAccessError('Query not found', 404);
}
