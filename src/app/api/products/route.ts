import { NextRequest } from 'next/server';
import { sameOrganization } from '@/lib/staff-scope';
import { effectiveItemTax } from '@/lib/hotel/fnb-tax';
import { specifiedPremisesFor } from '@/lib/hotel/fnb-tax-server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, getMultiTenantWhere, resolveAdminProperty, resolvePropertyIdentifier } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { getWTUserFromRequest } from '@/lib/walkie-talkie-auth';

export async function GET(request: NextRequest) {
  try {
    // Support both cookie session (admin/POS) and WT Bearer token (staff portal)
    const session = await getSession();
    const wtUser = await getWTUserFromRequest(request);

    if (!session && !wtUser) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    let propertyIdParam = searchParams.get('propertyId') || searchParams.get('propertyCode');

    if (propertyIdParam && propertyIdParam !== 'all') {
      const prop = await resolvePropertyIdentifier(propertyIdParam, session);
      if (prop) propertyIdParam = prop.id;
    }

    let products;

    if (session) {
      // Normal session-based fetch (admin, POS, etc.)
      products = await prisma.product.findMany({
        where: getMultiTenantWhere(session, propertyIdParam),
        include: {
          category: true,
          variants: true,
          property: { select: { name: true, city: true } },
          ingredients: {
            include: {
              stockItem: true,
            },
          },
        },
        orderBy: { name: 'asc' },
      });
    } else {
      // WT token-based fetch (Staff Portal)
      const propertyId = propertyIdParam || wtUser?.propertyId || undefined;
      if (!propertyId) return apiError(new Error('No property context'), 400);

      products = await prisma.product.findMany({
        where: { propertyId, isActive: true },
        include: {
          category: true,
          variants: true,
          property: { select: { name: true, city: true } },
          ingredients: {
            include: {
              stockItem: true,
            },
          },
        },
        orderBy: { name: 'asc' },
      });
    }

    if (!products || products.length === 0) {
      // Fallback: check if the property has a parent organization with products
      let fallbackOrgId = session?.organizationId || wtUser?.organizationId || (wtUser?.property as any)?.organizationId;
      if (!fallbackOrgId && propertyIdParam) {
        const propWithOrg = await prisma.property.findUnique({
          where: { id: propertyIdParam },
          select: { organizationId: true }
        });
        if (propWithOrg?.organizationId) fallbackOrgId = propWithOrg.organizationId;
      }

      if (fallbackOrgId) {
        products = await prisma.product.findMany({
          where: { property: { organizationId: fallbackOrgId }, isActive: true },
          include: {
            category: true,
            variants: true,
            property: { select: { name: true, city: true } },
          },
          orderBy: { name: 'asc' },
        });
      }
    }

    // G-04: show each item with the GST rate the POS will actually charge (restaurant
    // service follows the property's specified-premises status), so cart totals match the bill.
    const flags = new Map<string, boolean>();
    for (const p of products as any[]) {
      if (!flags.has(p.propertyId)) flags.set(p.propertyId, await specifiedPremisesFor(p.propertyId));
      const eff = effectiveItemTax(p, flags.get(p.propertyId) || false);
      p.taxRate = eff.rate;
      p.taxType = eff.taxType;
    }

    return apiResponse(products);
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);
    
    const body = await request.json();
    const propertyId = body.propertyId || await resolveAdminProperty(session, prisma);
    if (propertyId && !(await sameOrganization(session, propertyId))) return apiError(new Error('Property not found'), 404);
    
    if (!propertyId) {
      return apiError(new Error('No property context found. Please select a property.'), 400);
    }

    const { name, sellingPrice, halfPrice, costPrice, categoryId, productType, sku, barcode, hsnCode, taxRate, taxType, trackInventory, isActive, image, description, menuType, pegSize, pegUnit, stockItemId, variants, bottleSize, bottlePrice, pegPrice, isVeg, mealTimes } = body;

    const product = await prisma.product.create({
      data: {
        name,
        description: description || null,
        sellingPrice: Number(sellingPrice),
        halfPrice: halfPrice ? Number(halfPrice) : null,
        costPrice: Number(costPrice || 0),
        productType: productType || 'REVENUE',
        sku,
        barcode,
        hsnCode,
        taxRate: taxRate ? Number(taxRate) : null,
        taxType: taxType || 'EXCLUSIVE',
        image,
        trackInventory: trackInventory === true,
        isActive: isActive !== false,
        isVeg: isVeg !== false,
        mealTimes: mealTimes || 'BREAKFAST,LUNCH,DINNER',
        menuType: menuType || 'RESTAURANT',
        pegSize: pegSize ? Number(pegSize) : null,
        pegUnit: pegUnit || 'ml',
        bottleSize: bottleSize ? Number(bottleSize) : null,
        bottlePrice: bottlePrice ? Number(bottlePrice) : null,
        pegPrice: pegPrice ? Number(pegPrice) : null,
        stockItemId: stockItemId || null,
        propertyId: propertyId,
        categoryId,
        variants: variants && variants.length > 0 ? {
          create: variants.map((v: any) => ({
            name: v.name,
            price: Number(v.price)
          }))
        } : undefined
      },
      include: { variants: true }
    });


    return apiResponse(product, 'Product created', 201);
  } catch (error) {
    return apiError(error);
  }
}
