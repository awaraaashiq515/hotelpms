import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, getMultiTenantWhere, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { guardRecord, guardRequest } from '@/lib/api-guard';
import { getGuestIdentity, type GuestIdentity } from '@/lib/guest-token';
import { LOCK_TX } from '@/lib/db-lock';
import { FolioPostError, findOpenRoomFolio, postToFolioTx } from '@/lib/hotel/folio-post';
import { refreshStoredTotals } from '@/lib/hotel/folio-service';

// ── Default Services for Auto-Seeding ─────────────────────────────────────────
const DEFAULT_SERVICES = [
  { name: 'Swedish Relaxation Massage', category: 'Massage', duration: 60, price: 3500, description: 'A gentle, relaxing full-body massage using long flowing strokes.' },
  { name: 'Deep Tissue Therapy', category: 'Massage', duration: 90, price: 5000, description: 'Intensive massage targeting deep muscle layers for pain relief.' },
  { name: 'Hot Stone Massage', category: 'Massage', duration: 90, price: 5500, description: 'Warm volcanic stones melt tension and improve circulation.' },
  { name: 'Aromatherapy Massage', category: 'Aromatherapy', duration: 75, price: 4500, description: 'Essential oils blended for ultimate relaxation and wellness.' },
  { name: 'Couple Spa Package', category: 'Couple', duration: 90, price: 8000, description: 'Shared spa experience — massage + facial for two.' },
  { name: 'Luxury Facial', category: 'Facial', duration: 60, price: 3000, description: 'Deep cleansing and hydrating facial for glowing skin.' },
  { name: 'Body Wrap & Scrub', category: 'Body', duration: 75, price: 4000, description: 'Full body exfoliation and moisturizing treatment.' },
  { name: 'Manicure & Pedicure', category: 'Beauty', duration: 60, price: 2000, description: 'Complete nail care and polish treatment.' },
  { name: 'Ayurvedic Shirodhara', category: 'Wellness', duration: 60, price: 4500, description: 'Warm medicated oil poured on forehead for deep relaxation.' },
];

const DEFAULT_THERAPISTS = [
  { name: 'Anita Sharma', gender: 'Female', specialty: 'Swedish & Hot Stone', phone: '+91 98765 11111', rating: 4.9 },
  { name: 'Meera Pillai', gender: 'Female', specialty: 'Aromatherapy & Facial', phone: '+91 98765 22222', rating: 4.8 },
  { name: 'Rahul Gupta', gender: 'Male', specialty: 'Deep Tissue', phone: '+91 98765 33333', rating: 4.7 },
  { name: 'Sunita Nair', gender: 'Female', specialty: 'Ayurvedic & Body Wraps', phone: '+91 98765 44444', rating: 5.0 },
];

// ── Helper: resolve propertyId ────────────────────────────────────────────────
async function getEffectivePropertyId(req: NextRequest, session: any, bodyPropertyId?: string): Promise<string | null> {
  const { searchParams } = new URL(req.url);
  const paramPropId = searchParams.get('propertyId') || bodyPropertyId;

  if (paramPropId && paramPropId.length > 5 && paramPropId !== 'null' && paramPropId !== 'undefined') {
    return paramPropId;
  }

  if (session) {
    const adminProp = await resolveAdminProperty(session, prisma);
    if (adminProp) return adminProp;
  }

  return null;
}

/** Where the signed-in guest is staying now. */
async function findGuestStay(guest: GuestIdentity) {
  const checkIn = await prisma.checkIn.findFirst({
    where: { guestId: guest.guestId, status: 'ACTIVE', ...(guest.roomId ? { roomId: guest.roomId } : {}) },
    orderBy: { checkedInAt: 'desc' },
    include: { room: { select: { roomNumber: true, propertyId: true } }, guest: { select: { firstName: true, lastName: true } } },
  });
  if (!checkIn?.room) return null;
  return {
    propertyId: checkIn.room.propertyId,
    roomNumber: checkIn.room.roomNumber,
    since: checkIn.checkedInAt,
    guestName: `${checkIn.guest.firstName} ${checkIn.guest.lastName || ''}`.trim(),
  };
}

