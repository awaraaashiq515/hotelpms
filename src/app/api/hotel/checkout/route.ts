import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { getNextInvoiceNumber } from '@/lib/hotel/invoice-sequence';
import { sendMetaWhatsAppTemplate } from '@/lib/whatsapp';
import { canAccessProperty } from '@/lib/property-access';
import { settleFolioLines } from '@/lib/hotel/folio-service';
import { buildInvoiceLines, DUE_TOLERANCE, r2 } from '@/lib/hotel/folio-ledger';
import { extractSupplierGstin } from '@/lib/hotel/gst-validation';
import { enqueueCheckoutPostings } from '@/lib/tally/queue';
import { isWhatsAppBillHidden } from '@/lib/bill-visibility';
import { lockInTx } from '@/lib/db-lock';
import { lockRoomInventory } from '@/lib/hotel/stay-service';

/**
 * Guest checkout.
 * Fixes N5/N6/N9:
 *  - everything runs in ONE database transaction: either the guest is checked out AND
 *    the folio is closed AND the GST invoice exists, or nothing changes;
 *  - GST on room rent and F&B is added automatically (folio-ledger.ts);
 *  - checkout is refused while money is due, unless a manager/owner records a reason
 *    ("bill to company", "pay later");
 *  - staff can only check out guests of their own hotel.
 */
