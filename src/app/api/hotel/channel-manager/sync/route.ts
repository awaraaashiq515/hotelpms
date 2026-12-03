import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { resolveAuthorizedPropertyId, PropertyAccessError } from '@/lib/property-access';
import { CHANNEL_MANAGER_ROLES } from '@/lib/hotel/channel-roles';

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json().catch(() => ({}));
    const { channelId, syncAll = false } = body;

    if (!CHANNEL_MANAGER_ROLES.includes(session.role || '')) {
      return apiError(new Error('Only the owner or manager can run a channel sync'), 403);
    }
    let propertyId: string | null;
    try {
      propertyId = await resolveAuthorizedPropertyId(session, { propertyId: body.propertyId }, prisma);
    } catch (e) {
      if (e instanceof PropertyAccessError) return apiError(new Error(e.message), (e as any).status || 403);
      throw e;
    }
    if (!propertyId && session.role === 'RESTAURANTS_ADMIN') {
      propertyId = await resolveAdminProperty(session, prisma);
    }
    if (!propertyId) return apiError(new Error('Property not found'), 404);

    // Determine which channels to sync
    let targetChannels: any[] = [];
    if (channelId) {
      const single = await prisma.channelConnection.findFirst({
        where: { id: channelId, propertyId },
        include: { roomMappings: true },
      });
      if (single) targetChannels = [single];
    } else {
      targetChannels = await prisma.channelConnection.findMany({
        where: { propertyId, status: { in: ['CONNECTED', 'SYNCING'] } },
        include: { roomMappings: true },
      });
    }

    if (targetChannels.length === 0) {
      return apiResponse({ syncedCount: 0 }, 'No connected channels found to sync');
    }

    const now = new Date();
    const syncResults: any[] = [];

    const propertyReservations = await prisma.reservation.findMany({
      where: {
        deletedAt: null,
        propertyId,
        status: { not: 'CANCELLED' },
      },
      select: { id: true, totalAmount: true, companyName: true, addOnNotes: true },
    }).catch(() => []);

    // N14: there is no live OTA API connection in this build yet, so a "sync" can only recount
    // the bookings already in the PMS. It must not mark the channel as freshly synced or claim parity.
    for (const ch of targetChannels) {
      const channelRes = propertyReservations.filter((r) => {
        const src = `${r.companyName || ''} ${r.addOnNotes || ''}`.toLowerCase();
        const cName = ch.name.toLowerCase();
        const cCode = ch.channelCode.toLowerCase().replace(/_/g, '');
        return src.includes(cName) || src.includes(cCode);
      });

      const actualBookings = channelRes.length;
      const actualRevenue = channelRes.reduce((s, r) => s + (r.totalAmount || 0), 0);
      const configured = !!(ch.hotelIdOnChannel && ch.apiKey);
      const message = configured
        ? `${ch.name}: booking count refreshed from the PMS (${actualBookings}). Rates and availability were NOT pushed — the OTA connection is not live yet.`
        : `${ch.name}: not configured (hotel ID / API key missing). Nothing was sent to the OTA.`;

      await prisma.channelConnection.update({
        where: { id: ch.id },
        data: {
          lastSyncStatus: 'WARNING',
          lastSyncMessage: message,
          totalBookingsReceived: actualBookings,
          totalRevenueGenerated: actualRevenue,
        },
      });

      await prisma.channelSyncLog.create({
        data: { propertyId, channelId: ch.id, actionType: 'FULL_SYNC', status: 'WARNING', message },
      });

      syncResults.push({
        channelId: ch.id,
        channelName: ch.name,
        status: 'WARNING',
        message,
        newBookings: 0,
        totalBookings: actualBookings,
        syncedAt: null,
      });
    }

    return apiResponse({
      syncedCount: syncResults.length,
      results: syncResults,
      syncedAt: now.toISOString(),
    }, `Checked ${syncResults.length} channel(s) — rates and availability were not pushed to the OTAs (no live connection yet)`);
  } catch (error) {
    return apiError(error);
  }
}
