import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { recordDriverActivity } from '@/lib/incentive-utils';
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
    const { status, numberOfTables, guestCount, date, time, customerName, customerPhone, driverId, tableId } = body;
    const { id } = await params;

    // Previously looked up/updated by id alone with no tenant scoping at
    // all, letting any logged-in session view and edit another hotel's
    // table reservation (including re-driving the driver incentive engine
    // via a status flip to COMPLETED). Scope the existence check the same
    // way the list GET/POST routes already do.
    const tableReservation = (prisma as any).tableReservation;
    const tenantWhere = getMultiTenantWhere(session, null);
    const existing = await tableReservation.findFirst({ where: { id, ...tenantWhere } });
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Reservation not found' }, { status: 404 });
    }

    const dataToUpdate: any = {};
    if (status) dataToUpdate.status = status;
    if (numberOfTables !== undefined) dataToUpdate.numberOfTables = numberOfTables;
    if (guestCount !== undefined) dataToUpdate.guestCount = guestCount;
    if (date) dataToUpdate.date = new Date(date);
    if (time) dataToUpdate.time = time;
    if (customerName) dataToUpdate.customerName = customerName;
    if (customerPhone !== undefined) dataToUpdate.customerPhone = customerPhone;
    if (driverId !== undefined) dataToUpdate.driverId = driverId || null;
    if (tableId !== undefined) dataToUpdate.tableId = tableId || null;

    if (dataToUpdate.tableId || dataToUpdate.date || dataToUpdate.time) {
      const existingRecord = existing;
      const checkTableId = dataToUpdate.tableId !== undefined ? dataToUpdate.tableId : existingRecord.tableId;
      const checkDate = dataToUpdate.date || existingRecord.date;
      const checkTime = dataToUpdate.time || existingRecord.time;
      const checkStatus = dataToUpdate.status || existingRecord.status;

      if (checkTableId && !['CANCELLED', 'COMPLETED'].includes(checkStatus)) {
        const conflict = await tableReservation.findFirst({
          where: {
            tableId: checkTableId,
            date: new Date(checkDate),
            time: checkTime,
            id: { not: id },
            status: { notIn: ['CANCELLED', 'COMPLETED'] }
          }
        });
        if (conflict) {
          return NextResponse.json({ success: false, message: 'This table is already booked at the selected time.' }, { status: 400 });
        }
      }
    }

    const updatedReservation = await tableReservation.update({
      where: { id },
      data: dataToUpdate
    });

    // --- Incentive Engine Integration ---
    // If status changed to COMPLETED and a driver is assigned, record a "Ride"
    if (dataToUpdate.status === 'COMPLETED' && updatedReservation.driverId) {
       await recordDriverActivity(updatedReservation.driverId, 'RIDE');
    }

    return NextResponse.json({ success: true, data: updatedReservation });
  } catch (error: any) {
    console.error('Error updating table reservation:', error);
    return NextResponse.json({ success: false, message: 'Internal server error', error: error.message }, { status: 500 });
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

    // Same cross-tenant gap as PUT: delete-by-id alone had no ownership
    // check, letting any session delete another hotel's reservation.
    const tableReservation = (prisma as any).tableReservation;
    const tenantWhere = getMultiTenantWhere(session, null);
    const existing = await tableReservation.findFirst({ where: { id, ...tenantWhere } });
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Reservation not found' }, { status: 404 });
    }

    await tableReservation.delete({ where: { id } });

    return NextResponse.json({ success: true, message: 'Reservation deleted successfully' });
  } catch (error) {
    console.error('Error deleting table reservation:', error);
    return NextResponse.json({ success: false, message: 'Internal server error' }, { status: 500 });
  }
}