const DUE_OVERRIDE_ROLES = ['SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'ADMIN', 'OWNER', 'HOTEL_MANAGER', 'MANAGER'];

class CheckoutError extends Error {
  constructor(message: string, public status = 400, public extra: Record<string, any> = {}) { super(message); }
}

export async function POST(request: NextRequest) {
  try {
    const session: any = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { checkInId, paymentAmount = 0, paymentMode = 'CASH', splitPayment, allowDue = false, dueReason = '', sendWhatsAppBill } = body;
    if (!checkInId) return apiError(new Error('Check-In ID is required.'), 400);

    const checkIn = await prisma.checkIn.findUnique({
      where: { id: checkInId },
      include: {
        guest: true,
        reservation: { include: { folios: { where: { status: 'OPEN', deletedAt: null }, orderBy: { id: 'asc' }, include: { transactions: { where: { sourceModule: 'ROOM_RENT' }, select: { description: true } } } } } },
        room: { include: { property: { include: { organization: { select: { gstNumber: true } } } } } },
      },
    });
    if (!checkIn) return apiError(new Error('Active check-in record not found.'), 404);

    const propertyId = checkIn.room?.propertyId || (checkIn.reservation as any)?.propertyId;
    if (!propertyId || !(await canAccessProperty(session, propertyId, prisma))) {
      return apiError(new Error('You do not have access to this hotel.'), 403);
    }
    if (checkIn.status !== 'ACTIVE') return apiError(new Error('This guest is already checked out.'), 409);

    // One bill per booking. Older bookings may still have one bill per room: use the one that names this room.
    const openFolios = checkIn.reservation?.folios || [];
    const roomNo = checkIn.room?.roomNumber || '';
    const folio = openFolios.find((f) => f.transactions.some((t) => String(t.description || '').includes(`(${roomNo})`))) || openFolios[0];
    if (!folio) return apiError(new Error('No open folio found for this check-in.'), 404);

    // Payments taken at the checkout desk
    const payments: { amount: number; label: string }[] = [];
    if (paymentMode === 'SPLIT' && splitPayment) {
      const cash = r2(Number(splitPayment.cashAmount || 0));
      const online = r2(Number(splitPayment.onlineAmount || 0));
      if (cash > 0) payments.push({ amount: cash, label: 'Cash' });
      if (online > 0) payments.push({ amount: online, label: String(splitPayment.onlineMethod || 'Online') });
    } else if (Number(paymentAmount) > 0) {
      payments.push({ amount: r2(Number(paymentAmount)), label: String(paymentMode) });
    }
    if (payments.some((p) => !Number.isFinite(p.amount) || p.amount < 0)) return apiError(new Error('Invalid payment amount.'), 400);

    const staffName = session.fullName || session.name || session.email || 'Staff';

    const result = await prisma.$transaction(async (tx: any) => {
      // Two clicks or two devices: the second waits here, then sees the guest is gone
      await lockRoomInventory(tx, propertyId);
      await lockInTx(tx, 'folio', folio.id);
      const fresh = await tx.checkIn.findUnique({ where: { id: checkInId }, select: { status: true } });
      if (fresh?.status !== 'ACTIVE') throw new CheckoutError('This guest is already checked out.', 409);
      const openFolio = await tx.folio.findFirst({ where: { id: folio.id, status: 'OPEN' }, select: { id: true } });
      if (!openFolio) throw new CheckoutError('This bill is already closed.', 409);
      const othersInHouse = await tx.checkIn.count({
        where: { reservationId: checkIn.reservationId, status: 'ACTIVE', id: { not: checkInId } },
      });
      // Other rooms of the booking are still staying on this same bill: release the room, keep the bill open
      const billStaysOpen = othersInHouse > 0 && openFolios.length === 1;

      for (const p of payments) {
        await tx.folioTransaction.create({
          data: {
            folioId: folio.id, txnType: 'CREDIT', sourceModule: 'HMS',
            description: `Checkout Settlement (${p.label}): ₹${p.amount.toLocaleString('en-IN')}`,
            debitAmount: 0, creditAmount: p.amount, netAmount: -p.amount,
          },
        });
      }

      // Post restaurant orders, add automatic GST, store totals
      const { folio: settled, ctx, summary } = await settleFolioLines(tx, folio.id);

      if (!billStaysOpen && summary.balance > DUE_TOLERANCE && !ctx.complimentary) {
        const canOverride = DUE_OVERRIDE_ROLES.includes(session.role);
        const reason = String(dueReason || '').trim();
        if (!allowDue || !canOverride || reason.length < 3) {
          throw new CheckoutError(
            `₹${summary.balance.toLocaleString('en-IN')} is still due. Collect the full amount, or a manager can check out with a reason (e.g. bill to company).`,
            400,
            {
              dueAmount: summary.balance,
              // Nothing was saved (the payment typed now is rolled back too), so this is what to enter:
              amountToCollect: r2(summary.balance + payments.reduce((t, p) => t + p.amount, 0)),
              totalAmount: r2(summary.charges - summary.discounts), requiresDueApproval: true, canApproveDue: canOverride,
            },
          );
        }
        await tx.folioTransaction.create({
          data: {
            folioId: folio.id, txnType: 'NOTE', sourceModule: 'HMS',
            description: `Checked out with ₹${summary.balance} due — approved by ${staffName}: ${reason.slice(0, 200)}`,
            debitAmount: 0, creditAmount: 0, netAmount: 0,
          },
        });
      }

      const roomLabel = `Room ${checkIn.room?.roomNumber || ''}`.trim();
      const checkOut = await tx.checkOut.create({
        data: {
          checkInId, checkedOutAt: new Date(), finalBillAmount: billStaysOpen ? 0 : r2(summary.charges - summary.discounts),
          settlementStatus: billStaysOpen ? 'ON_GROUP_BILL' : summary.balance <= DUE_TOLERANCE ? 'SETTLED' : 'DUE',
        },
      });
      await tx.checkIn.update({ where: { id: checkInId }, data: { status: 'COMPLETED' } });
      await tx.reservation.update({
        where: { id: checkIn.reservationId },
        data: othersInHouse > 0
          ? { dueAmount: summary.balance }
          : { status: 'CHECKED_OUT', dueAmount: summary.balance, wifiStatus: 'EXPIRED' },
      });
      await tx.room.update({ where: { id: checkIn.roomId }, data: { status: 'AVAILABLE', housekeepingStatus: 'DIRTY' } });
      const existingHkTask = await tx.housekeepingTask.findFirst({
        where: { roomId: checkIn.roomId, status: { in: ['PENDING', 'IN_PROGRESS'] } },
        select: { id: true },
      });
      if (!existingHkTask) {
        await tx.housekeepingTask.create({
          data: {
            propertyId,
            roomId: checkIn.roomId,
            taskType: 'CLEANING',
            priority: 'HIGH',
            status: 'PENDING',
            remarks: `Post-checkout cleaning (${roomLabel})`,
          },
        });
      }
      await tx.roomPortalSession.updateMany({
        where: { roomId: checkIn.roomId, guestId: checkIn.guestId, isActive: true },
        data: { isActive: false, logoutAt: new Date(), expiresAt: new Date() },
      });

      if (billStaysOpen) return { checkOut, invoice: null, summary, paymentStatus: 'ON_GROUP_BILL', othersInHouse };

      // GST tax invoice (always created; total = folio total)
      const inv = buildInvoiceLines(settled.transactions, ctx, roomLabel);
      const supplierGstin = extractSupplierGstin(checkIn.room?.property as any);
      if (!supplierGstin && inv.tax > 0) {
        throw new CheckoutError(
          'Hotel GSTIN is not configured. Please add a valid 15-digit GSTIN in Quick Setup Wizard → GST & Tax Details before issuing a Tax Invoice.',
          400
        );
      }
      const invoiceNo = await getNextInvoiceNumber(propertyId, tx);
      const paymentStatus = ctx.complimentary ? 'COMPLIMENTARY' : summary.balance > DUE_TOLERANCE ? 'DUE' : 'PAID';
      const invoice = await tx.invoice.create({
        data: {
          propertyId, invoiceNo, guestId: checkIn.guestId, folioId: folio.id,
          subtotal: inv.subtotal, discountAmount: summary.discounts, taxAmount: inv.tax, totalAmount: inv.total,
          paymentStatus, invoiceStatus: 'SETTLED', invoiceDate: new Date(),
          items: {
            create: inv.lines.map((l) => ({
              description: l.description, qty: l.qty, unitPrice: l.unitPrice, taxAmount: l.taxAmount,
              cgst: l.cgst, sgst: l.sgst, taxable: l.taxable, sacCode: l.sacCode, hsnCode: l.hsnCode,
              totalAmount: l.totalAmount, status: l.status,
            })),
          },
        },
      });

      await tx.folio.update({ where: { id: folio.id }, data: { status: 'CLOSED' } });
      // Restaurant bills charged to this room are paid now, together with the room bill
      if (summary.balance <= DUE_TOLERANCE) {
        const roomOrders = await tx.posOrder.findMany({ where: { folioId: folio.id }, select: { id: true } });
        await tx.invoice.updateMany({
          where: { posOrderId: { in: roomOrders.map((o: any) => o.id) }, paymentStatus: 'UNPAID', invoiceStatus: { notIn: ['REFUNDED', 'VOID', 'CANCELLED'] } },
          data: { paymentStatus: 'PAID' },
        });
      }

      const guestFullName = `${checkIn.guest?.firstName || ''} ${checkIn.guest?.lastName || ''}`.trim() || 'Guest';
      await enqueueCheckoutPostings(tx, {
        propertyId,
        propertyState: checkIn.room?.property?.state,
        invoiceId: invoice.id,
        invoiceNo: invoice.invoiceNo,
        invoiceDate: invoice.invoiceDate,
        guestName: guestFullName,
        guestGstin: (checkIn.guest as any)?.gstNumber || null,
        guestState: (checkIn.guest as any)?.state || null,
        roomLabel,
        folioNo: folio.folioNo,
        lines: inv.lines,
        subtotal: inv.subtotal,
        discountAmount: summary.discounts,
        taxAmount: inv.tax,
        totalAmount: inv.total,
        payments,
      });

      return { checkOut, invoice, summary, paymentStatus, othersInHouse };
    }, { timeout: 30_000, maxWait: 10_000 });

    const { checkOut, invoice, summary, paymentStatus } = result;
    const closingBalance = summary.balance;
    if (!invoice) {
      return apiResponse(
        { checkOut, closingBalance, groupBillOpen: true, roomsStillIn: result.othersInHouse, invoice: null, totals: summary },
        `Room released. The booking's bill stays open until the last room checks out (${result.othersInHouse} still in-house).`,
      );
    }
    const grandTotal = invoice.totalAmount;

    // Send Official WhatsApp Invoice Receipt with Download Button to Guest (respecting setup ON/OFF toggle)
    const guestMobile = checkIn.guest?.mobile || '';
    if (guestMobile && guestMobile.replace(/[^0-9]/g, '').length >= 10) {
      try {
        const guestName = `${checkIn.guest?.firstName || ''} ${checkIn.guest?.lastName || ''}`.trim() || 'Guest';
        const hotelName = checkIn.room?.property?.name || 'OrderMint Hotel';
        const totalAmountFormatted = Number(grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

        const receiptToggle = await prisma.systemSetting.findUnique({
          where: { key: `WHATSAPP_ORDER_RECEIPT_${propertyId}` },
        });
        const linkedAgentBooking = checkIn.reservationId
          ? await prisma.agentBooking.findFirst({
              where: { reservationId: checkIn.reservationId },
              select: { id: true },
            })
          : null;
        const isAgentBooking = Boolean(linkedAgentBooking);
        const billsHidden = await isWhatsAppBillHidden(propertyId);
        const allowByPolicy = !billsHidden && receiptToggle?.value !== 'false';
        const shouldSendReceipt =
          allowByPolicy &&
          (typeof sendWhatsAppBill === 'boolean' ? sendWhatsAppBill : !isAgentBooking);

        if (shouldSendReceipt) {
          sendMetaWhatsAppTemplate({
            mobile: guestMobile,
            templateName: 'hotel_order_receipt',
            parameters: [
              guestName,
              hotelName,
              invoice.invoiceNo,
              totalAmountFormatted,
              paymentStatus === 'DUE' ? 'Due' : 'Paid',
            ],
            buttonUrlParameter: invoice.id, // unguessable id, not the running number
            propertyId,
          }).catch((err) => console.error('[Checkout WhatsApp Invoice BG Error]:', err));
        }

        sendMetaWhatsAppTemplate({
          mobile: guestMobile,
          templateName: 'hotel_checkout_thankyou',
          parameters: [
            guestName,
            hotelName,
          ],
          propertyId,
        }).catch((err) => console.error('[Checkout ThankYou WhatsApp BG Error]:', err));
      } catch (waErr) {
        console.error('[Checkout WhatsApp Error]:', waErr);
      }
    }

    return apiResponse(
      { checkOut, closingBalance, overpaid: summary.overpaid, invoice, totals: summary },
      summary.overpaid > 0
        ? `Guest checked out. Tax Invoice generated. Return ₹${summary.overpaid} to the guest.`
        : 'Guest checked out successfully and Tax Invoice generated',
    );
  } catch (error: any) {
    if (error instanceof CheckoutError) {
      return Response.json({ success: false, message: error.message, error: error.message, ...error.extra }, { status: error.status });
    }
    console.error('Checkout error:', error);
    return apiError(error);
  }
}
