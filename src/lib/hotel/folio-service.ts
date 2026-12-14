/**
 * Database side of the folio ledger (see folio-ledger.ts for the rules).
 * The folio screen (GET /api/hotel/folios) and checkout both use these functions,
 * so the amount shown is the amount charged.
 */
import { prisma } from '@/lib/prisma';
import {
  AUTO_GST_FOOD, AUTO_GST_ROOM, LedgerContext, LedgerTxn, calendarNights, isComplimentaryStay, isDebit, lineKind, perNightRate, summarizeFolio,
} from '@/lib/hotel/folio-ledger';
import { parseSpecifiedPremises } from '@/lib/hotel/gst-validation';

type Db = typeof prisma | any;

const CLOSED_ORDER_STATUSES = ['SETTLED', 'PAID', 'CANCELLED', 'CANCELED', 'VOID', 'VOIDED', 'REFUNDED'];

export async function loadFolioForLedger(db: Db, folioId: string) {
  return db.folio.findFirst({
    where: { deletedAt: null, id: folioId },
    include: {
      transactions: { orderBy: { txnDate: 'asc' } },
      reservation: {
        include: {
          roomType: true,
          rooms: { include: { room: true } },
          checkIns: { include: { room: true }, orderBy: { checkedInAt: 'desc' } },
          folios: { where: { deletedAt: null }, select: { id: true } },
        },
      },
    },
  });
}

/** Declared "specified premises" status from Hotel Settings (decides F&B GST 18% vs 5%). */
export async function isSpecifiedPremises(db: Db, propertyId: string): Promise<boolean> {
  const property = await db.property.findFirst({
    where: { id: propertyId },
    select: { taxDetails: true },
  });
  return parseSpecifiedPremises(property?.taxDetails);
}

export async function ledgerContext(db: Db, folio: any): Promise<LedgerContext> {
  const res = folio?.reservation;
  const nights = calendarNights(res?.arrivalDate, res?.departureDate);

  // Deduplicate rooms by roomId and handle per-room folios (when a multi-room booking has >1 folio/check-in)
  const uniqueRoomIds = new Set(
    Array.isArray(res?.rooms) ? res.rooms.map((rm: any) => rm.roomId || rm.id).filter(Boolean) : []
  );
  const hasMultipleFolios = Array.isArray(res?.folios) && res.folios.length > 1;
  const isSingleCheckInFolio = Boolean(folio?.checkInId) && Array.isArray(res?.checkIns) && res.checkIns.length > 1;
  const roomCount = hasMultipleFolios || isSingleCheckInFolio ? 1 : Math.max(1, uniqueRoomIds.size || (Array.isArray(res?.rooms) ? res.rooms.length : 1));

  // Per-room booked rates for G-01. A per-room folio carries only its own room.
  const allRates: { roomId?: string; rate: number }[] = Array.isArray(res?.rooms)
    ? res.rooms.map((rm: any) => ({ roomId: rm.roomId, rate: Number(rm.ratePerNight) || 0 }))
    : [];
  const folioRoomId = folio?.checkInId && Array.isArray(res?.checkIns)
    ? res.checkIns.find((c: any) => c.id === folio.checkInId)?.roomId
    : undefined;
  let roomRates = allRates.map((r) => r.rate).filter((r) => r > 0);
  if (roomCount === 1) {
    const own = allRates.find((r) => folioRoomId && r.roomId === folioRoomId)?.rate;
    roomRates = own ? [own] : roomRates.slice(0, 1);
  }

  return {
    roomRatePerNight: perNightRate(res),
    specifiedPremises: res?.propertyId ? await isSpecifiedPremises(db, res.propertyId) : false,
    complimentary: isComplimentaryStay(res),
    nights,
    roomCount,
    roomRates,
    supplyDate: res?.arrivalDate || null,
  };
}

/** Restaurant / room-service orders of this stay that are not on the folio yet (and not paid at the outlet). */
export async function findUnpostedOrders(db: Db, folio: any) {
  const res = folio?.reservation;
  if (!res?.propertyId) return [];

  // Group bookings settle restaurant/room orders separately upfront — show them on the screen,
  // but do NOT auto-add them into the group room's Total Bill Amount.
  const isGroupBooking =
    (Array.isArray(res.rooms) && res.rooms.length > 1) ||
    (Array.isArray(res.checkIns) && res.checkIns.length > 1) ||
    (Array.isArray(res.folios) && res.folios.length > 1);
  if (isGroupBooking) return [];

  const checkIn =
    (folio?.checkInId && Array.isArray(res.checkIns)
      ? res.checkIns.find((c: any) => c.id === folio.checkInId)
      : null) || res.checkIns?.[0];
  const roomId = checkIn?.roomId || res.assignedRoomId || res.rooms?.[0]?.roomId;
  const roomNumber = checkIn?.room?.roomNumber || res.rooms?.[0]?.room?.roomNumber;
  const since = checkIn?.checkedInAt || res.arrivalDate;
  const postedRefs = new Set((folio.transactions || []).map((t: any) => t.sourceRefId).filter(Boolean));

  const orders = await db.posOrder.findMany({
    where: {
      propertyId: res.propertyId,
      grandTotal: { gt: 0 },
      OR: [
        { folioId: folio.id, status: { notIn: CLOSED_ORDER_STATUSES } },
        {
          folioId: null,
          status: { notIn: CLOSED_ORDER_STATUSES },
          ...(since ? { createdAt: { gte: new Date(since) } } : {}),
          OR: [
            ...(roomId ? [{ roomId }] : []),
            ...(roomNumber ? [{ tableNo: `Room ${roomNumber}` }, { tableNo: String(roomNumber) }] : []),
            ...(folio.guestId ? [{ guestId: folio.guestId }] : []),
          ],
        },
      ],
      deletedAt: null,
    },
    include: { outlet: { select: { name: true } } },
    orderBy: { createdAt: 'asc' },
  });
  return orders.filter((o: any) =>
    !postedRefs.has(o.id) &&
    !(folio.transactions || []).some((t: any) => isDebit(t) && o.orderNo && String(t.description || '').includes(String(o.orderNo)))
  );
}

