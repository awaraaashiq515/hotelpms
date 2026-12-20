import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

// PATCH /api/tips/[id]/confirm — Admin tip confirm/reject kare
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const { status, upiRef } = body; // status: CONFIRMED | FAILED

  if (!['CONFIRMED', 'FAILED'].includes(status)) {
    return NextResponse.json({ success: false, message: 'Invalid status' }, { status: 400 });
  }

  // SEC-13: a guest can only settle their own fresh tip once; it can never be flipped later
  const current = await prisma.tipTransaction.findUnique({ where: { id }, select: { status: true, createdAt: true } });
  if (!current) return NextResponse.json({ success: false, message: 'Tip not found' }, { status: 404 });
  if (current.status !== 'PENDING') {
    return NextResponse.json({ success: false, message: 'This tip has already been settled' }, { status: 409 });
  }
  if (Date.now() - new Date(current.createdAt).getTime() > 2 * 60 * 60 * 1000) {
    return NextResponse.json({ success: false, message: 'This tip link has expired' }, { status: 410 });
  }
  const tip = await prisma.tipTransaction.update({
    where: { id },
    data: {
      status,
      ...(upiRef ? { upiRef } : {}),
    },
    include: {
      staffMember: { select: { name: true, designation: true } },
    },
  });

  return NextResponse.json({ success: true, tip });
}
