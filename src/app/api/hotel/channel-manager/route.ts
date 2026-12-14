import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { resolveAuthorizedPropertyId, canAccessProperty, PropertyAccessError } from '@/lib/property-access';

import { CHANNEL_MANAGER_ROLES } from '@/lib/hotel/channel-roles';
// A channel counts as live only if it synced within this many minutes.
const SYNC_FRESH_MINUTES = Math.max(5, parseInt(process.env.CHANNEL_SYNC_FRESH_MINUTES || '60', 10) || 60);

function accessError(e: unknown) {
  if (e instanceof PropertyAccessError) return apiError(new Error(e.message), (e as any).status || 403);
  return null;
}

async function channelForSession(session: any, id: string) {
  const ch = await prisma.channelConnection.findUnique({ where: { id } });
  if (!ch || !(await canAccessProperty(session, ch.propertyId, prisma))) return null;
  return ch;
}

function hideSecrets<T extends Record<string, any>>(c: T) {
  const { apiKey, apiSecret, ...rest } = c as any;
  return { ...rest, hasApiKey: !!apiKey, hasApiSecret: !!apiSecret };
}

const DEFAULT_OTA_CHANNELS = [
  {
    channelCode: 'BOOKING_COM',
    name: 'Booking.com',
    logo: '🏨',
    status: 'DISCONNECTED',
    commissionPct: 15.0,
    rateMultiplier: 1.15,
    autoSyncRates: false,
    autoSyncInventory: false,
    autoImportBookings: false,
  },
  {
    channelCode: 'EXPEDIA',
    name: 'Expedia',
    logo: '✈️',
    status: 'DISCONNECTED',
    commissionPct: 18.0,
    rateMultiplier: 1.18,
    autoSyncRates: false,
    autoSyncInventory: false,
    autoImportBookings: false,
  },
  {
    channelCode: 'AGODA',
    name: 'Agoda',
    logo: '🌏',
    status: 'DISCONNECTED',
    commissionPct: 14.0,
    rateMultiplier: 1.12,
    autoSyncRates: false,
    autoSyncInventory: false,
    autoImportBookings: false,
  },
  {
    channelCode: 'AIRBNB',
    name: 'Airbnb',
    logo: '🏠',
    status: 'DISCONNECTED',
    commissionPct: 12.0,
    rateMultiplier: 1.10,
    autoSyncRates: false,
    autoSyncInventory: false,
    autoImportBookings: false,
  },
  {
    channelCode: 'MAKEMYTRIP',
    name: 'MakeMyTrip',
    logo: '🇮🇳',
    status: 'DISCONNECTED',
    commissionPct: 16.0,
    rateMultiplier: 1.14,
    autoSyncRates: false,
    autoSyncInventory: false,
    autoImportBookings: false,
  },
  {
    channelCode: 'GOIBIBO',
    name: 'Goibibo',
    logo: '🎯',
    status: 'DISCONNECTED',
    commissionPct: 15.0,
    rateMultiplier: 1.12,
    autoSyncRates: false,
    autoSyncInventory: false,
    autoImportBookings: false,
  },
  {
    channelCode: 'GOOGLE_HOTEL_ADS',
    name: 'Google Hotel Ads',
    logo: '🔍',
    status: 'DISCONNECTED',
    commissionPct: 10.0,
    rateMultiplier: 1.05,
    autoSyncRates: false,
    autoSyncInventory: false,
    autoImportBookings: false,
  },
  {
    channelCode: 'TRIP_COM',
    name: 'Trip.com',
    logo: '🌐',
    status: 'DISCONNECTED',
    commissionPct: 15.0,
    rateMultiplier: 1.15,
    autoSyncRates: false,
    autoSyncInventory: false,
    autoImportBookings: false,
  },
  {
    channelCode: 'HOSTELWORLD',
    name: 'Hostelworld',
    logo: '🛏️',
    status: 'DISCONNECTED',
    commissionPct: 12.0,
    rateMultiplier: 1.10,
    autoSyncRates: false,
    autoSyncInventory: false,
    autoImportBookings: false,
  },
];