export function orderToTxn(folioId: string, o: any): LedgerTxn & { folioId: string } {
  const isRoomService = String(o.tableNo || '').toLowerCase().includes('room');
  return {
    folioId,
    txnType: 'DEBIT',
    sourceModule: isRoomService ? 'ROOM_SERVICE' : 'POS',
    sourceRefId: o.id,
    description: `${o.outlet?.name || 'Restaurant'} – Order #${o.orderNo}`,
    debitAmount: Number(o.grandTotal) || 0,
    creditAmount: 0,
    taxAmount: Number(o.taxAmount) || 0,
    netAmount: Number(o.grandTotal) || 0,
  };
}

/** Read-only view for the folio screen: what checkout will charge, without writing anything. */
export async function previewFolio(db: Db, folio: any) {
  const ctx = await ledgerContext(db, folio);
  const unposted = await findUnpostedOrders(db, folio);
  const virtualOrders = unposted.map((o: any) => ({ ...orderToTxn(folio.id, o), id: `pos-${o.id}`, txnDate: o.createdAt }));
  const all = [...folio.transactions, ...virtualOrders];
  const summary = summarizeFolio(all, ctx);
  const virtualGst = summary.autoGst.map((g) => ({
    id: `gst-${g.sourceRefId.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${folio.id}`, folioId: folio.id, txnType: 'DEBIT', sourceModule: 'GST', sourceRefId: g.sourceRefId,
    description: g.description, debitAmount: g.tax, creditAmount: 0, taxAmount: g.tax, netAmount: g.tax, txnDate: new Date(),
  }));
  return { ctx, summary, unposted, transactions: [...summary.withoutGstLines, ...virtualGst] };
}

/**
 * Writes the preview into the folio: posts unposted orders, replaces GST lines with the
 * automatic ones, and stores the totals on the folio and reservation. Use inside a transaction.
 */
export async function settleFolioLines(tx: Db, folioId: string) {
  let folio = await loadFolioForLedger(tx, folioId);
  if (!folio) throw new Error('Folio not found');
  const ctx = await ledgerContext(tx, folio);

  const unposted = await findUnpostedOrders(tx, folio);
  for (const o of unposted) {
    if (o.folioId !== folio.id) await tx.posOrder.update({ where: { id: o.id }, data: { folioId: folio.id } });
    await tx.folioTransaction.create({ data: orderToTxn(folio.id, o) as any });
  }

  // Replace every GST line (manual or old automatic) with the correct automatic ones
  const gstIds = folio.transactions.filter((t: any) => isDebit(t) && lineKind(t) === 'GST').map((t: any) => t.id);
  if (gstIds.length) await tx.folioTransaction.deleteMany({ where: { id: { in: gstIds } } });

  folio = await loadFolioForLedger(tx, folioId);
  const summary = summarizeFolio(folio.transactions, ctx);
  for (const g of summary.autoGst) {
    const half = Math.round((g.tax / 2) * 100) / 100;
    await tx.folioTransaction.create({
      data: {
        folioId, txnType: 'DEBIT', sourceModule: 'GST', sourceRefId: g.sourceRefId, description: g.description,
        debitAmount: g.tax, creditAmount: 0, taxAmount: g.tax, cgst: half, sgst: Math.round((g.tax - half) * 100) / 100,
        taxable: g.base, sacCode: g.kind === 'FOOD' ? '996331' : '996311', netAmount: g.tax,
      },
    });
  }
  folio = await loadFolioForLedger(tx, folioId);
  const final = summarizeFolio(folio.transactions, ctx);
  await tx.folio.update({
    where: { id: folioId },
    data: { totalCharges: final.charges, totalPayments: final.payments + final.discounts, closingBalance: final.balance },
  });
  await tx.reservation.update({ where: { id: folio.reservationId }, data: { dueAmount: final.balance } }).catch(() => {});
  return { folio, ctx, summary: final };
}

export { AUTO_GST_FOOD, AUTO_GST_ROOM };

/** Keeps the stored folio / reservation totals equal to the preview, so lists show the same due. */
export async function refreshStoredTotals(db: Db, folioId: string) {
  const folio = await loadFolioForLedger(db, folioId);
  if (!folio || folio.status !== 'OPEN') return null;
  const { summary } = await previewFolio(db, folio);
  const data = { totalCharges: summary.charges, totalPayments: Math.round((summary.payments + summary.discounts) * 100) / 100, closingBalance: summary.balance };
  if (folio.totalCharges !== data.totalCharges || folio.totalPayments !== data.totalPayments || folio.closingBalance !== data.closingBalance) {
    await db.folio.update({ where: { id: folioId }, data });
    await db.reservation.update({ where: { id: folio.reservationId }, data: { dueAmount: summary.balance } }).catch(() => {});
  }
  return summary;
}
