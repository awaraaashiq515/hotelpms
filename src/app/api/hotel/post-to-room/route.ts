import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { guardSession } from '@/lib/api-guard';
import { FolioPostError, findOpenRoomFolio, postToFolio } from '@/lib/hotel/folio-post';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const roomNumber = searchParams.get('roomNumber');
    const roomId = searchParams.get('roomId');
    const propertyId = searchParams.get('propertyId') || await resolveAdminProperty(session, prisma);
    const guard = await guardSession({ propertyId });
    if (guard.denied) return guard.denied;

    if (!roomNumber && !roomId) {
      return apiError(new Error('Room number or Room ID is required.'), 400);
    }
    if (!propertyId) {
      return apiError(new Error('No property context found.'), 400);
    }

    let targetPropertyId = propertyId;
    if (propertyId) {
      const prop = await prisma.property.findUnique({
        where: { id: propertyId },
        select: { hmsEnabled: true, type: true, organizationId: true }
      });
      if (prop && !prop.hmsEnabled && prop.type !== 'HOTEL') {
        const hotelProp = await prisma.property.findFirst({
          where: {
            organizationId: prop.organizationId || session.organizationId,
            OR: [
              { hmsEnabled: true },
              { type: 'HOTEL' }
            ]
          },
          select: { id: true }
        });
        if (hotelProp) {
          targetPropertyId = hotelProp.id;
        }
      }
    }

    const stay = await findOpenRoomFolio(prisma, targetPropertyId, { roomId, roomNumber });
    if (!stay) {
      return apiError(new Error('Room is not currently occupied.'), 404);
    }
    const { checkIn: activeCheckIn, folio } = stay;

    if (!folio) {
      return apiError(new Error('No open billing account found for this room.'), 404);
    }

    return apiResponse({
      roomId: activeCheckIn.roomId,
      roomNumber: activeCheckIn.room.roomNumber,
      guestName: `${activeCheckIn.guest.firstName} ${activeCheckIn.guest.lastName || ''}`.trim(),
      guestId: activeCheckIn.guestId,
      folioId: folio.id,
      checkInId: activeCheckIn.id
    });
  } catch (error) {
    if (error instanceof FolioPostError) return apiError(error, error.status);
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { roomNumber, amount, description, sourceRefId } = body;

    const propertyId = body.propertyId || await resolveAdminProperty(session, prisma);
    const guard = await guardSession({ propertyId });
    if (guard.denied) return guard.denied;

    if (!roomNumber || amount === undefined || !description) {
      return apiError(new Error('Room Number, Amount, and Description are required.'), 400);
    }
    if (!propertyId) {
      return apiError(new Error('No property context found.'), 400);
    }

    let targetPropertyId = propertyId;
    if (propertyId) {
      const prop = await prisma.property.findUnique({
        where: { id: propertyId },
        select: { hmsEnabled: true, type: true, organizationId: true }
      });
      if (prop && !prop.hmsEnabled && prop.type !== 'HOTEL') {
        const hotelProp = await prisma.property.findFirst({
          where: {
            organizationId: prop.organizationId || session.organizationId,
            OR: [
              { hmsEnabled: true },
              { type: 'HOTEL' }
            ]
          },
          select: { id: true }
        });
        if (hotelProp) {
          targetPropertyId = hotelProp.id;
        }
      }
    }

    const val = Number(amount);
    if (!Number.isFinite(val) || val <= 0) {
      return apiError(new Error('Amount must be more than zero.'), 400);
    }

    const stay = await findOpenRoomFolio(prisma, targetPropertyId, { roomNumber });
    if (!stay) {
      return apiError(new Error('Room is not currently occupied.'), 400);
    }
    if (!stay.folio) {
      return apiError(new Error('No open billing account found for this room.'), 400);
    }

    const { transaction } = await postToFolio(stay.folio.id, {
      txnType: 'DEBIT',
      amount: val,
      description,
      sourceModule: 'POS',
      sourceRefId: sourceRefId || null,
    });

    // Reset Table status to VACANT if sourceRefId was a dining table order
    if (sourceRefId) {
      try {
        const order = await prisma.posOrder.findFirst({
          where: { deletedAt: null, id: sourceRefId, propertyId },
          select: { restaurantTableId: true }
        });
        if (order?.restaurantTableId) {
          await prisma.table.update({
            where: { id: order.restaurantTableId },
            data: { status: 'VACANT' }
          });
        }
      } catch (e) {
        console.error('[post-to-room] Failed to reset table status:', e);
      }
    }

    return apiResponse(transaction, 'Charge posted to room successfully', 201);
  } catch (error) {
    if (error instanceof FolioPostError) return apiError(error, error.status);
    return apiError(error);
  }
}
