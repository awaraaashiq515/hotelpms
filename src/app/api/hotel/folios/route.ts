import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, getMultiTenantWhere, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { canAccessProperty } from '@/lib/property-access';
import { previewFolio, refreshStoredTotals } from '@/lib/hotel/folio-service';
import { validateGstin, extractSupplierGstin } from '@/lib/hotel/gst-validation';
import { withoutPropertySecrets } from '@/lib/property-secrets';

async function folioPropertyId(folioId: string): Promise<string | null> {
  const f = await prisma.folio.findFirst({ where: { deletedAt: null, id: folioId }, select: { reservation: { select: { propertyId: true } } } });
  return (f as any)?.reservation?.propertyId || null;
}

/** 404 instead of 403 so other hotels' folio ids cannot be probed. */
async function assertFolioAccess(session: any, folioId: string) {
  const pid = await folioPropertyId(folioId);
  if (!pid || !(await canAccessProperty(session, pid, prisma))) throw Object.assign(new Error('Folio not found'), { status: 404 });
}

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const folioId = searchParams.get('folioId');
    const roomId = searchParams.get('roomId');
    const reservationId = searchParams.get('reservationId');
    const propertyIdParam = searchParams.get('propertyId');

    if (reservationId) {
      const reservation = await prisma.reservation.findFirst({
        where: { deletedAt: null, id: reservationId },
        include: {
          guest: true,
          roomType: true,
          rooms: { include: { room: true } },
          folios: {
            include: {
              transactions: {
                orderBy: { txnDate: 'desc' }
              },
              posOrders: {
                orderBy: { createdAt: 'desc' },
                include: {
                  outlet: { select: { name: true, type: true } },
                  items: {
                    include: {
                      product: { select: { name: true, isVeg: true } }
                    }
                  }
                }
              }
            }
          }
        }
      });

      if (!reservation || !(await canAccessProperty(session, reservation.propertyId, prisma))) {
        return apiError(new Error('Reservation not found'), 404);
      }

      // Also find all POS orders related to this reservation's room or guest
      const assignedRoomId = reservation.assignedRoomId || reservation.rooms?.[0]?.roomId;
      const roomNumber = reservation.rooms?.[0]?.room?.roomNumber;
      const folioIds = reservation.folios.map(f => f.id);

      const additionalOrders = await prisma.posOrder.findMany({
        where: {
          deletedAt: null,
          OR: [
            ...(folioIds.length > 0 ? [{ folioId: { in: folioIds } }] : []),
            ...(assignedRoomId ? [{ roomId: assignedRoomId }] : []),
            ...(roomNumber ? [{ tableNo: `Room ${roomNumber}` }, { tableNo: roomNumber }] : []),
            ...(reservation.guestId ? [{ guestId: reservation.guestId, createdAt: { gte: reservation.arrivalDate } }] : [])
          ]
        },
        orderBy: { createdAt: 'desc' },
        include: {
          outlet: { select: { name: true, type: true } },
          items: {
            include: {
              product: { select: { name: true, isVeg: true } }
            }
          }
        }
      });

      // Combine orders without duplicates
      const orderMap = new Map();
      reservation.folios.forEach(f => {
        f.posOrders.forEach((o: any) => orderMap.set(o.id, o));
      });
      additionalOrders.forEach(o => orderMap.set(o.id, o));
      const allOrders = Array.from(orderMap.values());

      // Collect all transactions from all folios
      const allTransactions = reservation.folios.flatMap(f => f.transactions);

      // Total restaurant / F&B spend
      const totalRestaurantBill = allOrders.reduce((sum, o: any) => sum + (Number(o.grandTotal) || 0), 0);
      const totalRoomCharges = allTransactions
        .filter(t => t.sourceModule !== 'PAYMENT')
        .reduce((sum, t) => sum + (Number(t.debitAmount) || 0), 0);

      return apiResponse({
        reservation,
        folios: reservation.folios,
        orders: allOrders,
        transactions: allTransactions,
        summary: {
          totalRestaurantBill,
          totalRoomCharges,
          totalOrdersCount: allOrders.length,
          grandTotalWithFood: (reservation.totalAmount || 0) + totalRestaurantBill
        }
      });
    }

    if (folioId) {
      const folio = await prisma.folio.findFirst({
        where: { deletedAt: null, id: folioId },
        include: {
          guest: true,
          reservation: {
            include: {
              roomType: true,
              rooms: { include: { room: true } },
              checkIns: { include: { room: true } },
              property: true,
            },
          },
          transactions: {
            orderBy: { txnDate: 'asc' },
          },
          posOrders: {
            orderBy: { createdAt: 'desc' },
            include: {
              outlet: { select: { name: true, type: true } },
              items: {
                include: {
                  product: true,
                },
              },
            },
          },
        },
      });

      if (!folio || !(await canAccessProperty(session, (folio.reservation as any)?.propertyId, prisma))) {
        return apiError(new Error('Folio not found'), 404);
      }

      // Fetch any unlinked POS Orders for this room or guest during their stay
      const roomNumber =
        folio.reservation?.rooms?.[0]?.room?.roomNumber ||
        (folio.reservation as any)?.checkIns?.[0]?.room?.roomNumber ||
        (folio.reservation as any)?.checkIns?.[0]?.roomNumber;
      const assignedRoomId =
        folio.reservation?.rooms?.[0]?.roomId ||
        (folio.reservation as any)?.assignedRoomId ||
        (folio.reservation as any)?.checkIns?.[0]?.roomId;
      const arrival = folio.reservation?.arrivalDate ? new Date(folio.reservation.arrivalDate) : undefined;
      const propertyId = folio.reservation?.propertyId;

      const stayStart = (folio.reservation as any)?.checkIns?.[0]?.checkedInAt
        ? new Date((folio.reservation as any).checkIns[0].checkedInAt)
        : arrival;

      const existingPosIds = folio.posOrders.map((o) => o.id);
      let additionalPosOrders: any[] = [];
      if (propertyId) {
        additionalPosOrders = await prisma.posOrder.findMany({
          where: {
            propertyId,
            folioId: null,
            status: { notIn: ['CANCELLED'] },
            ...(stayStart ? { createdAt: { gte: stayStart } } : {}),
            ...(existingPosIds.length > 0 ? { NOT: { id: { in: existingPosIds } } } : {}),
            OR: [
              ...(roomNumber ? [{ tableNo: `Room ${roomNumber}` }, { tableNo: String(roomNumber) }] : []),
              ...(assignedRoomId ? [{ roomId: assignedRoomId }] : []),
              ...(folio.guestId ? [{ guestId: folio.guestId }] : []),
            ],
            deletedAt: null,
          },
          include: {
            outlet: { select: { name: true, type: true } },
            items: {
              include: {
                product: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        });
      }

      // Fetch Spa Bookings for this folio, reservation or guest
      const spaBookings = await prisma.spaBooking.findMany({
        where: {
          OR: [
            { folioId: folio.id },
            ...(folio.reservationId ? [{ reservationId: folio.reservationId }] : []),
            ...(folio.guestId ? [{ guestId: folio.guestId, ...(arrival ? { createdAt: { gte: arrival } } : {}) }] : []),
          ],
        },
        include: {
          service: true,
          spa: { select: { name: true } },
          therapist: { select: { name: true } },
        },
        orderBy: { scheduledAt: 'desc' },
      });

      // Fetch Laundry Requests for this room
      const laundryRequests = (propertyId && roomNumber) ? await prisma.laundryRequest.findMany({
        where: {
          propertyId,
          roomNumber: String(roomNumber),
          ...(arrival ? { createdAt: { gte: arrival } } : {}),
        },
        orderBy: { createdAt: 'desc' },
      }) : [];

      // Check if this reservation came from a Travel Agent / OTA booking
      const agentBooking = folio.reservationId
        ? await prisma.agentBooking.findFirst({
            where: { reservationId: folio.reservationId },
            include: { agent: { select: { id: true, name: true, companyName: true, phone: true } } },
          })
        : null;

      // One calculation for screen and checkout (src/lib/hotel/folio-ledger.ts):
      // unposted restaurant orders + automatic GST, exactly as checkout will post them.
      const preview = await previewFolio(prisma, folio);
      // Checkout refuses to issue a tax invoice without the hotel's GSTIN; tell the desk before money is taken.
      const gstProperty = propertyId
        ? await prisma.property.findUnique({
            where: { id: propertyId },
            select: { taxDetails: true, organization: { select: { gstNumber: true } } },
          }).catch(() => null)
        : null;
      const supplierGstinConfigured = Boolean(extractSupplierGstin(gstProperty as any));
      // The stored GST invoice for this folio (closed folios), so reprints show its real number
      const storedInvoice = await prisma.invoice.findFirst({
        where: { folioId: folio.id },
        orderBy: { invoiceDate: 'desc' },
        select: { invoiceNo: true },
      }).catch(() => null);
      const combinedPosOrders = [...folio.posOrders, ...additionalPosOrders];
      if (folio.status === 'OPEN') await refreshStoredTotals(prisma, folio.id).catch(() => null);

      const enrichedFolio = {
        ...folio,
        // The hotel record goes to the browser: drop Gmail/WhatsApp/Twilio keys and PINs
        reservation: folio.reservation
          ? { ...folio.reservation, property: withoutPropertySecrets((folio.reservation as any).property) }
          : folio.reservation,
        invoiceNo: storedInvoice?.invoiceNo || null,
        isAgentBooking: Boolean(agentBooking),
        agentBooking: agentBooking
          ? {
              id: agentBooking.id,
              agentName: agentBooking.agent?.companyName || agentBooking.agent?.name || 'Travel Agent',
            }
          : null,
        totalCharges: preview.summary.charges,
        totalPayments: Math.round((preview.summary.payments + preview.summary.discounts) * 100) / 100,
        closingBalance: preview.summary.balance,
        transactions: preview.transactions,
        posOrders: combinedPosOrders,
        spaBookings,
        laundryRequests,
        billing: {
          ...preview.summary,
          withoutGstLines: undefined,
          gstMode: 'AUTO',
          roomRatePerNight: preview.ctx.roomRatePerNight,
          specifiedPremises: preview.ctx.specifiedPremises,
          complimentary: preview.ctx.complimentary,
          supplierGstinConfigured,
        },
      };

      return apiResponse(enrichedFolio);
    }

    if (roomId) {
      // Find the active folio for this room
      // To find it, we lookup an active CheckIn for the room
      const activeCheckIn = await prisma.checkIn.findFirst({
        where: {
          roomId,
          status: 'ACTIVE',
        },
        include: {
          reservation: {
            include: {
              folios: {
                where: { status: 'OPEN' },
                include: {
                  guest: true,
                  transactions: {
                    orderBy: { txnDate: 'desc' }
                  }
                }
              }
            }
          }
        }
      });

      const activeFolio = activeCheckIn?.reservation?.folios?.[0] || null;
      if (activeCheckIn && !(await canAccessProperty(session, (activeCheckIn.reservation as any)?.propertyId, prisma))) {
        return apiResponse(null);
      }
      return apiResponse(activeFolio);
    }

    // Default: list all open folios for property
    const propertyWhere = getMultiTenantWhere(session, propertyIdParam);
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
            rooms: {
              include: {
                room: true,
              }
            },
            checkIns: {
              where: { status: 'ACTIVE' }
            }
          }
        }
      },
      orderBy: { folioNo: 'asc' },
    });

    return apiResponse(openFolios);
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const { folioId, txnType, description, amount, sourceModule = 'HMS', taxAmount = 0 } = body;

    if (!folioId || !txnType || !description || amount === undefined) {
      return apiError(new Error('Folio ID, Transaction Type, Description, and Amount are required.'), 400);
    }

    try { await assertFolioAccess(session, folioId); } catch (e: any) { return apiError(e, e.status || 404); }

    if (String(sourceModule).toUpperCase() === 'GST') {
      // GST is now calculated automatically from the room tariff slab and F&B rules.
      return apiError(new Error('GST is now added automatically to room rent and food bills. No need to add it by hand.'), 400);
    }

    const value = Number(amount);
    const tax = Number(taxAmount);
    if (!Number.isFinite(value) || value < 0 || !Number.isFinite(tax) || tax < 0) {
      return apiError(new Error('Amount must be zero or more.'), 400);
    }
    if (!['DEBIT', 'CREDIT'].includes(String(txnType))) {
      return apiError(new Error('txnType must be DEBIT or CREDIT.'), 400);
    }
    const debit = txnType === 'DEBIT' ? value : 0;
    const credit = txnType === 'CREDIT' ? value : 0;
    // For debits, netAmount is positive. For credits, netAmount is negative.
    const net = debit - credit;

    const folio = await prisma.folio.findFirst({
      where: { deletedAt: null, id: folioId }
    });

    if (!folio) {
      return apiError(new Error('Folio not found.'), 404);
    }

    // Create folio transaction
    const transaction = await prisma.folioTransaction.create({
      data: {
        folioId,
        txnType,
        sourceModule,
        description,
        debitAmount: debit,
        creditAmount: credit,
        taxAmount: tax,
        netAmount: net,
      }
    });

    // Update Folio balances
    const newTotalCharges = folio.totalCharges + debit;
    const newTotalPayments = folio.totalPayments + credit;
    const newClosingBalance = newTotalCharges - newTotalPayments;

    const updatedFolio = await prisma.folio.update({
      where: { id: folioId },
      data: {
        totalCharges: newTotalCharges,
        totalPayments: newTotalPayments,
        closingBalance: newClosingBalance,
      },
      include: {
        transactions: {
          orderBy: { txnDate: 'desc' }
        }
      }
    });

    await refreshStoredTotals(prisma, folioId).catch(() => null);
    return apiResponse({ transaction, folio: updatedFolio }, 'Transaction posted successfully');
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const {
      folioId,
      transactionId,
      description,
      debitAmount,
      creditAmount,
      guestId,
      reservationId,
      gstNumber,
      companyName,
      billingAddress,
    } = body;

    // ── Edit an existing FolioTransaction (description / amount) ──────────────
    if (folioId && transactionId) {
      try { await assertFolioAccess(session, folioId); } catch (e: any) { return apiError(e, e.status || 404); }

      const folio = await prisma.folio.findFirst({
        where: { deletedAt: null, id: folioId },
        include: { transactions: true },
      });
      if (!folio) return apiError(new Error('Folio not found'), 404);
      if (folio.status !== 'OPEN') {
        return apiError(new Error('This bill is closed. Entries on a closed bill cannot be edited.'), 400);
      }

      const existingTxn = folio.transactions.find((t) => t.id === transactionId);
      if (!existingTxn) return apiError(new Error('Transaction not found'), 404);

      const MANAGER_ROLES = ['SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'ADMIN', 'OWNER', 'HOTEL_MANAGER', 'MANAGER'];
      const isPayment = existingTxn.txnType === 'CREDIT' && existingTxn.sourceModule !== 'DISCOUNT';
      if (isPayment && !MANAGER_ROLES.includes((session as any).role)) {
        return apiError(new Error('Only a manager can edit a payment entry.'), 403);
      }

      const nextDebit =
        debitAmount !== undefined && debitAmount !== null
          ? Number(debitAmount)
          : existingTxn.debitAmount;
      const nextCredit =
        creditAmount !== undefined && creditAmount !== null
          ? Number(creditAmount)
          : existingTxn.creditAmount;

      if (!Number.isFinite(nextDebit) || nextDebit < 0 || !Number.isFinite(nextCredit) || nextCredit < 0) {
        return apiError(new Error('Amount must be a valid non-negative number.'), 400);
      }

      const nextDescription =
        typeof description === 'string' && description.trim()
          ? description.trim()
          : existingTxn.description;

      const updatedTxn = await prisma.folioTransaction.update({
        where: { id: transactionId },
        data: {
          description: nextDescription,
          debitAmount: nextDebit,
          creditAmount: nextCredit,
        },
      });

      const allTxns = await prisma.folioTransaction.findMany({ where: { folioId } });
      const newTotalCharges = allTxns.reduce((s, t) => s + (t.debitAmount || 0), 0);
      const newTotalPayments = allTxns.reduce((s, t) => s + (t.creditAmount || 0), 0);
      const newClosingBalance = newTotalCharges - newTotalPayments;

      const updatedFolio = await prisma.folio.update({
        where: { id: folioId },
        data: {
          totalCharges: newTotalCharges,
          totalPayments: newTotalPayments,
          closingBalance: newClosingBalance,
        },
        include: {
          transactions: { orderBy: { txnDate: 'desc' } },
        },
      });

      await refreshStoredTotals(prisma, folioId).catch(() => null);
      return apiResponse({ transaction: updatedTxn, folio: updatedFolio }, 'Invoice item updated successfully');
    }

    if (!folioId && !guestId && !reservationId) {
      return apiError(new Error('folioId or guestId or reservationId is required'), 400);
    }

    let targetGuestId = guestId;
    let targetReservationId = reservationId;

    if (reservationId) {
      const r = await prisma.reservation.findFirst({ where: { deletedAt: null, id: reservationId }, select: { propertyId: true } });
      if (!r || !(await canAccessProperty(session, r.propertyId, prisma))) return apiError(new Error('Reservation not found'), 404);
    }
    if (guestId && !folioId && !reservationId) {
      const g = await prisma.guest.findUnique({ where: { id: guestId }, select: { organizationId: true } });
      if (!g || ((session as any).role !== 'SUPER_ADMIN' && g.organizationId !== (session as any).organizationId)) {
        return apiError(new Error('Guest not found'), 404);
      }
    }

    if (folioId) {
      try { await assertFolioAccess(session, folioId); } catch (e: any) { return apiError(e, e.status || 404); }
      const folio = await prisma.folio.findFirst({ where: { deletedAt: null, id: folioId } });
      if (folio) {
        targetGuestId = targetGuestId || folio.guestId;
        targetReservationId = targetReservationId || folio.reservationId;
      }
    }

    if (gstNumber !== undefined && String(gstNumber).trim() !== '') {
      const gstCheck = validateGstin(gstNumber);
      if (!gstCheck.valid) {
        return apiError(new Error(gstCheck.error || 'Invalid Recipient GSTIN'), 400);
      }
    }

    if (targetGuestId) {
      await prisma.guest.update({
        where: { id: targetGuestId },
        data: {
          gstNumber: gstNumber ?? undefined,
          companyName: companyName ?? undefined,
          billingAddress: billingAddress ?? undefined,
        }
      });
    }

    if (targetReservationId) {
      await prisma.reservation.update({
        where: { id: targetReservationId },
        data: {
          gstNumber: gstNumber ?? undefined,
          companyName: companyName ?? undefined,
          billingAddress: billingAddress ?? undefined,
        }
      });
    }

    return apiResponse({ success: true }, 'GST details updated successfully');
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const { searchParams } = new URL(request.url);
    const folioId = searchParams.get('folioId');
    const transactionId = searchParams.get('transactionId');
    const sourceModule = searchParams.get('sourceModule');

    if (!folioId) return apiError(new Error('folioId is required'), 400);
    try { await assertFolioAccess(session, folioId); } catch (e: any) { return apiError(e, e.status || 404); }

    const folio = await prisma.folio.findFirst({
      where: { deletedAt: null, id: folioId },
      include: { transactions: true }
    });
    if (!folio) return apiError(new Error('Folio not found'), 404);

    let txnsToDelete: typeof folio.transactions = [];
    if (transactionId) {
      txnsToDelete = folio.transactions.filter(t => t.id === transactionId);
    } else if (sourceModule) {
      txnsToDelete = folio.transactions.filter(t => t.sourceModule === sourceModule);
    }

    if (txnsToDelete.length === 0) {
      return apiResponse({ deletedCount: 0, folio }, 'No matching transactions found');
    }

    if (folio.status !== 'OPEN') {
      return apiError(new Error('This bill is closed. Entries on a closed bill cannot be removed.'), 400);
    }
    const MANAGER_ROLES = ['SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'ADMIN', 'OWNER', 'HOTEL_MANAGER', 'MANAGER'];
    const removesPayment = txnsToDelete.some((t) => t.txnType === 'CREDIT' && t.sourceModule !== 'DISCOUNT');
    if (removesPayment && !MANAGER_ROLES.includes((session as any).role)) {
      return apiError(new Error('Only a manager can remove a payment entry.'), 403);
    }

    const totalDebitRemoved = txnsToDelete.reduce((s, t) => s + (t.debitAmount || 0), 0);
    const totalCreditRemoved = txnsToDelete.reduce((s, t) => s + (t.creditAmount || 0), 0);

    await prisma.folioTransaction.deleteMany({
      where: { id: { in: txnsToDelete.map(t => t.id) } }
    });

    const newTotalCharges = Math.max(0, folio.totalCharges - totalDebitRemoved);
    const newTotalPayments = Math.max(0, folio.totalPayments - totalCreditRemoved);
    const newClosingBalance = newTotalCharges - newTotalPayments;

    const updatedFolio = await prisma.folio.update({
      where: { id: folioId },
      data: {
        totalCharges: newTotalCharges,
        totalPayments: newTotalPayments,
        closingBalance: newClosingBalance,
      },
      include: {
        transactions: { orderBy: { txnDate: 'desc' } }
      }
    });

    await refreshStoredTotals(prisma, folioId).catch(() => null);
    return apiResponse({ deletedCount: txnsToDelete.length, folio: updatedFolio }, 'Transaction(s) removed successfully');
  } catch (error) {
    return apiError(error);
  }
}
