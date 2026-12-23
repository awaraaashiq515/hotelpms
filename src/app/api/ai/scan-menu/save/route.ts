import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !session.propertyId) {
      return apiError(new Error('Unauthorized or no property selected'), 401);
    }

    const body = await request.json();
    const { categories, menuType = 'RESTAURANT' } = body; // Array of { name: string, items: [] }

    if (!categories || !Array.isArray(categories)) {
      return apiError(new Error('Invalid data format: categories array is required'), 400);
    }

    // Run everything in a transaction for safety
    await prisma.$transaction(async (tx: any) => {
      for (const cat of categories) {
        if (!cat.name) continue;

        // 1. Find or Create Category
        let categoryRecord = await tx.category.findFirst({
          where: { 
            name: cat.name, 
            propertyId: session.propertyId!,
            menuType: menuType
          }
        });

        if (!categoryRecord) {
          categoryRecord = await tx.category.create({
            data: { 
              name: cat.name, 
              propertyId: session.propertyId!,
              menuType: menuType
            }
          });
        }

        const categoryId = categoryRecord.id;

        // 2. Create Products
        if (cat.items && Array.isArray(cat.items)) {
          for (const item of cat.items) {
            if (!item.name) continue;

            await tx.product.create({
              data: {
                name: item.name,
                sku: item.sku || null,
                barcode: item.barcode || null,
                sellingPrice: Number(item.sellingPrice || item.price || 0),
                halfPrice: item.halfPrice !== undefined && item.halfPrice !== null ? Number(item.halfPrice) : null,
                costPrice: Number(item.costPrice || 0),
                productType: item.productType || 'REVENUE_ITEM',
                propertyId: session.propertyId!,
                categoryId: categoryId,
                hsnCode: item.hsnCode || null,
                // Liquor is outside GST; everything else keeps its rate, 5% when none is given
                taxRate: item.taxType === 'NON_GST' ? 0 : Number(item.taxRate || 5),
                taxType: item.taxType === 'NON_GST' ? 'NON_GST' : 'EXCLUSIVE',
                isVeg: item.isVeg !== false,
                trackInventory: Boolean(item.trackInventory),
                isActive: item.isActive !== undefined ? Boolean(item.isActive) : true,
                availabilityStatus: item.showInMenu !== undefined ? Boolean(item.showInMenu) : true,
                description: item.description || null,
                menuType: menuType
              }
            });
          }
        }
      }
    });

    return apiResponse(null, 'Menu items saved successfully', 201);

  } catch (error) {
    console.error('Batch Save Error:', error);
    return apiError(error);
  }
}
