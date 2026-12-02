import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { resolveAuthorizedPropertyId, PropertyAccessError, propertyScopeWhere } from '@/lib/property-access';
import { getSession } from '@/lib/session';
import { getCanonicalHotelStatus } from '@/lib/hotel/room-status-service';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    let propertyId: string | null;
    try {
      // Security (N1): a propertyId/propertyCode in the URL is only a request.
      // The session must be allowed to see that property.
      propertyId = await resolveAuthorizedPropertyId(session, {
        propertyId: searchParams.get('propertyId'),
        propertyCode: searchParams.get('propertyCode'),
      }, prisma);
    } catch (e: any) {
      if (e instanceof PropertyAccessError) return apiError(new Error(e.message), e.status);
      throw e;
    }

    if (!propertyId) {
      return apiError(new Error('No property context found.'), 400);
    }

    const property = await prisma.property.findUnique({ where: { id: propertyId } }).catch(() => null);
    const hotelName = property?.name || 'Grand Luxury Hotel & Resort';
    const hotelAddress = [property?.address, property?.city, property?.state].filter(Boolean).join(', ') || 'Hotel PMS Property & Suites';

    // Canonical single source of truth
    const canonical = await getCanonicalHotelStatus(propertyId);

    const roomTypes = await prisma.roomType.findMany({ where: { propertyId } });
    const floorSet = new Set<number>();
    canonical.rooms.forEach((r) => floorSet.add(r.floor));

    const floors = Array.from(floorSet).sort((a, b) => a - b);
    if (floors.length === 0) floors.push(1);

    const mappedRoomTypes = roomTypes.map((rt) => ({
      id: rt.id,
      name: rt.name,
      code: rt.code,
    }));

    const enrichedSummary = {
      ...canonical.summary,
      hotelName,
      hotelAddress,
    };

    return apiResponse({
      summary: enrichedSummary,
      rooms: canonical.rooms,
      floors,
      roomTypes: mappedRoomTypes,
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const {
      roomId,
      status,
      housekeepingStatus,
      maintenanceStatus,
      isVIP,
      isDND,
      bulkAction,
      roomIds,
    } = body;

    // Handle Bulk Action
    if (bulkAction && Array.isArray(roomIds) && roomIds.length > 0) {
      if (bulkAction === 'MARK_ALL_CLEAN') {
        await prisma.room.updateMany({
          where: { id: { in: roomIds }, ...propertyScopeWhere(session) },
          data: { housekeepingStatus: 'CLEAN', status: 'AVAILABLE' },
        });
      } else if (bulkAction === 'MARK_ALL_DIRTY') {
        await prisma.room.updateMany({
          where: { id: { in: roomIds }, ...propertyScopeWhere(session) },
          data: { housekeepingStatus: 'DIRTY' },
        });
      } else if (bulkAction === 'MARK_ALL_IN_PROGRESS') {
        await prisma.room.updateMany({
          where: { id: { in: roomIds }, ...propertyScopeWhere(session) },
          data: { housekeepingStatus: 'IN_PROGRESS' },
        });
      }
      return apiResponse({ success: true, message: `Bulk action ${bulkAction} applied to ${roomIds.length} rooms` });
    }

    if (!roomId) {
      return apiError(new Error('Room ID is required'), 400);
    }

    // Security: only rooms of a property this user may manage
    const owned = await prisma.room.findFirst({ where: { id: roomId, ...propertyScopeWhere(session) }, select: { id: true } });
    if (!owned) return apiError(new Error('Room not found'), 404);

    const updated = await prisma.room.update({
      where: { id: roomId },
      data: {
        status: status || undefined,
        housekeepingStatus: housekeepingStatus || undefined,
        maintenanceStatus: maintenanceStatus || undefined,
        isVIP: isVIP !== undefined ? Boolean(isVIP) : undefined,
        isDND: isDND !== undefined ? Boolean(isDND) : undefined,
      },
    });

    return apiResponse({ success: true, data: updated });
  } catch (error) {
    return apiError(error);
  }
}