// GET /api/hotel/channel-manager - Fetch all channels, summary KPIs, room mappings, parity matrix
export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    let propertyId: string | null;
    try {
      propertyId = await resolveAuthorizedPropertyId(session, { propertyId: searchParams.get('propertyId'), propertyCode: searchParams.get('propertyCode') }, prisma);
    } catch (e) {
      const r = accessError(e); if (r) return r; throw e;
    }
    if (!propertyId && session.role === 'RESTAURANTS_ADMIN') {
      propertyId = await resolveAdminProperty(session, prisma);
    }
    if (!propertyId) return apiError(new Error('Property not found'), 404);

    // Check if property has channels, if 0 then seed default OTA channels
    let channels = await prisma.channelConnection.findMany({
      where: { propertyId },
      include: {
        roomMappings: {
          include: { roomType: true },
        },
      },
      orderBy: [{ createdAt: 'asc' }],
    });

    if (channels.length === 0) {
      for (const def of DEFAULT_OTA_CHANNELS) {
        await prisma.channelConnection.create({
          data: {
            propertyId,
            channelCode: def.channelCode,
            name: def.name,
            logo: def.logo,
            status: def.status,
            commissionPct: def.commissionPct,
            rateMultiplier: def.rateMultiplier,
            autoSyncRates: def.autoSyncRates,
            autoSyncInventory: def.autoSyncInventory,
            autoImportBookings: def.autoImportBookings,
            totalBookingsReceived: 0,
            totalRevenueGenerated: 0,
            lastSyncAt: null, // never synced until a real sync happens
          },
        }).catch(() => null);
      }

      channels = await prisma.channelConnection.findMany({
        where: { propertyId },
        include: {
          roomMappings: {
            include: { roomType: true },
          },
        },
        orderBy: [{ createdAt: 'asc' }],
      });
    }

    // Fetch Room Types and Reservations
    const [roomTypes, reservations, rooms] = await Promise.all([
      prisma.roomType.findMany({
        where: { propertyId },
        include: { rooms: true },
      }),
      prisma.reservation.findMany({
        where: { deletedAt: null, propertyId },
        select: { id: true, totalAmount: true, status: true, arrivalDate: true, companyName: true, addOnNotes: true },
      }).catch(() => []),
      prisma.room.findMany({
        where: { propertyId },
      }).catch(() => []),
    ]);

    // Compute actual channel statistics from real reservations & real sync health
    const freshSince = Date.now() - SYNC_FRESH_MINUTES * 60 * 1000;
    const enrichedChannels = channels.map((c) => {
      const channelRes = reservations.filter((r) => {
        if (r.status === 'CANCELLED') return false;
        const src = `${r.companyName || ''} ${r.addOnNotes || ''}`.toLowerCase();
        const cName = c.name.toLowerCase();
        const cCode = c.channelCode.toLowerCase().replace(/_/g, '');
        return src.includes(cName) || src.includes(cCode);
      });

      const actualBookings = channelRes.length;
      const actualRevenue = channelRes.reduce((sum, r) => sum + (r.totalAmount || 0), 0);
      // Old demo rows were marked CONNECTED without any credentials — those are not really connected.
      const configured = !!(c.hotelIdOnChannel && c.apiKey);
      const effectiveStatus = c.status === 'CONNECTED' && !configured ? 'NOT_CONFIGURED' : c.status;
      const neverSynced = effectiveStatus === 'CONNECTED' && !c.lastSyncAt;
      const isStale = effectiveStatus === 'CONNECTED' && !neverSynced && new Date(c.lastSyncAt as any).getTime() < freshSince;
      const isLive = effectiveStatus === 'CONNECTED' && !neverSynced && !isStale;

      return {
        ...hideSecrets(c),
        status: effectiveStatus,
        storedStatus: c.status,
        isStale: isStale || neverSynced,
        isLive,
        health: neverSynced ? 'NOT_SYNCED' : isStale ? 'STALE' : (effectiveStatus === 'CONNECTED' ? 'HEALTHY' : effectiveStatus),
        totalBookingsReceived: actualBookings > 0 ? actualBookings : (c.totalBookingsReceived || 0),
        totalRevenueGenerated: actualRevenue > 0 ? actualRevenue : (c.totalRevenueGenerated || 0),
      };
    });

    // Compute Summary KPIs
    const totalChannels = enrichedChannels.length;
    const connectedChannels = enrichedChannels.filter((c) => c.status === 'CONNECTED').length;
    const liveChannels = enrichedChannels.filter((c: any) => c.isLive).length;
    const staleChannels = enrichedChannels.filter((c: any) => c.status === 'CONNECTED' && !c.isLive).length;
    const syncingChannels = enrichedChannels.filter((c) => c.status === 'SYNCING').length;
    const pausedChannels = enrichedChannels.filter((c) => c.status === 'PAUSED').length;
    const disconnectedChannels = enrichedChannels.filter((c) => c.status === 'DISCONNECTED' || c.status === 'NOT_CONFIGURED').length;

    const totalOtaBookings = enrichedChannels.reduce((s, c) => s + (c.totalBookingsReceived || 0), 0);
    const totalOtaRevenue = enrichedChannels.reduce((s, c) => s + (c.totalRevenueGenerated || 0), 0);

    const connectedList = enrichedChannels.filter((c) => c.status === 'CONNECTED');
    const avgCommissionPct = connectedList.length > 0
      ? Number((connectedList.reduce((s, c) => s + c.commissionPct, 0) / connectedList.length).toFixed(1))
      : 15.0;

    const baseAdr = roomTypes.length > 0
      ? Math.round(roomTypes.reduce((s, rt) => s + rt.baseRate, 0) / roomTypes.length)
      : 0;

    const avgOtaRate = Math.round(baseAdr * (1 + (avgCommissionPct * 0.8) / 100));
    const netOtaYield = Math.round(totalOtaRevenue * (1 - avgCommissionPct / 100));

    // Find most recent sync timestamp
    const syncDates = enrichedChannels.map((c) => c.lastSyncAt).filter(Boolean).map((d) => new Date(d!).getTime());
    const lastGlobalSyncAt = syncDates.length > 0 ? new Date(Math.max(...syncDates)).toISOString() : null;

    const summary: any = {
      totalChannels,
      connectedChannels,
      liveChannels,
      staleChannels,
      syncFreshMinutes: SYNC_FRESH_MINUTES,
      syncWarning: staleChannels > 0
        ? `${staleChannels} connected channel${staleChannels === 1 ? ' has' : 's have'} not synced in the last ${SYNC_FRESH_MINUTES} minutes — rates and availability on the OTA may be out of date.`
        : null,
      canManage: CHANNEL_MANAGER_ROLES.includes(session.role || ''),
      syncingChannels,
      pausedChannels,
      disconnectedChannels,
      totalOtaBookings,
      totalOtaRevenue,
      avgCommissionPct,
      avgOtaRate,
      netOtaYield,
      lastGlobalSyncAt,
    };

    // Construct Rate & Inventory Parity Matrix
    const parityMatrix = roomTypes.map((rt) => {
      const typeRooms = rooms.filter((r) => r.roomTypeId === rt.id).length || rt.rooms?.length || 0;

      const channelColumns = enrichedChannels.map((ch) => {
        const mapping = ch.roomMappings?.find((m: any) => m.roomTypeId === rt.id);
        const markupPct = mapping ? mapping.priceMarkupPct : Math.round((ch.rateMultiplier - 1) * 100);
        const channelRate = Math.round(rt.baseRate * (1 + markupPct / 100));
        const allocated = mapping?.allocatedRooms ?? 0;
        const stopSell = mapping?.stopSell ?? false;

        return {
          channelCode: ch.channelCode,
          channelName: ch.name,
          channelStatus: (ch as any).status,
          rate: ch.status === 'CONNECTED' && mapping ? channelRate : 0,
          mapped: !!mapping,
          markupPct,
          allocatedRooms: allocated,
          stopSell,
        };
      });

      return {
        roomTypeId: rt.id,
        roomTypeName: rt.name,
        baseRate: rt.baseRate,
        totalInventory: typeRooms,
        channels: channelColumns,
      };
    });

    // Parity score: share of (connected channel × room type) pairs that are mapped and selling.
    const pairs = parityMatrix.flatMap((row) => row.channels.filter((c) => c.channelStatus === 'CONNECTED'));
    summary.parityScore = pairs.length ? Math.round((pairs.filter((c: any) => c.mapped && !c.stopSell).length / pairs.length) * 100) : null;
    summary.mappedRoomTypes = roomTypes.filter((rt) => enrichedChannels.some((ch: any) => ch.roomMappings?.some((m: any) => m.roomTypeId === rt.id))).length;

    return apiResponse({
      summary,
      channels: enrichedChannels,
      roomTypes,
      parityMatrix,
    });
  } catch (error) {
    return apiError(error);
  }
}

