import { NextRequest, NextResponse } from 'next/server';
import { assertOwnsRecord } from '@/lib/record-access';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { apiError } from '@/lib/api-utils';
import { parseEmailWithGemini } from '@/lib/gemini-email-parser';

async function resolvePropertyForSession(session: any, propertyIdParam?: string | null) {
  const query = propertyIdParam || session.propertyId;
  if (query) {
    return prisma.property.findFirst({
      where: { OR: [{ id: query }, { code: query }] },
      select: { id: true, code: true, name: true },
    });
  }
  if (session.organizationId) {
    return prisma.property.findFirst({
      where: { organizationId: session.organizationId },
      select: { id: true, code: true, name: true },
      orderBy: { createdAt: 'asc' },
    });
  }
  return null;
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return apiError(new Error('Unauthorized'), 401);
    }

    const body = await request.json();
    const { emailBookingId, rawSubject, rawBody, sender, createRecord, propertyId } = body;

    await assertOwnsRecord(session, 'emailBooking', emailBookingId, 'Email booking not found');
    if (emailBookingId) {
      const existing = await prisma.emailBooking.findUnique({
        where: { id: emailBookingId },
      });
      if (!existing) {
        return apiError(new Error('Email booking not found'), 404);
      }

      const roomTypes = await prisma.roomType.findMany({
        where: { propertyId: existing.propertyId },
        select: { id: true, name: true },
      });

      const parsed = await parseEmailWithGemini({
        subject: existing.subject,
        body: existing.body,
        sender: existing.sender,
        roomTypes,
        fallbackGuestName: existing.guestName,
        fallbackGuestEmail: existing.guestEmail,
        fallbackGuestPhone: existing.guestPhone,
      });

      const updated = await prisma.emailBooking.update({
        where: { id: existing.id },
        data: {
          guestName: parsed.guestName || existing.guestName,
          guestEmail: parsed.guestEmail || existing.guestEmail,
          guestPhone: parsed.guestPhone || existing.guestPhone,
          checkIn: parsed.checkIn || existing.checkIn,
          checkOut: parsed.checkOut || existing.checkOut,
          amount: parsed.amount ?? existing.amount,
          source: parsed.source || existing.source,
        },
      });

      return NextResponse.json({
        success: true,
        data: parsed,
        emailBooking: updated,
        message: parsed.usedAi
          ? 'Gemini AI extracted booking details from email'
          : 'Parsed booking details using standard parser (configure Gemini API key for AI extraction)',
      });
    }

    if (!rawBody && !rawSubject) {
      return apiError(new Error('Provide emailBookingId or rawSubject/rawBody'), 400);
    }

    const property = await resolvePropertyForSession(session, propertyId);
    if (!property) {
      return apiError(new Error('Property not found'), 404);
    }

    const roomTypes = await prisma.roomType.findMany({
      where: { propertyId: property.id },
      select: { id: true, name: true },
    });

    const parsed = await parseEmailWithGemini({
      subject: String(rawSubject || 'OTA Booking Email'),
      body: String(rawBody || ''),
      sender: sender ? String(sender) : null,
      roomTypes,
    });

    let created = null;
    if (createRecord) {
      created = await prisma.emailBooking.create({
        data: {
          propertyId: property.id,
          sender: sender ? String(sender) : `${parsed.source.toLowerCase().replace(/[^a-z0-9]/g, '')}@ota-email`,
          subject: String(rawSubject || `${parsed.source} Booking - ${parsed.guestName || 'Guest'}`),
          body: String(rawBody || '').slice(0, 10000),
          guestName: parsed.guestName,
          guestEmail: parsed.guestEmail,
          guestPhone: parsed.guestPhone,
          checkIn: parsed.checkIn,
          checkOut: parsed.checkOut,
          amount: parsed.amount,
          source: parsed.source || 'Direct',
          status: 'PENDING',
        },
      });
    }

    return NextResponse.json({
      success: true,
      data: parsed,
      emailBooking: created,
      message: parsed.usedAi
        ? 'Gemini AI extracted booking details'
        : 'Parsed booking details using standard parser',
    });
  } catch (error) {
    return apiError(error);
  }
}
