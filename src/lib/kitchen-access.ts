/**
 * Access to kitchen tickets (KOT).
 *
 * Kitchen screens show tickets of every property in the same organization, for
 * example a hotel and its restaurant that share one kitchen. So a signed-in user
 * may update a ticket of their own property or of a sibling property, never of
 * another organization.
 */
import { prisma } from '@/lib/prisma';
import { guardSession, guardRecord } from '@/lib/api-guard';

type Guard = Awaited<ReturnType<typeof guardSession>>;

export async function guardKitchen(ticket: { propertyId?: string | null } | null | undefined): Promise<Guard> {
  const signedIn = await guardSession();
  if (signedIn.denied) return signedIn;
  const organizationId = signedIn.session.organizationId;
  if (ticket?.propertyId && organizationId) {
    const sibling = await prisma.property.findFirst({
      where: { id: ticket.propertyId, organizationId },
      select: { id: true },
    });
    if (sibling) return { denied: null, session: signedIn.session, propertyId: sibling.id };
  }
  return guardRecord(ticket, { notFound: 'KOT ticket not found' });
}
