import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiError } from '@/lib/api-utils';
import { getAgentSessionId, clearAgentSession } from '@/lib/agent-session';

/**
 * Permanently deactivates and anonymizes the authenticated travel agent's account
 * (Apple App Store Guideline 5.1.1(v) account deletion requirement).
 */
export async function POST() {
  try {
    const agentId = await getAgentSessionId();
    if (!agentId) {
      return NextResponse.json(
        { success: false, message: 'Please sign in again to delete your account.' },
        { status: 401 }
      );
    }

    const existing = await prisma.travelAgent.findUnique({
      where: { id: agentId },
      select: { id: true },
    });

    if (!existing) {
      const res = NextResponse.json(
        { success: false, message: 'Account not found.' },
        { status: 404 }
      );
      clearAgentSession(res);
      return res;
    }

    await prisma.travelAgent.update({
      where: { id: agentId },
      data: {
        name: 'Deleted Agent',
        email: null,
        phone: `DELETED_${agentId.slice(-10)}`,
        companyName: null,
        travelId: null,
        gstNumber: null,
        panNumber: null,
        idType: null,
        idNumber: null,
        address: null,
        passwordHash: null,
        pinCode: '',
        agentStatus: 'REJECTED',
        isActive: false,
      },
    });

    const res = NextResponse.json({
      success: true,
      message: 'Your account has been permanently deleted.',
    });
    clearAgentSession(res);
    return res;
  } catch (error) {
    return apiError(error);
  }
}
