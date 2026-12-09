import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, getMultiTenantWhere, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { validateDiscount } from '@/lib/validators/indian';
import { canAccessProperty } from '@/lib/property-access';
import { PricingError, RATE_MANAGER_ROLES, checkAmount, checkDiscountPercent, checkGstRate } from '@/lib/hotel/pricing-guard';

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
        select: {
          hmsEnabled: true,
          type: true,
          city: true,
          code: true,
          organizationId: true,
          organization: { select: { businessType: true } },
        }
      });
      if (prop && !prop.hmsEnabled && prop.type !== 'HOTEL') {
        if (prop.organization?.businessType === 'BOTH_SEPARATE') {
          return apiResponse([], 'No rooms for standalone restaurant');
        }
        const orgHotels = await prisma.property.findMany({
          where: {
            organizationId: prop.organizationId || session.organizationId,
            OR: [
              { hmsEnabled: true },
              { type: 'HOTEL' }
            ]
          },
          select: { id: true, city: true, code: true },
          orderBy: { createdAt: 'asc' }
        });
        const matchedHotel =
          orgHotels.find((h) => prop.city && h.city && h.city.toLowerCase() === prop.city.toLowerCase()) ||
          orgHotels.find((h) => prop.code && h.code && prop.code.toLowerCase().startsWith(h.code.toLowerCase())) ||
          orgHotels[0];
        if (matchedHotel) {
          targetPropertyId = matchedHotel.id;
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
    if (targetPropertyId) {
      const hasDirectAccess = await canAccessProperty(session, targetPropertyId, prisma);
      if (!hasDirectAccess) {
        // Allow read-only room listing if targetPropertyId is the organization's Hotel property
        // resolved for a Restaurant POS / staff user in the same organization.
        const targetProp = !propertyIdParam
          ? await prisma.property.findUnique({ where: { id: targetPropertyId }, select: { organizationId: true } })
          : null;
        if (!targetProp || targetProp.organizationId !== session.organizationId) {
          return apiError(new Error('You do not have access to this hotel.'), 403);
        }
      }
    }

    const rooms = await prisma.room.findMany({
      where: targetPropertyId ? { propertyId: targetPropertyId } : getMultiTenantWhere(session, propertyIdParam),
      include: {
        roomType: true,
      },
      orderBy: { roomNumber: 'asc' },
    });

    return apiResponse(rooms);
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
      id, 
      status, 
      housekeepingStatus, 
      maintenanceStatus,
      amenities,
      customRate,
      discount,
      gstRate,
      isVIP,
      isDND,
      description,
      roomNumber,
      floor,
      roomTypeId
    } = body;

    if (!id) {
      return apiError(new Error('Room ID is required'), 400);
    }

    // Security: the room must belong to a hotel this login can access
    const existing = await prisma.room.findUnique({ where: { id }, select: { propertyId: true } });
    if (!existing || !(await canAccessProperty(session, existing.propertyId, prisma))) {
      return apiError(new Error('Room not found'), 404);
    }
    // N12: rates and discounts are checked; only managers/owners may change prices
    const changesPrice = customRate !== undefined || discount !== undefined || gstRate !== undefined;
    if (changesPrice && !RATE_MANAGER_ROLES.includes((session as any).role)) {
      return apiError(new Error('Only a manager or the owner can change room rates and discounts.'), 403);
    }
    let safeRate, safeDiscount, safeGst;
    try {
      safeRate = checkAmount(customRate, 'Room rate');
      safeDiscount = checkDiscountPercent(discount, (session as any).role);
      safeGst = checkGstRate(gstRate);
    } catch (e: any) {
      if (e instanceof PricingError) return apiError(e, e.status);
      throw e;
    }
    if (roomTypeId) {
      const rt = await prisma.roomType.findUnique({ where: { id: roomTypeId }, select: { propertyId: true } });
      if (!rt || rt.propertyId !== existing.propertyId) return apiError(new Error('Room type not found'), 404);
    }

    const room = await prisma.room.update({
      where: { id },
      data: {
        status: status || undefined,
        housekeepingStatus: housekeepingStatus || undefined,
        maintenanceStatus: maintenanceStatus !== undefined ? (maintenanceStatus ? maintenanceStatus : null) : undefined,
        amenities: amenities !== undefined ? amenities : undefined,
        customRate: safeRate === undefined ? undefined : (safeRate || null),
        discount: safeDiscount,
        gstRate: safeGst === undefined ? undefined : (safeGst ?? 0),
        isVIP: isVIP !== undefined ? isVIP : undefined,
        isDND: isDND !== undefined ? isDND : undefined,
        description: description !== undefined ? description : undefined,
        roomNumber: roomNumber || undefined,
        floor: floor || undefined,
        roomTypeId: roomTypeId || undefined,
      },
      include: { roomType: true },
    });

    return apiResponse(room, 'Room status updated successfully');
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    let propertyId = body.propertyId || await resolveAdminProperty(session, prisma);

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
          propertyId = hotelProp.id;
        }
      }
    }

    if (!propertyId) {
      return apiError(new Error('No property context found.'), 400);
    }
    if (!(await canAccessProperty(session, propertyId, prisma)) || !RATE_MANAGER_ROLES.includes((session as any).role)) {
      return apiError(new Error('Only a manager or the owner of this hotel can add rooms.'), 403);
    }

    const { 
      roomNumber, 
      roomTypeId, 
      floor,
      amenities,
      customRate,
      discount,
      gstRate,
      isVIP,
      description
    } = body;

    let newRate, newDiscount, newGst;
    try {
      newRate = checkAmount(customRate, 'Room rate');
      newDiscount = checkDiscountPercent(discount, (session as any).role);
      newGst = checkGstRate(gstRate);
    } catch (e: any) {
      if (e instanceof PricingError) return apiError(e, e.status);
      throw e;
    }
    const rtCheck = roomTypeId ? await prisma.roomType.findUnique({ where: { id: roomTypeId }, select: { propertyId: true } }) : null;
    if (!rtCheck || rtCheck.propertyId !== propertyId) return apiError(new Error('Room type not found'), 404);

    const room = await prisma.room.create({
      data: {
        propertyId,
        roomTypeId,
        roomNumber,
        floor: floor || '1',
        status: 'AVAILABLE',
        housekeepingStatus: 'CLEAN',
        amenities: amenities || null,
        customRate: newRate || null,
        discount: newDiscount ?? null,
        gstRate: newGst ?? 0,
        isVIP: isVIP || false,
        description: description || null,
      },
      include: { roomType: true },
    });

    return apiResponse(room, 'Room created successfully', 201);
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
      return apiError(new Error('Room ID is required'), 400);
    }

    const room = await prisma.room.findUnique({
      where: { id },
      include: {
        checkIns: {
          where: { status: 'ACTIVE' }
        }
      }
    });

    if (!room || !(await canAccessProperty(session, room.propertyId, prisma))) {
      return apiError(new Error('Room not found'), 404);
    }
    if (!RATE_MANAGER_ROLES.includes((session as any).role)) {
      return apiError(new Error('Only a manager or the owner can delete rooms.'), 403);
    }

    if (room.status === 'OCCUPIED' || room.checkIns.length > 0) {
      return apiError(new Error('Cannot delete an occupied room. Check out the guest first.'), 400);
    }

    await prisma.room.delete({
      where: { id }
    });

    return apiResponse(null, 'Room deleted successfully');
  } catch (error) {
    return apiError(error);
  }
}
