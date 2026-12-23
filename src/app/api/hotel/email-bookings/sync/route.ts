import { NextRequest, NextResponse } from 'next/server';
import { sameOrganization } from '@/lib/staff-scope';
import { apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { syncAllProperties, syncGmailForProperty } from '@/lib/gmail-imap-syncer';
import { parseEmailWithGemini } from '@/lib/gemini-email-parser';

// POST /api/hotel/email-bookings/sync
// Body: { propertyId?: string } - if propertyId given, sync only that property, else sync all
export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const propertyQuery = body.propertyId || session.propertyId;

    let targetProperty = null;
    if (propertyQuery) {
      targetProperty = await prisma.property.findFirst({
        where: { OR: [{ id: propertyQuery }, { code: propertyQuery }] },
        select: { id: true }
      });
    } else if (session.organizationId) {
      targetProperty = await prisma.property.findFirst({
        where: { organizationId: session.organizationId },
        select: { id: true },
        orderBy: { createdAt: 'asc' }
      });
    }

    const propertyId = targetProperty?.id;
    if (propertyId && !(await sameOrganization(session, propertyId))) return apiError(new Error('Property not found'), 404);

    if (propertyId) {
      // Sync single property
      const result = await syncGmailForProperty(propertyId);

      // Also auto-enrich any existing PENDING email bookings that have incomplete data using Gemini AI
      const incompletePending = await prisma.emailBooking.findMany({
        where: {
          propertyId,
          status: 'PENDING',
          OR: [
            { guestName: null },
            { guestName: 'Unknown Guest' },
            { guestName: 'OTA Guest' },
            { checkIn: null },
            { amount: null },
          ],
        },
        take: 15,
      });

      if (incompletePending.length > 0) {
        const roomTypes = await prisma.roomType.findMany({
          where: { propertyId },
          select: { id: true, name: true },
        });
        await Promise.all(
          incompletePending.map(async (eb) => {
            const parsed = await parseEmailWithGemini({
              subject: eb.subject,
              body: eb.body,
              sender: eb.sender,
              roomTypes,
              fallbackGuestName: eb.guestName,
              fallbackGuestEmail: eb.guestEmail,
              fallbackGuestPhone: eb.guestPhone,
            });
            await prisma.emailBooking.update({
              where: { id: eb.id },
              data: {
                guestName: parsed.guestName || eb.guestName,
                guestEmail: parsed.guestEmail || eb.guestEmail,
                guestPhone: parsed.guestPhone || eb.guestPhone,
                checkIn: parsed.checkIn || eb.checkIn,
                checkOut: parsed.checkOut || eb.checkOut,
                amount: parsed.amount ?? eb.amount,
                source: parsed.source || eb.source,
              },
            }).catch(() => {});
          })
        );
      }

      console.log('[DEBUG] syncGmailForProperty result:', result);
      return NextResponse.json({
        success: true,
        message: result.synced > 0 
          ? `✅ ${result.synced} new booking email(s) synced from Gmail.`
          : result.errors.length > 0 
            ? `❌ Sync failed: ${result.errors[0]}`
            : 'No new booking emails found.',
        data: result,
      });
    } else if (session.role === 'SUPER_ADMIN') {
      // Sync ALL properties (Super Admin only)
      const results = await syncAllProperties();
      const totalSynced = results.reduce((sum, r) => sum + r.synced, 0);
      return NextResponse.json({
        success: true,
        message: `Sync complete. ${totalSynced} new booking(s) found across ${results.length} hotel(s).`,
        data: results,
      });
    } else {
      return NextResponse.json({ success: false, message: 'No property ID found in session' }, { status: 400 });
    }
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message || 'Sync failed' }, { status: 500 });
  }
}
