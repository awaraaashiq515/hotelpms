import { prisma } from '@/lib/prisma';
import { apiError, apiResponse } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { assertManager } from '@/lib/record-access';

/** Tells a manager whether the booking mailbox is set up. Never returns the mailbox password. */
export async function GET() {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);
    assertManager(session);

    const property = session.propertyId
      ? await prisma.property.findUnique({
          where: { id: session.propertyId },
          select: { id: true, name: true, bookingEmail: true, gmailAppPassword: true },
        })
      : null;

    return apiResponse({
      authenticated: true,
      dbProperty: property && {
        id: property.id,
        name: property.name,
        bookingEmailSet: Boolean(property.bookingEmail),
        mailboxPasswordSet: Boolean(property.gmailAppPassword),
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
