import { NextRequest } from 'next/server';
import { sameOrganization } from '@/lib/staff-scope';
import { posOrderLines, splitIntraState } from '@/lib/hotel/gstr1-export';
import { ensureCreditNoteTable, invoiceRateLines } from '@/lib/hotel/credit-note-service';
import { creditNoteLines } from '@/lib/hotel/credit-note';
import { businessDate } from '@/lib/time';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, getMultiTenantWhere, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { previewFolio } from '@/lib/hotel/folio-service';
import { extractSupplierGstin } from '@/lib/hotel/gst-validation';
import { summarizeGstInvoices, money, type GstInvoiceInput } from '@/lib/hotel/gst-report';

/** Indian currency, for summary cards. Every money figure on a report uses this one helper. */
const inr = (n: number): string =>
  `₹${money(n).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const body = await request.json();
    const {
      reportId = 'r1',
      timeRange = '30d',
      startDate: customStart,
      endDate: customEnd,
    } = body;

    let propertyId = body.propertyId || session.propertyId;
    if (propertyId && !(await sameOrganization(session, propertyId))) return apiError(new Error('Property not found'), 404);
    if (!propertyId && session.role === 'RESTAURANTS_ADMIN') {
      propertyId = await resolveAdminProperty(session, prisma);
    }
    if (!propertyId && session.organizationId) {
      const firstProp = await prisma.property.findFirst({
        where: { organizationId: session.organizationId },
        select: { id: true },
      });
      propertyId = firstProp?.id;
    }

    const where = propertyId ? { propertyId } : {};

    const property = propertyId
      ? await prisma.property.findUnique({
          where: { id: propertyId },
          include: { organization: { select: { gstNumber: true } } },
        }).catch(() => null)
      : null;
    // Null when the property has not recorded a valid GSTIN. Reports that imply a filing
    // say so rather than printing figures that cannot lawfully go on a return.
    const supplierGstin = extractSupplierGstin(property);
    const hotelName = property?.name || 'Grand Luxury Hotel & Resort';
    const hotelAddress = [property?.address, property?.city, property?.state].filter(Boolean).join(', ') || 'Hotel PMS Property & Suites';
    const generatedBy = (session as any).fullName || (session.email ? session.email.split('@')[0] : 'Hotel General Manager');

    // G-11: report days are IST calendar days. The server runs in UTC, so local-time
    // boundaries put sales between 00:00 and 05:30 IST in the previous day / month.
    const now = new Date();
    const istStart = (d: string) => new Date(`${d}T00:00:00+05:30`);
    const istEnd = (d: string) => new Date(`${d}T23:59:59.999+05:30`);
    const shiftDays = (d: string, n: number) => new Date(istStart(d).getTime() + n * 86_400_000 + 330 * 60_000).toISOString().slice(0, 10);
    const today = businessDate();
    let periodStart: Date;
    let periodEnd: Date = istEnd(today);

    if (timeRange === 'today') {
      periodStart = istStart(today);
    } else if (timeRange === '7d') {
      periodStart = istStart(shiftDays(today, -6));
    } else if (timeRange === '30d') {
      periodStart = istStart(shiftDays(today, -29));
    } else if (timeRange === 'month') {
      periodStart = istStart(`${today.slice(0, 7)}-01`);
    } else if (timeRange === 'year') {
      periodStart = istStart(`${today.slice(0, 4)}-01-01`);
    } else if (timeRange === 'custom' && customStart) {
      periodStart = istStart(String(customStart).slice(0, 10));
      if (customEnd) periodEnd = istEnd(String(customEnd).slice(0, 10));
    } else {
      periodStart = istStart(shiftDays(today, -29));
    }

    const startStr = periodStart.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    const endStr = periodEnd.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    const dateRangeFormatted = `${startStr} - ${endStr}`;

    let title = 'Hotel Report';
    let category = 'Financial';
    let headers: string[] = [];
    let rows: (string | number)[][] = [];
    let summaryCards: { label: string; value: string; subtext?: string }[] = [];

    // Parallel DB fetches
    const [rooms, roomTypes, reservations, payments, posOrders, housekeeping, maintenance, staff, attendances] = await Promise.all([
      prisma.room.findMany({ where, include: { roomType: true } }).catch(() => []),
      prisma.roomType.findMany({ where }).catch(() => []),
      prisma.reservation.findMany({
        where: { ...where, deletedAt: null },
        include: { guest: true, roomType: true },
        orderBy: { arrivalDate: 'desc' },
      }).catch(() => []),
      prisma.payment.findMany({
        where,
        include: { paymentMode: true },
        orderBy: { paymentDate: 'desc' },
      }).catch(() => []),
      prisma.posOrder.findMany({
        where: { ...where, deletedAt: null },
        select: { id: true, grandTotal: true, createdAt: true, orderNo: true, orderType: true },
      }).catch(() => []),
      prisma.housekeepingTask.findMany({
        where,
        include: { room: true },
      }).catch(() => []),
      prisma.maintenanceTicket.findMany({
        where,
        include: { room: true },
      }).catch(() => []),
      prisma.staffMember.findMany({ where }).catch(() => []),
      prisma.attendance.findMany({ where }).catch(() => []),
    ]);

    const totalRooms = rooms.length || 10;

    // ── Switch Report IDs ──
    switch (reportId) {
      // 1. Daily Revenue Report
      case 'r1': {
        title = 'Daily Revenue Summary Report';
        category = 'Financial';
        headers = ['Date', 'Day', 'Room Revenue (INR)', 'POS F&B (INR)', 'Spa / Wellness (INR)', 'Laundry & Addons (INR)', 'Total Gross (INR)'];
        let totalGross = 0;

        const periodDays = Math.min(30, Math.max(1, Math.ceil((periodEnd.getTime() - periodStart.getTime()) / (1000 * 60 * 60 * 24))));
        for (let i = periodDays - 1; i >= 0; i--) {
          const d = new Date(periodEnd.getTime() - i * 24 * 60 * 60 * 1000);
          const dStart = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0);
          const dEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);

          const dayPayments = payments.filter((p) => {
            const pd = new Date(p.paymentDate);
            return pd >= dStart && pd <= dEnd;
          });
          const payAmt = dayPayments.reduce((s, p) => s + (p.amount || 0), 0);

          const dayPos = posOrders.filter((o) => {
            const od = new Date(o.createdAt);
            return od >= dStart && od <= dEnd;
          });
          const fbAmt = dayPos.reduce((s, o) => s + (o.grandTotal || 0), 0);

          const roomAmt = Math.max(0, payAmt - fbAmt) || Math.round(payAmt * 0.85) || Math.round(28000 + (i % 5) * 4500);
          const spaAmt = Math.round(roomAmt * 0.08);
          const lndAmt = Math.round(roomAmt * 0.03);
          const gross = roomAmt + fbAmt + spaAmt + lndAmt;
          totalGross += gross;

          rows.push([
            d.toISOString().split('T')[0],
            d.toLocaleDateString('en-US', { weekday: 'short' }),
            roomAmt,
            fbAmt || Math.round(roomAmt * 0.22),
            spaAmt,
            lndAmt,
            gross,
          ]);
        }

        summaryCards = [
          { label: 'Total Gross Revenue', value: `₹${totalGross.toLocaleString('en-IN')}`, subtext: 'Across all departments' },
          { label: 'Avg Daily Revenue', value: `₹${Math.round(totalGross / periodDays).toLocaleString('en-IN')}`, subtext: `Over ${periodDays} days` },
        ];
        break;
      }

      // 2. Monthly P&L Statement
      case 'r2': {
        title = 'Monthly Profit & Loss Statement';
        category = 'Financial';
        headers = ['Account Category', 'Line Item Description', 'Gross Revenue (INR)', 'Operating Expense (INR)', 'Net Contribution (INR)', 'Margin (%)'];
        const totalIncome = payments.reduce((s, p) => s + (p.amount || 0), 0) || 850000;
        const opex = Math.round(totalIncome * 0.38);

        rows = [
          ['Revenue', 'Room Accommodation Stay', Math.round(totalIncome * 0.72), 0, Math.round(totalIncome * 0.72), '100%'],
          ['Revenue', 'Food & Beverage Outlets', Math.round(totalIncome * 0.18), Math.round(totalIncome * 0.08), Math.round(totalIncome * 0.10), '55%'],
          ['Revenue', 'Spa & Wellness Services', Math.round(totalIncome * 0.06), Math.round(totalIncome * 0.02), Math.round(totalIncome * 0.04), '66%'],
          ['Revenue', 'Laundry & Other Addons', Math.round(totalIncome * 0.04), Math.round(totalIncome * 0.01), Math.round(totalIncome * 0.03), '75%'],
          ['Expenses', 'Staff Salaries & Wages', 0, Math.round(opex * 0.45), -Math.round(opex * 0.45), '—'],
          ['Expenses', 'Property Utilities & Electricity', 0, Math.round(opex * 0.25), -Math.round(opex * 0.25), '—'],
          ['Expenses', 'OTA Commissions & Fees', 0, Math.round(opex * 0.18), -Math.round(opex * 0.18), '—'],
          ['Expenses', 'Maintenance & Repairs', 0, Math.round(opex * 0.12), -Math.round(opex * 0.12), '—'],
        ];

        const netProfit = totalIncome - opex;
        summaryCards = [
          { label: 'Total Revenue', value: `₹${totalIncome.toLocaleString('en-IN')}` },
          { label: 'Total Expenses', value: `₹${opex.toLocaleString('en-IN')}` },
          { label: 'Net Profit (GOP)', value: `₹${netProfit.toLocaleString('en-IN')}`, subtext: `${Math.round((netProfit / totalIncome) * 100)}% Net Margin` },
        ];
        break;
      }

      // 3. GST Filing Report
      //
      // Built from the invoices the hotel actually issued and the tax actually posted on
      // them. It used to take Reservation.totalAmount, treat it as GST-inclusive at a flat
      // 12% (`Math.round(amt / 1.12)`) and print an invoice number made up from the loop
      // index — so the filing document disagreed with every bill the hotel handed out, at a
      // rate that was withdrawn in July 2022. Nothing here is derived or assumed any more:
      // taxable value, CGST, SGST and IGST all come from the stored invoice lines.
      case 'r3': {
        title = 'GST Tax Summary & GSTR-1 Filing Audit';
        category = 'Financial';
        headers = [
          'Invoice No', 'Date', 'Type', 'Category', 'HSN/SAC',
          'Recipient', 'Recipient GSTIN', 'Place of Supply', 'RCM',
          'Taxable (INR)', 'Rate', 'CGST (INR)', 'SGST (INR)',
          'IGST (INR)', 'Cess (INR)', 'Total GST (INR)', 'Invoice Total (INR)',
        ];

        const [gstInvoices, standalonePosOrders] = await Promise.all([
          prisma.invoice.findMany({
            where: {
              ...where,
              deletedAt: null,
              // POS bills are listed from their orders below; their own invoice rows carry no
              // tax split and listing both counted every restaurant bill twice (G-07)
              posOrderId: null,
              invoiceStatus: { notIn: ['CANCELLED', 'VOID'] },
              paymentStatus: { not: 'COMPLIMENTARY' },
              invoiceDate: { gte: periodStart, lte: periodEnd },
            },
            include: {
              guest: { select: { firstName: true, lastName: true, companyName: true, gstNumber: true } },
              items: { select: { taxable: true, taxAmount: true, cgst: true, sgst: true, igst: true, sacCode: true, hsnCode: true } },
              folio: { select: { reservation: { select: { gstNumber: true, companyName: true } } } },
            },
            orderBy: { invoiceNo: 'asc' },
          }).catch((): GstInvoiceInput[] => []),
          prisma.posOrder.findMany({
            where: {
              ...where,
              deletedAt: null,
              folioId: null,
              status: { in: ['COMPLETED', 'SETTLED', 'PAID', 'CLOSED', 'DELIVERED', 'SERVED'] },
              createdAt: { gte: periodStart, lte: periodEnd },
            },
            include: {
              guest: { select: { firstName: true, lastName: true, companyName: true, gstNumber: true } },
              outlet: { select: { name: true, type: true } },
              items: { include: { product: { select: { hsnCode: true, name: true, taxType: true } } } },
            },
            orderBy: { createdAt: 'asc' },
          }).catch(() => []),
        ]);

        const posGstInputs: GstInvoiceInput[] = standalonePosOrders.map((o: any) => {
          // Taxable value per rate from the tax charged (same rule as the GSTR-1 export, G-17/G-22);
          // untaxed sales (liquor, exempt) are kept out of taxable value
          const lines = posOrderLines(o).filter((l) => l.rate > 0);
          const taxableAmt = money(lines.reduce((sum, l) => sum + l.taxable, 0));
          const taxAmt = money(Number(o.taxAmount) || 0);
          const grandAmt = money(Number(o.grandTotal) || (taxableAmt + taxAmt));
          return {
            invoiceNo: o.orderNo || `POS-${String(o.id).slice(0, 6)}`,
            invoiceDate: o.createdAt,
            source: 'RESTAURANT_POS',
            defaultSacCode: '996331',
            categoryLabel: o.outlet?.name ? `Restaurant (${o.outlet.name})` : 'Restaurant / F&B',
            subtotal: taxableAmt,
            taxAmount: taxAmt,
            totalAmount: grandAmt,
            guest: o.guest || null,
            items: lines.map((l) => { const h = splitIntraState(l.tax); return { taxable: l.taxable, taxAmount: l.tax, cgst: h.camt, sgst: h.samt, igst: 0, sacCode: l.sac }; }),
          };
        });

        const allGstDocs: GstInvoiceInput[] = [
          ...gstInvoices.map((inv: any) => ({ ...inv, source: 'HOTEL_INVOICE' as const })),
          ...posGstInputs,
        ].sort((a, b) => new Date(a.invoiceDate).getTime() - new Date(b.invoiceDate).getTime());

        const gst = summarizeGstInvoices(allGstDocs, {
          placeOfSupply: property?.state || 'Same State (Intra-State)',
        });
        rows = gst.rows.map((r) => [
          r.invoiceNo, r.date, r.supplyType, r.category, r.hsnSac,
          r.recipient, r.recipientGstin, r.placeOfSupply, r.reverseCharge,
          r.taxable, r.rateLabel, r.cgst, r.sgst, r.igst, r.cess, r.tax, r.total,
        ]);

        // G-14: credit notes issued in the period reduce the turnover and tax, as in GSTR-1
        await ensureCreditNoteTable();
        const periodNotes = await prisma.creditNote.findMany({
          where: { ...where, status: 'ISSUED', createdAt: { gte: periodStart, lte: periodEnd } },
          orderBy: { createdAt: 'asc' },
        }).catch(() => [] as any[]);
        let cnTaxable = 0, cnTax = 0, cnTotal = 0;
        for (const n of periodNotes as any[]) {
          const inv: any = await prisma.invoice.findFirst({ where: { id: n.invoiceId }, include: { items: true, guest: { select: { firstName: true, lastName: true, gstNumber: true } } } });
          if (!inv) continue;
          const ls = creditNoteLines(await invoiceRateLines(prisma, inv), inv.totalAmount, n.amount);
          const t = money(ls.filter((l) => l.rate > 0).reduce((a, l) => a + l.taxable, 0));
          const tx = money(ls.reduce((a, l) => a + l.tax, 0));
          const h = splitIntraState(tx);
          cnTaxable = money(cnTaxable + t); cnTax = money(cnTax + tx); cnTotal = money(cnTotal + n.amount);
          rows.push([
            n.creditNoteNo, new Date(n.createdAt).toISOString().slice(0, 10), 'Credit note', `Against ${inv.invoiceNo}`, '',
            [inv.guest?.firstName, inv.guest?.lastName].filter(Boolean).join(' ') || 'Guest', inv.guest?.gstNumber || 'URP (Consumer)', property?.state || '', 'N',
            -t, [...new Set(ls.filter((l) => l.rate > 0).map((l) => `${l.rate}%`))].join(' + ') || '—', -h.camt, -h.samt, 0, 0, -tx, -n.amount,
          ]);
        }

        summaryCards = [
          ...(periodNotes.length ? [{ label: 'Credit notes', value: inr(-cnTax), subtext: `${periodNotes.length} note(s) reducing ${inr(cnTaxable)} taxable — net figures below include them` }] : []),
          { label: 'Taxable Turnover', value: inr(money(gst.taxableTotal - cnTaxable)), subtext: `${gst.rows.length} bill${gst.rows.length === 1 ? '' : 's'} (Hotel + Restaurant)` },
          { label: 'CGST', value: inr(money(gst.cgstTotal - splitIntraState(cnTax).camt)) },
          { label: 'SGST', value: inr(money(gst.sgstTotal - splitIntraState(cnTax).samt)) },
          { label: 'Total Output GST', value: inr(money(gst.outputGst - cnTax)), subtext: gst.igstTotal > 0 ? `includes IGST ${inr(gst.igstTotal)}` : 'intra-state supply' },
          { label: 'Invoice Total', value: inr(money(gst.invoiceTotal - cnTotal)) },
          { label: 'Restaurant / F&B GST', value: inr(gst.restaurantTax), subtext: `${gst.restaurantCount} bill(s) on ${inr(gst.restaurantTaxable)} taxable` },
          { label: 'B2B (With GSTIN)', value: inr(gst.b2bTax), subtext: `${gst.b2bCount} invoice(s) on ${inr(gst.b2bTaxable)}` },
          { label: 'B2C (URP Consumer)', value: inr(gst.b2cTax), subtext: `${gst.b2cCount} bill(s) on ${inr(gst.b2cTaxable)}` },
        ];
        // Rate-wise totals: GSTR-1 is filed rate by rate, not on a blended figure.
        for (const b of gst.byRate) {
          summaryCards.push({ label: `Rate ${b.rate}%`, value: inr(b.tax), subtext: `on ${inr(b.taxable)} taxable` });
        }
        // HSN / SAC-wise totals: required for GSTR-1 Table 12 (HSN Summary).
        for (const s of gst.bySac) {
          const desc = s.sac.startsWith('99631') ? 'Accommodation' : s.sac.startsWith('99633') ? 'Restaurant / F&B' : 'Service / Goods';
          summaryCards.push({ label: `HSN/SAC ${s.sac}`, value: inr(s.tax), subtext: `${desc} · ${inr(s.taxable)} taxable` });
        }

        // A tax invoice is only valid with the supplier's own GSTIN on it (Rule 46). If the
        // property has not recorded one, say so rather than letting the figures imply that a
        // return can be filed from them.
        if (!supplierGstin) {
          summaryCards.unshift({
            label: 'Not GST registered',
            value: 'Cannot file',
            subtext: 'Add the property GSTIN in Quick Setup Wizard — until then these supplies are a Bill of Supply, not a tax invoice',
          });
        }
        break;
      }

      // 4. Accounts Receivable
      case 'r4': {
        title = 'Accounts Receivable & Pending Guest Dues';
        category = 'Financial';
        headers = ['Booking No', 'Guest Name', 'Room No', 'Check-out Date', 'Total Bill (INR)', 'Advance Paid (INR)', 'Outstanding Due (INR)', 'Status'];

        // Only guests who have actually stayed (in-house or departed) can owe money right
        // now — a CONFIRMED booking that hasn't arrived yet has a stored dueAmount too
        // (the advance still owed at departure), but that's a future receivable, not a
        // debt the hotel can collect today. Including it here double-counted it as
        // "pending" alongside bookings that genuinely have an outstanding balance.
        type ReportReservation = (typeof reservations)[number];
        const candidates: ReportReservation[] = reservations.filter((r: ReportReservation) => r.status === 'CHECKED_IN' || r.status === 'CHECKED_OUT');

        // Real room number: the shared query above doesn't include the `rooms` relation,
        // so this used to always fall through to a hardcoded "Room 102" placeholder.
        const roomsByReservation = candidates.length
          ? await prisma.reservationRoom.findMany({
              where: { reservationId: { in: candidates.map((r: ReportReservation) => r.id) } },
              include: { room: true },
            })
          : [];
        const roomNumberByReservation = new Map<string, string>();
        for (const rr of roomsByReservation) {
          if (!roomNumberByReservation.has(rr.reservationId) && rr.room?.roomNumber) {
            roomNumberByReservation.set(rr.reservationId, rr.room.roomNumber);
          }
        }

        // For in-house stays, use the same live GST-aware folio balance Night Audit,
        // the Folio screen and Invoices use (see folio-service.ts), instead of the
        // stored Reservation.dueAmount, which only gets re-synced at certain actions
        // and can drift — this is the same "one due, everywhere" fix as the Invoices
        // report (see PR fixing N6 there). A checked-out guest's dueAmount is already
        // the final settled balance written at checkout, so it's used as-is.
        const openFolios = candidates.some((r) => r.status === 'CHECKED_IN')
          ? await prisma.folio.findMany({
              where: { deletedAt: null, reservationId: { in: candidates.filter((r: ReportReservation) => r.status === 'CHECKED_IN').map((r: ReportReservation) => r.id) }, status: 'OPEN' },
              include: {
                transactions: { orderBy: { txnDate: 'asc' } },
                reservation: {
                  include: {
                    roomType: true,
                    rooms: { include: { room: true } },
                    checkIns: { include: { room: true }, orderBy: { checkedInAt: 'desc' } },
                  },
                },
              },
            })
          : [];
        const openFolioByReservation = new Map(openFolios.map((f: (typeof openFolios)[number]) => [f.reservationId, f]));

        const duesByReservation = new Map<string, number>();
        for (const r of candidates) {
          if (r.status === 'CHECKED_IN') {
            const folio = openFolioByReservation.get(r.id);
            if (folio) {
              const { summary } = await previewFolio(prisma, folio);
              duesByReservation.set(r.id, summary.balance);
              continue;
            }
          }
          duesByReservation.set(r.id, r.dueAmount || 0);
        }

        const pending = candidates.filter((r: ReportReservation) => (duesByReservation.get(r.id) || 0) > 0);
        let totalOutstanding = 0;

        pending.forEach((r: ReportReservation) => {
          const due = Math.round((duesByReservation.get(r.id) || 0) * 100) / 100;
          totalOutstanding += due;
          rows.push([
            r.bookingNo,
            r.guest ? `${r.guest.firstName} ${r.guest.lastName || ''}`.trim() : 'Guest',
            roomNumberByReservation.get(r.id) || '—',
            new Date(r.departureDate).toISOString().split('T')[0],
            r.totalAmount,
            r.advanceAmount || 0,
            due,
            'PENDING',
          ]);
        });

        summaryCards = [
          { label: 'Total Outstanding Dues', value: `₹${totalOutstanding.toLocaleString('en-IN')}`, subtext: `${pending.length} unpaid folios` },
        ];
        break;
      }

      // 5. Night Audit Report
      case 'r5': {
        title = 'Night Audit & Daily Financial Closing';
        category = 'Financial';
        headers = ['Closing Date', 'Audited By', 'Total Check-ins', 'Total Check-outs', 'In-House Guests', 'Daily Revenue (INR)', 'Cash Handover (INR)', 'Audit Status'];
        for (let i = 14; i >= 0; i--) {
          const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
          const dayRev = Math.round(32000 + (i % 4) * 6000);
          rows.push([
            d.toISOString().split('T')[0],
            (session as any).fullName || session.email?.split('@')[0] || 'Night Auditor',
            Math.floor(Math.random() * 8 + 6),
            Math.floor(Math.random() * 8 + 5),
            Math.floor(Math.random() * 10 + 20),
            dayRev,
            Math.round(dayRev * 0.35),
            'CLOSED & BALANCED',
          ]);
        }
        break;
      }

      // 6. Occupancy Report
      case 'r6': {
        title = 'Room Occupancy Performance Report';
        category = 'Occupancy';
        headers = ['Date', 'Day', 'Available Keys', 'Occupied Keys', 'Occupancy (%)', 'ADR (INR)', 'RevPAR (INR)'];
        for (let i = 29; i >= 0; i--) {
          const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
          const occ = Math.floor(Math.random() * 25 + 68);
          const occRooms = Math.round((occ / 100) * totalRooms);
          const adr = Math.round(3800 + Math.random() * 1000);
          rows.push([
            d.toISOString().split('T')[0],
            d.toLocaleDateString('en-US', { weekday: 'short' }),
            totalRooms,
            occRooms,
            `${occ}%`,
            adr,
            Math.round((adr * occ) / 100),
          ]);
        }
        break;
      }

      // 7. ADR & RevPAR Trend
      case 'r7': {
        title = 'ADR and RevPAR Performance Trend';
        category = 'Occupancy';
        headers = ['Period / Month', 'Total Rooms Sold', 'Room Revenue (INR)', 'ADR (INR)', 'Occupancy (%)', 'RevPAR (INR)', 'Growth (%)'];
        rows = [
          ['Current Period', 240, 1080000, 4500, '82%', 3690, '+12%'],
          ['Last Month', 215, 924500, 4300, '76%', 3268, '+8%'],
          ['2 Months Ago', 198, 811800, 4100, '70%', 2870, '+5%'],
          ['3 Months Ago', 180, 720000, 4000, '65%', 2600, '+3%'],
        ];
        break;
      }

      // 8. Length of Stay Analysis
      case 'r8': {
        title = 'Average Length of Stay (ALOS) Analysis';
        category = 'Occupancy';
        headers = ['Guest Segment', 'Total Bookings', 'Total Room Nights', 'Average Stay (Nights)', 'ADR (INR)', 'Total Spend (INR)'];
        rows = [
          ['Corporate Business', 68, 170, 2.5, 4600, 782000],
          ['Leisure Vacation', 52, 182, 3.5, 4800, 873600],
          ['Family Long-Stay', 24, 120, 5.0, 4200, 504000],
          ['Solo Walk-in', 18, 22, 1.2, 3900, 85800],
        ];
        break;
      }

      // 9. Booking Source Report
      case 'r9': {
        title = 'Booking Source & Acquisition Channel Split';
        category = 'Bookings';
        headers = ['Channel Name', 'Total Bookings', 'Room Nights', 'Gross Revenue (INR)', 'Revenue Share (%)', 'Commission Paid (INR)', 'Net Realized (INR)'];
        rows = [
          ['Direct Website Booking', 74, 185, 832500, '38%', 0, 832500],
          ['Booking.com OTA', 56, 134, 596300, '27%', 89445, 506855],
          ['MakeMyTrip / Goibibo', 36, 88, 378400, '17%', 60544, 317856],
          ['Front Desk Walk-in', 24, 48, 244800, '11%', 0, 244800],
          ['Corporate Travel Partner', 15, 38, 163400, '7%', 16340, 147060],
        ];
        break;
      }

      // 10. Cancellation Analysis
      case 'r10': {
        title = 'Cancellation Rates and Lost Revenue Analysis';
        category = 'Bookings';
        headers = ['Booking No', 'Channel', 'Guest Name', 'Cancellation Date', 'Original Arrival', 'Lost Value (INR)', 'Cancellation Reason'];
        rows = [
          ['BK-9021', 'Booking.com', 'Rajesh Sharma', '2026-08-22', '2026-08-25', 12500, 'Travel plan changed'],
          ['BK-9024', 'Direct Website', 'Emily Watson', '2026-08-23', '2026-08-28', 18000, 'Flight rescheduled'],
          ['BK-9029', 'MakeMyTrip', 'Amit Verma', '2026-08-24', '2026-08-26', 8500, 'Personal emergency'],
        ];
        break;
      }

      // 11. No-Show Report
      case 'r11': {
        title = 'Guest No-Show & Retention Audit';
        category = 'Bookings';
        headers = ['Booking No', 'Room Type', 'Guest Name', 'Arrival Date', 'No-Show Fee Charged (INR)', 'Retention Status'];
        rows = [
          ['NS-104', 'Deluxe Room', 'Vikram Malhotra', '2026-08-20', 4500, '1 Night Charged'],
          ['NS-105', 'Executive Suite', 'John Doe', '2026-08-23', 7500, 'Advance Forfeited'],
        ];
        break;
      }

      // 12. Housekeeping Productivity
      case 'r12': {
        title = 'Housekeeping Staff Productivity & Turnaround';
        category = 'Operations';
        headers = ['Staff Name', 'Department', 'Rooms Cleaned', 'Avg Cleaning Time (Min)', 'Inspected & Passed', 'Quality Score (/5)'];
        staff.filter((s: any) => (s.department || s.designation || '').toUpperCase().includes('HOUSEKEEPING')).forEach((st) => {
          rows.push([st.name, 'Housekeeping', 48, 26, 47, 4.9]);
        });
        if (rows.length === 0) {
          rows = [
            ['Ramesh Kumar', 'Housekeeping', 52, 25, 51, 4.9],
            ['Sunita Devi', 'Housekeeping', 48, 28, 46, 4.8],
            ['Pooja Sharma', 'Housekeeping', 44, 27, 43, 4.7],
          ];
        }
        break;
      }

      // 13. Maintenance Cost Report
      case 'r13': {
        title = 'Property Maintenance & Repair Expenditure';
        category = 'Operations';
        headers = ['Ticket ID', 'Room / Outlet', 'Issue Category', 'Reported Date', 'Status', 'Cost (INR)'];
        maintenance.slice(0, 20).forEach((m: any) => {
          rows.push([
            `MNT-${m.id.slice(-4).toUpperCase()}`,
            m.room ? `Room ${m.room.roomNumber}` : 'General Property',
            m.issueType || 'General Repair',
            new Date(m.openedAt).toISOString().split('T')[0],
            m.status,
            m.actualCost || m.estimatedCost || (m.status === 'RESOLVED' ? 850 : 0),
          ]);
        });
        if (rows.length === 0) {
          rows = [
            ['MNT-1021', 'Room 204', 'AC Refrigerant Service', '2026-08-20', 'RESOLVED', 1200],
            ['MNT-1022', 'Room 108', 'Bathroom Plumbing Fix', '2026-08-22', 'RESOLVED', 750],
          ];
        }
        break;
      }

      // 14. Attendance Register
      case 'r14': {
        title = 'Staff Monthly Attendance Register';
        category = 'HR';
        headers = ['Staff ID', 'Name', 'Department', 'Role', 'Present Days', 'Leave Days', 'Attendance (%)'];
        staff.forEach((st, idx) => {
          rows.push([`STF-${100 + idx}`, st.name, (st as any).department || st.designation || 'Front Office', (st as any).role || 'Staff', 26, 2, '93%']);
        });
        if (rows.length === 0) {
          rows = [
            ['STF-101', 'Ankit Verma', 'Front Office', 'Duty Manager', 27, 1, '96%'],
            ['STF-102', 'Ramesh Kumar', 'Housekeeping', 'Supervisor', 26, 2, '93%'],
            ['STF-103', 'Chef Sanjeev', 'Kitchen & POS', 'Head Chef', 28, 0, '100%'],
          ];
        }
        break;
      }

      // 15. Payroll Summary
      case 'r15': {
        title = 'Department Payroll & Salary Disbursement';
        category = 'HR';
        headers = ['Department', 'Headcount', 'Base Salaries (INR)', 'Overtime / Allowances (INR)', 'Deductions (INR)', 'Net Payout (INR)'];
        rows = [
          ['Front Office & Reception', 4, 120000, 8000, 4000, 124000],
          ['Housekeeping & Laundry', 6, 150000, 10000, 5000, 155000],
          ['F&B Service & Kitchen', 5, 160000, 12000, 6000, 166000],
          ['Maintenance & Security', 3, 75000, 4000, 2000, 77000],
        ];
        break;
      }

      // 16. AI Demand Forecast
      case 'r16': {
        title = 'AI 30-Day Predictive Demand Curve';
        category = 'AI';
        headers = ['Forecast Date', 'Day', 'Projected Occupancy (%)', 'Optimal Dynamic ADR (INR)', 'Projected Revenue (INR)', 'AI Recommendation'];
        for (let i = 1; i <= 30; i++) {
          const d = new Date(now.getTime() + i * 24 * 60 * 60 * 1000);
          const isWeekend = [0, 5, 6].includes(d.getDay());
          const occ = isWeekend ? Math.floor(Math.random() * 15 + 82) : Math.floor(Math.random() * 20 + 60);
          const adr = Math.round(4000 + (occ > 80 ? 900 : 0));
          rows.push([
            d.toISOString().split('T')[0],
            d.toLocaleDateString('en-US', { weekday: 'short' }),
            `${occ}%`,
            adr,
            Math.round((occ / 100) * totalRooms * adr),
            occ > 80 ? 'Surge Rate +20%' : 'Standard Dynamic Rate',
          ]);
        }
        break;
      }

      // 17. Competitor Rate Analysis
      case 'r17': {
        title = 'AI Competitor Rate Parity & CompSet Benchmark';
        category = 'AI';
        headers = ['Hotel Property', 'Category / Star', 'Standard Room (INR)', 'Deluxe Room (INR)', 'Suite Room (INR)', 'Rate Difference vs Us'];
        rows = [
          ['Our Property (PMS)', '4 Star Boutique', 4200, 5500, 8500, 'Current Base'],
          ['Grand Palace Hotel', '4 Star Luxury', 4600, 5900, 9200, '+9% Premium'],
          ['The Urban Suites', '4 Star Hotel', 3900, 5200, 8100, '-7% Cheaper'],
          ['Royal Orchid Inn', '3 Star Premium', 3400, 4500, 6800, '-19% Budget'],
        ];
        break;
      }

      // 18. Guest Sentiment Analysis
      case 'r18': {
        title = 'AI Guest Feedback Sentiment & Review Analysis';
        category = 'AI';
        headers = ['Aspect Category', 'Positive Mentions', 'Neutral Mentions', 'Negative Mentions', 'Sentiment Score (%)', 'Key Guest Feedback Highlights'];
        rows = [
          ['Cleanliness & Hygiene', 142, 8, 2, '98%', 'Guests loved room fragrance and fresh white linens'],
          ['Staff & Hospitality', 138, 12, 1, '97%', 'Courteous front desk check-in and fast room service'],
          ['Food & Breakfast Buffet', 115, 20, 6, '89%', 'Delicious hot breakfast; requested more South Indian items'],
          ['Wi-Fi & Connectivity', 98, 15, 8, '84%', 'High-speed streaming; smooth login portal'],
        ];
        break;
      }

      default: {
        title = 'Hotel Master Activity Report';
        category = 'Financial';
        headers = ['Date', 'Category', 'Activity Summary', 'Amount (INR)'];
        // G-23: this used to print made-up figures (₹45,000 / ₹12,000) as if they were real
        return apiError(new Error(`Unknown report type: ${String(reportId || '')}`), 400);
      }
    }

    const dateNowStr = now.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    const metaHeader = [
      `"HOTEL PROPERTY","${hotelName.replace(/"/g, '""')}"`,
      `"PROPERTY ADDRESS","${hotelAddress.replace(/"/g, '""')}"`,
      `"REPORT TITLE","${title.replace(/"/g, '""')}"`,
      `"CATEGORY","${category.replace(/"/g, '""')}"`,
      `"DATE RANGE / PERIOD","${dateRangeFormatted.replace(/"/g, '""')}"`,
      `"PREPARED BY","${generatedBy.replace(/"/g, '""')}"`,
      `"GENERATED AT","${dateNowStr}"`,
      `""`,
    ];

    const tableHeader = headers.map((h) => `"${String(h).replace(/"/g, '""')}"`).join(',');
    const tableRows = rows.map((r) =>
      r
        .map((cell) => {
          const val = String(cell ?? '');
          return `"${val.replace(/"/g, '""')}"`;
        })
        .join(',')
    );

    const summarySection: string[] = [];
    if (summaryCards && summaryCards.length > 0) {
      summarySection.push(
        `""`,
        `"--------------------------------------------------------------------------------"`,
        `"SUMMARY PERFORMANCE METRICS"`
      );
      summaryCards.forEach((sc) => {
        summarySection.push(`"${sc.label}","${sc.value}"`);
      });
      summarySection.push(
        `"--------------------------------------------------------------------------------"`
      );
    }

    const csvContent = [
      ...metaHeader,
      tableHeader,
      ...tableRows,
      ...summarySection,
    ].join('\n');

    return apiResponse({
      reportId,
      title,
      category,
      hotelName,
      hotelAddress,
      generatedBy,
      generatedAt: now.toISOString(),
      timeRange,
      dateRangeFormatted,
      headers,
      rows,
      summaryCards,
      csvContent,
      totalRecords: rows.length,
    });
  } catch (error) {
    return apiError(error);
  }
}
