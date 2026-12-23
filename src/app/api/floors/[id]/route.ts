import { NextRequest, NextResponse } from 'next/server';
import { assertOwnsRecord } from '@/lib/record-access';
import { PropertyAccessError } from '@/lib/property-access';
import { apiError } from '@/lib/api-utils';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getSession();
    if (!session) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });

    const body = await request.json();
    const { name, order, menuType, outletId } = body;

    await assertOwnsRecord(session, 'floor', id, 'Floor not found');
    await assertOwnsRecord(session, 'outlet', outletId, 'Outlet not found');
    const floor = await (prisma as any).floor.update({
      where: { id: id },
      data: {
        ...(name && { name }),
        ...(order !== undefined && { order }),
        ...(menuType && { menuType }),
        ...(outletId !== undefined && { outletId: outletId || null }),
      },
    });

    return NextResponse.json({ success: true, data: floor });
  } catch (error) {
    if (error instanceof PropertyAccessError) return apiError(error);
    console.error('Error updating floor:', error);
    return NextResponse.json({ success: false, message: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getSession();
    if (!session) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });

    // Note: Tables have a relation with Floor. 
    // We should delete tables first if we want to cascade, or use Prisma cascade.
    // Let's manually delete tables first to be safe if no cascade is defined in schema.
    await assertOwnsRecord(session, 'floor', id, 'Floor not found');
    await (prisma as any).table.deleteMany({
      where: { floorId: id }
    });

    await (prisma as any).floor.delete({
      where: { id: id },
    });

    return NextResponse.json({ success: true, message: 'Floor deleted successfully' });
  } catch (error) {
    if (error instanceof PropertyAccessError) return apiError(error);
    console.error('Error deleting floor:', error);
    return NextResponse.json({ success: false, message: 'Internal server error' }, { status: 500 });
  }
}
