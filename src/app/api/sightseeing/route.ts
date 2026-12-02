import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { canAccessProperty } from '@/lib/property-access';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get('category');
    const propertyId = searchParams.get('propertyId');

    const where: any = { isActive: true };
    if (category) where.category = category;
    if (propertyId) where.propertyId = propertyId;

    const spots = await prisma.sightseeingSpot.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ success: true, data: spots });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      name, category = 'MONUMENT', distance = '2 km',
      timing = '9:00 AM – 6:00 PM', entryFee, rating = 4.7,
      description, photoUrl, tags, contactPhone, propertyId,
    } = body;

    if (!name || !description) {
      return NextResponse.json(
        { success: false, message: 'Spot name and description are required' },
        { status: 400 }
      );
    }

    // SightseeingSpot has no relation to Property, just a nullable scalar.
    // Previously any caller could set an arbitrary propertyId (or leave it
    // null for a platform-wide entry shown to every guest); require the
    // caller to actually have access to the property they're attaching it
    // to, same as the session's own.
    if (propertyId && !(await canAccessProperty(session, propertyId, prisma))) {
      return NextResponse.json({ success: false, message: 'You do not have access to this property.' }, { status: 403 });
    }

    const spot = await prisma.sightseeingSpot.create({
      data: {
        propertyId: propertyId || null,
        name: name.trim(),
        category,
        distance: distance.trim(),
        timing: timing.trim(),
        entryFee: entryFee?.trim() || null,
        rating: Number(rating) || 4.7,
        description: description.trim(),
        photoUrl: photoUrl || null,
        tags: tags || null,
        contactPhone: contactPhone?.trim() || null,
        isActive: true,
      },
    });

    return NextResponse.json({
      success: true,
      message: `${spot.name} added to sightseeing destinations!`,
      data: spot,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) return NextResponse.json({ success: false, message: 'Spot ID required' }, { status: 400 });

    // Previously deleted by id alone with no ownership check, so any
    // caller who knew or guessed a spot id could delete another hotel's
    // (or the platform's shared) sightseeing entry.
    const spot = await prisma.sightseeingSpot.findUnique({ where: { id }, select: { propertyId: true } });
    if (!spot) {
      return NextResponse.json({ success: false, message: 'Spot not found' }, { status: 404 });
    }
    if (spot.propertyId && !(await canAccessProperty(session, spot.propertyId, prisma))) {
      return NextResponse.json({ success: false, message: 'You do not have access to this property.' }, { status: 403 });
    }

    await prisma.sightseeingSpot.delete({ where: { id } });
    return NextResponse.json({ success: true, message: 'Sightseeing spot removed' });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
