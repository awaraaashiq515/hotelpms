import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiError } from '@/lib/api-utils';
import { getSession, SessionPayload } from '@/lib/session';
import { canAccessProperty } from '@/lib/property-access';

// BanquetBooking only has a plain propertyId scalar, no relation to Property,
// so getMultiTenantWhere's org-wide `{ property: { organizationId } }` shape
// doesn't apply here — resolve the caller's own property ids directly instead.
async function allowedPropertyIds(session: SessionPayload): Promise<string[] | null> {
  if (session.organizationId) {
    const props = await prisma.property.findMany({ where: { organizationId: session.organizationId }, select: { id: true } });
    return props.map((p: { id: string }) => p.id);
  }
  if (session.propertyId) return [session.propertyId];
  return null;
}

// GET: Fetch event bookings
export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const propertyIdParam = searchParams.get('propertyId');
    const status = searchParams.get('status');

    // This had no auth check and no default scoping at all: with no propertyId
    // in the query string (which is exactly how the banquet page itself calls
    // it — it never sends one) this returned every hotel's event bookings,
    // client name/phone/email/GST included, to every other hotel.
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
    if (status && status !== 'ALL') where.status = status;

    const bookings = await prisma.banquetBooking.findMany({
      where,
      include: {
        hall: true
      },
      orderBy: { eventDate: 'asc' }
    });

    return NextResponse.json({ success: true, data: bookings });
  } catch (error: any) {
    console.error('[Banquet Bookings GET Error]:', error);
    return NextResponse.json({ success: false, message: error.message || 'Server error' }, { status: 500 });
  }
}

// POST: Create a new banquet event booking
export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const {
      hallId, eventName, eventType, clientName, clientPhone, clientEmail, clientGst,
      eventDate, startTime, endTime, paxCount, slotType, seatingLayout,
      cateringPackage, ratePerPlate, hallRent, extraCharges, miscCharges, advancePaid, specialInstructions,
    } = body;
    // propertyId comes from the caller's own session, not the request body — the
    // frontend never actually sends one, so this was being created with no
    // property at all, which is how these ended up visible to every hotel.
    const propertyId = session.propertyId || null;

    if (!hallId || !eventName || !clientName || !clientPhone || !eventDate) {
      return NextResponse.json({ success: false, message: 'Please fill in all required fields (Hall, Event Name, Client Name, Phone, Date).' }, { status: 400 });
    }

    const pax = parseInt(paxCount) || 100;
    const perPlate = parseFloat(ratePerPlate) || 0;
    const rent = parseFloat(hallRent) || 0;
    const extra = parseFloat(extraCharges) || 0;
    const advance = parseFloat(advancePaid) || 0;

    const totalAmount = rent + (pax * perPlate) + extra;
    const dueAmount = Math.max(0, totalAmount - advance);
    const paymentStatus = advance >= totalAmount ? 'PAID' : advance > 0 ? 'PARTIAL' : 'PENDING';

    const startDT = new Date(startTime || eventDate);
    const endDT = new Date(endTime || eventDate);

    const booking = await prisma.banquetBooking.create({
      data: {
        hallId,
        eventName,
        eventType: eventType || 'Wedding',
        clientName,
        clientPhone,
        clientEmail,
        clientGst,
        eventDate: new Date(eventDate),
        startTime: startDT,
        endTime: endDT,
        paxCount: pax,
        slotType: slotType || 'FULL_DAY',
        seatingLayout: seatingLayout || 'THEATER',
        cateringPackage: cateringPackage || 'Silver',
        ratePerPlate: perPlate,
        hallRent: rent,
        extraCharges: extra,
        miscCharges: typeof miscCharges === 'string' ? miscCharges : miscCharges ? JSON.stringify(miscCharges) : null,
        totalAmount,
        advancePaid: advance,
        dueAmount,
        status: 'CONFIRMED',
        paymentStatus,
        specialInstructions,
        propertyId
      },
      include: {
        hall: true
      }
    });

    return NextResponse.json({ success: true, data: booking, message: 'Event booked successfully!' });
  } catch (error: any) {
    console.error('[Banquet Bookings POST Error]:', error);
    return NextResponse.json({ success: false, message: error.message || 'Server error' }, { status: 500 });
  }
}

// PATCH: Update event status or record payment
export async function PATCH(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { id, status, advancePaid, addPayment } = body;

    if (!id) {
      return NextResponse.json({ success: false, message: 'Booking ID is required.' }, { status: 400 });
    }

    // Scoped to the caller's own properties — findUnique(id) alone let any
    // logged-in admin edit (and record payments against) any other hotel's
    // banquet booking just by knowing its id.
    const ids = await allowedPropertyIds(session);
    if (!ids) return NextResponse.json({ success: false, message: 'Booking not found.' }, { status: 404 });
    const existing = await prisma.banquetBooking.findFirst({ where: { id, propertyId: { in: ids } } });
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Booking not found.' }, { status: 404 });
    }

    let newAdvance = existing.advancePaid;
    if (addPayment) {
      newAdvance += parseFloat(addPayment);
    } else if (advancePaid !== undefined) {
      newAdvance = parseFloat(advancePaid);
    }

    const dueAmount = Math.max(0, existing.totalAmount - newAdvance);
    const paymentStatus = newAdvance >= existing.totalAmount ? 'PAID' : newAdvance > 0 ? 'PARTIAL' : 'PENDING';

    const updated = await prisma.banquetBooking.update({
      where: { id },
      data: {
        status: status || existing.status,
        advancePaid: newAdvance,
        dueAmount,
        paymentStatus
      },
      include: { hall: true }
    });

    return NextResponse.json({ success: true, data: updated, message: 'Event updated successfully!' });
  } catch (error: any) {
    console.error('[Banquet Bookings PATCH Error]:', error);
    return NextResponse.json({ success: false, message: error.message || 'Server error' }, { status: 500 });
  }
}

// DELETE: Delete booking
export async function DELETE(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, message: 'Booking ID is required.' }, { status: 400 });
    }

    // Same cross-tenant gap as PATCH: delete(id) alone had no ownership check.
    const ids = await allowedPropertyIds(session);
    if (!ids) return NextResponse.json({ success: false, message: 'Booking not found.' }, { status: 404 });
    const existing = await prisma.banquetBooking.findFirst({ where: { id, propertyId: { in: ids } } });
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Booking not found.' }, { status: 404 });
    }

    await prisma.banquetBooking.delete({ where: { id } });
    return NextResponse.json({ success: true, message: 'Event booking deleted.' });
  } catch (error: any) {
    console.error('[Banquet Bookings DELETE Error]:', error);
    return NextResponse.json({ success: false, message: error.message || 'Server error' }, { status: 500 });
  }
}
