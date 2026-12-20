import { denySpaAccess } from '@/lib/spa-auth';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

// PATCH /api/spa/bookings/[bookingId] — Status update, payment update
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ bookingId: string }> }
) {
  try {
    const { bookingId } = await params;
    const body = await req.json();

    // Previously updated by bookingId alone with no ownership check at
    // all, so any caller who knew or guessed a booking id could change
    // its status/payment/therapist/schedule for a different spa entirely.
    // The spa-portal page already has its own spaId in state; require it
    // here and verify the booking actually belongs to that spa.
    if (!body.spaId) {
      return NextResponse.json({ error: 'spaId is required' }, { status: 400 });
    }
    const __denied = await denySpaAccess(req, String(body.spaId));
    if (__denied) return __denied;
    const existingBooking = await prisma.spaBooking.findFirst({ where: { id: bookingId, spaId: body.spaId } });
    if (!existingBooking) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    const booking = await prisma.spaBooking.update({
      where: { id: bookingId },
      data: {
        ...(body.status !== undefined && { status: body.status }),
        ...(body.paymentStatus !== undefined && { paymentStatus: body.paymentStatus }),
        ...(body.paymentMode !== undefined && { paymentMode: body.paymentMode }),
        ...(body.therapistId !== undefined && { therapistId: body.therapistId }),
        ...(body.notes !== undefined && { notes: body.notes }),
        ...(body.cancelReason !== undefined && { cancelReason: body.cancelReason }),
        ...(body.scheduledAt !== undefined && { scheduledAt: new Date(body.scheduledAt) }),
      },
      include: {
        service: true,
        therapist: true,
      },
    });

    return NextResponse.json({ booking });
  } catch (error) {
    console.error('[PATCH /api/spa/bookings/[bookingId]]', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

// DELETE /api/spa/bookings/[bookingId]
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ bookingId: string }> }
) {
  try {
    const { bookingId } = await params;
    const { searchParams } = new URL(req.url);
    const spaId = searchParams.get('spaId');

    // Same ownership gap as PATCH: delete-by-id alone let any caller
    // remove any spa's booking.
    if (!spaId) {
      return NextResponse.json({ error: 'spaId is required' }, { status: 400 });
    }
    const __denied = await denySpaAccess(req, spaId);
    if (__denied) return __denied;
    const existingBooking = await prisma.spaBooking.findFirst({ where: { id: bookingId, spaId } });
    if (!existingBooking) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    await prisma.spaBooking.delete({ where: { id: bookingId } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[DELETE /api/spa/bookings/[bookingId]]', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
