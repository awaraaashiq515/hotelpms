import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getMultiTenantWhere } from '@/lib/api-utils';

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { name, phone, vehicleNumber, vehicleType, vehicleCapacity, isActive } = body;
    const { id } = await params;

    // Driver has a direct propertyId/property relation, same as the list
    // route (GET /api/drivers), which already scopes via
    // getMultiTenantWhere(). This update previously had no scoping at
    // all, letting any session edit another hotel's driver by id.
    const driverModel = (prisma as any).driver;
    const tenantWhere = getMultiTenantWhere(session, null);
    const existingDriver = await driverModel.findFirst({ where: { id, ...tenantWhere } });
    if (!existingDriver) {
      return NextResponse.json({ success: false, message: 'Driver not found' }, { status: 404 });
    }

    const updatedDriver = await driverModel.update({
      where: { id },
      data: {
        ...(name && { name }),
        ...(phone !== undefined && { phone }),
        ...(vehicleNumber !== undefined && { vehicleNumber }),
        ...(vehicleType !== undefined && { vehicleType }),
        ...(vehicleCapacity !== undefined && { vehicleCapacity: vehicleCapacity ? parseInt(vehicleCapacity) : null }),
        ...(isActive !== undefined && { isActive }),
      }
    });

    return NextResponse.json({ success: true, data: updatedDriver });
  } catch (error) {
    console.error('Error updating driver:', error);
    return NextResponse.json({ success: false, message: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    // Same cross-tenant gap as PUT: lookup/delete by id alone had no
    // ownership check, letting any session delete (or deactivate) another
    // hotel's driver.
    const driverModel = (prisma as any).driver;
    const tenantWhere = getMultiTenantWhere(session, null);
    const driver = await driverModel.findFirst({
      where: { id, ...tenantWhere },
      include: {
        _count: {
          select: { posOrders: true, tableReservations: true }
        }
      }
    });

    if (!driver) {
      return NextResponse.json({ success: false, message: 'Driver not found' }, { status: 404 });
    }

    if (driver._count.posOrders > 0 || driver._count.tableReservations > 0) {
      // Soft delete if there's related data
      await driverModel.update({
        where: { id },
        data: { isActive: false }
      });
      return NextResponse.json({ success: true, message: 'Driver marked as inactive due to existing records' });
    }

    await driverModel.delete({ where: { id } });

    return NextResponse.json({ success: true, message: 'Driver deleted successfully' });
  } catch (error) {
    console.error('Error deleting driver:', error);
    return NextResponse.json({ success: false, message: 'Internal server error' }, { status: 500 });
  }
}
