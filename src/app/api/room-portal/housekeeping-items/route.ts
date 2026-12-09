import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { jwtVerify } from 'jose';
import { getJwtKey } from '@/lib/jwt-secret';

export const dynamic = 'force-dynamic';

const ROOM_EXTRA_DEFAULTS = [
  { id: 'extra-heater', name: 'Room Heater / Blower', unit: 'PCS', itemType: 'AMENITY', source: 'AMENITY' },
  { id: 'extra-blanket', name: 'Extra Blanket / Quilt', unit: 'PCS', itemType: 'AMENITY', source: 'AMENITY' },
  { id: 'extra-pillow', name: 'Extra Pillow', unit: 'PCS', itemType: 'AMENITY', source: 'AMENITY' },
  { id: 'extra-iron', name: 'Iron & Ironing Board', unit: 'SET', itemType: 'AMENITY', source: 'AMENITY' },
  { id: 'extra-hairdryer', name: 'Hair Dryer', unit: 'PCS', itemType: 'AMENITY', source: 'AMENITY' },
  { id: 'extra-kettle', name: 'Electric Kettle', unit: 'PCS', itemType: 'AMENITY', source: 'AMENITY' },
  { id: 'extra-adapter', name: 'Universal Power Adapter / Extension', unit: 'PCS', itemType: 'AMENITY', source: 'AMENITY' },
  { id: 'extra-slippers', name: 'Room Slippers (Pair)', unit: 'PAIR', itemType: 'AMENITY', source: 'AMENITY' },
];

export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get('Authorization') || '';
    const cookieToken = request.cookies.get('room_portal_session')?.value;
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : (cookieToken || authHeader);
    if (!token) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    let payload: any;
    try {
      const { payload: p } = await jwtVerify(token, getJwtKey(), { algorithms: ['HS256'] });
      payload = p;
    } catch {
      return NextResponse.json({ success: false, message: 'Invalid session' }, { status: 401 });
    }

    const propertyId = payload?.propertyId;
    if (!propertyId) {
      return NextResponse.json({ success: false, message: 'Property context missing' }, { status: 400 });
    }

    let targetPropertyIds = [propertyId];
    const prop = await prisma.property.findUnique({
      where: { id: propertyId },
      select: { organizationId: true },
    });
    if (prop?.organizationId) {
      const siblings = await prisma.property.findMany({
        where: { organizationId: prop.organizationId },
        select: { id: true },
      });
      if (siblings.length > 0) {
        targetPropertyIds = siblings.map((s) => s.id);
      }
    }

    const stockItems = await prisma.stockItem.findMany({
      where: {
        propertyId: { in: targetPropertyIds },
        isActive: true,
        itemType: { in: ['HOUSEKEEPING', 'LAUNDRY'] },
      },
      select: {
        id: true,
        name: true,
        unit: true,
        itemType: true,
      },
      orderBy: { name: 'asc' },
    });

    const seenNames = new Set<string>();
    const combined: Array<{ id: string; name: string; unit: string; itemType: string; source: string }> = [];

    for (const s of stockItems) {
      const key = s.name.trim().toLowerCase();
      if (seenNames.has(key)) continue;
      seenNames.add(key);
      combined.push({
        id: s.id,
        name: s.name,
        unit: s.unit || 'PCS',
        itemType: s.itemType || 'HOUSEKEEPING',
        source: 'INVENTORY',
      });
    }

    for (const ex of ROOM_EXTRA_DEFAULTS) {
      const key = ex.name.trim().toLowerCase();
      if (!seenNames.has(key)) {
        seenNames.add(key);
        combined.push(ex);
      }
    }

    return NextResponse.json({ success: true, data: combined });
  } catch (error) {
    console.error('[Room Portal Housekeeping Items Error]:', error);
    return NextResponse.json({ success: false, message: 'Failed to load items' }, { status: 500 });
  }
}
