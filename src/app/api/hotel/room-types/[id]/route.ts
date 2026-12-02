import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { validatePositiveAmount } from '@/lib/validators/indian';
import { canAccessProperty } from '@/lib/property-access';
import { PricingError, RATE_MANAGER_ROLES, checkAmount, checkGstRate } from '@/lib/hotel/pricing-guard';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { id } = await params;
    if (!id) return apiError(new Error('Room type ID is required'), 400);

    const body = await request.json();
    const { name, code, baseRate, maxOccupancy, baseOccupancy, extraAdultRate, extraChildRate, gstRate } = body;

    if (baseRate !== undefined && !validatePositiveAmount(Number(baseRate))) {
      return apiError(new Error('Base rate must be a strictly positive number (> 0).'), 400);
    }
    const ownRt = await prisma.roomType.findUnique({ where: { id }, select: { propertyId: true } });
    if (!ownRt || !(await canAccessProperty(session, ownRt.propertyId, prisma))) return apiError(new Error('Room type not found'), 404);
    if (!RATE_MANAGER_ROLES.includes((session as any).role)) return apiError(new Error('Only a manager or the owner can change room categories.'), 403);
    try {
      checkAmount(extraAdultRate, 'Extra adult rate'); checkAmount(extraChildRate, 'Extra child rate'); checkGstRate(gstRate);
    } catch (e: any) {
      if (e instanceof PricingError) return apiError(e, e.status);
      throw e;
    }

    const updated = await prisma.roomType.update({
      where: { id },
      data: {
        ...(name ? { name } : {}),
        ...(code ? { code } : {}),
        ...(baseRate !== undefined ? { baseRate: Number(baseRate) } : {}),
        ...(maxOccupancy !== undefined ? { maxOccupancy: Number(maxOccupancy) } : {}),
        ...(baseOccupancy !== undefined ? { baseOccupancy: Number(baseOccupancy) } : {}),
        ...(extraAdultRate !== undefined ? { extraAdultRate: Number(extraAdultRate) } : {}),
        ...(extraChildRate !== undefined ? { extraChildRate: Number(extraChildRate) } : {}),
        ...(gstRate === null || gstRate === '' ? { gstRate: null } : gstRate !== undefined ? { gstRate: Number(gstRate) } : {}),
      },
    });

    return apiResponse(updated, 'Room category updated successfully');
  } catch (error) {
    return apiError(error);
  }
}
