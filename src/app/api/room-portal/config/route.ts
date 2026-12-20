import { guardSession } from '@/lib/api-guard';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { jwtVerify } from 'jose';


async function verifyRoomPortalToken(request: NextRequest) {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getJwtKey(), { algorithms: ['HS256'] });
    if ((payload as any).type !== 'ROOM_PORTAL') return null;
    const session = await prisma.roomPortalSession.findFirst({ where: { token, isActive: true } });
    if (!session) return null;
    return payload as any;
  } catch {
    return null;
  }
}

import { getSession } from '@/lib/session';
import { getJwtKey } from '@/lib/jwt-secret';

// GET: Fetch property config for room portal dashboard or admin editor
export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const adminMode = url.searchParams.get('adminMode') === 'true';
    const queryPropertyId = url.searchParams.get('propertyId');

    let propertyId: string | null = null;

    if (adminMode) {
      if (queryPropertyId) {
        propertyId = queryPropertyId;
      } else {
        const session = await getSession();
        if (session) {
          propertyId = (session as any).currentPropertyId || (session as any).propertyId || null;
        }
      }
    } else {
      const payload = await verifyRoomPortalToken(request);
      if (payload) {
        propertyId = payload.propertyId;
      }
    }

    if (!propertyId) {
      // Fallback: check if any property exists in database for single-hotel deployment
      const anyProp = await prisma.property.findFirst({ select: { id: true } });
      if (anyProp) propertyId = anyProp.id;
    }

    if (!propertyId) {
      return NextResponse.json({ success: false, message: 'Property ID required or unauthorized.' }, { status: 401 });
    }

    // Fetch or auto-create config
    let config = await prisma.roomPortalConfig.findFirst({ where: { propertyId } });

    if (!config) {
      // Seed from property settings
      const property = await prisma.property.findUnique({
        where: { id: propertyId },
        select: {
          hotelWifiName: true,
          hotelWifiPassword: true,
          gymTimings: true,
          poolTimings: true,
          breakfastTimings: true,
          phone: true,
          brandName: true,
          name: true,
        },
      });

      config = await prisma.roomPortalConfig.create({
        data: {
          propertyId,
          wifiName: property?.hotelWifiName || 'Hotel-Free-WiFi',
          wifiPassword: property?.hotelWifiPassword || 'welcome123',
          gymTimings: property?.gymTimings || '06:00 AM - 10:00 PM',
          poolTimings: property?.poolTimings || '07:00 AM - 08:00 PM',
          breakfastTimings: property?.breakfastTimings || '07:00 AM - 10:30 AM',
          frontDeskPhone: property?.phone || '',
          welcomeTitle: `Welcome to ${property?.brandName || property?.name || 'Our Hotel'}`,
          showRoomService: true,
          showHousekeeping: true,
          showWifi: true,
          showAmenities: true,
          showBill: true,
          showContact: true,
          showFeedback: true,
          showCheckout: true,
        },
      });
    }

    return NextResponse.json({ success: true, data: config });
  } catch (error: any) {
    console.error('[Room Portal Config Error]:', error);
    return NextResponse.json({ success: false, message: 'Failed to fetch config.' }, { status: 500 });
  }
}

// PATCH: Admin update config (supports admin session and Bearer token)
export async function PATCH(request: NextRequest) {
  try {
    // SEC-18: a real staff login for that hotel (or a valid Bearer token for it).
    // Before, any cookie named "session" — even a made-up value — counted as logged in,
    // and with no propertyId the first hotel in the database was updated.
    const body = await request.json();
    const { propertyId, id, createdAt, updatedAt, ...rawUpdates } = body;
    let targetPropertyId: string | null = null;
    const g = await guardSession({ propertyId: propertyId || null });
    if (!g.denied) {
      targetPropertyId = g.propertyId;
    } else {
      const authHeader = request.headers.get('Authorization') || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      const { payload } = token
        ? await jwtVerify(token, getJwtKey(), { algorithms: ['HS256'] }).catch(() => ({ payload: null as any }))
        : { payload: null as any };
      const tokenProp = payload ? String((payload as any).propertyId || '') : '';
      if (!payload || !(payload as any).id || !tokenProp || (propertyId && propertyId !== tokenProp)) return g.denied;
      targetPropertyId = tokenProp;
    }

    if (!targetPropertyId) {
      return NextResponse.json({ success: false, message: 'Property ID required.' }, { status: 400 });
    }

    const ALLOWED_CONFIG_FIELDS = new Set([
      'wifiName', 'wifiPassword', 'gymTimings', 'poolTimings', 'spaTimings',
      'breakfastTimings', 'restaurantTimings', 'dailyMealMenu', 'frontDeskPhone',
      'emergencyPhone', 'welcomeTitle', 'welcomeSubtitle', 'sessionTimeoutMin',
      'kioskExitPin', 'googleReviewUrl', 'googlePlaceId', 'showRoomService',
      'showHousekeeping', 'showWifi', 'showAmenities', 'showBill', 'showContact',
      'showFeedback', 'showCheckout',
      'promotionalOfferTitle', 'promotionalOfferDesc', 'promotionalOfferCode', 'showPromotionalOffer',
    ]);

    // Clean boolean toggles & values
    const updates: Record<string, any> = {};
    for (const [k, v] of Object.entries(rawUpdates)) {
      if (ALLOWED_CONFIG_FIELDS.has(k) && v !== undefined) {
        if (k === 'sessionTimeoutMin') {
          updates[k] = typeof v === 'number' ? Math.round(v) : parseInt(String(v), 10) || 30;
        } else {
          updates[k] = v;
        }
      }
    }

    const config = await prisma.roomPortalConfig.upsert({
      where: { propertyId: targetPropertyId },
      update: updates,
      create: { propertyId: targetPropertyId, ...updates },
    });

    return NextResponse.json({ success: true, data: config });
  } catch (error: any) {
    console.error('[Room Portal Config PATCH Error]:', error);
    return NextResponse.json({ success: false, message: error?.message || 'Failed to update config.' }, { status: 500 });
  }
}
