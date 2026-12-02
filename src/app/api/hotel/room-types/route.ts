import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, getMultiTenantWhere, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { validatePositiveAmount } from '@/lib/validators/indian';
import { canAccessProperty } from '@/lib/property-access';
import { PricingError, RATE_MANAGER_ROLES, checkAmount, checkGstRate } from '@/lib/hotel/pricing-guard';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const propertyIdParam = searchParams.get('propertyId');

    const propertyId = propertyIdParam || session.propertyId;
    let targetPropertyId = propertyId;

    if (propertyId && propertyId !== 'all' && propertyId !== 'null' && propertyId !== 'undefined') {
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
    } else if (session.organizationId) {
      const hotelProp = await prisma.property.findFirst({
        where: {
          organizationId: session.organizationId,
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

    // Security (N1): the hotel id from the address is only a request
    if (targetPropertyId && ['all', 'null', 'undefined'].includes(targetPropertyId)) targetPropertyId = null;
    if (targetPropertyId && !(await canAccessProperty(session, targetPropertyId, prisma))) {
      return apiError(new Error('You do not have access to this hotel.'), 403);
    }

    const roomTypes = await prisma.roomType.findMany({
      where: targetPropertyId ? { propertyId: targetPropertyId } : getMultiTenantWhere(session, propertyIdParam),
      include: {
        rooms: true,
      },
      orderBy: { name: 'asc' },
    });

    return apiResponse(roomTypes);
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const propertyId = body.propertyId || await resolveAdminProperty(session, prisma);

    if (!propertyId) {
      return apiError(new Error('No property context found.'), 400);
    }
    if (!(await canAccessProperty(session, propertyId, prisma)) || !RATE_MANAGER_ROLES.includes((session as any).role)) {
      return apiError(new Error('Only a manager or the owner of this hotel can add room types.'), 403);
    }

    const { name, code, baseRate, maxOccupancy, baseOccupancy, extraAdultRate, extraChildRate, gstRate } = body;

    if (!validatePositiveAmount(Number(baseRate))) {
      return apiError(new Error('Base rate must be a strictly positive number (> 0).'), 400);
    }
    try {
      checkAmount(extraAdultRate, 'Extra adult rate'); checkAmount(extraChildRate, 'Extra child rate'); checkGstRate(gstRate);
    } catch (e: any) {
      if (e instanceof PricingError) return apiError(e, e.status);
      throw e;
    }

    const roomType = await prisma.roomType.create({
      data: {
        propertyId,
        name,
        code,
        baseRate: Number(baseRate),
        maxOccupancy: Number(maxOccupancy),
        baseOccupancy: baseOccupancy !== undefined ? Number(baseOccupancy) : 2,
        extraAdultRate: extraAdultRate !== undefined ? Number(extraAdultRate) : 0,
        extraChildRate: extraChildRate !== undefined ? Number(extraChildRate) : 0,
        gstRate: gstRate !== undefined && gstRate !== null && gstRate !== '' ? Number(gstRate) : null,
      },
    });

    return apiResponse(roomType, 'Room Type created successfully', 201);
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return apiError(new Error('Room Type ID is required'), 400);
    }
    const ownRt = await prisma.roomType.findUnique({ where: { id }, select: { propertyId: true } });
    if (!ownRt || !(await canAccessProperty(session, ownRt.propertyId, prisma))) {
      return apiError(new Error('Room type not found'), 404);
    }
    if (!RATE_MANAGER_ROLES.includes((session as any).role)) {
      return apiError(new Error('Only a manager or the owner can change room types.'), 403);
    }

    const roomsCount = await prisma.room.count({
      where: { roomTypeId: id }
    });

    if (roomsCount > 0) {
      return apiError(new Error('Cannot delete room type as it is currently assigned to existing rooms. Delete the rooms first.'), 400);
    }

    await prisma.roomType.delete({
      where: { id }
    });

    return apiResponse(null, 'Room Type deleted successfully');
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { id, name, code, baseRate, maxOccupancy, baseOccupancy, extraAdultRate, extraChildRate, gstRate } = body;

    if (!id) {
      return apiError(new Error('Room Type ID is required'), 400);
    }
    const ownRt = await prisma.roomType.findUnique({ where: { id }, select: { propertyId: true } });
    if (!ownRt || !(await canAccessProperty(session, ownRt.propertyId, prisma))) {
      return apiError(new Error('Room type not found'), 404);
    }
    if (!RATE_MANAGER_ROLES.includes((session as any).role)) {
      return apiError(new Error('Only a manager or the owner can change room types.'), 403);
    }

    try {
      if (baseRate !== undefined && !validatePositiveAmount(Number(baseRate))) throw new PricingError('Base rate must be more than ₹0.');
      checkAmount(extraAdultRate, 'Extra adult rate'); checkAmount(extraChildRate, 'Extra child rate'); checkGstRate(gstRate);
    } catch (e: any) {
      if (e instanceof PricingError) return apiError(e, e.status);
      throw e;
    }

    const roomType = await prisma.roomType.update({
      where: { id },
      data: {
        name: name || undefined,
        code: code || undefined,
        baseRate: baseRate !== undefined ? Number(baseRate) : undefined,
        maxOccupancy: maxOccupancy !== undefined ? Number(maxOccupancy) : undefined,
        baseOccupancy: baseOccupancy !== undefined ? Number(baseOccupancy) : undefined,
        extraAdultRate: extraAdultRate !== undefined ? Number(extraAdultRate) : undefined,
        extraChildRate: extraChildRate !== undefined ? Number(extraChildRate) : undefined,
        gstRate: gstRate === null || gstRate === '' ? null : gstRate !== undefined ? Number(gstRate) : undefined,
      },
      include: { rooms: true },
    });

    return apiResponse(roomType, 'Room Type updated successfully');
  } catch (error) {
    return apiError(error);
  }
}
