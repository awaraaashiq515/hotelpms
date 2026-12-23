/**
 * Writing to a guest bill (folio).
 *
 * Every manual charge, payment or discount goes through postToFolio so that:
 *  - a closed bill can never be changed (its tax invoice is already issued),
 *  - two entries posted at the same moment both end up in the total.
 */
import { LOCK_TX, lockInTx } from '@/lib/db-lock';
import { prisma } from '@/lib/prisma';
import { refreshStoredTotals } from '@/lib/hotel/folio-service';

export class FolioPostError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface FolioEntry {
  txnType: 'DEBIT' | 'CREDIT';
  amount: number;
  description: string;
  sourceModule: string;
  sourceRefId?: string | null;
  taxAmount?: number;
}

export async function postToFolioTx(tx: any, folioId: string, entry: FolioEntry) {
  await lockInTx(tx, 'folio', folioId);
  const folio = await tx.folio.findFirst({ where: { deletedAt: null, id: folioId } });
  if (!folio) throw new FolioPostError('Folio not found.', 404);
  if (folio.status !== 'OPEN') {
    throw new FolioPostError('This bill is closed. New entries cannot be added to a closed bill.', 400);
  }
  const debit = entry.txnType === 'DEBIT' ? entry.amount : 0;
  const credit = entry.txnType === 'CREDIT' ? entry.amount : 0;
  const transaction = await tx.folioTransaction.create({
    data: {
      folioId,
      txnType: entry.txnType,
      sourceModule: entry.sourceModule,
      sourceRefId: entry.sourceRefId || null,
      description: entry.description,
      debitAmount: debit,
      creditAmount: credit,
      taxAmount: entry.taxAmount || 0,
      netAmount: debit - credit,
    },
  });
  const updated = await tx.folio.update({
    where: { id: folioId },
    data: {
      totalCharges: { increment: debit },
      totalPayments: { increment: credit },
      closingBalance: { increment: debit - credit },
    },
    include: { transactions: { orderBy: { txnDate: 'desc' } } },
  });
  return { transaction, folio: updated };
}

export async function postToFolio(folioId: string, entry: FolioEntry) {
  const result = await prisma.$transaction((tx) => postToFolioTx(tx, folioId, entry), LOCK_TX);
  await refreshStoredTotals(prisma, folioId).catch(() => null);
  return result;
}

/** The open bill of the guest staying in a room now, or null. In a group booking each room has its own bill. */
export async function findOpenRoomFolio(db: any, propertyId: string, room: { roomId?: string | null; roomNumber?: string | null }) {
  if (!room.roomId && !room.roomNumber) return null;
  const checkIn = await db.checkIn.findFirst({
    where: {
      status: 'ACTIVE',
      room: { propertyId, ...(room.roomId ? { id: room.roomId } : { roomNumber: String(room.roomNumber) }) },
    },
    orderBy: { checkedInAt: 'desc' },
    include: {
      room: true,
      guest: true,
      reservation: { include: { folios: { where: { status: 'OPEN', deletedAt: null }, orderBy: { id: 'asc' } } } },
    },
  });
  if (!checkIn) return null;
  const folios = checkIn.reservation?.folios || [];
  const folio = folios.find((f: any) => f.checkInId === checkIn.id) || folios.find((f: any) => !f.checkInId) || null;
  return { checkIn, folio };
}
