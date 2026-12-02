import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { getSession } from '@/lib/session';
import { canAccessProperty } from '@/lib/property-access';

// GET /api/spa?propertyId=xxx — List all spas for a property
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const propertyId = searchParams.get('propertyId');

    if (!propertyId) {
      return NextResponse.json({ error: 'propertyId required' }, { status: 400 });
    }
    if (!(await canAccessProperty(session, propertyId, prisma))) {
      return NextResponse.json({ error: 'You do not have access to this property.' }, { status: 403 });
    }

    // Previously this had no auth check and returned the full Spa row,
    // which includes passwordHash (the spa owner's own login credential).
    // Only the hotel-admin spa-owners page calls this, so require a
    // session with access to the property and strip the hash.
    const spas = await prisma.spa.findMany({
      where: { propertyId },
      include: {
        _count: {
          select: {
            services: true,
            therapists: true,
            bookings: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    type SpaRow = (typeof spas)[number];
    const safeSpas = spas.map(({ passwordHash: _passwordHash, ...rest }: SpaRow) => {
      void _passwordHash;
      return rest;
    });

    return NextResponse.json({ spas: safeSpas });
  } catch (error) {
    console.error('[GET /api/spa]', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

// POST /api/spa — Create a new spa
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      propertyId,
      name,
      description,
      phone,
      email,
      address,
      openTime,
      closeTime,
      commissionPct,
      gstNumber,
      ownerName,
      ownerPhone,
      ownerEmail,
      password,
    } = body;

    if (!propertyId || !name) {
      return NextResponse.json({ error: 'propertyId and name required' }, { status: 400 });
    }
    // Previously anyone could create a spa attached to an arbitrary
    // propertyId with no auth at all, enabling spaEnabled on that
    // property and setting its owner credential.
    if (!(await canAccessProperty(session, propertyId, prisma))) {
      return NextResponse.json({ error: 'You do not have access to this property.' }, { status: 403 });
    }

    const normalizedEmail = ownerEmail ? String(ownerEmail).trim().toLowerCase() : (email ? String(email).trim().toLowerCase() : null);
    const passwordHash = password ? await bcrypt.hash(String(password).trim(), 10) : null;

    // Enable spa on property
    await prisma.property.update({
      where: { id: propertyId },
      data: { spaEnabled: true },
    });

    const spa = await prisma.spa.create({
      data: {
        propertyId,
        name,
        description,
        phone,
        email,
        address,
        openTime: openTime || '09:00',
        closeTime: closeTime || '21:00',
        commissionPct: commissionPct ? parseFloat(commissionPct) : 0,
        gstNumber,
        ownerName,
        ownerPhone,
        ownerEmail: normalizedEmail,
        passwordHash,
        isActive: true,
      },
    });

    const { passwordHash: _createdPasswordHash, ...safeSpa } = spa;
    void _createdPasswordHash;

    return NextResponse.json({ spa: safeSpa }, { status: 201 });
  } catch (error) {
    console.error('[POST /api/spa]', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
