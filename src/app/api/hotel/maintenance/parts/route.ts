import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { pgQuery, pgExecute } from '@/lib/pg-raw';
import { guardSession } from '@/lib/api-guard';
import { apiResponse, apiError } from '@/lib/api-utils';

let partsTablesReady = false;
async function ensurePartsTables() {
  if (partsTablesReady) return;
  try {
    await pgExecute(`
      CREATE TABLE IF NOT EXISTS "MaintenancePart" (
        "id" TEXT PRIMARY KEY,
        "propertyId" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "partNumber" TEXT,
        "category" TEXT NOT NULL, /* HVAC, Plumbing, Electrical, Lock/Hardware, Electronics, Appliances */
        "unit" TEXT NOT NULL DEFAULT 'pcs',
        "currentStock" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "minThreshold" DOUBLE PRECISION NOT NULL DEFAULT 2,
        "unitCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "preferredVendor" TEXT,
        "location" TEXT,
        "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await pgExecute(`
      CREATE TABLE IF NOT EXISTS "MaintenancePartReplacement" (
        "id" TEXT PRIMARY KEY,
        "propertyId" TEXT NOT NULL,
        "ticketId" TEXT,
        "ticketTitle" TEXT,
        "partId" TEXT,
        "partName" TEXT NOT NULL,
        "category" TEXT NOT NULL,
        "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
        "unitCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "totalCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "locationFitted" TEXT NOT NULL, /* e.g. "Room 101 - AC Unit" */
        "breakdownReason" TEXT, /* What broke down / why replaced */
        "damageCondition" TEXT, /* Broken, Burnt, Corroded, Worn Out */
        "replacedBy" TEXT,
        "poNumber" TEXT, /* Linked Purchase Order Number */
        "status" TEXT NOT NULL DEFAULT 'INSTALLED', /* INSTALLED, ORDER_PENDING, AWAITING_PART */
        "notes" TEXT,
        "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP
      )
    `);

    partsTablesReady = true;
  } catch (err) {
    console.error('[ensurePartsTables error]', err);
  }
}

// No sample parts or repair history are added: hotels record their own.

export async function GET(request: NextRequest) {
  try {
    await ensurePartsTables();

    const { searchParams } = new URL(request.url);
    const g = await guardSession({ propertyId: searchParams.get('propertyId'), propertyCode: searchParams.get('propertyCode') });
    if (g.denied) return g.denied;
    const propertyId = g.propertyId as string;
    const category = searchParams.get('category');
    const ticketId = searchParams.get('ticketId');

    // Fetch parts
    let partsQuery = `SELECT * FROM "MaintenancePart" WHERE "propertyId" = ?`;
    const partsParams: any[] = [propertyId];
    if (category && category !== 'ALL') {
      partsQuery += ` AND "category" = ?`;
      partsParams.push(category);
    }
    partsQuery += ` ORDER BY "category" ASC, "name" ASC`;
    const parts = await pgQuery<any[]>(partsQuery, ...partsParams);

    // Fetch replacements
    let repQuery = `SELECT * FROM "MaintenancePartReplacement" WHERE "propertyId" = ?`;
    const repParams: any[] = [propertyId];
    if (ticketId) {
      repQuery += ` AND "ticketId" = ?`;
      repParams.push(ticketId);
    }
    repQuery += ` ORDER BY "createdAt" DESC`;
    const replacements = await pgQuery<any[]>(repQuery, ...repParams);

    // Summary metrics
    const lowStockParts = parts.filter(p => Number(p.currentStock) <= Number(p.minThreshold));
    const totalPartsCostUsed = replacements.reduce((sum, r) => sum + Number(r.totalCost || 0), 0);

    return apiResponse({
      parts,
      replacements,
      summary: {
        totalPartTypes: parts.length,
        lowStockCount: lowStockParts.length,
        totalReplacementsLogged: replacements.length,
        totalPartsCostUsed,
        lowStockItems: lowStockParts,
      }
    });
  } catch (error) {
    console.error('Maintenance Parts GET error:', error);
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensurePartsTables();
    const body = await request.json();
    const g = await guardSession({ propertyId: body.propertyId, propertyCode: body.propertyCode });
    if (g.denied) return g.denied;
    const session = g.session;
    const propertyId = g.propertyId as string;
    const action = body.action || 'REPLACE_PART'; // 'REPLACE_PART' or 'ADD_NEW_PART'

    if (action === 'ADD_NEW_PART') {
      const { name, partNumber, category, unit, currentStock, minThreshold, unitCost, preferredVendor, location } = body;
      if (!name) return apiError(new Error('Part name is required'), 400);

      const id = 'part_' + Math.random().toString(36).substring(2, 9);
      await pgExecute(
        `INSERT INTO "MaintenancePart" ("id", "propertyId", "name", "partNumber", "category", "unit", "currentStock", "minThreshold", "unitCost", "preferredVendor", "location")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, propertyId, name, partNumber || '', category || 'General', unit || 'pcs', Number(currentStock || 0), Number(minThreshold || 2), Number(unitCost || 0), preferredVendor || '', location || 'Main Store'
      );

      return apiResponse({ id }, 'Spare part added to catalogue successfully', 201);
    }

    // Action: REPLACE_PART (Record what broke down, what part was fitted, and link PO)
    const {
      ticketId,
      ticketTitle,
      partId,
      partName,
      category,
      quantity,
      unitCost,
      locationFitted,
      breakdownReason,
      damageCondition,
      replacedBy,
      generatePO,
      vendorName,
    } = body;

    if (!partName || !locationFitted) {
      return apiError(new Error('Part Name and Location Fitted are required'), 400);
    }

    const qty = Number(quantity || 1);
    const cost = Number(unitCost || 0);
    const totalCost = qty * cost;

    // Check if PO should be generated or if using in-house stock
    let poNumber = body.poNumber || null;
    let status = 'INSTALLED';

    if (generatePO) {
      poNumber = `PO-${new Date().getFullYear()}-MNT-${Math.floor(100 + Math.random() * 900)}`;
      status = 'ORDER_PENDING';
    } else if (!poNumber) {
      poNumber = 'IN_HOUSE_STOCK';
    }

    const repId = 'rep_' + Math.random().toString(36).substring(2, 9);
    await pgExecute(
      `INSERT INTO "MaintenancePartReplacement" 
       ("id", "propertyId", "ticketId", "ticketTitle", "partId", "partName", "category", "quantity", "unitCost", "totalCost", "locationFitted", "breakdownReason", "damageCondition", "replacedBy", "poNumber", "status", "createdAt")
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      repId,
      propertyId,
      ticketId || '',
      ticketTitle || 'General Equipment Maintenance',
      partId || '',
      partName,
      category || 'General',
      qty,
      cost,
      totalCost,
      locationFitted,
      breakdownReason || 'Broken / Worn out during hotel operation',
      damageCondition || 'Damaged',
      replacedBy || (session as any)?.name || session?.email || 'Duty Technician',
      poNumber,
      status,
      new Date()
    );

    // If deducted from in-house stock, update the part current stock
    if (partId && !generatePO) {
      await pgExecute(
        `UPDATE "MaintenancePart" 
         SET "currentStock" = GREATEST(0, "currentStock" - ?), "updatedAt" = CURRENT_TIMESTAMP
         WHERE "id" = ? AND "propertyId" = ?`,
        qty,
        partId,
        propertyId
      );
    }

    return apiResponse({
      replacementId: repId,
      poNumber,
      status,
      totalCost,
    }, 'Maintenance part replacement recorded successfully', 201);
  } catch (error) {
    console.error('Maintenance Parts POST error:', error);
    return apiError(error);
  }
}
