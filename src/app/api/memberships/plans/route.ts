import { NextRequest } from 'next/server';
import { sameOrganization } from '@/lib/staff-scope';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, getMultiTenantWhere, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const propertyIdParam = searchParams.get('propertyId');

    const plans = await prisma.membershipPlan.findMany({
      where: getMultiTenantWhere(session, propertyIdParam),
      include: {
        _count: {
          select: { cards: true }
        }
      },
      orderBy: { createdAt: 'desc' },
    });

    return apiResponse(plans);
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

    const { name, description, discountType, discountValue, minOrderValue, validityDays, isActive } = body;

    const plan = await prisma.membershipPlan.create({
      data: {
        name,
        description,
        discountType: discountType || 'PERCENTAGE',
        discountValue: Number(discountValue),
        minOrderValue: Number(minOrderValue || 0),
        validityDays: Number(validityDays || 365),
        isActive: isActive !== false,
        propertyId: propertyId,
      },
    });

    return apiResponse(plan, 'Membership Plan created', 201);
  } catch (error) {
    return apiError(error);
  }
}
