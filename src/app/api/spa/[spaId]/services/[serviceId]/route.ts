import { denySpaAccess } from '@/lib/spa-auth';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

// PATCH /api/spa/[spaId]/services/[serviceId]
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ spaId: string; serviceId: string }> }
) {
  try {
    const { spaId, serviceId } = await params;
    const __denied = await denySpaAccess(req, spaId);
    if (__denied) return __denied;
    const body = await req.json();

    // spaId was already part of this route's own path but was never used
    // to scope the update — any caller who knew or guessed a serviceId
    // could change another spa's pricing/availability by id alone.
    const existingService = await prisma.spaService.findFirst({ where: { id: serviceId, spaId } });
    if (!existingService) {
      return NextResponse.json({ error: 'Service not found' }, { status: 404 });
    }

    const service = await prisma.spaService.update({
      where: { id: serviceId },
      data: {
        ...(body.name !== undefined && { name: body.name }),
        ...(body.category !== undefined && { category: body.category }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.duration !== undefined && { duration: parseInt(body.duration) }),
        ...(body.price !== undefined && { price: parseFloat(body.price) }),
        ...(body.gstRate !== undefined && { gstRate: parseFloat(body.gstRate) }),
        ...(body.image !== undefined && { image: body.image }),
        ...(body.isActive !== undefined && { isActive: body.isActive }),
      },
    });

    return NextResponse.json({ service });
  } catch (error) {
    console.error('[PATCH /api/spa/[spaId]/services/[serviceId]]', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

// DELETE /api/spa/[spaId]/services/[serviceId]
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ spaId: string; serviceId: string }> }
) {
  try {
    const { spaId, serviceId } = await params;
    const __denied = await denySpaAccess(req, spaId);
    if (__denied) return __denied;

    // Same gap as PATCH: delete by serviceId alone, with the spaId in the
    // route path never checked against the service's own spaId.
    const existingService = await prisma.spaService.findFirst({ where: { id: serviceId, spaId } });
    if (!existingService) {
      return NextResponse.json({ error: 'Service not found' }, { status: 404 });
    }

    await prisma.spaService.delete({ where: { id: serviceId } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[DELETE /api/spa/[spaId]/services/[serviceId]]', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