// ── GET ───────────────────────────────────────────────────────────────────────
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type') || 'appointments';
    const date = searchParams.get('date') || new Date().toISOString().split('T')[0];

    // Services and therapists are the public spa menu. Settings and appointments are not.
    const guest = type === 'appointments' ? await getGuestIdentity(req) : null;
    if (guest) {
      const stay = await findGuestStay(guest);
      if (!stay) return apiResponse([]);
      const own = await prisma.spaAppointment.findMany({
        where: { propertyId: stay.propertyId, guestRoom: stay.roomNumber, createdAt: { gte: stay.since } },
        include: { service: true, therapist: true },
        orderBy: { bookingTime: 'asc' },
      });
      return apiResponse(own);
    }
    if (type !== 'services' && type !== 'therapists') {
      const guard = await guardRequest(req);
      if (guard.denied) return guard.denied;
    }

    const propertyId = await getEffectivePropertyId(req, session);
    if (!propertyId) return apiError(new Error('No property context'), 400);

    // ── SPA OPERATIONAL SETTINGS ──
    if (type === 'settings') {
      const property = await prisma.property.findUnique({
        where: { id: propertyId },
        select: {
          id: true,
          name: true,
          externalSpaEnabled: true,
          spas: { where: { isActive: true }, take: 1 },
        },
      });

      // Default or loaded operational settings
      const settings = {
        propertyId,
        propertyName: property?.name || 'Hotel Spa & Wellness',
        externalSpaEnabled: !!property?.externalSpaEnabled,
        activeExternalSpa: property?.spas?.[0] || null,
        openTime: '09:00',
        closeTime: '21:00',
        slotDuration: 60,
        taxRate: 18,
        allowRoomCharge: true,
        advanceNoticeHours: 1,
        bookingPortalUrl: `http://localhost:3000/room-portal/dashboard/spa`,
      };

      return apiResponse(settings);
    }

    // ── SERVICES & PRICES ──
    if (type === 'services') {
      const property = await prisma.property.findUnique({
        where: { id: propertyId },
        select: {
          externalSpaEnabled: true,
          spas: { where: { isActive: true }, orderBy: { createdAt: 'desc' }, take: 1 },
        },
      });

      if (property?.externalSpaEnabled && property.spas.length > 0) {
        const activeSpa = property.spas[0];
        const services = await prisma.spaService.findMany({
          where: { spaId: activeSpa.id, isActive: true },
          orderBy: { category: 'asc' },
        });
        return apiResponse(services.map(s => ({
          ...s,
          spaId: activeSpa.id,
          providerMode: 'EXTERNAL',
          spaName: activeSpa.name,
        })));
      }

      // Default: In-house hotel spa
      let services = await prisma.spaService.findMany({
        where: { propertyId, spaId: null, isActive: true },
        orderBy: { category: 'asc' },
      });

      // Auto-seed default services if catalog is empty
      if (services.length === 0) {
        for (const s of DEFAULT_SERVICES) {
          await prisma.spaService.create({
            data: {
              propertyId,
              name: s.name,
              category: s.category,
              duration: s.duration,
              price: s.price,
              description: s.description,
              isActive: true,
            }
          });
        }
        services = await prisma.spaService.findMany({
          where: { propertyId, spaId: null, isActive: true },
          orderBy: { category: 'asc' },
        });
      }

      return apiResponse(services.map(s => ({
        ...s,
        providerMode: 'IN_HOUSE',
        spaName: 'In-House Spa',
      })));
    }

    // ── THERAPISTS ──
    if (type === 'therapists') {
      const property = await prisma.property.findUnique({
        where: { id: propertyId },
        select: {
          externalSpaEnabled: true,
          spas: { where: { isActive: true }, orderBy: { createdAt: 'desc' }, take: 1 },
        },
      });

      if (property?.externalSpaEnabled && property.spas.length > 0) {
        const activeSpa = property.spas[0];
        const therapists = await prisma.spaTherapist.findMany({
          where: { spaId: activeSpa.id, isActive: true },
          orderBy: { name: 'asc' },
        });
        return apiResponse(therapists);
      }

      // Default: In-house therapists
      let therapists = await prisma.spaTherapist.findMany({
        where: { propertyId, spaId: null, isActive: true },
        orderBy: { name: 'asc' },
      });

      // Auto-seed default therapists if list is empty
      if (therapists.length === 0) {
        for (const t of DEFAULT_THERAPISTS) {
          await prisma.spaTherapist.create({
            data: {
              propertyId,
              name: t.name,
              gender: t.gender,
              specialty: t.specialty,
              phone: t.phone,
              rating: t.rating,
              isActive: true,
            }
          });
        }
        therapists = await prisma.spaTherapist.findMany({
          where: { propertyId, spaId: null, isActive: true },
          orderBy: { name: 'asc' },
        });
      }

      return apiResponse(therapists);
    }

    // Default: appointments
    const appointments = await prisma.spaAppointment.findMany({
      where: {
        propertyId,
        ...(date !== 'all' ? { bookingDate: date } : {}),
      },
      include: { service: true, therapist: true },
      orderBy: { bookingTime: 'asc' },
    });
    return apiResponse(appointments);
  } catch (error: any) {
    console.error('Spa GET error:', error);
    return apiError(error);
  }
}

