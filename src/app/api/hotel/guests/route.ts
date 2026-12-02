import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, getMultiTenantWhere } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { maskAadhaar } from '@/lib/hotel/security-utils';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const search  = searchParams.get('search') || '';
    const segment = searchParams.get('segment') || '';
    const page    = parseInt(searchParams.get('page') || '1');
    const limit   = parseInt(searchParams.get('limit') || '50');
    const skip    = (page - 1) * limit;

    let orgId = session.organizationId;
    if (!orgId && session.propertyId) {
      const p = await prisma.property.findUnique({
        where: { id: session.propertyId },
        select: { organizationId: true },
      });
      if (p) orgId = p.organizationId;
    }

    const where: any = orgId ? { organizationId: orgId } : {};
    if (segment) where.segment = segment;
    if (search) {
      where.OR = [
        { firstName: { contains: search } },
        { lastName:  { contains: search } },
        { mobile:    { contains: search } },
        { email:     { contains: search } },
        { idNumber:  { contains: search } },
        { companyName: { contains: search } },
        { address:   { contains: search } },
      ];
    }

    const [guests, total] = await Promise.all([
      prisma.guest.findMany({
        where,
        include: {
          reservations: {
            select: {
              id: true,
              bookingNo: true,
              arrivalDate: true,
              departureDate: true,
              status: true,
              totalAmount: true,
              advanceAmount: true,
              dueAmount: true,
              mealPlan: true,
              roomType: { select: { name: true } },
              rooms: {
                select: {
                  room: { select: { roomNumber: true } }
                }
              }
            },
            orderBy: { arrivalDate: 'desc' },
          },
          _count: {
            select: {
              reservations: true,
              checkIns: true,
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.guest.count({ where }),
    ]);

    // Strip guestPortalPassword (hashed password for the guest self-service portal) —
    // the hotel-admin UI never needs it, and like idNumber it shouldn't leave the server.
    const sanitizedGuests = guests.map((g) => {
      const { guestPortalPassword: _guestPortalPassword, ...rest } = g;
      void _guestPortalPassword;
      return { ...rest, idNumber: maskAadhaar(g.idNumber) };
    });

    return NextResponse.json({ success: true, data: sanitizedGuests, total, page, limit });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { 
      firstName, 
      lastName, 
      mobile, 
      email, 
      gender, 
      nationality, 
      idType, 
      idNumber, 
      address, 
      segment = 'REGULAR',
      loyaltyPoints = 0,
    } = body;

    if (!firstName) {
      return NextResponse.json({ success: false, message: 'First name is required.' }, { status: 400 });
    }

    // Check if guest with same mobile already exists in organization
    if (mobile) {
      const existing = await prisma.guest.findFirst({
        where: {
          organizationId: session.organizationId,
          mobile,
        }
      });
      if (existing) {
        return NextResponse.json({ success: false, message: `A guest with mobile ${mobile} already exists.` }, { status: 400 });
      }
    }

    const guest = await prisma.guest.create({
      data: {
        organizationId: session.organizationId,
        firstName,
        lastName: lastName || null,
        mobile: mobile || null,
        email: email || null,
        gender: gender || null,
        nationality: nationality || null,
        idType: idType || null,
        idNumber: idNumber || null,
        address: address || null,
        segment: segment || 'REGULAR',
        loyaltyPoints: Number(loyaltyPoints || 0),
      }
    });

    // Mask the ID number the same way GET/PATCH do before it leaves the server.
    const { guestPortalPassword: _guestPortalPassword, ...safeGuest } = guest;
    void _guestPortalPassword;
    const responseGuest = { ...safeGuest, idNumber: maskAadhaar(guest.idNumber) };

    return NextResponse.json({ success: true, data: responseGuest, message: 'Guest added successfully!' });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { id, loyaltyPoints, deltaPoints, segment, firstName, lastName, mobile, email } = body;

    if (!id) {
      return NextResponse.json({ success: false, message: 'Guest ID is required.' }, { status: 400 });
    }

    // Scope to this org so one hotel can't read or edit another org's guest by id —
    // GET already does this (organizationId: orgId); PATCH had no such check at all.
    const existingGuest = await prisma.guest.findFirst({
      where: { id, organizationId: session.organizationId },
      select: { id: true, loyaltyPoints: true },
    });
    if (!existingGuest) {
      return NextResponse.json({ success: false, message: 'Guest not found.' }, { status: 404 });
    }

    const updateData: any = {};
    if (loyaltyPoints !== undefined) updateData.loyaltyPoints = Math.max(0, Number(loyaltyPoints));
    if (deltaPoints !== undefined) {
      const current = existingGuest.loyaltyPoints || 0;
      updateData.loyaltyPoints = Math.max(0, current + Number(deltaPoints));
    }
    if (segment !== undefined) updateData.segment = segment;
    if (firstName !== undefined) updateData.firstName = firstName;
    if (lastName !== undefined) updateData.lastName = lastName;
    if (mobile !== undefined) updateData.mobile = mobile;
    if (email !== undefined) updateData.email = email;

    const updated = await prisma.guest.update({
      where: { id },
      data: updateData,
    });

    // Strip the same sensitive fields GET strips/masks — this response used to return
    // the full row, including guestPortalPassword and the unmasked Aadhaar/ID number.
    const { guestPortalPassword: _guestPortalPassword, ...safeUpdated } = updated;
    void _guestPortalPassword;
    const responseGuest = { ...safeUpdated, idNumber: maskAadhaar(updated.idNumber) };

    return NextResponse.json({ success: true, data: responseGuest, message: 'Guest updated successfully!' });
  } catch (error: any) {
    return apiError(error);
  }
}
