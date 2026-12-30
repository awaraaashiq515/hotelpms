import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { writeFile, mkdir } from 'fs/promises';
import { join } from 'path';
import { existsSync } from 'fs';
import { getSession } from '@/lib/session';
import { resolveAuthorizedPropertyId, canAccessProperty, PropertyAccessError } from '@/lib/property-access';
import { verifyKycScanToken, KycScanClaims } from '@/lib/kyc-scan-token';

/*
 * Security (KYC):
 *  - Listing guests needs a signed-in staff user and only shows that user's property.
 *  - One guest can be read/updated by staff of that guest's property, or by the phone
 *    scan page holding a short-lived token made for exactly that guest (see /api/hotel/kyc/scan-token).
 *  - Token holders get the ID number masked.
 */
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const ALLOWED_EXT = ['jpg', 'jpeg', 'png', 'webp', 'pdf'];

function maskId(v?: string | null): string {
  if (!v) return '';
  const t = String(v).replace(/\s+/g, '');
  return t.length <= 4 ? '****' : 'XXXX-XXXX-' + t.slice(-4);
}

function readToken(request: NextRequest): string | null {
  return request.headers.get('x-kyc-token') || new URL(request.url).searchParams.get('token');
}

type KycAccess = { staff: any | null; claims: KycScanClaims | null };

async function accessForGuest(request: NextRequest, guestId: string): Promise<KycAccess | null> {
  const [session, claims] = await Promise.all([getSession(), verifyKycScanToken(readToken(request))]);
  if (claims && claims.guestId === guestId) return { staff: null, claims };
  if (session) {
    const guest = await prisma.guest.findUnique({ where: { id: guestId }, select: { organizationId: true } });
    if (!guest) return null;
    if (session.role === 'SUPER_ADMIN' || (session.organizationId && session.organizationId === guest.organizationId)) {
      return { staff: session, claims: null };
    }
  }
  return null;
}

