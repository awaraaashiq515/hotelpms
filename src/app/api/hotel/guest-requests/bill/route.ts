import { NextRequest } from 'next/server';
import { assertOwnsRecord } from '@/lib/record-access';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { refreshStoredTotals } from '@/lib/hotel/folio-service';

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { taskId, roomId, amount, description } = body;

    const val = Number(amount);
    if (!taskId || !roomId || !Number.isFinite(val) || val <= 0) {
      return apiError(new Error('taskId, roomId, and a positive amount are required'), 400);
    }

    await assertOwnsRecord(session, 'room', roomId, 'Room not found');
    const activeCheckIn = await prisma.checkIn.findFirst({
      where: { roomId, status: 'ACTIVE' },
      include: {
        reservation: {
          include: {
            folios: {
              where: { deletedAt: null, status: 'OPEN' },
              orderBy: { id: 'desc' },
            },
          },
        },
        room: { select: { roomNumber: true } },
      },
      orderBy: { checkedInAt: 'desc' },
    });

    const openFolio = activeCheckIn?.reservation?.folios?.[0];
    if (!activeCheckIn || !openFolio) {
      return apiError(new Error('No active check-in / open folio found for this room'), 404);
    }

    const cleanDesc =
      String(description || '').trim() ||
      `Guest Request Charge (Room ${activeCheckIn.room?.roomNumber || ''})`;

    const txn = await prisma.folioTransaction.create({
      data: {
        folioId: openFolio.id,
        txnType: 'DEBIT',
        sourceModule: 'HOUSEKEEPING',
        sourceRefId: taskId,
        description: cleanDesc,
        debitAmount: val,
        creditAmount: 0,
        taxAmount: 0,
        netAmount: val,
      },
    });

    await prisma.folio.update({
      where: { id: openFolio.id },
      data: {
        totalCharges: { increment: val },
        closingBalance: { increment: val },
      },
    });

    await refreshStoredTotals(prisma, openFolio.id).catch(() => null);

    return apiResponse(
      {
        transaction: txn,
        folioId: openFolio.id,
        checkInId: activeCheckIn.id,
      },
      'Charge added to guest folio'
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const transactionId = searchParams.get('transactionId');
    const taskId = searchParams.get('taskId');

    if (!transactionId && !taskId) {
      return apiError(new Error('transactionId or taskId is required'), 400);
    }

    const txns = await prisma.folioTransaction.findMany({
      where: transactionId
        ? { id: transactionId }
        : { sourceModule: 'HOUSEKEEPING', sourceRefId: taskId! },
    });

    if (txns.length === 0) {
      return apiResponse({ deleted: 0 }, 'No matching charge found');
    }

    const folioId = txns[0].folioId;
    await assertOwnsRecord(session, 'folio', folioId, 'Folio not found');
    const folio = await prisma.folio.findFirst({
      where: { id: folioId, deletedAt: null },
      select: { id: true, status: true, totalCharges: true, totalPayments: true },
    });

    if (!folio) return apiError(new Error('Folio not found'), 404);
    if (folio.status !== 'OPEN') {
      return apiError(new Error('Folio is closed; charges cannot be deleted'), 400);
    }

    const removedTotal = txns.reduce((s, t) => s + Number(t.debitAmount || 0), 0);

    await prisma.folioTransaction.deleteMany({
      where: { id: { in: txns.map((t) => t.id) } },
    });

    const nextCharges = Math.max(0, folio.totalCharges - removedTotal);
    await prisma.folio.update({
      where: { id: folioId },
      data: {
        totalCharges: nextCharges,
        closingBalance: nextCharges - folio.totalPayments,
      },
    });

    await refreshStoredTotals(prisma, folioId).catch(() => null);

    return apiResponse({ deleted: txns.length, folioId }, 'Charge removed from guest folio');
  } catch (error) {
    return apiError(error);
  }
}