// ── POST ──────────────────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    const body = await req.json();
    const { type, ...data } = body;

    // A guest may book a treatment for their own room. Everything else is for signed-in staff.
    const guest = !type || type === 'appointment' ? await getGuestIdentity(req) : null;
    const stay = guest ? await findGuestStay(guest) : null;
    if (guest) {
      if (!stay) return apiError(new Error('No active stay found for this guest.'), 403);
      data.propertyId = stay.propertyId;
      data.guestRoom = stay.roomNumber;
      data.guestName = stay.guestName;
    } else {
      const guard = await guardRequest(req, { body });
      if (guard.denied) return guard.denied;
    }

    const propertyId = stay?.propertyId || await getEffectivePropertyId(req, session, data.propertyId);
    if (!propertyId) return apiError(new Error('No property context'), 400);

    // Save/Update Spa Operational Settings
    if (type === 'settings') {
      if (typeof data.externalSpaEnabled === 'boolean') {
        await prisma.property.update({
          where: { id: propertyId },
          data: { externalSpaEnabled: data.externalSpaEnabled },
        });
      }
      return apiResponse({ success: true }, 'Spa settings saved successfully');
    }

    // Add or Update Spa Service / Price
    if (type === 'service') {
      const service = await prisma.spaService.create({
        data: {
          propertyId,
          name: data.name,
          category: data.category || 'Massage',
          duration: Number(data.duration) || 60,
          price: Number(data.price) || 0,
          description: data.description || '',
          isActive: true,
        },
      });
      return apiResponse(service, 'Spa service created successfully', 201);
    }

    // Add Therapist
    if (type === 'therapist') {
      const therapist = await prisma.spaTherapist.create({
        data: {
          propertyId,
          name: data.name,
          gender: data.gender || 'Female',
          specialty: data.specialty || '',
          phone: data.phone || '',
          rating: Number(data.rating) || 4.9,
          isActive: true,
        },
      });
      return apiResponse(therapist, 'Therapist added successfully', 201);
    }

    // Default: appointment
    const service = data.serviceId
      ? await prisma.spaService.findFirst({
          where: { id: data.serviceId, isActive: true, OR: [{ propertyId }, { spa: { propertyId } }] },
        })
      : null;
    if (data.serviceId && !service) return apiError(new Error('Spa service not found'), 404);
    if (guest && !service) return apiError(new Error('Please choose a spa service'), 400);
    if (!data.bookingDate || !data.bookingTime) return apiError(new Error('Date and time are required'), 400);

    // A guest always pays the listed price. Staff may enter a special price.
    const amount = guest ? service!.price : Number(data.amount ?? service?.price ?? 0);
    if (!Number.isFinite(amount) || amount < 0) return apiError(new Error('Amount must be zero or more'), 400);
    const chargeToRoom = (data.paymentType || 'ROOM_CHARGE') === 'ROOM_CHARGE' && Boolean(data.guestRoom) && amount > 0;

    const roomStay = chargeToRoom ? await findOpenRoomFolio(prisma, propertyId, { roomNumber: data.guestRoom }) : null;
    if (chargeToRoom && !roomStay?.folio) {
      return apiError(new Error('No open room bill found for this room. Choose another payment type.'), 400);
    }

    // The appointment and its room charge are saved together, so a treatment can not be booked without being billed.
    const appointment = await prisma.$transaction(async (tx) => {
      const created = await tx.spaAppointment.create({
        data: {
          propertyId,
          serviceId: service?.id || null,
          therapistId: data.therapistId || null,
          guestName: data.guestName,
          guestRoom: String(data.guestRoom || ''),
          guestPhone: data.guestPhone || '',
          serviceName: service?.name || data.serviceName,
          therapistName: data.therapistName || '',
          bookingDate: data.bookingDate,
          bookingTime: data.bookingTime,
          duration: Number(data.duration) || service?.duration || 60,
          amount,
          paymentType: data.paymentType || 'ROOM_CHARGE',
          status: 'CONFIRMED',
          notes: data.notes || '',
        },
        include: { service: true, therapist: true },
      });
      if (chargeToRoom) {
        await postToFolioTx(tx, roomStay!.folio.id, {
          txnType: 'DEBIT',
          amount,
          description: `Spa: ${created.serviceName}`,
          sourceModule: 'SPA',
          sourceRefId: created.id,
        });
      }
      return created;
    }, LOCK_TX);
    if (chargeToRoom) await refreshStoredTotals(prisma, roomStay!.folio.id).catch(() => null);

    return apiResponse(appointment, 'Appointment booked successfully', 201);
  } catch (error: any) {
    console.error('Spa POST error:', error);
    return apiError(error);
  }
}