function denied() {
  return NextResponse.json({ success: false, message: 'Not allowed. Please open the KYC link from the booking screen again.' }, { status: 403 });
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const guestId = searchParams.get('guestId');
    const reservationId = searchParams.get('reservationId');
    const listActive = searchParams.get('list') === 'true' || (!guestId && !reservationId);
    const propertyCode = searchParams.get('propertyCode');

    if (listActive) {
      // Security: staff only, own property only (was: open to anyone, all hotels)
      const session = await getSession();
      if (!session) {
        return NextResponse.json({ success: false, message: 'Please sign in to see the KYC list.' }, { status: 401 });
      }
      let propertyIdFilter: string | null = null;
      try {
        propertyIdFilter = await resolveAuthorizedPropertyId(session, { propertyCode }, prisma);
      } catch (e: any) {
        if (e instanceof PropertyAccessError) return NextResponse.json({ success: false, message: e.message }, { status: e.status });
        throw e;
      }
      if (!propertyIdFilter) {
        return NextResponse.json({ success: false, message: 'No property selected' }, { status: 400 });
      }

      // If the staff member is on a restaurant property (e.g. rst-0987) or is an owner/admin
      // with multiple properties in the same organization, include all hotel properties
      // belonging to the same organization (unless businessType is BOTH_SEPARATE).
      let targetPropertyIds: string[] = [propertyIdFilter];
      const prop = await prisma.property.findUnique({
        where: { id: propertyIdFilter },
        select: {
          hmsEnabled: true,
          type: true,
          organizationId: true,
          organization: { select: { businessType: true } },
        },
      });
      const orgId = prop?.organizationId || session.organizationId;
      const isRestaurantProp = prop && !prop.hmsEnabled && prop.type !== 'HOTEL';
      const isOwnerOrAdmin = ['HOTEL_ADMIN', 'SUPER_ADMIN', 'ORG_ADMIN', 'ADMIN'].includes(
        String(session.role || '').toUpperCase()
      );
      if (orgId && prop?.organization?.businessType !== 'BOTH_SEPARATE' && (isRestaurantProp || isOwnerOrAdmin)) {
        const orgHotels = await prisma.property.findMany({
          where: {
            organizationId: orgId,
            OR: [{ hmsEnabled: true }, { type: 'HOTEL' }],
          },
          select: { id: true },
        });
        if (orgHotels.length > 0) {
          const hotelIds = orgHotels.map((h) => h.id);
          targetPropertyIds = isRestaurantProp
            ? hotelIds
            : Array.from(new Set([propertyIdFilter, ...hotelIds]));
        }
      }

      const activeReservations = await prisma.reservation.findMany({
        where: {
          deletedAt: null,
          propertyId: { in: targetPropertyIds },
          status: { in: ['CONFIRMED', 'CHECKED_IN'] },
        },
        orderBy: { arrivalDate: 'desc' },
        take: 100,
        include: {
          property: {
            select: { name: true, code: true },
          },
          guest: {
            include: {
              documents: {
                orderBy: { createdAt: 'desc' },
                take: 1,
              },
            },
          },
          rooms: {
            include: { room: true },
          },
          roomType: true,
        },
      });

      const formattedReservations = activeReservations.map((r) => {
        const roomNum = r.rooms?.[0]?.room?.roomNumber || r.assignedRoomId || 'Unassigned';
        const doc = r.guest?.documents?.[0];
        const isVerified = Boolean(doc?.documentUrl || (r.guest?.idType && r.guest?.idNumber));
        return {
          reservationId: r.id,
          bookingNo: r.bookingNo,
          status: r.status,
          guestId: r.guestId,
          guestName: `${r.guest?.firstName || ''} ${r.guest?.lastName || ''}`.trim() || 'Guest',
          phone: r.guest?.mobile || '',
          roomId: r.rooms?.[0]?.roomId || undefined,
          roomNumber: roomNum,
          roomType: r.roomType?.name || 'Standard',
          propertyName: r.property?.name || '',
          propertyCode: r.property?.code || '',
          idType: r.guest?.idType || 'Aadhaar Card',
          idNumber: maskId(r.guest?.idNumber),
          isVerified,
          documentUrl: doc?.documentUrl || null,
          hasActiveGuest: true,
        };
      });

      // Also include all rooms from the target hotel properties that don't currently
      // have an active reservation so staff can always see & select owner property rooms.
      const allRooms = await prisma.room.findMany({
        where: { propertyId: { in: targetPropertyIds } },
        orderBy: [{ roomNumber: 'asc' }],
        include: {
          property: { select: { name: true, code: true } },
          roomType: { select: { name: true } },
        },
      });
      const activeRoomKeys = new Set(
        formattedReservations.map((item) => `${item.propertyCode}:${String(item.roomNumber).toLowerCase()}`)
      );
      const vacantRooms = allRooms
        .filter((room) => !activeRoomKeys.has(`${room.property?.code || ''}:${room.roomNumber.toLowerCase()}`))
        .map((room) => ({
          reservationId: '',
          bookingNo: '',
          status: room.status,
          guestId: '',
          guestName: room.status === 'OCCUPIED' ? 'Occupied (Walk-in)' : 'Vacant Room',
          phone: '',
          roomId: room.id,
          roomNumber: room.roomNumber,
          roomType: room.roomType?.name || 'Standard',
          propertyName: room.property?.name || '',
          propertyCode: room.property?.code || '',
          idType: 'Aadhaar Card',
          idNumber: '',
          isVerified: false,
          documentUrl: null,
          hasActiveGuest: false,
        }));

      const formatted = [...formattedReservations, ...vacantRooms];

      return NextResponse.json({
        success: true,
        data: formatted,
      });
    }

    if (reservationId) {
      const reservation = await prisma.reservation.findFirst({
        where: { deletedAt: null, id: reservationId },
        include: {
          guest: {
            include: {
              documents: {
                orderBy: { createdAt: 'desc' }
              }
            }
          },
          rooms: {
            include: { room: true }
          },
          roomType: true,
        }
      });

      if (!reservation) {
        return NextResponse.json({ success: false, message: 'Reservation not found' }, { status: 404 });
      }

      // Security: staff of this property, or a scan token for this guest/reservation
      {
        const [session, claims] = await Promise.all([getSession(), verifyKycScanToken(readToken(request))]);
        const tokenOk = !!claims && (claims.reservationId === reservation.id || claims.guestId === reservation.guestId);
        const staffOk = !!session && (await canAccessProperty(session, reservation.propertyId, prisma));
        if (!tokenOk && !staffOk) return denied();
        if (!staffOk && reservation.guest) (reservation.guest as any).idNumber = maskId(reservation.guest.idNumber);
      }

      return NextResponse.json({
        success: true,
        data: {
          reservation,
          guest: reservation.guest,
          hasDocuments: Boolean(reservation.guest?.documents && reservation.guest.documents.length > 0),
          latestDocument: reservation.guest?.documents?.[0] || null,
          documents: reservation.guest?.documents || [],
          isVerified: Boolean(
            reservation.guest?.documents &&
            reservation.guest.documents.length > 0 &&
            reservation.guest.idType &&
            reservation.guest.idNumber
          ),
        }
      });
    }

    if (guestId) {
      const guest = await prisma.guest.findUnique({
        where: { id: guestId },
        include: {
          documents: {
            orderBy: { createdAt: 'desc' }
          },
          reservations: {
            take: 1,
            orderBy: { createdAt: 'desc' },
            include: {
              rooms: { include: { room: true } },
              roomType: true,
            }
          }
        }
      });

      if (!guest) {
        return NextResponse.json({ success: false, message: 'Guest not found' }, { status: 404 });
      }

      // Security: staff of the guest's organization, or a scan token for this guest
      {
        const access = await accessForGuest(request, guestId);
        if (!access) return denied();
        if (!access.staff) (guest as any).idNumber = maskId(guest.idNumber);
      }

      const reservation = guest.reservations?.[0] || null;

      return NextResponse.json({
        success: true,
        data: {
          guest,
          reservation,
          hasDocuments: Boolean(guest.documents && guest.documents.length > 0),
          latestDocument: guest.documents?.[0] || null,
          documents: guest.documents || [],
          isVerified: Boolean(
            guest.documents &&
            guest.documents.length > 0 &&
            guest.idType &&
            guest.idNumber
          ),
        }
      });
    }

    return NextResponse.json({ success: false, message: 'Invalid query' }, { status: 400 });
  } catch (error: any) {
    console.error('Error fetching KYC:', error);
    return NextResponse.json({ success: false, message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get('content-type') || '';
    let guestId = '';
    let reservationId = '';
    let roomId = '';
    let idType = 'Aadhaar Card';
    let idNumber = '';
    let uploadedUrl = '';

    const uploadsDir = join(process.cwd(), 'public/uploads/kyc');
    if (!existsSync(uploadsDir)) {
      await mkdir(uploadsDir, { recursive: true });
    }

    let extraEmail = '';
    let extraMobile = '';
    let extraAddress = '';
    const pendingWrites: { path: string; buffer: Buffer }[] = [];

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      guestId = (formData.get('guestId') as string) || '';
      reservationId = (formData.get('reservationId') as string) || '';
      roomId = (formData.get('roomId') as string) || '';
      idType = (formData.get('idType') as string) || 'Aadhaar Card';
      idNumber = (formData.get('idNumber') as string) || '';
      extraEmail = (formData.get('email') as string) || (formData.get('guestEmail') as string) || '';
      extraMobile = (formData.get('mobile') as string) || (formData.get('guestMobile') as string) || '';
      extraAddress = (formData.get('address') as string) || (formData.get('guestAddress') as string) || '';

      const file = formData.get('file') as File | null;
      if (file && typeof file !== 'string') {
        const bytes = await file.arrayBuffer();
        const buffer = Buffer.from(bytes);
        const cleanName = (file.name || 'kyc_proof.jpg').replace(/[^a-zA-Z0-9.-]/g, '_');
        const filename = `${Date.now()}-${cleanName}`;
        const extOk = ALLOWED_EXT.includes((cleanName.split('.').pop() || '').toLowerCase());
        if (!extOk || buffer.length > MAX_UPLOAD_BYTES) {
          return NextResponse.json({ success: false, message: 'Upload a JPG, PNG, WEBP or PDF up to 8 MB.' }, { status: 400 });
        }
        pendingWrites.push({ path: join(uploadsDir, filename), buffer });
        uploadedUrl = `/api/images/kyc/${filename}`;
      } else {
        const rawUrl = formData.get('documentUrl') as string | null;
        if (rawUrl) uploadedUrl = rawUrl;
      }
    } else {
      // JSON body
      const body = await request.json();
      guestId = body.guestId || '';
      reservationId = body.reservationId || '';
      roomId = body.roomId || '';
      idType = body.idType || 'Aadhaar Card';
      idNumber = body.idNumber || '';
      extraEmail = body.email || body.guestEmail || '';
      extraMobile = body.mobile || body.guestMobile || '';
      extraAddress = body.address || body.guestAddress || '';

      if (body.base64Image) {
        const matches = body.base64Image.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
        let ext = 'jpg';
        let buffer: Buffer;

        if (matches && matches.length === 3) {
          const mime = matches[1];
          if (mime.includes('png')) ext = 'png';
          else if (mime.includes('webp')) ext = 'webp';
          buffer = Buffer.from(matches[2], 'base64');
        } else {
          buffer = Buffer.from(body.base64Image, 'base64');
        }

        if (buffer.length > MAX_UPLOAD_BYTES) {
          return NextResponse.json({ success: false, message: 'Image is larger than 8 MB.' }, { status: 400 });
        }
        const filename = `camera_${Date.now()}.${ext}`;
        pendingWrites.push({ path: join(uploadsDir, filename), buffer });
        uploadedUrl = `/api/images/kyc/${filename}`;
      } else if (body.documentUrl) {
        uploadedUrl = body.documentUrl;
      }
    }

    if (!guestId && reservationId) {
      const res = await prisma.reservation.findFirst({
        where: { deletedAt: null, id: reservationId },
        select: { guestId: true }
      });
      if (res?.guestId) guestId = res.guestId;
    }

    if (!guestId && roomId) {
      const session = await getSession();
      if (!session) {
        return NextResponse.json({ success: false, message: 'Please sign in to attach KYC to a room.' }, { status: 401 });
      }
      const room = await prisma.room.findUnique({
        where: { id: roomId },
        include: { property: { select: { organizationId: true } } },
      });
      if (!room || (session.role !== 'SUPER_ADMIN' && room.property.organizationId !== session.organizationId)) {
        return denied();
      }
      const walkinGuest = await prisma.guest.create({
        data: {
          organizationId: room.property.organizationId,
          firstName: `Room ${room.roomNumber} Guest`,
          mobile: extraMobile ? extraMobile.trim() : null,
          email: extraEmail ? extraEmail.trim() : null,
          address: extraAddress ? extraAddress.trim() : null,
          idType: idType || null,
          idNumber: idNumber || null,
        },
      });
      guestId = walkinGuest.id;
    }

    if (!guestId) {
      return NextResponse.json({ success: false, message: 'guestId or valid reservationId is required' }, { status: 400 });
    }

    // Security: only staff of this guest's hotel or the scan token for this guest may save KYC
    const access = await accessForGuest(request, guestId);
    if (!access) return denied();

    // A document URL from the client must point to our own KYC store
    if (uploadedUrl) uploadedUrl = uploadedUrl.split('?')[0];
    if (uploadedUrl && !uploadedUrl.startsWith('/api/images/kyc/')) uploadedUrl = '';

    for (const w of pendingWrites) await writeFile(w.path, w.buffer);

    // Update guest record
    const updateData: any = {};
    if (idType) updateData.idType = idType;
    if (idNumber) updateData.idNumber = idNumber;
    if (extraEmail) updateData.email = extraEmail.trim();
    if (extraMobile) updateData.mobile = extraMobile.trim();
    if (extraAddress) updateData.address = extraAddress.trim();

    if (Object.keys(updateData).length > 0) {
      await prisma.guest.update({
        where: { id: guestId },
        data: updateData
      });
    }

    let createdDoc = null;
    if (uploadedUrl) {
      createdDoc = await prisma.guestDocument.create({
        data: {
          guestId,
          documentType: idType || 'ID_PROOF',
          documentUrl: uploadedUrl,
          verified: true,
        }
      });
    }

    return NextResponse.json({
      success: true,
      message: 'KYC Document successfully saved and verified!',
      data: {
        guestId,
        idType,
        idNumber: access.staff ? idNumber : maskId(idNumber),
        documentUrl: uploadedUrl,
        document: createdDoc,
      }
    });
  } catch (error: any) {
    console.error('Error handling KYC upload:', error);
    return NextResponse.json({ success: false, message: error.message || 'Server upload error' }, { status: 500 });
  }
}
