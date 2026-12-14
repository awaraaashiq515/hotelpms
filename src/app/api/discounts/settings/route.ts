import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiResponseWithSecrets, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';

// Roles that may see or change the manager override PIN and discount limits.
const DISCOUNT_ADMIN_ROLES = ['SUPER_ADMIN', 'OWNER', 'ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'HOTEL_MANAGER'];
const roleOf = (session: any) => String(session?.role || session?.roleName || '');

/**
 * GET /api/discounts/settings
 * Fetch discount control settings for the property.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const session = await getSession();
    if (!session) {
      return apiError(new Error('Unauthorized'), 401);
    }
    const propertyCode = searchParams.get('propertyCode');
    const propertyId = searchParams.get('propertyId') || session?.propertyId;

    let property: any = null;
    const selectFields = {
      id: true,
      code: true,
      organizationId: true,
      discountApprovalEnabled: true,
      maxStaffDiscountPercent: true,
      maxStaffDiscountAmount: true,
      managerDiscountPin: true,
    };
    if (propertyCode) {
      property = await prisma.property.findFirst({
        where: { code: propertyCode.toUpperCase() },
        select: selectFields,
      });
    } else if (propertyId) {
      property = await prisma.property.findUnique({
        where: { id: propertyId },
        select: selectFields,
      });
    }

    if (!property) {
      return apiError(new Error('Property not found'), 404);
    }

    // Managers' discount-override PIN lives on this record — only let the
    // caller see it for a property in their own organization.
    if (!session.organizationId || property.organizationId !== session.organizationId) {
      return apiError(new Error('You do not have access to this property.'), 403);
    }

    const { organizationId: _organizationId, ...safeProperty } = property;
    void _organizationId;
    if (!DISCOUNT_ADMIN_ROLES.includes(roleOf(session))) {
      // Front-desk / cashier roles only need the limits, never the PIN itself.
      safeProperty.managerDiscountPin = null;
    }

    return apiResponse(safeProperty, 'Discount settings fetched');
  } catch (error: any) {
    console.error('[Discount Settings GET Error]:', error);
    return apiError(error, 500, 'Failed to fetch discount settings');
  }
}

/**
 * PUT /api/discounts/settings
 * Update discount control settings for the property.
 */
export async function PUT(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return apiError(new Error('Unauthorized'), 401);
    }
    if (!DISCOUNT_ADMIN_ROLES.includes(roleOf(session))) {
      return apiError(new Error('Only an admin or manager can change discount settings.'), 403);
    }
    const body = await request.json();
    const {
      propertyCode,
      propertyId: propIdInput,
      discountApprovalEnabled,
      maxStaffDiscountPercent,
      maxStaffDiscountAmount,
      managerDiscountPin,
    } = body;

    let property: any = null;
    if (propertyCode) {
      property = await prisma.property.findFirst({
        where: { code: propertyCode.toUpperCase() },
      });
    } else if (propIdInput || session?.propertyId) {
      property = await prisma.property.findUnique({
        where: { id: propIdInput || session?.propertyId },
      });
    }

    if (!property) {
      return apiError(new Error('Property not found'), 404);
    }

    if (!session.organizationId || property.organizationId !== session.organizationId) {
      return apiError(new Error('You do not have access to this property.'), 403);
    }

    const updated = await prisma.property.update({
      where: { id: property.id },
      data: {
        discountApprovalEnabled:
          discountApprovalEnabled !== undefined ? Boolean(discountApprovalEnabled) : undefined,
        maxStaffDiscountPercent:
          maxStaffDiscountPercent !== undefined ? Math.max(0, Number(maxStaffDiscountPercent)) : undefined,
        maxStaffDiscountAmount:
          maxStaffDiscountAmount !== undefined ? Math.max(0, Number(maxStaffDiscountAmount)) : undefined,
        managerDiscountPin:
          managerDiscountPin !== undefined ? String(managerDiscountPin).trim() : undefined,
      },
      select: {
        id: true,
        code: true,
        discountApprovalEnabled: true,
        maxStaffDiscountPercent: true,
        maxStaffDiscountAmount: true,
        managerDiscountPin: true,
      },
    });

    return apiResponseWithSecrets(updated, 'Discount settings updated successfully');
  } catch (error: any) {
    console.error('[Discount Settings PUT Error]:', error);
    return apiError(error, 500, 'Failed to update discount settings');
  }
}
