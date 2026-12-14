import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { resolveStaffCaller } from '../_caller';

// Laundry chemical & linen stock. Uses the LaundryInventoryItem / LaundryInventoryLog
// Prisma models; this route used SQLite-only raw SQL, which fails on PostgreSQL.

// Default stock catalogue (detergents & linens), added with zero stock the first
// time a property opens it. Real quantities come from INWARD entries.
const DEFAULT_INVENTORY_ITEMS = [
  // Detergents & Chemicals
  { name: "Surf Excel Matic Laundry Powder", category: "DETERGENT", unit: "kg", currentStock: 0, minThreshold: 10.0, costPerUnit: 140 },
  { name: "Comfort Fabric Softener (Liquid)", category: "DETERGENT", unit: "Ltr", currentStock: 0, minThreshold: 5.0, costPerUnit: 180 },
  { name: "Vanish / Chlor Bleach & Stain Remover", category: "DETERGENT", unit: "Ltr", currentStock: 0, minThreshold: 3.0, costPerUnit: 160 },
  { name: "Laundry Detergent Soap Bars (Rin/Wheel)", category: "DETERGENT", unit: "pcs", currentStock: 0, minThreshold: 15, costPerUnit: 25 },
  { name: "Fabric Starch Powder (Revive)", category: "DETERGENT", unit: "kg", currentStock: 0, minThreshold: 2.0, costPerUnit: 120 },
  // Hotel Linens
  { name: "Double Bed Sheets (White Cotton)", category: "LINEN", unit: "pcs", currentStock: 0, minThreshold: 30, costPerUnit: 450 },
  { name: "Single Bed Sheets (White Cotton)", category: "LINEN", unit: "pcs", currentStock: 0, minThreshold: 20, costPerUnit: 350 },
  { name: "Pillow Covers (Pair)", category: "LINEN", unit: "pcs", currentStock: 0, minThreshold: 50, costPerUnit: 90 },
  { name: "Bath Towels (600 GSM Large)", category: "LINEN", unit: "pcs", currentStock: 0, minThreshold: 35, costPerUnit: 280 },
  { name: "Hand / Face Towels (Soft Cotton)", category: "LINEN", unit: "pcs", currentStock: 0, minThreshold: 40, costPerUnit: 95 },
  { name: "Bath Mats (Anti-Skid)", category: "LINEN", unit: "pcs", currentStock: 0, minThreshold: 15, costPerUnit: 150 },
];

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const caller = await resolveStaffCaller(req, {
      propertyId: searchParams.get('propertyId'),
      propertyCode: searchParams.get('propertyCode'),
    });
    if ('error' in caller) return apiError(new Error(caller.error), caller.status);
    const propertyId = caller.propertyId;
    const category = searchParams.get('category'); // "DETERGENT" | "LINEN" | null

    const where = { propertyId, ...(category ? { category } : {}) };
    const order = [{ category: 'asc' as const }, { name: 'asc' as const }];
    let items = await prisma.laundryInventoryItem.findMany({ where, orderBy: order });

    if (items.length === 0 && !category) {
      await prisma.laundryInventoryItem.createMany({
        data: DEFAULT_INVENTORY_ITEMS.map((it) => ({ propertyId, ...it })),
      });
      items = await prisma.laundryInventoryItem.findMany({ where, orderBy: order });
    }

    const logs = await prisma.laundryInventoryLog.findMany({
      where: { propertyId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return apiResponse({ items, logs });
  } catch (err: any) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, itemId, name, category, unit, quantity, notes, loggedBy, costPerUnit } = body;

    const caller = await resolveStaffCaller(req, body);
    if ('error' in caller) return apiError(new Error(caller.error), caller.status);
    const propertyId = caller.propertyId;
    const staffName = loggedBy || caller.name || 'Housekeeping Staff';

    // Create a new stock item
    if (action === 'ADD_ITEM') {
      if (!name || !unit) return apiError(new Error('Item name and unit are required'), 400);
      const initStock = Math.max(0, Number(quantity) || 0);
      const cat = category || 'DETERGENT';

      const item = await prisma.laundryInventoryItem.create({
        data: { propertyId, name, category: cat, unit, currentStock: initStock, minThreshold: 5, costPerUnit: Number(costPerUnit) || 0 },
      });
      if (initStock > 0) {
        await prisma.laundryInventoryLog.create({
          data: {
            propertyId, itemId: item.id, itemName: name, category: cat, type: 'INWARD',
            quantity: initStock, previousStock: 0, newStock: initStock,
            notes: notes || 'Initial stock addition', loggedBy: staffName,
          },
        });
      }
      return apiResponse({ id: item.id, success: true, message: `Added ${name} to laundry stock!` }, 'Created', 201);
    }

    // Stock received (INWARD) or used (CONSUME)
    if (action === 'INWARD' || action === 'CONSUME') {
      const qty = Number(quantity);
      if (!itemId || !Number.isFinite(qty) || qty <= 0) {
        return apiError(new Error('Valid Item ID and positive quantity are required'), 400);
      }
      const item = await prisma.laundryInventoryItem.findFirst({ where: { id: itemId, propertyId } });
      if (!item) return apiError(new Error('Inventory item not found'), 404);

      const prevStock = Number(item.currentStock) || 0;
      const newStock = action === 'INWARD' ? prevStock + qty : Math.max(0, prevStock - qty);

      await prisma.$transaction([
        prisma.laundryInventoryItem.update({ where: { id: item.id }, data: { currentStock: newStock } }),
        prisma.laundryInventoryLog.create({
          data: {
            propertyId, itemId: item.id, itemName: item.name, category: item.category,
            type: action === 'INWARD' ? 'INWARD' : 'CONSUMED',
            quantity: qty, previousStock: prevStock, newStock,
            notes: notes || (action === 'INWARD' ? 'Stock received / Inward supply' : 'Used for daily wash cycles'),
            loggedBy: staffName,
          },
        }),
      ]);

      return apiResponse({
        success: true,
        message: action === 'INWARD'
          ? `Inward logged: +${qty} ${item.unit} ${item.name}. New Stock: ${newStock} ${item.unit}`
          : `Usage logged: -${qty} ${item.unit} ${item.name} used. Remaining: ${newStock} ${item.unit}`,
        newStock,
      });
    }

    return apiError(new Error('Invalid action. Use INWARD, CONSUME, or ADD_ITEM'), 400);
  } catch (err: any) {
    return apiError(err);
  }
}
