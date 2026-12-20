import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { denySpaAccess } from '@/lib/spa-auth';

// QA-13: the spa portal edits therapists here, but the route did not exist (404 on save).

// PATCH /api/spa/[spaId]/therapists/[therapistId]
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ spaId: string; therapistId: string }> }) {
  try {
    const { spaId, therapistId } = await params;
    const denied = await denySpaAccess(req, spaId);
    if (denied) return denied;
    const existing = await prisma.spaTherapist.findFirst({ where: { id: therapistId, spaId } });
    if (!existing) return NextResponse.json({ error: 'Therapist not found' }, { status: 404 });
    const body = await req.json();
    const therapist = await prisma.spaTherapist.update({
      where: { id: therapistId },
      data: {
        ...(body.name !== undefined && { name: String(body.name) }),
        ...(body.gender !== undefined && { gender: String(body.gender) }),
        ...(body.specialty !== undefined && { specialty: body.specialty }),
        ...(body.phone !== undefined && { phone: body.phone }),
        ...(body.isActive !== undefined && { isActive: Boolean(body.isActive) }),
      },
    });
    return NextResponse.json({ therapist });
  } catch (error) {
    console.error('[PATCH /api/spa/[spaId]/therapists/[therapistId]]', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

// DELETE /api/spa/[spaId]/therapists/[therapistId] — deactivates (bookings keep their therapist)
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ spaId: string; therapistId: string }> }) {
  try {
    const { spaId, therapistId } = await params;
    const denied = await denySpaAccess(req, spaId);
    if (denied) return denied;
    const existing = await prisma.spaTherapist.findFirst({ where: { id: therapistId, spaId } });
    if (!existing) return NextResponse.json({ error: 'Therapist not found' }, { status: 404 });
    await prisma.spaTherapist.update({ where: { id: therapistId }, data: { isActive: false } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[DELETE /api/spa/[spaId]/therapists/[therapistId]]', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
