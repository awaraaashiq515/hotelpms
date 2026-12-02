import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { canAccessProperty } from '@/lib/property-access';
import { CHANNEL_MANAGER_ROLES } from '@/lib/hotel/channel-roles';

async function ownChannel(session: any, channelId: string) {
  const ch = await prisma.channelConnection.findUnique({ where: { id: channelId }, select: { id: true, propertyId: true, name: true } });
  if (!ch || !(await canAccessProperty(session, ch.propertyId, prisma))) return null;
  return ch;
}

// GET /api/hotel/channel-manager/mapping?channelId=...
export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const channelId = searchParams.get('channelId');

    if (!channelId) return apiError(new Error('Channel ID is required'), 400);
    if (!(await ownChannel(session, channelId))) return apiError(new Error('Channel not found'), 404);

    const mappings = await prisma.channelRoomMapping.findMany({
      where: { channelId },
      include: { roomType: true },
    });

    return apiResponse(mappings);
  } catch (error) {
    return apiError(error);
  }
}

// POST /api/hotel/channel-manager/mapping - Upsert room mapping
export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const {
      channelId,
      roomTypeId,
      otaRoomId = null,
      otaRoomName = null,
      ratePlanCode = 'STANDARD',
      allocatedRooms = 10,
      priceMarkupPct = 0,
      isAvailable = true,
      stopSell = false,
    } = body;

    if (!channelId || !roomTypeId) {
      return apiError(new Error('Channel ID and Room Type ID are required'), 400);
    }
    if (!CHANNEL_MANAGER_ROLES.includes(session.role || '')) {
      return apiError(new Error('Only the owner or manager can change channel mappings'), 403);
    }
    const channel = await ownChannel(session, channelId);
    if (!channel) return apiError(new Error('Channel not found'), 404);
    const rt = await prisma.roomType.findFirst({ where: { id: roomTypeId, propertyId: channel.propertyId }, select: { id: true } });
    if (!rt) return apiError(new Error('Room type does not belong to this hotel'), 400);
    const alloc = Number(allocatedRooms), markup = Number(priceMarkupPct);
    if (!Number.isFinite(alloc) || alloc < 0 || !Number.isFinite(markup) || markup < -50 || markup > 200) {
      return apiError(new Error('Allocated rooms must be 0 or more and markup between -50% and 200%'), 400);
    }

    const mapping = await prisma.channelRoomMapping.upsert({
      where: {
        channelId_roomTypeId: {
          channelId,
          roomTypeId,
        },
      },
      update: {
        otaRoomId,
        otaRoomName,
        ratePlanCode,
        allocatedRooms: Number(allocatedRooms),
        priceMarkupPct: Number(priceMarkupPct),
        isAvailable: Boolean(isAvailable),
        stopSell: Boolean(stopSell),
      },
      create: {
        channelId,
        roomTypeId,
        otaRoomId,
        otaRoomName,
        ratePlanCode,
        allocatedRooms: Number(allocatedRooms),
        priceMarkupPct: Number(priceMarkupPct),
        isAvailable: Boolean(isAvailable),
        stopSell: Boolean(stopSell),
      },
    });

    // Also trigger log
    {
      await prisma.channelSyncLog.create({
        data: {
          propertyId: channel.propertyId,
          channelId,
          actionType: stopSell ? 'STOP_SELL' : 'RATE_PUSH',
          status: 'PENDING',
          message: stopSell
            ? `Stop-sell saved for ${channel.name} (not yet sent to the OTA)`
            : `Room mapping and ${priceMarkupPct}% markup saved for ${channel.name} (not yet sent to the OTA)`,
        },
      });
    }

    return apiResponse(mapping, 'Room mapping saved successfully');
  } catch (error) {
    return apiError(error);
  }
}
