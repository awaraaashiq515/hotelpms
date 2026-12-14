import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { resolveStaffCaller, resolveMenuReadProperty } from '../_caller';

// Laundry price menu. Uses the LaundryMenuItem Prisma model; this route used to
// create and query the table with SQLite-only raw SQL, which fails on PostgreSQL.

// Default hotel laundry rate menu, added the first time a property opens its menu.
const DEFAULT_MENU_ITEMS = [
  { name: "Men's Shirt (Formal / Casual)", category: "Men's Clothing", serviceType: 'Wash & Iron', price: 60, turnaround: 'Same Day' },
  { name: 'T-Shirt / Polo', category: "Men's Clothing", serviceType: 'Wash & Iron', price: 50, turnaround: 'Same Day' },
  { name: 'Trousers / Jeans', category: "Men's Clothing", serviceType: 'Wash & Iron', price: 80, turnaround: 'Same Day' },
  { name: "Men's Suit (2-Piece)", category: 'Dry Cleaning', serviceType: 'Dry Clean & Press', price: 300, turnaround: '24 Hours' },
  { name: 'Blazer / Coat', category: 'Dry Cleaning', serviceType: 'Dry Clean & Press', price: 200, turnaround: '24 Hours' },
  { name: 'Kurta Pyjama Set', category: "Men's Clothing", serviceType: 'Wash & Iron', price: 120, turnaround: 'Same Day' },
  { name: 'Saree (Cotton / Silk)', category: "Women's Clothing", serviceType: 'Dry Clean & Steam Press', price: 220, turnaround: '24 Hours' },
  { name: 'Ladies Salwar Kameez Suit', category: "Women's Clothing", serviceType: 'Wash & Iron', price: 120, turnaround: 'Same Day' },
  { name: 'Ladies Top / Blouse', category: "Women's Clothing", serviceType: 'Wash & Iron', price: 60, turnaround: 'Same Day' },
  { name: 'Double Bed Sheet', category: 'Linen & Bedding', serviceType: 'Wash & Fold', price: 80, turnaround: 'Same Day' },
  { name: 'Pillow Cover (Pair)', category: 'Linen & Bedding', serviceType: 'Wash & Iron', price: 40, turnaround: 'Same Day' },
  { name: 'Bath Towel (Large)', category: 'Linen & Bedding', serviceType: 'Wash & Soften', price: 50, turnaround: 'Same Day' },
  { name: 'Heavy Blanket / Quilt', category: 'Dry Cleaning', serviceType: 'Deep Clean & Sanitize', price: 350, turnaround: '48 Hours' },
  { name: 'Undergarments / Socks', category: "Men's Clothing", serviceType: 'Hygiene Wash & Fold', price: 30, turnaround: 'Same Day' },
  { name: 'Express Shirt & Pant Wash', category: 'Express Service', serviceType: 'Super Express 4-Hour', price: 180, turnaround: 'Express 4 Hours' },
];

const ORDER = [{ category: 'asc' as const }, { price: 'asc' as const }];

export async function GET(req: NextRequest) {
  try {
    const propertyId = await resolveMenuReadProperty(req);
    if (!propertyId) return apiResponse([]);

    let items = await prisma.laundryMenuItem.findMany({ where: { propertyId }, orderBy: ORDER });

    // First visit: add the default menu, but only for a real property.
    if (items.length === 0) {
      const exists = await prisma.property.findUnique({ where: { id: propertyId }, select: { id: true } });
      if (exists) {
        await prisma.laundryMenuItem.createMany({
          data: DEFAULT_MENU_ITEMS.map((it) => ({
            propertyId,
            ...it,
            description: 'Professional hotel laundry service',
            isActive: 1,
          })),
        });
        items = await prisma.laundryMenuItem.findMany({ where: { propertyId }, orderBy: ORDER });
      }
    }

    return apiResponse(items);
  } catch (err: any) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { name, category, serviceType, price, turnaround, description } = body;

    const caller = await resolveStaffCaller(req, body);
    if ('error' in caller) return apiError(new Error(caller.error), caller.status);

    if (!name || price === undefined || price === '') {
      return apiError(new Error('Item name and price are required'), 400);
    }
    const priceNum = Number(price);
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      return apiError(new Error('Price must be a positive number'), 400);
    }

    const item = await prisma.laundryMenuItem.create({
      data: {
        propertyId: caller.propertyId,
        name: String(name).trim(),
        category: category || 'General Laundry',
        serviceType: serviceType || 'Wash & Iron',
        price: priceNum,
        turnaround: turnaround || 'Same Day',
        description: description || '',
        isActive: 1,
      },
    });

    return apiResponse({ id: item.id, item, success: true, message: 'Laundry Menu item created!' }, 'Created', 201);
  } catch (err: any) {
    return apiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, name, category, serviceType, price, turnaround, isActive } = body;
    if (!id) return apiError(new Error('Item ID is required'), 400);

    const caller = await resolveStaffCaller(req, body);
    if ('error' in caller) return apiError(new Error(caller.error), caller.status);

    const existing = await prisma.laundryMenuItem.findFirst({ where: { id, propertyId: caller.propertyId } });
    if (!existing) return apiError(new Error('Item not found'), 404);

    await prisma.laundryMenuItem.update({
      where: { id },
      data: {
        ...(name !== undefined && name !== null ? { name } : {}),
        ...(category !== undefined && category !== null ? { category } : {}),
        ...(serviceType !== undefined && serviceType !== null ? { serviceType } : {}),
        ...(price !== undefined && price !== null && Number.isFinite(Number(price)) ? { price: Number(price) } : {}),
        ...(turnaround !== undefined && turnaround !== null ? { turnaround } : {}),
        ...(isActive !== undefined && isActive !== null ? { isActive: isActive ? 1 : 0 } : {}),
      },
    });

    return apiResponse({ success: true, message: 'Item updated successfully!' });
  } catch (err: any) {
    return apiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return apiError(new Error('Item ID is required'), 400);

    const caller = await resolveStaffCaller(req);
    if ('error' in caller) return apiError(new Error(caller.error), caller.status);

    const existing = await prisma.laundryMenuItem.findFirst({ where: { id, propertyId: caller.propertyId } });
    if (!existing) return apiError(new Error('Item not found'), 404);

    await prisma.laundryMenuItem.delete({ where: { id } });
    return apiResponse({ success: true, message: 'Item removed from laundry menu!' });
  } catch (err: any) {
    return apiError(err);
  }
}
