import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { pgQuery, pgExecute } from '@/lib/pg-raw';
import { guardSession } from '@/lib/api-guard';
import { apiResponse, apiError } from '@/lib/api-utils';

let purchasesTablesReady = false;
async function ensurePurchasesTables() {
  if (purchasesTablesReady) return;
  try {
    await pgExecute(`
      CREATE TABLE IF NOT EXISTS "HotelVendor" (
        "id" TEXT PRIMARY KEY,
        "propertyId" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "category" TEXT NOT NULL, /* HVAC, Plumbing, Electrical, Hardware/Locks, Chemicals, General */
        "contactPerson" TEXT,
        "phone" TEXT,
        "email" TEXT,
        "address" TEXT,
        "gstin" TEXT,
        "paymentTerms" TEXT DEFAULT 'Net 30',
        "rating" DOUBLE PRECISION DEFAULT 4.5,
        "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await pgExecute(`
      CREATE TABLE IF NOT EXISTS "HotelPurchaseOrder" (
        "id" TEXT PRIMARY KEY,
        "propertyId" TEXT NOT NULL,
        "poNumber" TEXT NOT NULL UNIQUE,
        "vendorId" TEXT,
        "vendorName" TEXT NOT NULL,
        "vendorPhone" TEXT,
        "vendorEmail" TEXT,
        "department" TEXT NOT NULL DEFAULT 'Maintenance', /* Maintenance, Housekeeping, Front Desk, Engineering */
        "status" TEXT NOT NULL DEFAULT 'DRAFT', /* DRAFT, ORDERED, IN_TRANSIT, DELIVERED, CANCELLED */
        "totalAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "taxAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "grandTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "itemsCount" INTEGER NOT NULL DEFAULT 1,
        "itemsJson" TEXT NOT NULL, /* JSON array of items: [{ name, qty, unit, unitPrice, total }] */
        "deliveryDate" TEXT,
        "notes" TEXT,
        "source" TEXT DEFAULT 'MANUAL', /* 'MANUAL', 'LOW_STOCK_AUTO', 'BREAKDOWN_TICKET' */
        "linkedTicketNo" TEXT,
        "createdBy" TEXT,
        "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP
      )
    `);

    purchasesTablesReady = true;
  } catch (err) {
    console.error('[ensurePurchasesTables error]', err);
  }
}

// No sample vendors or purchase orders are added: hotels enter their own.

export async function GET(request: NextRequest) {
  try {
    await ensurePurchasesTables();

    const { searchParams } = new URL(request.url);
    const g = await guardSession({ propertyId: searchParams.get('propertyId'), propertyCode: searchParams.get('propertyCode') });
    if (g.denied) return g.denied;
    const propertyId = g.propertyId as string;
    const status = searchParams.get('status');
    const search = searchParams.get('search');

    // Fetch Vendors
    const vendors = await pgQuery<any[]>(
      `SELECT * FROM "HotelVendor" WHERE "propertyId" = ? ORDER BY "category" ASC, "name" ASC`,
      propertyId
    );

    // Fetch Purchase Orders
    let poQuery = `SELECT * FROM "HotelPurchaseOrder" WHERE "propertyId" = ?`;
    const poParams: any[] = [propertyId];
    if (status && status !== 'ALL') {
      poQuery += ` AND "status" = ?`;
      poParams.push(status);
    }
    if (search) {
      poQuery += ` AND ("poNumber" ILIKE ? OR "vendorName" ILIKE ? OR "department" ILIKE ?)`;
      poParams.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    poQuery += ` ORDER BY "createdAt" DESC`;
    const purchaseOrders = await pgQuery<any[]>(poQuery, ...poParams);

    // Format itemsJson for each PO
    const formattedPOs = purchaseOrders.map(po => {
      let parsedItems = [];
      try {
        parsedItems = JSON.parse(po.itemsJson || '[]');
      } catch (e) {
        parsedItems = [];
      }
      return {
        ...po,
        items: parsedItems,
      };
    });

    // Auto-scan low stock across maintenance spare parts to offer ready-made 1-click PO suggestions
    let autoReorderSuggestions: any[] = [];
    try {
      const lowStockParts = await pgQuery<any[]>(
        `SELECT * FROM "MaintenancePart" WHERE "propertyId" = ? AND "currentStock" <= "minThreshold"`,
        propertyId
      );

      autoReorderSuggestions = (lowStockParts || []).map(part => {
        const suggestedQty = Math.max(5, Math.ceil(Number(part.minThreshold) * 2 - Number(part.currentStock)));
        const estCost = suggestedQty * Number(part.unitCost || 0);
        return {
          id: part.id,
          itemName: part.name,
          category: part.category,
          currentStock: Number(part.currentStock),
          minThreshold: Number(part.minThreshold),
          suggestedQty,
          unit: part.unit || 'pcs',
          unitCost: Number(part.unitCost || 0),
          estimatedTotal: estCost,
          vendorName: part.preferredVendor || 'Preferred Hotel Supplier',
          reason: `Stock is at ${part.currentStock} (Minimum safe threshold is ${part.minThreshold} ${part.unit})`,
        };
      });
    } catch (e) {
      console.log('Error scanning low parts for PO:', e);
    }

    // Summary KPIs
    const totalPurchasesMonth = formattedPOs
      .filter(p => p.status !== 'CANCELLED')
      .reduce((sum, p) => sum + Number(p.grandTotal || 0), 0);

    const pendingOrdersCount = formattedPOs.filter(p => p.status === 'ORDERED' || p.status === 'IN_TRANSIT').length;
    const deliveredCount = formattedPOs.filter(p => p.status === 'DELIVERED').length;

    return apiResponse({
      purchaseOrders: formattedPOs,
      vendors,
      autoReorderSuggestions,
      summary: {
        totalPurchasesMonth,
        pendingOrdersCount,
        deliveredCount,
        totalPOs: formattedPOs.length,
        totalVendors: vendors.length,
      }
    });
  } catch (error) {
    console.error('Purchases GET error:', error);
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensurePurchasesTables();
    const body = await request.json();
    const g = await guardSession({ propertyId: body.propertyId, propertyCode: body.propertyCode });
    if (g.denied) return g.denied;
    const session = g.session;
    const propertyId = g.propertyId as string;

    const {
      vendorName,
      vendorPhone,
      vendorEmail,
      department,
      items, // array of { name, qty, unit, unitPrice, total }
      deliveryDate,
      notes,
      source,
      linkedTicketNo,
    } = body;

    if (!vendorName || !items || !Array.isArray(items) || items.length === 0) {
      return apiError(new Error('Vendor Name and at least one item are required to generate Purchase Order'), 400);
    }

    const subtotal = items.reduce((acc: number, it: any) => acc + (Number(it.qty || 1) * Number(it.unitPrice || 0)), 0);
    const taxRate = 0.18; // 18% standard GST
    const taxAmount = Math.round(subtotal * taxRate);
    const grandTotal = subtotal + taxAmount;

    // Generate unique PO sequence
    const randomSuffix = Math.floor(100 + Math.random() * 900);
    const deptPrefix = (department || 'MNT').substring(0, 3).toUpperCase();
    const poNumber = `PO-${new Date().getFullYear()}-${deptPrefix}-${randomSuffix}`;

    const poId = 'po_' + Math.random().toString(36).substring(2, 9);
    await pgExecute(
      `INSERT INTO "HotelPurchaseOrder" 
       ("id", "propertyId", "poNumber", "vendorName", "vendorPhone", "vendorEmail", "department", "status", "totalAmount", "taxAmount", "grandTotal", "itemsCount", "itemsJson", "deliveryDate", "notes", "source", "linkedTicketNo", "createdBy", "createdAt", "updatedAt")
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      poId,
      propertyId,
      poNumber,
      vendorName,
      vendorPhone || '',
      vendorEmail || '',
      department || 'Maintenance',
      'ORDERED', // ready-made generated orders default to ORDERED
      subtotal,
      taxAmount,
      grandTotal,
      items.length,
      JSON.stringify(items),
      deliveryDate || new Date(Date.now() + 172800000).toISOString().split('T')[0],
      notes || '',
      source || 'MANUAL',
      linkedTicketNo || '',
      (session as any)?.name || session?.email || 'Hotel Procurement Manager'
    );

    return apiResponse({
      id: poId,
      poNumber,
      grandTotal,
      status: 'ORDERED',
    }, `Purchase Order ${poNumber} generated successfully! Ready for vendor dispatch.`, 201);
  } catch (error) {
    console.error('Purchases POST error:', error);
    return apiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await ensurePurchasesTables();
    const body = await request.json();
    const { poId, status, notes } = body;

    if (!poId || !status) {
      return apiError(new Error('PO ID and status are required'), 400);
    }
    const g = await guardSession({ propertyId: body.propertyId, propertyCode: body.propertyCode });
    if (g.denied) return g.denied;

    const updated = await pgExecute(
      `UPDATE "HotelPurchaseOrder" 
       SET "status" = ?, "notes" = COALESCE(?::text, "notes"), "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = ? AND "propertyId" = ?`,
      status,
      notes || null,
      poId,
      g.propertyId
    );
    if (!updated) return apiError(new Error('Purchase order not found'), 404);

    return apiResponse({ poId, status }, `Purchase Order status updated to ${status}`);
  } catch (error) {
    console.error('Purchases PATCH error:', error);
    return apiError(error);
  }
}
