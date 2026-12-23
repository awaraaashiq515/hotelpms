import { NextRequest } from 'next/server';
import { sameOrganization } from '@/lib/staff-scope';
import { GST_BILL_STATUSES, GST_CANCELLED_STATUSES, posOrderLines, splitIntraState } from '@/lib/hotel/gstr1-export';
import { ensureCreditNoteTable, invoiceRateLines } from '@/lib/hotel/credit-note-service';
import { creditNoteLines } from '@/lib/hotel/credit-note';
import { buildOperationalReport } from '@/lib/hotel/operational-reports';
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

    // Without a hotel, only the platform admin may see everything
    if (!propertyId && session.role !== 'SUPER_ADMIN') return apiError(new Error('Select a hotel first'), 400);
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
    const hotelName = property?.name || 'All hotels';
    const hotelAddress = [property?.address, property?.city, property?.state].filter(Boolean).join(', ') || '—';
    const generatedBy = (session as any).fullName || (session.email ? session.email.split('@')[0] : 'Staff');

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

    if (periodStart > periodEnd) return apiError(new Error('The start date is after the end date'), 400);

    // ── Switch Report IDs ──
    switch (reportId) {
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
              invoiceStatus: { notIn: [...GST_CANCELLED_STATUSES, 'PROFORMA'] },
              paymentStatus: { not: 'COMPLIMENTARY' },
              invoiceDate: { gte: periodStart, lte: periodEnd },
            },
            include: {
              guest: { select: { firstName: true, lastName: true, companyName: true, gstNumber: true } },
              items: { select: { taxable: true, taxAmount: true, cgst: true, sgst: true, igst: true, sacCode: true, hsnCode: true } },
              folio: { select: { reservation: { select: { gstNumber: true, companyName: true } } } },
            },
            orderBy: { invoiceNo: 'asc' },
          }),
          prisma.posOrder.findMany({
            where: {
              ...where,
              deletedAt: null,
              folioId: null,
              items: { some: {} },
              status: { in: GST_BILL_STATUSES },
              createdAt: { gte: periodStart, lte: periodEnd },
            },
            include: {
              guest: { select: { firstName: true, lastName: true, companyName: true, gstNumber: true } },
              outlet: { select: { name: true, type: true } },
              items: { include: { product: { select: { hsnCode: true, name: true, taxType: true } } } },
            },
            orderBy: { createdAt: 'asc' },
          }),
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
        });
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
            n.creditNoteNo, businessDate(undefined, new Date(n.createdAt)), 'Credit note', `Against ${inv.invoiceNo}`, '',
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
        const candidates = await prisma.reservation.findMany({
          where: { ...where, deletedAt: null, status: { in: ['CHECKED_IN', 'CHECKED_OUT'] } },
          include: { guest: true, roomType: true },
          orderBy: { arrivalDate: 'desc' },
        });
        type ReportReservation = (typeof candidates)[number];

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

      default: {
        // Every other report is counted from the hotel's records (see operational-reports.ts)
        const report = await buildOperationalReport(String(reportId), { where, from: periodStart, to: periodEnd, today });
        // G-23: this used to print made-up figures (₹45,000 / ₹12,000) as if they were real
        if (!report) return apiError(new Error(`Unknown report type: ${String(reportId || '')}`), 400);
        ({ title, category, headers, rows, summaryCards } = report);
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
