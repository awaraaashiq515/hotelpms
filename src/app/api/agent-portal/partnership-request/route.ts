import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiError } from '@/lib/api-utils';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { agentId, propertyId, requestedCommissionRate, offeredPrice, note } = body;

    if (!agentId || !propertyId) {
      return NextResponse.json(
        { success: false, message: 'agentId and propertyId are required.' },
        { status: 400 }
      );
    }

    const [agent, property] = await Promise.all([
      prisma.travelAgent.findUnique({
        where: { id: agentId },
        select: {
          id: true,
          name: true,
          companyName: true,
          agentCode: true,
          phone: true,
          city: true,
          commissionRate: true,
          property: { select: { organizationId: true } },
        },
      }),
      prisma.property.findUnique({
        where: { id: propertyId },
        select: { id: true, name: true, organizationId: true },
      }),
    ]);

    if (!agent) {
      return NextResponse.json({ success: false, message: 'Agent not found.' }, { status: 404 });
    }
    if (!property) {
      return NextResponse.json({ success: false, message: 'Hotel property not found.' }, { status: 404 });
    }

    const existingRel = await prisma.agentHotelRelation.findUnique({
      where: {
        agentId_propertyId: { agentId, propertyId },
      },
    });

    if (existingRel && !existingRel.isBlocked) {
      return NextResponse.json({
        success: true,
        approvalStatus: 'APPROVED',
        message: 'You are already approved for this hotel.',
      });
    }

    if (existingRel && existingRel.isBlocked && existingRel.blockedReason === 'PARTNERSHIP_PENDING') {
      return NextResponse.json({
        success: true,
        approvalStatus: 'PENDING',
        message: 'Partnership request is already pending hotel approval.',
      });
    }

    const requestedRate =
      requestedCommissionRate !== undefined && Number.isFinite(Number(requestedCommissionRate))
        ? Math.max(0, Math.min(50, Number(requestedCommissionRate)))
        : agent.commissionRate || 10.0;
    const parsedOfferedPrice =
      offeredPrice !== undefined && offeredPrice !== '' && Number.isFinite(Number(offeredPrice)) && Number(offeredPrice) > 0
        ? Number(offeredPrice)
        : null;
    const trimmedNote = typeof note === 'string' ? note.trim() : '';

    await prisma.agentHotelRelation.upsert({
      where: {
        agentId_propertyId: { agentId, propertyId },
      },
      create: {
        agentId,
        propertyId,
        commissionRate: requestedRate,
        isBlocked: true,
        blockedReason: 'PARTNERSHIP_PENDING',
      },
      update: {
        commissionRate: requestedRate,
        isBlocked: true,
        blockedReason: 'PARTNERSHIP_PENDING',
      },
    });

    // Notify hotel admin
    await prisma.notification.create({
      data: {
        propertyId,
        type: 'AGENT_PARTNERSHIP_REQUEST',
        title: `New Commission & Price Approval Request — ${agent.name}`,
        message: `${agent.name}${agent.companyName ? ` (${agent.companyName})` : ''} [${agent.agentCode}] requested ${requestedRate}% commission${parsedOfferedPrice ? ` & offered price ₹${parsedOfferedPrice.toLocaleString('en-IN')}` : ''} for ${property.name}.${trimmedNote ? ` Note: ${trimmedNote}` : ''}`,
        status: 'UNREAD',
        priority: 'HIGH',
        metadata: JSON.stringify({
          agentId: agent.id,
          propertyId,
          agentName: agent.name,
          companyName: agent.companyName,
          agentCode: agent.agentCode,
          phone: agent.phone,
          city: agent.city,
          requestedCommissionRate: requestedRate,
          offeredPrice: parsedOfferedPrice,
          note: trimmedNote,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      approvalStatus: 'PENDING',
      message: `Commission approval request (${requestedRate}%) sent to ${property.name}!`,
    });
  } catch (error) {
    return apiError(error);
  }
}
