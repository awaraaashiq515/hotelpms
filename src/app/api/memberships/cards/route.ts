import { NextRequest } from 'next/server';
import { assertOwnsRecord } from '@/lib/record-access';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, getMultiTenantWhere, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { addDays } from 'date-fns';
import { createNotification } from '@/lib/notificationService';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const propertyIdParam = searchParams.get('propertyId');
    const guestId = searchParams.get('guestId');
    const cardNumber = searchParams.get('cardNumber');

    const where: any = getMultiTenantWhere(session, propertyIdParam);
    
    // For cards, we need to filter by membershipPlan -> propertyId
    // getMultiTenantWhere returns { propertyId: ... } or { property: { organizationId: ... } }
    // We need to adapt it for MembershipCard which doesn't have propertyId directly (it's through MembershipPlan)
    
    const baseWhere = getMultiTenantWhere(session, propertyIdParam);
    const adaptedWhere: any = {
        membershipPlan: baseWhere.propertyId ? { propertyId: baseWhere.propertyId } : baseWhere.property ? { property: baseWhere.property } : {}
    };

    if (guestId) adaptedWhere.guestId = guestId;
    if (cardNumber) adaptedWhere.cardNumber = cardNumber;

    const cards = await prisma.membershipCard.findMany({
      where: adaptedWhere,
      include: {
        membershipPlan: true,
        guest: {
            select: { firstName: true, lastName: true, mobile: true }
        }
      },
      orderBy: { createdAt: 'desc' },
    });

    return apiResponse(cards);
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);
    
    const body = await request.json();
    const { membershipPlanId, guestId, cardNumber } = body;

    await assertOwnsRecord(session, 'membershipPlan', membershipPlanId, 'Membership Plan not found');
    await assertOwnsRecord(session, 'guest', guestId, 'Guest not found');
    const plan = await prisma.membershipPlan.findUnique({
      where: { id: membershipPlanId }
    });

    if (!plan) return apiError(new Error('Membership Plan not found'), 404);

    // If cardNumber not provided, generate a unique one
    const finalCardNumber = cardNumber || `MEM-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const card = await prisma.membershipCard.create({
      data: {
        cardNumber: finalCardNumber,
        membershipPlanId,
        guestId: guestId || null,
        expiresAt: addDays(new Date(), plan.validityDays),
        status: 'ACTIVE',
      },
    });

    // Notify about new membership
    try {
      await createNotification({
        propertyId: plan.propertyId,
        title: 'New Member Joined',
        message: `New card ${card.cardNumber} issued for plan "${plan.name}".`,
        type: 'MEMBERSHIP',
        priority: 'MEDIUM',
        metadata: {
          cardId: card.id,
          cardNumber: card.cardNumber,
          planName: plan.name,
          link: '/memberships'
        }
      });
    } catch (e) {}

    return apiResponse(card, 'Membership Card issued', 201);
  } catch (error) {
    return apiError(error);
  }
}
