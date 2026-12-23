import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiError } from '@/lib/api-utils';
import bcrypt from 'bcryptjs';
import { setAgentSession, getAgentSessionId, clearAgentSession } from '@/lib/agent-session';
import { limitLogin } from '@/lib/login-limit';

// POST /api/agent-portal/auth
// Email + Password login for agent portal
async function signIn(request: NextRequest) {
  try {
    const body = await request.json();
    const rawIdentifier = (body.email || body.identifier || body.agentCode || body.phone || '').trim();
    const password = String(body.password || body.pinCode || '').trim();

    if (!rawIdentifier || !password) {
      return NextResponse.json(
        { success: false, message: 'Email/Agent Code/Phone and password are required.' },
        { status: 400 }
      );
    }

    const cleanCode = rawIdentifier.toUpperCase().replace(/\s+/g, '');
    const cleanPhone = rawIdentifier.replace(/[^0-9+]/g, '');

    const agent = await prisma.travelAgent.findFirst({
      where: {
        OR: [
          { email: { equals: rawIdentifier.toLowerCase() } },
          { agentCode: { equals: cleanCode } },
          { agentCode: { equals: cleanCode.replace(/^AGT-?/, 'AGT-') } },
          ...(cleanPhone && cleanPhone.length >= 6 ? [{ phone: { contains: cleanPhone.slice(-10) } }] : []),
        ],
      },
      include: {
        property: { select: { id: true, name: true, city: true, phone: true, logoUrl: true } },
        hotelRelations: {
          select: { propertyId: true, commissionRate: true, isBlocked: true },
        },
        bookings: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            guestName: true,
            guestPhone: true,
            checkIn: true,
            checkOut: true,
            roomType: true,
            totalAmount: true,
            commission: true,
            commissionPaid: true,
            status: true,
            adults: true,
            children: true,
            guestEmail: true,
            guestNationality: true,
            notes: true,
            specialRequests: true,
            includePoolAccess: true,
            includeSpaPackage: true,
            poolPassCount: true,
            spaServiceType: true,
            createdAt: true,
            property: { select: { id: true, name: true, city: true } },
            _count: {
              select: {
                messages: { where: { senderType: 'HOTEL', isReadByAgent: false } },
              },
            },
          },
        },
      },
    });

    if (!agent) {
      return NextResponse.json(
        { success: false, message: 'No travel agent account found with these credentials.' },
        { status: 401 }
      );
    }

    if (!agent.isActive || agent.agentStatus === 'REJECTED') {
      return NextResponse.json(
        { success: false, message: 'Your agent account is deactivated or suspended. Please contact the hotel.' },
        { status: 403 }
      );
    }

    let isValid = false;
    if (agent.passwordHash) {
      isValid = await bcrypt.compare(password, agent.passwordHash);
    }
    if (!isValid && agent.pinCode && String(agent.pinCode).trim() === String(password).trim()) {
      isValid = true;
    }

    if (!isValid) {
      return NextResponse.json(
        { success: false, message: 'Invalid password or PIN.' },
        { status: 401 }
      );
    }

    // Calculate stats
    const bookings = agent.bookings;
    const stats = {
      totalBookings: bookings.length,
      pendingBookings: bookings.filter(b => b.status === 'PENDING').length,
      confirmedBookings: bookings.filter(b => b.status === 'CONFIRMED').length,
      completedBookings: bookings.filter(b => b.status === 'COMPLETED').length,
      totalCommissionEarned: bookings.reduce((sum, b) => sum + b.commission, 0),
      commissionPaid: bookings.filter(b => b.commissionPaid).reduce((sum, b) => sum + b.commission, 0),
      commissionPending: bookings.filter(b => !b.commissionPaid).reduce((sum, b) => sum + b.commission, 0),
    };

    const { passwordHash, pinCode, ...safeAgent } = agent;

    const res = NextResponse.json({
      success: true,
      data: safeAgent,
      stats,
    });
    await setAgentSession(res, agent.id);
    return res;
  } catch (error) {
    return apiError(error);
  }
}

// GET /api/agent-portal/auth?agentId=... or ?email=...
// Real-time refresh of agent profile, bookings & commission stats
export async function GET(request: NextRequest) {
  try {
    // Who is asking comes from the signed login cookie, never from the URL
    const agentId = await getAgentSessionId();
    if (!agentId) {
      return NextResponse.json(
        { success: false, message: 'Please sign in again.' },
        { status: 401 }
      );
    }
    const { searchParams } = new URL(request.url);
    const requested = searchParams.get('agentId');
    if (requested && requested !== agentId) {
      return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
    }

    const where: any = { isActive: true, id: agentId };

    const agent = await prisma.travelAgent.findFirst({
      where,
      include: {
        property: { select: { id: true, name: true, city: true, phone: true, logoUrl: true } },
        hotelRelations: {
          select: { propertyId: true, commissionRate: true, isBlocked: true },
        },
        bookings: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            guestName: true,
            guestPhone: true,
            checkIn: true,
            checkOut: true,
            roomType: true,
            totalAmount: true,
            commission: true,
            commissionPaid: true,
            status: true,
            adults: true,
            children: true,
            guestEmail: true,
            guestNationality: true,
            notes: true,
            specialRequests: true,
            includePoolAccess: true,
            includeSpaPackage: true,
            poolPassCount: true,
            spaServiceType: true,
            createdAt: true,
            property: { select: { id: true, name: true, city: true } },
            _count: {
              select: {
                messages: { where: { senderType: 'HOTEL', isReadByAgent: false } },
              },
            },
          },
        },
      },
    });

    if (!agent) {
      return NextResponse.json(
        { success: false, message: 'Agent not found' },
        { status: 404 }
      );
    }

    const bookings = agent.bookings;
    const stats = {
      totalBookings: bookings.length,
      pendingBookings: bookings.filter(b => b.status === 'PENDING').length,
      confirmedBookings: bookings.filter(b => b.status === 'CONFIRMED').length,
      completedBookings: bookings.filter(b => b.status === 'COMPLETED').length,
      totalCommissionEarned: bookings.reduce((sum, b) => sum + b.commission, 0),
      commissionPaid: bookings.filter(b => b.commissionPaid).reduce((sum, b) => sum + b.commission, 0),
      commissionPending: bookings.filter(b => !b.commissionPaid).reduce((sum, b) => sum + b.commission, 0),
    };

    const { passwordHash, pinCode, ...safeAgent } = agent;

    return NextResponse.json({
      success: true,
      data: safeAgent,
      stats,
    });
  } catch (error) {
    return apiError(error);
  }
}

// DELETE /api/agent-portal/auth — sign out (clears the session cookie)
export async function DELETE() {
  const res = NextResponse.json({ success: true });
  clearAgentSession(res);
  return res;
}

export const POST = limitLogin('agent-portal/auth', (b) => b.identifier || b.email || b.agentCode || b.phone, signIn)
