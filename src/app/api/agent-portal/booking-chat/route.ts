import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { resolveAuthorizedPropertyId, PropertyAccessError } from '@/lib/property-access';
import { getAgentSessionId } from '@/lib/agent-session';

async function verifyHotelAccess(
  session: Awaited<ReturnType<typeof getSession>>,
  propertyId: string
): Promise<boolean> {
  if (!session) return false;
  try {
    await resolveAuthorizedPropertyId(session, { propertyId }, prisma);
    return true;
  } catch (err) {
    if (err instanceof PropertyAccessError) return false;
    throw err;
  }
}

// GET /api/agent-portal/booking-chat?bookingId=...&viewer=AGENT|HOTEL&agentId=...
// or GET /api/agent-portal/booking-chat?unreadForHotel=1
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const unreadForHotel = searchParams.get('unreadForHotel');

    if (unreadForHotel === '1') {
      const session = await getSession();
      if (!session) {
        return NextResponse.json({ success: false, message: 'Unauthorized.' }, { status: 401 });
      }

      const msgWhere: any = {
        senderType: 'AGENT',
        isReadByHotel: false,
      };

      if (session.role !== 'SUPER_ADMIN') {
        if (session.propertyId) {
          const prop = await prisma.property.findUnique({
            where: { id: session.propertyId },
            select: { hmsEnabled: true, type: true, organizationId: true },
          });
          if (prop && !prop.hmsEnabled && prop.type !== 'HOTEL') {
            const hotelProp = await prisma.property.findFirst({
              where: {
                organizationId: prop.organizationId || session.organizationId,
                OR: [{ hmsEnabled: true }, { type: 'HOTEL' }],
              },
              select: { id: true },
            });
            if (hotelProp) msgWhere.propertyId = hotelProp.id;
          } else {
            msgWhere.propertyId = session.propertyId;
          }
        } else if (session.organizationId) {
          msgWhere.agentBooking = {
            property: { organizationId: session.organizationId },
          };
        }
      }

      const unreadMessages = await prisma.agentBookingMessage.findMany({
        where: msgWhere,
        orderBy: { createdAt: 'desc' },
        take: 25,
        include: {
          agentBooking: {
            select: {
              id: true,
              guestName: true,
              roomType: true,
              status: true,
              checkIn: true,
              checkOut: true,
              property: { select: { id: true, name: true, city: true, phone: true } },
              agent: { select: { id: true, name: true, agentCode: true, phone: true } },
            },
          },
        },
      });

      return NextResponse.json({ success: true, data: unreadMessages });
    }

    const bookingId = searchParams.get('bookingId');
    const viewer = (searchParams.get('viewer') || 'AGENT').toUpperCase();
    // The agent is whoever holds the signed agent login cookie — not an id in the URL
    const agentId = await getAgentSessionId();

    if (!bookingId) {
      return NextResponse.json({ success: false, message: 'bookingId is required.' }, { status: 400 });
    }

    const booking = await prisma.agentBooking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        propertyId: true,
        agentId: true,
        guestName: true,
        roomType: true,
        status: true,
        checkIn: true,
        checkOut: true,
        property: { select: { id: true, name: true, city: true, phone: true } },
        agent: { select: { id: true, name: true, agentCode: true, phone: true } },
      },
    });

    if (!booking) {
      return NextResponse.json({ success: false, message: 'Booking not found.' }, { status: 404 });
    }

    if (viewer === 'HOTEL') {
      const session = await getSession();
      if (!(await verifyHotelAccess(session, booking.propertyId))) {
        return NextResponse.json({ success: false, message: 'Unauthorized.' }, { status: 401 });
      }
      await prisma.agentBookingMessage.updateMany({
        where: { agentBookingId: bookingId, senderType: 'AGENT', isReadByHotel: false },
        data: { isReadByHotel: true },
      });
    } else {
      if (!agentId || agentId !== booking.agentId) {
        return NextResponse.json({ success: false, message: 'Unauthorized agent access.' }, { status: 401 });
      }
      await prisma.agentBookingMessage.updateMany({
        where: { agentBookingId: bookingId, senderType: 'HOTEL', isReadByAgent: false },
        data: { isReadByAgent: true },
      });
    }

    const messages = await prisma.agentBookingMessage.findMany({
      where: { agentBookingId: bookingId },
      orderBy: { createdAt: 'asc' },
    });

    return NextResponse.json({
      success: true,
      booking,
      messages,
    });
  } catch (error) {
    return apiError(error);
  }
}

// POST /api/agent-portal/booking-chat
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const bookingId = String(body.bookingId || '').trim();
    const senderType = String(body.senderType || 'AGENT').toUpperCase();
    const rawMessage = String(body.message || '').trim();
    const agentId = (await getAgentSessionId()) || '';

    if (!bookingId || !rawMessage) {
      return NextResponse.json(
        { success: false, message: 'bookingId and message are required.' },
        { status: 400 }
      );
    }

    if (rawMessage.length > 2000) {
      return NextResponse.json(
        { success: false, message: 'Message cannot exceed 2000 characters.' },
        { status: 400 }
      );
    }

    const booking = await prisma.agentBooking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        propertyId: true,
        agentId: true,
        agent: { select: { id: true, name: true } },
        property: { select: { id: true, name: true } },
      },
    });

    if (!booking) {
      return NextResponse.json({ success: false, message: 'Booking not found.' }, { status: 404 });
    }

    let senderName = '';
    let isReadByHotel = false;
    let isReadByAgent = false;

    if (senderType === 'HOTEL') {
      const session = await getSession();
      if (!session || !(await verifyHotelAccess(session, booking.propertyId))) {
        return NextResponse.json({ success: false, message: 'Unauthorized.' }, { status: 401 });
      }
      const staffUser = await prisma.user.findUnique({
        where: { id: session.id },
        select: { fullName: true },
      });
      senderName = staffUser?.fullName || booking.property?.name || 'Hotel Desk';
      isReadByHotel = true;
    } else if (senderType === 'AGENT') {
      if (!agentId || agentId !== booking.agentId) {
        return NextResponse.json({ success: false, message: 'Unauthorized agent access.' }, { status: 401 });
      }
      senderName = booking.agent?.name || 'Travel Agent';
      isReadByAgent = true;
    } else {
      return NextResponse.json({ success: false, message: 'Invalid senderType.' }, { status: 400 });
    }

    const created = await prisma.agentBookingMessage.create({
      data: {
        agentBookingId: booking.id,
        propertyId: booking.propertyId,
        agentId: booking.agentId,
        senderType,
        senderName,
        message: rawMessage,
        isReadByHotel,
        isReadByAgent,
      },
    });

    return NextResponse.json({ success: true, data: created });
  } catch (error) {
    return apiError(error);
  }
}
