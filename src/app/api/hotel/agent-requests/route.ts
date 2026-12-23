import { NextRequest, NextResponse } from 'next/server';
import { sameOrganization } from '@/lib/staff-scope';
import { prisma } from '@/lib/prisma';
import { apiError, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';

// GET /api/hotel/agent-requests — List pending partnership requests for this hotel
export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const paramPropId = searchParams.get('propertyId');
    const statusParam = (searchParams.get('status') || 'PENDING').toUpperCase();
    const propertyId =
      paramPropId ||
      session.propertyId ||
      (await resolveAdminProperty(session, prisma));

    if (!propertyId) {
      return NextResponse.json({ success: true, data: [] });
    }

    let relWhere: any = { propertyId };
    if (statusParam === 'PENDING') {
      relWhere = { propertyId, isBlocked: true, blockedReason: 'PARTNERSHIP_PENDING' };
    } else if (statusParam === 'APPROVED') {
      relWhere = { propertyId, isBlocked: false };
    } else if (statusParam === 'REJECTED') {
      relWhere = { propertyId, isBlocked: true, blockedReason: 'PARTNERSHIP_REJECTED' };
    }

    const [relations, notifLogs] = await Promise.all([
      prisma.agentHotelRelation.findMany({
        where: relWhere,
        include: {
          agent: {
            select: {
              id: true,
              name: true,
              companyName: true,
              agentCode: true,
              phone: true,
              email: true,
              city: true,
              commissionRate: true,
              createdAt: true,
            },
          },
          property: {
            select: { id: true, name: true, code: true },
          },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.notification.findMany({
        where: {
          propertyId,
          type: 'AGENT_PARTNERSHIP_REQUEST',
        },
        orderBy: { createdAt: 'desc' },
        select: { metadata: true, createdAt: true },
      }),
    ]);

    const metaByAgentId = new Map<string, { offeredPrice?: number | null; note?: string; requestedCommissionRate?: number }>();
    for (const n of notifLogs) {
      if (!n.metadata) continue;
      try {
        const parsed = JSON.parse(n.metadata);
        if (parsed.agentId && !metaByAgentId.has(parsed.agentId)) {
          metaByAgentId.set(parsed.agentId, {
            offeredPrice: parsed.offeredPrice ?? null,
            note: parsed.note || '',
            requestedCommissionRate: parsed.requestedCommissionRate,
          });
        }
      } catch {}
    }

    return NextResponse.json({
      success: true,
      data: relations.map((r) => {
        const extra = metaByAgentId.get(r.agentId);
        const approvalStatus = !r.isBlocked
          ? 'APPROVED'
          : r.blockedReason === 'PARTNERSHIP_PENDING'
            ? 'PENDING'
            : r.blockedReason === 'PARTNERSHIP_REJECTED'
              ? 'REJECTED'
              : 'BLOCKED';
        return {
          id: r.id,
          agentId: r.agentId,
          propertyId: r.propertyId,
          commissionRate: r.commissionRate,
          allowedDaysAhead: r.allowedDaysAhead,
          approvalStatus,
          offeredPrice: extra?.offeredPrice ?? null,
          note: extra?.note || '',
          requestedAt: r.updatedAt,
          agent: r.agent,
          property: r.property,
        };
      }),
    });
  } catch (error) {
    return apiError(error);
  }
}

// PATCH /api/hotel/agent-requests — Approve or Reject an agent partnership request
export async function PATCH(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { agentId, propertyId: bodyPropId, action, commissionRate, allowedDaysAhead } = body;

    if (!agentId || !['APPROVE', 'REJECT'].includes(action)) {
      return NextResponse.json(
        { success: false, message: 'agentId and valid action (APPROVE | REJECT) are required.' },
        { status: 400 }
      );
    }

    const propertyId =
      bodyPropId ||
      session.propertyId ||
      (await resolveAdminProperty(session, prisma));
    if (propertyId && !(await sameOrganization(session, propertyId))) return apiError(new Error('Property not found'), 404);

    if (!propertyId) {
      return NextResponse.json({ success: false, message: 'Property context not found.' }, { status: 400 });
    }

    if (action === 'APPROVE') {
      const updated = await prisma.agentHotelRelation.upsert({
        where: {
          agentId_propertyId: { agentId, propertyId },
        },
        create: {
          agentId,
          propertyId,
          isBlocked: false,
          blockedReason: null,
          commissionRate: commissionRate !== undefined ? Number(commissionRate) : 10.0,
          allowedDaysAhead: allowedDaysAhead !== undefined ? parseInt(allowedDaysAhead, 10) : 30,
        },
        update: {
          isBlocked: false,
          blockedReason: null,
          ...(commissionRate !== undefined ? { commissionRate: Number(commissionRate) } : {}),
          ...(allowedDaysAhead !== undefined ? { allowedDaysAhead: parseInt(allowedDaysAhead, 10) } : {}),
        },
      });

      // Mark matching notification as READ
      await prisma.notification.updateMany({
        where: {
          propertyId,
          type: 'AGENT_PARTNERSHIP_REQUEST',
          status: 'UNREAD',
          metadata: { contains: agentId },
        },
        data: { status: 'READ' },
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        message: 'Agent approved! They can now view your calendar and send bookings.',
        data: updated,
      });
    }

    // REJECT
    const rejected = await prisma.agentHotelRelation.upsert({
      where: {
        agentId_propertyId: { agentId, propertyId },
      },
      create: {
        agentId,
        propertyId,
        isBlocked: true,
        blockedReason: 'PARTNERSHIP_REJECTED',
      },
      update: {
        isBlocked: true,
        blockedReason: 'PARTNERSHIP_REJECTED',
      },
    });

    await prisma.notification.updateMany({
      where: {
        propertyId,
        type: 'AGENT_PARTNERSHIP_REQUEST',
        status: 'UNREAD',
        metadata: { contains: agentId },
      },
      data: { status: 'READ' },
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: 'Partnership request declined.',
      data: rejected,
    });
  } catch (error) {
    return apiError(error);
  }
}
