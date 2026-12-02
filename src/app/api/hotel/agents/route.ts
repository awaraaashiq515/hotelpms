import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import bcrypt from 'bcryptjs';

function generateAgentCode(): string {
  const prefix = 'AGT';
  const random = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${random}`;
}

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || '';

    // Scope to agents that belong to, or have been added to, THIS property only.
    // Without this, every hotel's travel agents (including their passwordHash,
    // PAN, GST, phone, email) were visible to every other hotel on the platform.
    const tenantScope = {
      OR: [
        { propertyId: session.propertyId! },
        { hotelRelations: { some: { propertyId: session.propertyId! } } },
      ],
    };
    const where: any = { AND: [tenantScope] };
    if (search) {
      where.AND.push({
        OR: [
          { name: { contains: search } },
          { phone: { contains: search } },
          { agentCode: { contains: search } },
          { companyName: { contains: search } },
          { travelId: { contains: search } },
          { gstNumber: { contains: search } },
          { panNumber: { contains: search } },
        ],
      });
    }

    const agents = await prisma.travelAgent.findMany({
      where,
      include: {
        hotelRelations: {
          where: { propertyId: session.propertyId! },
        },
        bookings: {
          where: { propertyId: session.propertyId! },
          select: {
            id: true,
            status: true,
            totalAmount: true,
            commission: true,
            commissionPaid: true,
            createdAt: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const enriched = agents.map(agent => {
      const rel = agent.hotelRelations[0];
      const { passwordHash: _passwordHash, ...safeAgent } = agent;
      void _passwordHash;
      return {
        ...safeAgent,
        commissionRate: rel ? rel.commissionRate : agent.commissionRate,
        isBlocked: rel ? rel.isBlocked : false,
        blockedReason: rel ? rel.blockedReason : null,
        allowedDaysAhead: rel ? (rel.allowedDaysAhead || 30) : 30,
      };
    });

    const summary = {
      total: enriched.length,
      active: enriched.filter((a) => a.isActive && !a.isBlocked).length,
      totalCommissionEarned: enriched.reduce(
        (sum, a) => sum + a.bookings.reduce((s, b) => s + b.commission, 0),
        0
      ),
      totalCommissionPaid: enriched.reduce(
        (sum, a) =>
          sum +
          a.bookings
            .filter((b) => b.commissionPaid)
            .reduce((s, b) => s + b.commission, 0),
        0
      ),
    };

    return NextResponse.json({ success: true, data: enriched, summary });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const {
      name,
      phone,
      email,
      companyName,
      address,
      city,
      commissionRate = 10,
      pinCode = '1234',
      notes,
      portalPassword,
      travelId,
      gstNumber,
      panNumber,
      idType,
      idNumber,
      allowedDaysAhead = 30,
    } = body;

    if (!name || !phone) {
      return NextResponse.json({ success: false, message: 'Agent name and phone are required.' }, { status: 400 });
    }

    // Check duplicate phone
    const existing = await prisma.travelAgent.findFirst({
      where: { phone },
    });
    if (existing) {
      // Upsert hotel relation if agent exists
      await prisma.agentHotelRelation.upsert({
        where: {
          agentId_propertyId: {
            agentId: existing.id,
            propertyId: session.propertyId!,
          },
        },
        create: {
          agentId: existing.id,
          propertyId: session.propertyId!,
          commissionRate: Number(commissionRate),
        },
        update: {
          commissionRate: Number(commissionRate),
        },
      });

      const { passwordHash: _existingHash, ...safeExisting } = existing;
      void _existingHash;
      return NextResponse.json({
        success: true,
        data: safeExisting,
        message: `Agent "${existing.name}" is already registered. Added to your property list with ${commissionRate}% commission!`,
      });
    }

    // Generate unique agent code
    let agentCode = generateAgentCode();
    let attempts = 0;
    while (await prisma.travelAgent.findUnique({ where: { agentCode } }) && attempts < 10) {
      agentCode = generateAgentCode();
      attempts++;
    }

    let passwordHash: string | null = null;
    if (portalPassword && portalPassword.length >= 6) {
      passwordHash = await bcrypt.hash(portalPassword, 10);
    }

    const agent = await prisma.travelAgent.create({
      data: {
        propertyId: session.propertyId!,
        name,
        agentCode,
        phone,
        email: email || null,
        companyName: companyName || null,
        travelId: travelId ? String(travelId).trim() : null,
        gstNumber: gstNumber ? String(gstNumber).trim().toUpperCase() : null,
        panNumber: panNumber ? String(panNumber).trim().toUpperCase() : null,
        idType: idType || null,
        idNumber: idNumber ? String(idNumber).trim() : null,
        address: address || null,
        city: city || null,
        commissionRate: Number(commissionRate),
        pinCode: String(pinCode || '1234'),
        passwordHash,
        notes: notes || null,
        hotelRelations: {
          create: {
            propertyId: session.propertyId!,
            commissionRate: Number(commissionRate),
            allowedDaysAhead: Number(allowedDaysAhead),
          },
        },
      },
    });

    const { passwordHash: _createdHash, ...safeAgent } = agent;
    void _createdHash;
    return NextResponse.json({ success: true, data: safeAgent, message: `Agent "${name}" registered! Code: ${agentCode}` });
  } catch (error: any) {
    return apiError(error);
  }
}
