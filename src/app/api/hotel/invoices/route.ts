import { parseBusinessDate } from '@/lib/time';
import { NextRequest } from 'next/server';
import { splitAdvanceByMode, isCashCredit } from '@/lib/hotel/advance-mode';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, getMultiTenantWhere } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { previewFolio } from '@/lib/hotel/folio-service';
import { resolveOrderSource } from '@/lib/order-source';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const propertyIdParam = searchParams.get('propertyId');
    const type = searchParams.get('type'); // 'ALL' | 'B2B' | 'B2C'
    const sourceFilter = searchParams.get('source'); // 'ALL' | 'HOTEL' | 'RESTAURANT'
    const statusParam = searchParams.get('status'); // 'ALL' | 'PAID' | 'PARTIAL' | 'DUE' | 'COMPLIMENTARY' | 'PROFORMA'
    const search = searchParams.get('search')?.trim().toLowerCase();
    const startDateParam = searchParams.get('startDate');
    const endDateParam = searchParams.get('endDate');

    const startBound = startDateParam ? parseBusinessDate(startDateParam) : null;
    const endBound = endDateParam ? new Date(parseBusinessDate(endDateParam).getTime() + 86_400_000 - 1) : null;
    const isWithinDateRange = (dateInput: string | Date | null | undefined) => {
      if (!startBound && !endBound) return true;
      if (!dateInput) return false;
      const d = new Date(dateInput);
      if (isNaN(d.getTime())) return false;
      if (startBound && d < startBound) return false;
      if (endBound && d > endBound) return false;
      return true;
    };

    const propertyWhere = getMultiTenantWhere(session, propertyIdParam);

    // 1. Fetch Official Settled Invoices from DB & Room Service Orders in parallel
    const [dbInvoices, rawRoomOrders] = await Promise.all([
      prisma.invoice.findMany({
        where: {
          ...propertyWhere,
          deletedAt: null,
        },
        include: {
          property: true,
          guest: true,
          folio: {
            include: {
              guest: true,
              reservation: {
                include: {
                  property: true,
                  roomType: true,
                  rooms: { include: { room: true } },
                  checkIns: { include: { room: true } },
                }
              },
              transactions: true,
            }
          },
          items: {
            include: {
              product: { select: { name: true } },
            },
          },
        },
        orderBy: { invoiceDate: 'desc' }
      }),
      prisma.posOrder.findMany({
        where: {
          ...propertyWhere,
          deletedAt: null,
          OR: [
            { orderType: 'ROOM_SERVICE' },
            { tableNo: { contains: 'Room' } },
          ],
        },
        include: {
          items: {
            include: { product: { select: { name: true } } },
          },
          guest: { select: { id: true, firstName: true, lastName: true, mobile: true } },
          property: { select: { id: true, name: true } },
          folio: {
            select: {
              id: true,
              folioNo: true,
              status: true,
              reservation: {
                select: {
                  bookingNo: true,
                  rooms: { include: { room: { select: { roomNumber: true } } } },
                },
              },
              invoices: {
                where: { deletedAt: null },
                select: { invoiceNo: true },
                take: 1,
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    // Fetch settlements, payment modes & POS order metadata for Restaurant / non-folio invoices
    const restInvoices = dbInvoices.filter((inv) => !inv.folioId);
    const restInvoiceIds = restInvoices.map((inv) => inv.id);
    const restPosOrderIds = restInvoices.map((inv) => inv.posOrderId).filter(Boolean) as string[];

    const [restSettlements, restPosOrders] = await Promise.all([
      restInvoiceIds.length > 0 || restPosOrderIds.length > 0
        ? prisma.settlement.findMany({
            where: {
              OR: [
                ...(restInvoiceIds.length > 0 ? [{ sourceId: { in: restInvoiceIds } }] : []),
                ...(restPosOrderIds.length > 0 ? [{ orderId: { in: restPosOrderIds } }] : []),
              ],
            },
          })
        : Promise.resolve([]),
      restPosOrderIds.length > 0
        ? prisma.posOrder.findMany({
            where: { id: { in: restPosOrderIds } },
            select: {
              id: true,
              orderNo: true,
              orderType: true,
              tableNo: true,
              roomId: true,
              deliveryCustomerName: true,
              deliveryPhone: true,
            },
          })
        : Promise.resolve([]),
    ]);

    const paymentModeIds = Array.from(
      new Set(restSettlements.map((s) => s.paymentModeId).filter(Boolean) as string[])
    );
    const paymentModes =
      paymentModeIds.length > 0
        ? await prisma.paymentMode.findMany({
            where: { id: { in: paymentModeIds } },
            select: { id: true, name: true, type: true },
          })
        : [];
    const paymentModeMap = new Map(paymentModes.map((pm) => [pm.id, pm]));
    const posOrderMap = new Map(restPosOrders.map((o) => [o.id, o]));

    // 2. Fetch Active Open Folios (In-house guests who have NOT checked out yet)
    // These are labeled strictly as PROFORMA / ESTIMATES (H7)
    const openFolios = await prisma.folio.findMany({
      where: {
        deletedAt: null,
        status: 'OPEN',
        reservation: propertyWhere,
      },
      include: {
        guest: true,
        reservation: {
          include: {
            property: true,
            roomType: true,
            rooms: { include: { room: true } },
            checkIns: { include: { room: true } },
          }
        },
        transactions: true,
      },
      orderBy: { folioNo: 'desc' }
    });

    // Format DB Invoices
    const formattedSettledInvoices = dbInvoices.map((inv) => {
      const reservation = inv.folio?.reservation;
      const guest = inv.guest || inv.folio?.guest;
      const items = inv.items || [];
      const isRestaurant = !inv.folioId;
      const posOrder = inv.posOrderId ? posOrderMap.get(inv.posOrderId) : null;

      const gstNumber = (reservation?.gstNumber || guest?.gstNumber || '').trim().toUpperCase();
      const companyName = (reservation?.companyName || guest?.companyName || '').trim();
      const isB2B = Boolean(gstNumber || companyName);

      const isComplimentary = inv.paymentStatus === 'COMPLIMENTARY' || Boolean(reservation?.waiveBill || reservation?.isOwnerGuest);

      const totalTax = isComplimentary ? 0 : (inv.taxAmount || items.reduce((s, it) => s + (it.taxAmount || 0), 0));
      const cgst = Math.round((totalTax / 2) * 100) / 100;
      const sgst = Math.round((totalTax / 2) * 100) / 100;

      const taxableAmount = isComplimentary ? 0 : (inv.subtotal || Math.max(0, inv.totalAmount - totalTax));
      const totalAmount = isComplimentary ? 0 : inv.totalAmount;

      let cashPaid = 0;
      let onlinePaid = 0;

      if (isRestaurant) {
        const invSettlements = restSettlements.filter(
          (s) => s.sourceId === inv.id || (inv.posOrderId && s.orderId === inv.posOrderId)
        );
        invSettlements.forEach((s) => {
          const pm = s.paymentModeId ? paymentModeMap.get(s.paymentModeId) : null;
          const modeStr = `${pm?.type || ''} ${pm?.name || ''}`.toUpperCase();
          const amt = Number(s.paidAmount || 0);
          if (modeStr.includes('CASH')) cashPaid += amt;
          else if (amt > 0) onlinePaid += amt;
        });
        if (cashPaid === 0 && onlinePaid === 0 && inv.paymentStatus === 'PAID' && totalAmount > 0) {
          onlinePaid = totalAmount;
        }
      } else {
        const creditTransactions = inv.folio?.transactions.filter((t) => t.txnType === 'CREDIT' || t.creditAmount > 0) || [];
        creditTransactions.forEach((t) => {
          // Older advance lines carry no mode; read it from the booking note (E2E-17)
          if (/^Advance Deposit Payment$/i.test((t.description || '').trim())) {
            splitAdvanceByMode(t.creditAmount, (reservation as any)?.addOnNotes).forEach((p) => {
              if (p.mode === 'CASH') cashPaid += p.amount;
              else onlinePaid += p.amount;
            });
            return;
          }
          if (isCashCredit(t.description)) cashPaid += t.creditAmount;
          else onlinePaid += t.creditAmount;
        });
      }

      const totalPaid = isComplimentary ? 0 : (cashPaid + onlinePaid);
      const dueBalance = isComplimentary ? 0 : Math.max(0, totalAmount - totalPaid);
      const normalizedStatus = isComplimentary
        ? 'COMPLIMENTARY'
        : isRestaurant
        ? (dueBalance <= 0.5 && inv.paymentStatus === 'PAID' ? 'PAID' : totalPaid > 0 && dueBalance > 0.5 ? 'PARTIAL' : 'DUE')
        : inv.paymentStatus;

      const room = reservation?.rooms?.[0]?.room;
      const folioRoomServiceTxns = (inv.folio?.transactions || []).filter(
        (t) => t.txnType === 'DEBIT' && (t.sourceModule === 'ROOM_SERVICE' || (t.description || '').toLowerCase().includes('room service'))
      );
      const roomOrdersCount = folioRoomServiceTxns.length;
      const roomOrdersTotal = folioRoomServiceTxns.reduce((s, t) => s + Number(t.debitAmount || t.netAmount || 0), 0);
      const restSourceInfo = isRestaurant
        ? resolveOrderSource({
            orderType: inv.orderType || posOrder?.orderType,
            tableNo: inv.tableNo || posOrder?.tableNo,
            roomId: posOrder?.roomId,
            deliveryCustomerName: posOrder?.deliveryCustomerName,
          })
        : null;

      return {
        id: inv.id,
        folioId: inv.folioId || null,
        posOrderId: inv.posOrderId || null,
        sourceType: (isRestaurant ? 'RESTAURANT' : 'HOTEL') as 'HOTEL' | 'RESTAURANT',
        sourceLabel: isRestaurant ? restSourceInfo!.label : `Room ${room?.roomNumber || '—'}`,
        orderType: inv.orderType || posOrder?.orderType || null,
        tableNo: inv.tableNo || posOrder?.tableNo || null,
        invoiceNo: inv.invoiceNo,
        folioNo: isRestaurant ? (posOrder?.orderNo || 'POS-ORDER') : (inv.folio?.folioNo || 'FOLIO-SETTLED'),
        bookingNo: isRestaurant ? (posOrder?.orderNo || '—') : (reservation?.bookingNo || '—'),
        invoiceDate: inv.invoiceDate.toISOString(),
        guestId: guest?.id,
        guestName:
          `${guest?.firstName || ''} ${guest?.lastName || ''}`.trim() ||
          posOrder?.deliveryCustomerName ||
          (isRestaurant ? 'Walk-in Guest' : 'Guest Customer'),
        guestMobile: guest?.mobile || posOrder?.deliveryPhone || '—',
        guestEmail: guest?.email || '—',
        roomNumber: room?.roomNumber || '—',
        roomTypeName: isRestaurant ? (restSourceInfo?.shortType || 'Restaurant') : (reservation?.roomType?.name || 'Standard'),
        arrivalDate: reservation?.arrivalDate || inv.invoiceDate,
        departureDate: reservation?.departureDate || inv.invoiceDate,
        propertyName: inv.property?.name || null,
        propertyTaxDetails: inv.property?.taxDetails || null,
        isB2B,
        companyName: companyName || null,
        gstNumber: gstNumber || null,
        billingAddress: reservation?.billingAddress || guest?.billingAddress || guest?.address || null,
        taxableAmount,
        cgst,
        sgst,
        totalTax,
        subtotal: taxableAmount,
        totalAmount,
        totalPaid,
        dueBalance,
        paymentStatus: normalizedStatus,
        paymentMode: cashPaid > 0 && onlinePaid > 0 ? 'SPLIT' : cashPaid > 0 ? 'CASH' : onlinePaid > 0 ? 'ONLINE' : 'UNPAID',
        cashPaid: isComplimentary ? 0 : cashPaid,
        onlinePaid: isComplimentary ? 0 : onlinePaid,
        invoiceCategory: isB2B ? 'B2B_GST_SETTLED' : 'B2C_RETAIL_SETTLED',
        folioStatus: 'CLOSED',
        isProforma: false,
        isComplimentary,
        roomOrdersCount,
        roomOrdersTotal,
        items: items.map((it: any) => ({
          id: it.id,
          name: it.product?.name || it.description || 'Item',
          qty: it.qty,
          unitPrice: it.unitPrice,
          taxAmount: it.taxAmount,
          totalAmount: it.totalAmount,
        })),
        rawFolio: inv.folio ? {
          ...inv.folio,
          guest: inv.folio.guest || guest,
          reservation: inv.folio.reservation ? {
            ...inv.folio.reservation,
            property: inv.folio.reservation.property || inv.property,
          } : null,
        } : null,
      };
    });

    // Format Open Folios as PROFORMA / INTERIM BILLS (H7)
    // Totals come from previewFolio — the same GST-aware ledger calculation the Folio
    // screen, Night Audit and Checkout use (see folio-service.ts "N6": one due, everywhere).
    // Summing only the folio's already-posted DEBIT/CREDIT transactions, as this used to do,
    // misses the auto-GST that refreshStoredTotals has already folded into the stay's stored
    // total at check-in — so this screen showed a lower "due" than Night Audit / the Folio
    // screen for the same in-house guest.
    const openFolioPreviews = await Promise.all(openFolios.map((folio) => previewFolio(prisma, folio)));
    const formattedOpenFolios = openFolios.map((folio, idx) => {
      const reservation = folio.reservation;
      const guest = folio.guest;
      const { ctx, summary } = openFolioPreviews[idx];
      const isComplimentary = ctx.complimentary;

      const gstNumber = (reservation?.gstNumber || guest?.gstNumber || '').trim().toUpperCase();
      const companyName = (reservation?.companyName || guest?.companyName || '').trim();
      const isB2B = Boolean(gstNumber || companyName);

      const totalCharges = summary.charges;
      const totalPaid = summary.payments;
      const dueBalance = summary.balance;

      const totalTax = summary.tax;
      const cgst = Math.round((totalTax / 2) * 100) / 100;
      const sgst = Math.round((totalTax / 2) * 100) / 100;
      const taxableAmount = summary.taxable;

      const room = reservation?.rooms?.[0]?.room;
      const folioRoomServiceTxns = (folio.transactions || []).filter(
        (t) => t.txnType === 'DEBIT' && (t.sourceModule === 'ROOM_SERVICE' || (t.description || '').toLowerCase().includes('room service'))
      );
      const roomOrdersCount = folioRoomServiceTxns.length;
      const roomOrdersTotal = folioRoomServiceTxns.reduce((s, t) => s + Number(t.debitAmount || t.netAmount || 0), 0);

      return {
        id: folio.id,
        folioId: folio.id,
        posOrderId: null,
        sourceType: 'HOTEL' as const,
        sourceLabel: `Room ${room?.roomNumber || '—'}`,
        orderType: null,
        tableNo: null,
        invoiceNo: `PROFORMA-${folio.folioNo}`,
        folioNo: folio.folioNo,
        bookingNo: reservation?.bookingNo || '—',
        invoiceDate: reservation?.arrivalDate || new Date().toISOString(),
        guestId: guest?.id,
        guestName: `${guest?.firstName || ''} ${guest?.lastName || ''}`.trim() || 'In-House Guest',
        guestMobile: guest?.mobile || '—',
        guestEmail: guest?.email || '—',
        roomNumber: room?.roomNumber || '—',
        roomTypeName: reservation?.roomType?.name || 'Standard',
        arrivalDate: reservation?.arrivalDate,
        departureDate: reservation?.departureDate,
        isB2B,
        companyName: companyName || null,
        gstNumber: gstNumber || null,
        billingAddress: reservation?.billingAddress || guest?.billingAddress || guest?.address || null,
        taxableAmount,
        cgst,
        sgst,
        totalTax,
        subtotal: taxableAmount,
        totalAmount: totalCharges,
        totalPaid,
        dueBalance,
        paymentStatus: isComplimentary ? 'COMPLIMENTARY' : 'PROFORMA',
        paymentMode: totalPaid > 0 ? 'PARTIAL' : 'UNPAID',
        ...(() => {
          // Split the in-house guest's payments by mode instead of calling them all online (E2E-17)
          let cash = 0;
          for (const t of folio.transactions || []) {
            if (!(t.creditAmount > 0)) continue;
            if (/^Advance Deposit Payment$/i.test((t.description || '').trim())) {
              cash += splitAdvanceByMode(t.creditAmount, (reservation as any)?.addOnNotes)
                .filter((p) => p.mode === 'CASH')
                .reduce((a, p) => a + p.amount, 0);
            } else if (isCashCredit(t.description)) {
              cash += t.creditAmount;
            }
          }
          cash = Math.min(cash, totalPaid);
          return { cashPaid: cash, onlinePaid: Math.max(0, totalPaid - cash) };
        })(),
        invoiceCategory: 'PROFORMA_INTERIM_BILL',
        folioStatus: 'OPEN',
        isProforma: true,
        isComplimentary,
        roomOrdersCount,
        roomOrdersTotal,
        rawFolio: folio,
      };
    });

    const dateFilteredSettled = formattedSettledInvoices.filter((i) => isWithinDateRange(i.invoiceDate));
    const dateFilteredOpen = formattedOpenFolios.filter((i) => isWithinDateRange(i.invoiceDate));

    const allInvoices = [...dateFilteredSettled, ...dateFilteredOpen];

    // Filter by type & source
    let filtered = allInvoices;
    if (sourceFilter === 'HOTEL') filtered = filtered.filter((i) => i.sourceType === 'HOTEL');
    if (sourceFilter === 'RESTAURANT') filtered = filtered.filter((i) => i.sourceType === 'RESTAURANT');
    if (type === 'B2B') filtered = filtered.filter((i) => i.isB2B);
    if (type === 'B2C') filtered = filtered.filter((i) => !i.isB2B);

    if (statusParam && statusParam !== 'ALL') {
      filtered = filtered.filter((i) => i.paymentStatus === statusParam);
    }

    if (search) {
      filtered = filtered.filter(
        (i) =>
          i.guestName.toLowerCase().includes(search) ||
          i.invoiceNo.toLowerCase().includes(search) ||
          i.folioNo.toLowerCase().includes(search) ||
          i.bookingNo.toLowerCase().includes(search) ||
          (i.sourceLabel || '').toLowerCase().includes(search)
      );
    }

    // Revenue KPIs strictly exclude complimentary / waived stays! (C5)
    const paidSettledInvoices = dateFilteredSettled.filter((i) => !i.isComplimentary);
    const totalInvoiced = paidSettledInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0);
    const totalTaxCollected = paidSettledInvoices.reduce((sum, inv) => sum + inv.totalTax, 0);
    const totalCgstCollected = paidSettledInvoices.reduce((sum, inv) => sum + inv.cgst, 0);
    const totalSgstCollected = paidSettledInvoices.reduce((sum, inv) => sum + inv.sgst, 0);

    const b2bInvoices = paidSettledInvoices.filter((inv) => inv.isB2B);
    const b2cInvoices = paidSettledInvoices.filter((inv) => !inv.isB2B);

    const summary = {
      totalInvoiced,
      totalInvoicesCount: paidSettledInvoices.length,
      totalTaxCollected,
      totalCgstCollected,
      totalSgstCollected,
      complimentaryStaysCount: allInvoices.filter((i) => i.isComplimentary).length,
      proformaCount: dateFilteredOpen.length,
      b2b: {
        count: b2bInvoices.length,
        totalAmount: b2bInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0),
        cashPaid: b2bInvoices.reduce((sum, inv) => sum + inv.cashPaid, 0),
        onlinePaid: b2bInvoices.reduce((sum, inv) => sum + inv.onlinePaid, 0),
      },
      b2c: {
        count: b2cInvoices.length,
        totalAmount: b2cInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0),
        cashPaid: b2cInvoices.reduce((sum, inv) => sum + inv.cashPaid, 0),
        onlinePaid: b2cInvoices.reduce((sum, inv) => sum + inv.onlinePaid, 0),
      },
      cash: {
        total: paidSettledInvoices.reduce((sum, inv) => sum + inv.cashPaid, 0),
        onGstInvoices: b2bInvoices.reduce((sum, inv) => sum + inv.cashPaid, 0),
        onSimpleInvoices: b2cInvoices.reduce((sum, inv) => sum + inv.cashPaid, 0),
      },
      online: {
        total: paidSettledInvoices.reduce((sum, inv) => sum + inv.onlinePaid, 0),
        onGstInvoices: b2bInvoices.reduce((sum, inv) => sum + inv.onlinePaid, 0),
        onSimpleInvoices: b2cInvoices.reduce((sum, inv) => sum + inv.onlinePaid, 0),
      },
      due: {
        totalDueBalance: allInvoices.reduce((sum, inv) => sum + inv.dueBalance, 0),
      },
      dueBalance: allInvoices.reduce((sum, inv) => sum + inv.dueBalance, 0),
    };

    // Format Room Orders separately (so they can be viewed in their own tab without double-counting folio totals)
    const formattedRoomOrders = rawRoomOrders
      .filter((o) => isWithinDateRange(o.createdAt))
      .map((o) => {
        const roomFromFolio = o.folio?.reservation?.rooms?.[0]?.room?.roomNumber;
        const roomFromTable = o.tableNo ? o.tableNo.replace(/^Room\s+/i, '').trim() : null;
        const roomNumber = roomFromTable || roomFromFolio || '—';
        const guestName = o.guest
          ? `${o.guest.firstName || ''} ${o.guest.lastName || ''}`.trim()
          : o.deliveryCustomerName || 'In-House Guest';
        return {
          id: o.id,
          orderNo: o.orderNo || o.id.slice(-6).toUpperCase(),
          createdAt: o.createdAt.toISOString(),
          roomNumber,
          guestName: guestName || 'In-House Guest',
          guestMobile: o.guest?.mobile || o.deliveryPhone || '—',
          status: o.status,
          subtotal: Number(o.subtotal || 0),
          taxAmount: Number(o.taxAmount || 0),
          totalAmount: Number(o.grandTotal || 0),
          folioId: o.folioId || null,
          folioNo: o.folio?.folioNo || null,
          folioStatus: o.folio?.status || null,
          invoiceNo: o.folio?.invoices?.[0]?.invoiceNo || null,
          bookingNo: o.folio?.reservation?.bookingNo || null,
          propertyName: o.property?.name || null,
          items: (o.items || []).map((it: any) => ({
            id: it.id,
            name: it.product?.name || 'Item',
            qty: Number(it.quantity || 1),
            unitPrice: Number(it.unitPrice || 0),
            totalAmount: Number(it.totalAmount || 0),
          })),
        };
      });

    const filteredRoomOrders = search
      ? formattedRoomOrders.filter(
          (o) =>
            o.orderNo.toLowerCase().includes(search) ||
            o.roomNumber.toLowerCase().includes(search) ||
            o.guestName.toLowerCase().includes(search) ||
            (o.invoiceNo || '').toLowerCase().includes(search) ||
            (o.folioNo || '').toLowerCase().includes(search) ||
            o.items.some((it) => it.name.toLowerCase().includes(search))
        )
      : formattedRoomOrders;

    return apiResponse({
      invoices: filtered,
      roomOrders: filteredRoomOrders,
      summary,
    });
  } catch (error) {
    console.error('Invoices API error:', error);
    return apiError(error);
  }
}
