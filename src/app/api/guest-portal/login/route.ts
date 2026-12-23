import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { SignJWT } from 'jose';
import { getJwtKey } from '@/lib/jwt-secret';
import bcrypt from 'bcryptjs';
import { limitLogin } from '@/lib/login-limit';

// N16: simple per-address limit on login tries (10 per 15 minutes).
const attempts = new Map<string, { count: number; until: number }>();
function tooManyTries(key: string) {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || a.until < now) { attempts.set(key, { count: 1, until: now + 15 * 60_000 }); return false; }
  a.count += 1;
  return a.count > 10;
}

async function passwordMatches(stored: string | null | undefined, given: string) {
  if (!stored) return false;
  if (stored.startsWith('$2')) return bcrypt.compare(given, stored).catch(() => false);
  return stored === given; // older plain-text value; upgraded to a hash after a good login
}


async function signIn(request: NextRequest) {
  try {
    const { name, password } = await request.json();

    if (!name || !password) {
      return NextResponse.json({ success: false, message: 'Please enter your name and password.' }, { status: 400 });
    }

    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
    if (tooManyTries(ip)) {
      return NextResponse.json({ success: false, message: 'Too many attempts. Please try again in 15 minutes.' }, { status: 429 });
    }

    const trimmedName = name.trim().toLowerCase();
    const trimmedPassword = password.trim();

    // N16: only guests with a current stay (in-house, or a confirmed booking around today) may sign in.
    const dayMs = 24 * 60 * 60 * 1000;
    const now = new Date();
    const allGuests = await prisma.guest.findMany({
      where: {
        reservations: {
          some: {
            OR: [
              { status: 'CHECKED_IN' },
              { status: 'CONFIRMED', arrivalDate: { lte: new Date(now.getTime() + dayMs) }, departureDate: { gte: new Date(now.getTime() - dayMs) } },
            ],
          },
        },
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        mobile: true,
        email: true,
        guestPortalPassword: true,
      }
    });

    // Match all guests by Name, Email, or Phone (case-insensitive)
    const matchingGuests = allGuests.filter((g: any) => {
      const fullName = `${g.firstName}${g.lastName ? ' ' + g.lastName : ''}`.trim().toLowerCase();
      const firstOnly = g.firstName.trim().toLowerCase();
      const emailMatch = g.email ? g.email.trim().toLowerCase() === trimmedName : false;
      const cleanInput = trimmedName.replace(/\D/g, '');
      const cleanMobile = g.mobile ? g.mobile.replace(/\D/g, '') : '';
      const phoneMatch = cleanInput.length >= 10 && cleanMobile.length >= 10
        ? cleanMobile.slice(-10) === cleanInput.slice(-10)
        : (g.mobile ? g.mobile.trim() === trimmedName : false);

      return fullName === trimmedName || firstOnly === trimmedName || emailMatch || phoneMatch;
    });

    if (matchingGuests.length === 0) {
      return NextResponse.json({
        success: false,
        message: 'No current stay found for those details. Please use the name, email or phone given at booking.'
      }, { status: 401 });
    }

    // Find the matching guest whose password / mobile number matches
    let guest: any = null;
    let storedPasswordMatch = false;
    let mobileMatch = false;

    const cleanNumber = (num: string) => num.replace(/\D/g, '');
    const cleanInputPassword = cleanNumber(trimmedPassword);

    for (const g of matchingGuests) {
      const storedMatch = await passwordMatches(g.guestPortalPassword, trimmedPassword);
      const cleanDBMobile = g.mobile ? cleanNumber(g.mobile) : '';
      const mobMatch = cleanDBMobile.length >= 10 && cleanInputPassword.length >= 10
        ? cleanDBMobile.slice(-10) === cleanInputPassword.slice(-10)
        : !!(g.mobile && g.mobile.trim() === trimmedPassword);

      if (storedMatch || mobMatch) {
        guest = g;
        storedPasswordMatch = storedMatch;
        mobileMatch = mobMatch;
        break;
      }
    }

    if (!guest) {
      return NextResponse.json({
        success: false,
        message: 'Incorrect password. Your password is your registered mobile number.'
      }, { status: 401 });
    }

    // Save (or upgrade) the portal password as a hash
    if ((!guest.guestPortalPassword && mobileMatch) || (storedPasswordMatch && !String(guest.guestPortalPassword).startsWith('$2'))) {
      await prisma.guest.update({
        where: { id: guest.id },
        data: { guestPortalPassword: await bcrypt.hash(trimmedPassword, 10) }
      });
    }
    attempts.delete(ip);

    // Issue guest JWT token (24h)
    const token = await new SignJWT({
      guestId: guest.id,
      mobile: guest.mobile,
      type: 'GUEST_PORTAL'
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('24h')
      .sign(getJwtKey());

    // Also resolve guest's active reservation + room so Guest Portal can open the Room Portal Dashboard directly
    let roomPortalToken: string | null = null;
    try {
      const activeReservations = await prisma.reservation.findMany({
        where: {
          guestId: guest.id,
          deletedAt: null,
          status: { in: ['CHECKED_IN', 'CONFIRMED'] },
        },
        orderBy: [{ status: 'asc' }, { arrivalDate: 'desc' }],
        include: {
          rooms: {
            include: { room: { select: { id: true, roomNumber: true, propertyId: true } } },
            take: 1,
          },
          checkIns: {
            where: { status: 'ACTIVE' },
            include: { room: { select: { id: true, roomNumber: true, propertyId: true } } },
            take: 1,
          },
        },
      });

      const preferredRes =
        activeReservations.find((r) => r.status === 'CHECKED_IN') ||
        activeReservations[0];

      let resolvedRoom: { id: string; roomNumber: string; propertyId: string } | null =
        preferredRes?.checkIns?.[0]?.room ||
        preferredRes?.rooms?.[0]?.room ||
        null;

      if (!resolvedRoom && preferredRes?.assignedRoomId) {
        resolvedRoom = await prisma.room.findUnique({
          where: { id: preferredRes.assignedRoomId },
          select: { id: true, roomNumber: true, propertyId: true },
        });
      }

      if (preferredRes && resolvedRoom) {
        const propId = resolvedRoom.propertyId || preferredRes.propertyId;
        roomPortalToken = await new SignJWT({
          type: 'ROOM_PORTAL',
          guestId: guest.id,
          roomId: resolvedRoom.id,
          roomNumber: resolvedRoom.roomNumber,
          reservationId: preferredRes.id,
          propertyId: propId,
          isOwnerGuest: Boolean(preferredRes.isOwnerGuest),
        })
          .setProtectedHeader({ alg: 'HS256' })
          .setIssuedAt()
          .setExpirationTime('24h')
          .sign(getJwtKey());

        await prisma.roomPortalSession.create({
          data: {
            propertyId: propId,
            roomId: resolvedRoom.id,
            guestId: guest.id,
            reservationId: preferredRes.id,
            token: roomPortalToken,
            isActive: true,
          },
        });
      }
    } catch (rpErr) {
      console.warn('[Guest Portal Login] Could not create room portal session:', rpErr);
    }

    const response = NextResponse.json({
      success: true,
      token,
      roomPortalToken,
      guest: {
        id: guest.id,
        firstName: guest.firstName,
        lastName: guest.lastName,
        mobile: guest.mobile,
        email: guest.email,
      },
    });

    response.cookies.set('guest_portal_session', token, {
      httpOnly: true,
      maxAge: 60 * 60 * 24,
      path: '/',
      sameSite: 'lax',
    });

    return response;
  } catch (error: any) {
    console.error('[Guest Portal Login Error]:', error);
    return NextResponse.json({ success: false, message: 'Login failed. Please try again.' }, { status: 500 });
  }
}

export const POST = limitLogin('guest-portal/login', (b) => b.name, signIn)
