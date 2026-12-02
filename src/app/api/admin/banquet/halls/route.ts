import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiError } from '@/lib/api-utils';
import { getSession, SessionPayload } from '@/lib/session';
import { canAccessProperty } from '@/lib/property-access';

// BanquetHall only has a plain propertyId scalar, no relation to Property,
// so resolve the caller's own property ids directly rather than relying on
// getMultiTenantWhere (same reasoning as banquet/bookings/route.ts).
async function allowedPropertyIds(session: SessionPayload): Promise<string[] | null> {
  if (session.organizationId) {
    const props = await prisma.property.findMany({ where: { organizationId: session.organizationId }, select: { id: true } });
    return props.map((p: { id: string }) => p.id);
  }
  if (session.propertyId) return [session.propertyId];
  return null;
}

// GET: Fetch all banquet halls
export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const propertyIdParam = searchParams.get('propertyId');

    // No auth check and no default scoping at all before this: with no
    // propertyId in the query string (which is how the banquet page actually
    // calls it) this returned every hotel's halls, rates included.
    const where: any = {};
    if (propertyIdParam) {
      if (!(await canAccessProperty(session, propertyIdParam, prisma))) {
        return apiError(new Error('You do not have access to this property.'), 403);
      }
      where.propertyId = propertyIdParam;
    } else {
      const ids = await allowedPropertyIds(session);
      if (!ids) return NextResponse.json({ success: true, data: [] });
      where.propertyId = { in: ids };
    }

    const halls = await prisma.banquetHall.findMany({
      where,
      orderBy: { capacity: 'desc' }
    });

    return NextResponse.json({ success: true, data: halls });
  } catch (error: any) {
    console.error('[Banquet Halls GET Error]:', error);
    return NextResponse.json({ success: false, message: error.message || 'Server error' }, { status: 500 });
  }
}

// POST: Create a new banquet hall
export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { name, code, capacity, minCapacity, baseRate, hourlyRate, description, amenities } = body;
    // propertyId comes from the session, not the request body, for the same
    // reason as banquet/bookings/route.ts's POST.
    const propertyId = session.propertyId || null;

    if (!name) {
      return NextResponse.json({ success: false, message: 'Hall name is required.' }, { status: 400 });
    }

    const newHall = await prisma.banquetHall.create({
      data: {
        name,
        code: code || `HALL-${Math.floor(100 + Math.random() * 900)}`,
        capacity: capacity ? parseInt(capacity) : 100,
        minCapacity: minCapacity ? parseInt(minCapacity) : 20,
        baseRate: baseRate ? parseFloat(baseRate) : 25000,
        hourlyRate: hourlyRate ? parseFloat(hourlyRate) : 5000,
        description,
        amenities,
        propertyId
      }
    });

    return NextResponse.json({ success: true, data: newHall, message: 'Banquet hall created successfully!' });
  } catch (error: any) {
    console.error('[Banquet Halls POST Error]:', error);
    return NextResponse.json({ success: false, message: error.message || 'Server error' }, { status: 500 });
  }
}

// PUT: Edit hall details
export async function PUT(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { id, name, capacity, minCapacity, baseRate, hourlyRate, description, amenities, isActive } = body;

    if (!id) {
      return NextResponse.json({ success: false, message: 'Hall ID is required.' }, { status: 400 });
    }

    // Scoped to the caller's own properties — update(id) alone let any hotel
    // admin rename, re-price or deactivate any other hotel's banquet hall.
    const ids = await allowedPropertyIds(session);
    if (!ids) return NextResponse.json({ success: false, message: 'Hall not found.' }, { status: 404 });
    const existing = await prisma.banquetHall.findFirst({ where: { id, propertyId: { in: ids } } });
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Hall not found.' }, { status: 404 });
    }

    const updatedHall = await prisma.banquetHall.update({
      where: { id },
      data: {
        name,
        capacity: capacity ? parseInt(capacity) : undefined,
        minCapacity: minCapacity ? parseInt(minCapacity) : undefined,
        baseRate: baseRate ? parseFloat(baseRate) : undefined,
        hourlyRate: hourlyRate ? parseFloat(hourlyRate) : undefined,
        description,
        amenities,
        isActive: isActive !== undefined ? isActive : undefined
      }
    });

    return NextResponse.json({ success: true, data: updatedHall, message: 'Banquet hall updated successfully!' });
  } catch (error: any) {
    console.error('[Banquet Halls PUT Error]:', error);
    return NextResponse.json({ success: false, message: error.message || 'Server error' }, { status: 500 });
  }
}

// DELETE: Delete a banquet hall
export async function DELETE(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, message: 'Hall ID is required.' }, { status: 400 });
    }

    // Same cross-tenant gap as PUT: delete(id) alone had no ownership check.
    const ids = await allowedPropertyIds(session);
    if (!ids) return NextResponse.json({ success: false, message: 'Hall not found.' }, { status: 404 });
    const existing = await prisma.banquetHall.findFirst({ where: { id, propertyId: { in: ids } } });
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Hall not found.' }, { status: 404 });
    }

    await prisma.banquetHall.delete({
      where: { id }
    });

    return NextResponse.json({ success: true, message: 'Banquet hall deleted successfully!' });
  } catch (error: any) {
    console.error('[Banquet Halls DELETE Error]:', error);
    return NextResponse.json({ success: false, message: error.message || 'Server error' }, { status: 500 });
  }
}