// ── PATCH / PUT ───────────────────────────────────────────────────────────────
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, type, ...updates } = body;

    if (!id) return apiError(new Error('ID required'), 400);

    const record = type === 'service'
      ? await prisma.spaService.findUnique({ where: { id }, select: { propertyId: true } })
      : type === 'therapist'
        ? await prisma.spaTherapist.findUnique({ where: { id }, select: { propertyId: true } })
        : await prisma.spaAppointment.findUnique({ where: { id }, select: { propertyId: true } });
    const guard = await guardRecord(record);
    if (guard.denied) return guard.denied;
    delete updates.propertyId;

    if (type === 'service') {
      const service = await prisma.spaService.update({
        where: { id },
        data: {
          ...(updates.name ? { name: updates.name } : {}),
          ...(updates.category ? { category: updates.category } : {}),
          ...(typeof updates.price !== 'undefined' ? { price: Number(updates.price) } : {}),
          ...(typeof updates.duration !== 'undefined' ? { duration: Number(updates.duration) } : {}),
          ...(typeof updates.isActive !== 'undefined' ? { isActive: !!updates.isActive } : {}),
          ...(updates.description ? { description: updates.description } : {}),
        },
      });
      return apiResponse(service, 'Spa service price & details updated');
    }

    if (type === 'therapist') {
      const therapist = await prisma.spaTherapist.update({ where: { id }, data: updates });
      return apiResponse(therapist);
    }

    const appointment = await prisma.spaAppointment.update({
      where: { id },
      data: updates,
      include: { service: true, therapist: true },
    });
    return apiResponse(appointment);
  } catch (error: any) {
    return apiError(error);
  }
}

// ── DELETE ────────────────────────────────────────────────────────────────────
export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const type = searchParams.get('type') || 'appointment';

    if (!id) return apiError(new Error('ID required'), 400);

    const record = type === 'service'
      ? await prisma.spaService.findUnique({ where: { id }, select: { propertyId: true } })
      : type === 'therapist'
        ? await prisma.spaTherapist.findUnique({ where: { id }, select: { propertyId: true } })
        : await prisma.spaAppointment.findUnique({ where: { id }, select: { propertyId: true } });
    const guard = await guardRecord(record);
    if (guard.denied) return guard.denied;

    if (type === 'service') {
      await prisma.spaService.update({ where: { id }, data: { isActive: false } });
    } else if (type === 'therapist') {
      await prisma.spaTherapist.update({ where: { id }, data: { isActive: false } });
    } else {
      await prisma.spaAppointment.update({ where: { id }, data: { status: 'CANCELLED' } });
    }

    return apiResponse({ success: true }, 'Deleted successfully');
  } catch (error: any) {
    return apiError(error);
  }
}