// POST /api/hotel/channel-manager - Connect / Add custom OTA Channel
export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    if (!CHANNEL_MANAGER_ROLES.includes(session.role || '')) {
      return apiError(new Error('Only the owner or manager can connect channels'), 403);
    }

    const body = await request.json();
    let propertyId: string | null;
    try {
      propertyId = await resolveAuthorizedPropertyId(session, { propertyId: body.propertyId }, prisma);
    } catch (e) {
      const r = accessError(e); if (r) return r; throw e;
    }
    if (!propertyId && session.role === 'RESTAURANTS_ADMIN') {
      propertyId = await resolveAdminProperty(session, prisma);
    }

    if (!propertyId) return apiError(new Error('Property ID is required'), 400);

    const {
      channelCode,
      name,
      logo = '🌐',
      hotelIdOnChannel,
      apiKey,
      apiSecret,
      channelManagerProvider = 'DIRECT_API',
      commissionPct = 15,
      rateMultiplier = 1.15,
      autoSyncRates = true,
      autoSyncInventory = true,
      autoImportBookings = true,
    } = body;

    if (!channelCode || !name) {
      return apiError(new Error('Channel code and name are required'), 400);
    }
    if (!hotelIdOnChannel || !apiKey) {
      return apiError(new Error('Hotel ID on the channel and API key are required to connect'), 400);
    }
    const commission = Number(commissionPct), multiplier = Number(rateMultiplier);
    if (!Number.isFinite(commission) || commission < 0 || commission > 100 || !Number.isFinite(multiplier) || multiplier <= 0 || multiplier > 5) {
      return apiError(new Error('Commission must be 0–100% and rate multiplier between 0 and 5'), 400);
    }

    const created = await prisma.channelConnection.upsert({
      where: {
        propertyId_channelCode: {
          propertyId,
          channelCode,
        },
      },
      update: {
        name,
        logo,
        hotelIdOnChannel,
        apiKey,
        apiSecret,
        channelManagerProvider,
        commissionPct: Number(commissionPct),
        rateMultiplier: Number(rateMultiplier),
        autoSyncRates: Boolean(autoSyncRates),
        autoSyncInventory: Boolean(autoSyncInventory),
        autoImportBookings: Boolean(autoImportBookings),
        status: 'CONNECTED',
      },
      create: {
        propertyId,
        channelCode,
        name,
        logo,
        hotelIdOnChannel,
        apiKey,
        apiSecret,
        channelManagerProvider,
        commissionPct: Number(commissionPct),
        rateMultiplier: Number(rateMultiplier),
        autoSyncRates: Boolean(autoSyncRates),
        autoSyncInventory: Boolean(autoSyncInventory),
        autoImportBookings: Boolean(autoImportBookings),
        status: 'CONNECTED',
        lastSyncAt: null,
      },
    });

    // Log connection
    await prisma.channelSyncLog.create({
      data: {
        propertyId,
        channelId: created.id,
        actionType: 'CONNECT',
        status: 'PENDING',
        message: `${name} credentials saved via ${channelManagerProvider} — waiting for the first sync`,
      },
    });

    return apiResponse(hideSecrets(created), 'Channel credentials saved — run a sync to go live', 201);
  } catch (error) {
    return apiError(error);
  }
}

// PUT /api/hotel/channel-manager - Update channel settings or toggle status
export async function PUT(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { id, ...updateData } = body;

    if (!id) return apiError(new Error('Channel ID is required'), 400);
    if (!CHANNEL_MANAGER_ROLES.includes(session.role || '')) {
      return apiError(new Error('Only the owner or manager can change channels'), 403);
    }
    if (!(await channelForSession(session, id))) return apiError(new Error('Channel not found'), 404);

    const dataToUpdate: any = {};
    if (updateData.name !== undefined) dataToUpdate.name = updateData.name;
    if (updateData.status !== undefined) {
      if (!['CONNECTED', 'PAUSED', 'DISCONNECTED'].includes(updateData.status)) return apiError(new Error('Invalid status'), 400);
      dataToUpdate.status = updateData.status;
    }
    if (updateData.hotelIdOnChannel !== undefined) dataToUpdate.hotelIdOnChannel = updateData.hotelIdOnChannel;
    if (updateData.apiKey !== undefined) dataToUpdate.apiKey = updateData.apiKey;
    if (updateData.apiSecret !== undefined) dataToUpdate.apiSecret = updateData.apiSecret;
    if (updateData.channelManagerProvider !== undefined) dataToUpdate.channelManagerProvider = updateData.channelManagerProvider;
    if (updateData.commissionPct !== undefined) dataToUpdate.commissionPct = Number(updateData.commissionPct);
    if (updateData.rateMultiplier !== undefined) dataToUpdate.rateMultiplier = Number(updateData.rateMultiplier);
    if (updateData.rateOffset !== undefined) dataToUpdate.rateOffset = Number(updateData.rateOffset);
    if (updateData.autoSyncRates !== undefined) dataToUpdate.autoSyncRates = Boolean(updateData.autoSyncRates);
    if (updateData.autoSyncInventory !== undefined) dataToUpdate.autoSyncInventory = Boolean(updateData.autoSyncInventory);
    if (updateData.autoImportBookings !== undefined) dataToUpdate.autoImportBookings = Boolean(updateData.autoImportBookings);

    const updated = await prisma.channelConnection.update({
      where: { id },
      data: dataToUpdate,
    });

    return apiResponse(hideSecrets(updated), 'Channel settings updated successfully');
  } catch (error) {
    return apiError(error);
  }
}

// DELETE /api/hotel/channel-manager - Disconnect channel
export async function DELETE(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) return apiError(new Error('Channel ID is required'), 400);
    if (!CHANNEL_MANAGER_ROLES.includes(session.role || '')) {
      return apiError(new Error('Only the owner or manager can disconnect channels'), 403);
    }
    if (!(await channelForSession(session, id))) return apiError(new Error('Channel not found'), 404);

    const updated = await prisma.channelConnection.update({
      where: { id },
      data: {
        status: 'DISCONNECTED',
        lastSyncAt: null,
        hotelIdOnChannel: null,
        apiKey: null,
        apiSecret: null,
      },
    });

    return apiResponse(hideSecrets(updated), 'Channel disconnected successfully');
  } catch (error) {
    return apiError(error);
  }
}
