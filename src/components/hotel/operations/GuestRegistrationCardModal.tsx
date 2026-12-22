'use client';

import React, { useState, useEffect } from 'react';
import { X, Printer, FileText, Eye } from 'lucide-react';
import { ReservationItem } from './ReservationWidget';
import { esc } from '@/lib/print-html';

interface PropertyDetails {
  name: string;
  code?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  pinCode?: string;
  phone?: string;
  taxDetails?: string;
  currency?: string;
}

interface GuestRegistrationCardModalProps {
  isOpen: boolean;
  reservation: ReservationItem | null;
  property: PropertyDetails | null;
  onClose: () => void;
}

export function GuestRegistrationCardModal({
  isOpen,
  reservation,
  property,
  onClose,
}: GuestRegistrationCardModalProps) {
  const [previewDocType, setPreviewDocType] = useState<'GRC' | 'FOLIO'>('GRC');
  const [foodOrders, setFoodOrders] = useState<any[]>([]);
  const [loadingFoodOrders, setLoadingFoodOrders] = useState(false);

  const reservationIdForFetch = (reservation as any)?.id || '';

  useEffect(() => {
    if (!isOpen || !reservationIdForFetch) {
      setFoodOrders([]);
      return;
    }
    let cancelled = false;
    setLoadingFoodOrders(true);
    fetch(`/api/hotel/folios?reservationId=${encodeURIComponent(reservationIdForFetch)}`, {
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled) return;
        const orders = d?.data?.orders || d?.orders || [];
        if (Array.isArray(orders)) {
          const validOrders = orders.filter(
            (o: any) => String(o?.status || '').toUpperCase() !== 'CANCELLED'
          );
          setFoodOrders(validOrders);
        } else {
          setFoodOrders([]);
        }
      })
      .catch(() => {
        if (!cancelled) setFoodOrders([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingFoodOrders(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, reservationIdForFetch]);

  if (!isOpen || !reservation) return null;

  const resAny = reservation as any;
  const guestObj = resAny.guest;

  const hotelName = property?.name || resAny.property?.name || 'Hotel Grand Palace';
  const hotelAddress = [
    property?.address || resAny.property?.address,
    property?.city || resAny.property?.city,
    (property?.state || resAny.property?.state)
      ? `${property?.state || resAny.property?.state} ${property?.pinCode || resAny.property?.pinCode || ''}`
      : '',
    property?.country || resAny.property?.country,
  ].filter(Boolean).join(', ') || 'Main Street, City Center';
  const hotelPhone = property?.phone || resAny.property?.phone || '+91 98765 43210';
  const hotelGst = property?.taxDetails || resAny.property?.taxDetails || '07AAAAA0000A1Z5';
  const currency = property?.currency || resAny.property?.currency || '₹';

  const reservationNumber = reservation.reservationNumber || resAny.bookingNo || (resAny.id ? String(resAny.id).slice(0, 8).toUpperCase() : 'N/A');
  const guestName = reservation.guestName || (guestObj ? `${guestObj.firstName || ''} ${guestObj.lastName || ''}`.trim() : '') || 'Guest';
  const guestMobile = reservation.guestMobile || guestObj?.mobile || '+91 - Not provided';
  const guestEmail = reservation.guestEmail || guestObj?.email || 'N/A';
  const guestIdType = reservation.guestIdType || guestObj?.idType || 'Govt Photo ID / Aadhaar';
  const guestIdNumber = reservation.guestIdNumber || guestObj?.idNumber || 'Verified at Desk';
  const guestNationality = reservation.guestNationality || guestObj?.nationality || 'Indian';
  const companyName = reservation.companyName || guestObj?.companyName || '';
  const gstNumber = reservation.gstNumber || guestObj?.gstNumber || '';

  const unitNumber = reservation.unitNumber || resAny.room?.roomNumber || 'TBA';
  const roomTypeName = reservation.roomTypeName || resAny.room?.roomType?.name || 'Standard Room';
  const rawArrival = reservation.arrivalDate || resAny.checkInDate;
  const rawDeparture = reservation.departureDate || resAny.checkOutDate;

  const arrDateStr = rawArrival
    ? new Date(rawArrival).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : 'Today';
  const depDateStr = rawDeparture
    ? new Date(rawDeparture).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : 'Tomorrow';

  const computedNights = (() => {
    if (reservation.nights && reservation.nights > 0) return reservation.nights;
    if (rawArrival && rawDeparture) {
      const diff = Math.round((new Date(rawDeparture).getTime() - new Date(rawArrival).getTime()) / (1000 * 60 * 60 * 24));
      return Math.max(1, diff);
    }
    return 1;
  })();

  const adults = reservation.adults || resAny.adults || 1;
  const children = reservation.children ?? resAny.children ?? 0;
  const mealPlan = reservation.mealPlan || resAny.mealPlan || 'RO (Room Only)';
  const bookingStatus = reservation.status || 'CONFIRMED';

  const totalAmount = Number(reservation.totalAmount ?? resAny.totalAmount ?? 0);
  const advanceAmount = Number(reservation.advanceAmount ?? resAny.advanceAmount ?? 0);
  const totalRestaurantBill = foodOrders.reduce(
    (sum: number, o: any) => sum + (Number(o?.grandTotal ?? o?.totalAmount ?? 0) || 0),
    0
  );
  const dueAmount = reservation.dueAmount !== undefined && reservation.dueAmount !== null
    ? Number(reservation.dueAmount)
    : Math.max(0, totalAmount + totalRestaurantBill - advanceAmount);
  const ratePerNight = reservation.ratePerNight || Math.round(totalAmount / Math.max(1, computedNights));
  const guestNotes = reservation.notes || resAny.addOnNotes || '';

  const getOrderItems = (order: any) => {
    const items = Array.isArray(order?.items) ? order.items : [];
    return items.map((it: any) => {
      const name = it?.product?.name || it?.itemName || it?.name || 'Food Item';
      const qty = Number(it?.qty ?? it?.quantity ?? 1) || 1;
      const unitPrice = Number(it?.unitPrice ?? it?.price ?? 0) || 0;
      const lineTotal = Number(it?.totalPrice ?? it?.amount ?? unitPrice * qty) || unitPrice * qty;
      return { name, qty, unitPrice, lineTotal };
    });
  };

  const escapeHtml = (str: any) =>
    String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const todayStr = new Date().toLocaleDateString('en-GB');

  const triggerDirectPrint = (docType: 'GRC' | 'FOLIO') => {
    const printWindow = window.open('', '_blank', 'width=900,height=1000');
    if (!printWindow) {
      alert('Please allow popups to print the guest registration document.');
      return;
    }

    const docTitle = docType === 'GRC' ? 'GUEST REGISTRATION CARD' : 'GUEST FOLIO & STAY VOUCHER';

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${esc(docTitle)} - ${esc(reservationNumber)}</title>
          <style>
            @page {
              size: A4 portrait;
              margin: 12mm 15mm;
            }
            * {
              box-sizing: border-box;
              margin: 0;
              padding: 0;
            }
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
              color: #0f172a;
              background: #ffffff;
              font-size: 12px;
              line-height: 1.4;
              padding: 20px 25px;
            }
            .container {
              max-width: 780px;
              margin: 0 auto;
              border: 1.5px solid #0f172a;
              padding: 24px 28px;
            }
            .hotel-header {
              text-align: center;
              border-bottom: 2px solid #0f172a;
              padding-bottom: 16px;
              margin-bottom: 16px;
            }
            .hotel-title {
              font-size: 24px;
              font-weight: 800;
              text-transform: uppercase;
              letter-spacing: 1px;
              color: #0f172a;
            }
            .hotel-subtitle {
              font-size: 11px;
              color: #475569;
              margin-top: 4px;
            }
            .doc-badge-container {
              display: flex;
              justify-content: space-between;
              align-items: center;
              background: #f1f5f9;
              padding: 8px 14px;
              border: 1px solid #cbd5e1;
              border-radius: 6px;
              margin-bottom: 16px;
            }
            .doc-badge-title {
              font-size: 13px;
              font-weight: 800;
              text-transform: uppercase;
              color: #0f172a;
              letter-spacing: 0.5px;
            }
            .doc-badge-meta {
              font-size: 11px;
              font-weight: 600;
              color: #334155;
            }
            .section {
              margin-bottom: 16px;
            }
            .section-header {
              font-size: 10px;
              font-weight: 800;
              text-transform: uppercase;
              letter-spacing: 0.8px;
              color: #475569;
              border-bottom: 1.5px solid #cbd5e1;
              padding-bottom: 4px;
              margin-bottom: 8px;
            }
            .grid-2 {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 12px 24px;
            }
            .grid-3 {
              display: grid;
              grid-template-columns: 1fr 1fr 1fr;
              gap: 10px 18px;
            }
            .grid-4 {
              display: grid;
              grid-template-columns: 1fr 1fr 1fr 1fr;
              gap: 8px 14px;
            }
            .field-row {
              margin-bottom: 4px;
            }
            .field-label {
              font-size: 10px;
              font-weight: 700;
              color: #64748b;
              text-transform: uppercase;
            }
            .field-val {
              font-size: 12px;
              font-weight: 700;
              color: #0f172a;
              margin-top: 1px;
            }
            .tariff-table {
              width: 100%;
              border-collapse: collapse;
              margin-top: 6px;
              margin-bottom: 12px;
            }
            .tariff-table th, .tariff-table td {
              border: 1px solid #cbd5e1;
              padding: 7px 10px;
              text-align: left;
            }
            .tariff-table th {
              background: #f8fafc;
              font-size: 10px;
              font-weight: 800;
              text-transform: uppercase;
              color: #475569;
            }
            .tariff-table td.amount, .tariff-table th.amount {
              text-align: right;
            }
            .total-row td {
              font-weight: 800;
              font-size: 12px;
              background: #f1f5f9;
            }
            .rules-box {
              background: #f8fafc;
              border: 1px solid #e2e8f0;
              border-radius: 6px;
              padding: 10px 12px;
              font-size: 10px;
              color: #475569;
              line-height: 1.5;
              margin-bottom: 20px;
            }
            .rules-box ul {
              padding-left: 16px;
              margin-top: 4px;
            }
            .signatures-box {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 40px;
              margin-top: 30px;
              padding-top: 10px;
            }
            .sign-line {
              border-top: 1.5px dashed #0f172a;
              padding-top: 6px;
              text-align: center;
              font-size: 11px;
              font-weight: 700;
              color: #0f172a;
            }
            .sign-sub {
              font-size: 9px;
              color: #64748b;
              margin-top: 2px;
            }
            @media print {
              body {
                padding: 0;
              }
              .container {
                border: none;
                padding: 0;
              }
            }
          </style>
        </head>
        <body>
          <div class="container">
            <!-- Header -->
            <div class="hotel-header">
              <div class="hotel-title">${esc(hotelName)}</div>
              <div class="hotel-subtitle">${esc(hotelAddress)}</div>
              <div class="hotel-subtitle">Phone: ${esc(hotelPhone)} &nbsp;|&nbsp; GSTIN: ${esc(hotelGst)}</div>
            </div>

            <!-- Doc Badge -->
            <div class="doc-badge-container">
              <div class="doc-badge-title">${esc(docTitle)}</div>
              <div class="doc-badge-meta">
                Booking ID: <strong>${esc(reservationNumber)}</strong> &nbsp;|&nbsp; Date: <strong>${esc(todayStr)}</strong>
              </div>
            </div>

            <!-- Guest Profile -->
            <div class="section">
              <div class="section-header">1. Guest Identification Details</div>
              <div class="grid-3">
                <div class="field-row">
                  <div class="field-label">Guest Full Name</div>
                  <div class="field-val">${esc(guestName)}</div>
                </div>
                <div class="field-row">
                  <div class="field-label">Mobile Number</div>
                  <div class="field-val">${esc(guestMobile)}</div>
                </div>
                <div class="field-row">
                  <div class="field-label">Email Address</div>
                  <div class="field-val">${esc(guestEmail)}</div>
                </div>
              </div>
              <div class="grid-3" style="margin-top: 6px;">
                <div class="field-row">
                  <div class="field-label">Identity Type</div>
                  <div class="field-val">${esc(guestIdType)}</div>
                </div>
                <div class="field-row">
                  <div class="field-label">ID / Document Number</div>
                  <div class="field-val">${esc(guestIdNumber)}</div>
                </div>
                <div class="field-row">
                  <div class="field-label">Nationality</div>
                  <div class="field-val">${esc(guestNationality)}</div>
                </div>
              </div>
              ${companyName || gstNumber ? `
                <div class="grid-2" style="margin-top: 6px;">
                  <div class="field-row">
                    <div class="field-label">Company / Corporate Name</div>
                    <div class="field-val">${esc(companyName || 'Individual')}</div>
                  </div>
                  <div class="field-row">
                    <div class="field-label">Company GSTIN</div>
                    <div class="field-val">${esc(gstNumber || 'N/A')}</div>
                  </div>
                </div>
              ` : ''}
            </div>

            <!-- Stay Details -->
            <div class="section">
              <div class="section-header">2. Stay & Room Allocation</div>
              <div class="grid-4">
                <div class="field-row">
                  <div class="field-label">Assigned Room</div>
                  <div class="field-val" style="font-size: 14px; color: #0f172a;">Room ${esc(unitNumber)}</div>
                </div>
                <div class="field-row">
                  <div class="field-label">Room Category</div>
                  <div class="field-val">${esc(roomTypeName)}</div>
                </div>
                <div class="field-row">
                  <div class="field-label">Check-In Date</div>
                  <div class="field-val">${esc(arrDateStr)} (12:00 PM)</div>
                </div>
                <div class="field-row">
                  <div class="field-label">Check-Out Date</div>
                  <div class="field-val">${esc(depDateStr)} (11:00 AM)</div>
                </div>
              </div>
              <div class="grid-4" style="margin-top: 6px;">
                <div class="field-row">
                  <div class="field-label">Duration</div>
                  <div class="field-val">${esc(computedNights)} Night(s)</div>
                </div>
                <div class="field-row">
                  <div class="field-label">Occupants</div>
                  <div class="field-val">${esc(adults)} Adult(s), ${esc(children)} Child</div>
                </div>
                <div class="field-row">
                  <div class="field-label">Meal Plan</div>
                  <div class="field-val">${esc(mealPlan)}</div>
                </div>
                <div class="field-row">
                  <div class="field-label">Booking Status</div>
                  <div class="field-val" style="color: #059669; font-weight: 800;">${esc(bookingStatus)}</div>
                </div>
              </div>
            </div>

            <!-- Tariff & Payment -->
            <div class="section">
              <div class="section-header">3. Tariff, Inclusions & Billing Breakdown</div>
              <table class="tariff-table">
                <thead>
                  <tr>
                    <th>Description</th>
                    <th>Rate / Plan</th>
                    <th>Units / Duration</th>
                    <th class="amount">Total Charges</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Room Accommodation Tariff (Room ${esc(unitNumber)})</td>
                    <td>${esc(currency)} ${ratePerNight.toLocaleString('en-IN')}/night</td>
                    <td>${esc(computedNights)} Night(s)</td>
                    <td class="amount">${esc(currency)} ${totalAmount.toLocaleString('en-IN')}</td>
                  </tr>
                  ${foodOrders.length > 0 ? `
                  <tr style="background: #fff7ed;">
                    <td colspan="4" style="font-weight: 800; text-transform: uppercase; font-size: 10px; color: #9a3412; letter-spacing: 0.05em;">
                      Restaurant &amp; Room Service Orders (${foodOrders.length})
                    </td>
                  </tr>
                  ${foodOrders.map((ord: any) => {
                    const ordItems = getOrderItems(ord);
                    const ordTotal = Number(ord?.grandTotal ?? ord?.totalAmount ?? 0) || 0;
                    const ordLabel = escapeHtml(ord?.outlet?.name || 'Room Service / Restaurant');
                    const ordNo = escapeHtml(ord?.orderNo || String(ord?.id || '').slice(0, 6));
                    const itemsHtml = ordItems.map((it: any) =>
                      `<div style="font-size: 10px; color: #334155; margin-top: 2px;">• ${escapeHtml(it.name)} × ${esc(it.qty)} (${esc(currency)} ${it.lineTotal.toLocaleString('en-IN')})</div>`
                    ).join('');
                    return `
                  <tr>
                    <td>
                      <div style="font-weight: 700; color: #0f172a;">Order #${esc(ordNo)} — ${esc(ordLabel)}</div>
                      ${itemsHtml || '<div style="font-size: 10px; color: #64748b;">Food &amp; Beverage Order</div>'}
                    </td>
                    <td>${ordItems.length} item(s)</td>
                    <td>${escapeHtml(ord?.status || 'SERVED')}</td>
                    <td class="amount">${esc(currency)} ${ordTotal.toLocaleString('en-IN')}</td>
                  </tr>`;
                  }).join('')}
                  <tr style="background: #f8fafc; font-weight: 700;">
                    <td colspan="3" style="text-align: right; color: #9a3412;">Restaurant &amp; F&amp;B Subtotal:</td>
                    <td class="amount" style="color: #9a3412;">${esc(currency)} ${totalRestaurantBill.toLocaleString('en-IN')}</td>
                  </tr>
                  ` : ''}
                  <tr>
                    <td>Advance Payment Received</td>
                    <td>Direct / Gateway</td>
                    <td>Settled</td>
                    <td class="amount" style="color: #059669;">- ${esc(currency)} ${advanceAmount.toLocaleString('en-IN')}</td>
                  </tr>
                  <tr class="total-row">
                    <td colspan="3" style="text-align: right; text-transform: uppercase;">Balance Payable at Checkout:</td>
                    <td class="amount" style="color: #dc2626; font-size: 13px;">${esc(currency)} ${dueAmount.toLocaleString('en-IN')}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            ${guestNotes ? `
              <!-- Special Notes -->
              <div class="section">
                <div class="section-header">4. Guest Requests & Preferences</div>
                <div style="font-size: 11px; font-weight: 600; color: #334155; background: #f8fafc; padding: 6px 10px; border-radius: 4px; border: 1px solid #e2e8f0;">
                  ${esc(guestNotes)}
                </div>
              </div>
            ` : ''}

            <!-- Terms & House Rules -->
            <div class="rules-box">
              <strong>Guest Declaration & Hotel Check-in Policy:</strong>
              <ul>
                <li>Standard checkout time is 11:00 AM. Late checkouts are subject to room availability and extra charges.</li>
                <li>Smoking, weapons, and hazardous items are strictly prohibited in guest rooms and indoor corridors.</li>
                <li>The management assumes no liability for money, jewelry, or valuables left unattended in the room.</li>
                <li>I agree that my liability for this bill is not waived and agree to be held personally liable in the event that the indicated person, company, or association fails to pay.</li>
              </ul>
            </div>

            <!-- Signatures -->
            <div class="signatures-box">
              <div class="sign-line">
                Guest Signature
                <div class="sign-sub">I acknowledge & agree to the hotel rules and charges.</div>
              </div>
              <div class="sign-line">
                Duty Manager / Front Desk Executive
                <div class="sign-sub">${esc(hotelName)} Reception Desk</div>
              </div>
            </div>
          </div>

          <script>
            window.onload = function() {
              window.print();
              setTimeout(() => {
                window.close();
              }, 500);
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  const previewTitle = previewDocType === 'GRC' ? 'GUEST REGISTRATION CARD' : 'GUEST FOLIO & STAY VOUCHER';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-sm animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[#0f172a] rounded-2xl max-w-4xl w-full p-4 sm:p-6 shadow-2xl border border-slate-800 text-white relative max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
              <Eye className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white">
                Guest Registration Card (GRC) Preview
              </h3>
              <p className="text-xs text-slate-400">
                Review full document for <span className="text-slate-200 font-semibold">{guestName}</span> (#{reservationNumber}) before printing
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <div className="inline-flex rounded-xl bg-slate-900 border border-slate-800 p-1">
              <button
                type="button"
                onClick={() => setPreviewDocType('GRC')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  previewDocType === 'GRC'
                    ? 'bg-[#00b894] text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Registration Card (GRC)
              </button>
              <button
                type="button"
                onClick={() => setPreviewDocType('FOLIO')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  previewDocType === 'FOLIO'
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Stay Voucher
              </button>
            </div>

            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Close preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Full A4 Document Preview */}
        <div className="my-4 overflow-y-auto rounded-xl bg-slate-900/70 border border-slate-800 p-3 sm:p-5">
          <div className="bg-white text-slate-900 rounded-lg border-2 border-slate-900 p-5 sm:p-7 max-w-3xl mx-auto shadow-xl text-xs leading-relaxed">
            {/* Hotel Header */}
            <div className="text-center border-b-2 border-slate-900 pb-4 mb-4">
              <div className="text-xl sm:text-2xl font-extrabold uppercase tracking-wider text-slate-900">
                {hotelName}
              </div>
              <div className="text-[11px] text-slate-600 mt-1">{hotelAddress}</div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                Phone: {hotelPhone} &nbsp;|&nbsp; GSTIN: {hotelGst}
              </div>
            </div>

            {/* Document Badge */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-100 px-3.5 py-2.5 border border-slate-300 rounded-md mb-4">
              <div className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-slate-900">
                {previewTitle}
              </div>
              <div className="text-[11px] font-semibold text-slate-700">
                Booking ID: <strong className="text-slate-900">{reservationNumber}</strong> &nbsp;|&nbsp; Date: <strong className="text-slate-900">{todayStr}</strong>
              </div>
            </div>

            {/* 1. Guest Identification Details */}
            <div className="mb-4">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 border-b border-slate-300 pb-1 mb-2">
                1. Guest Identification Details
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Guest Full Name</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">{guestName}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Mobile Number</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">{guestMobile}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Email Address</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5 break-all">{guestEmail}</div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-2.5">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Identity Type</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">{guestIdType}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">ID / Document Number</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">{guestIdNumber}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Nationality</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">{guestNationality}</div>
                </div>
              </div>
              {(companyName || gstNumber) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2.5">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-500">Company / Corporate Name</div>
                    <div className="text-xs font-bold text-slate-900 mt-0.5">{companyName || 'Individual'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-500">Company GSTIN</div>
                    <div className="text-xs font-bold text-slate-900 mt-0.5">{gstNumber || 'N/A'}</div>
                  </div>
                </div>
              )}
            </div>

            {/* 2. Stay & Room Allocation */}
            <div className="mb-4">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 border-b border-slate-300 pb-1 mb-2">
                2. Stay &amp; Room Allocation
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Assigned Room</div>
                  <div className="text-sm font-extrabold text-slate-900 mt-0.5">Room {unitNumber}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Room Category</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">{roomTypeName}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Check-In Date</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">{arrDateStr} (12:00 PM)</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Check-Out Date</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">{depDateStr} (11:00 AM)</div>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-2.5">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Duration</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">{computedNights} Night(s)</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Occupants</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">{adults} Adult(s), {children} Child</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Meal Plan</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">{mealPlan}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Booking Status</div>
                  <div className="text-xs font-extrabold text-emerald-700 mt-0.5">{bookingStatus}</div>
                </div>
              </div>
            </div>

            {/* 3. Tariff, Inclusions & Billing Breakdown */}
            <div className="mb-4">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 border-b border-slate-300 pb-1 mb-2">
                3. Tariff, Inclusions &amp; Billing Breakdown
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50">
                      <th className="border border-slate-300 px-2.5 py-1.5 text-left text-[10px] font-extrabold uppercase text-slate-600">Description</th>
                      <th className="border border-slate-300 px-2.5 py-1.5 text-left text-[10px] font-extrabold uppercase text-slate-600">Rate / Plan</th>
                      <th className="border border-slate-300 px-2.5 py-1.5 text-left text-[10px] font-extrabold uppercase text-slate-600">Units / Duration</th>
                      <th className="border border-slate-300 px-2.5 py-1.5 text-right text-[10px] font-extrabold uppercase text-slate-600">Total Charges</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-slate-300 px-2.5 py-1.5 font-medium text-slate-800">
                        Room Accommodation Tariff (Room {unitNumber})
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5 text-slate-700">
                        {currency} {ratePerNight.toLocaleString('en-IN')}/night
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5 text-slate-700">
                        {computedNights} Night(s)
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5 text-right font-semibold text-slate-900">
                        {currency} {totalAmount.toLocaleString('en-IN')}
                      </td>
                    </tr>
                    {loadingFoodOrders && (
                      <tr>
                        <td colSpan={4} className="border border-slate-300 px-2.5 py-1.5 text-[11px] text-slate-500 italic">
                          Loading restaurant &amp; room service items...
                        </td>
                      </tr>
                    )}
                    {foodOrders.length > 0 && (
                      <>
                        <tr className="bg-amber-50">
                          <td
                            colSpan={4}
                            className="border border-slate-300 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-900"
                          >
                            Restaurant &amp; Room Service Orders ({foodOrders.length})
                          </td>
                        </tr>
                        {foodOrders.map((ord: any) => {
                          const ordItems = getOrderItems(ord);
                          const ordTotal = Number(ord?.grandTotal ?? ord?.totalAmount ?? 0) || 0;
                          const ordLabel = ord?.outlet?.name || 'Room Service / Restaurant';
                          const ordNo = ord?.orderNo || String(ord?.id || '').slice(0, 6);
                          return (
                            <tr key={ord.id}>
                              <td className="border border-slate-300 px-2.5 py-1.5 align-top">
                                <div className="font-bold text-slate-900 text-[11px]">
                                  Order #{ordNo} — {ordLabel}
                                </div>
                                {ordItems.length > 0 ? (
                                  <ul className="mt-1 space-y-0.5 text-[10px] text-slate-700">
                                    {ordItems.map((it: any, idx: number) => (
                                      <li key={idx}>
                                        • {it.name} <span className="font-semibold">× {it.qty}</span>{' '}
                                        <span className="text-slate-500">
                                          ({currency} {it.lineTotal.toLocaleString('en-IN')})
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                ) : (
                                  <div className="text-[10px] text-slate-500 mt-0.5">
                                    Food &amp; Beverage Order
                                  </div>
                                )}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 align-top text-slate-700">
                                {ordItems.length} item(s)
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 align-top text-slate-700 uppercase text-[10px] font-semibold">
                                {ord?.status || 'SERVED'}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 align-top text-right font-semibold text-slate-900">
                                {currency} {ordTotal.toLocaleString('en-IN')}
                              </td>
                            </tr>
                          );
                        })}
                        <tr className="bg-amber-50/60 font-bold">
                          <td colSpan={3} className="border border-slate-300 px-2.5 py-1.5 text-right text-[11px] text-amber-900">
                            Restaurant &amp; F&amp;B Subtotal:
                          </td>
                          <td className="border border-slate-300 px-2.5 py-1.5 text-right text-amber-900">
                            {currency} {totalRestaurantBill.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      </>
                    )}
                    <tr>
                      <td className="border border-slate-300 px-2.5 py-1.5 font-medium text-slate-800">
                        Advance Payment Received
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5 text-slate-700">Direct / Gateway</td>
                      <td className="border border-slate-300 px-2.5 py-1.5 text-slate-700">Settled</td>
                      <td className="border border-slate-300 px-2.5 py-1.5 text-right font-semibold text-emerald-700">
                        - {currency} {advanceAmount.toLocaleString('en-IN')}
                      </td>
                    </tr>
                    <tr className="bg-slate-100 font-extrabold">
                      <td colSpan={3} className="border border-slate-300 px-2.5 py-2 text-right uppercase text-[11px] text-slate-800">
                        Balance Payable at Checkout:
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 text-right text-sm text-rose-600">
                        {currency} {dueAmount.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* 4. Guest Requests & Preferences */}
            {guestNotes && (
              <div className="mb-4">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 border-b border-slate-300 pb-1 mb-2">
                  4. Guest Requests &amp; Preferences
                </div>
                <div className="text-[11px] font-semibold text-slate-700 bg-slate-50 px-3 py-2 rounded border border-slate-200 whitespace-pre-wrap">
                  {guestNotes}
                </div>
              </div>
            )}

            {/* Terms & House Rules */}
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3 text-[10px] text-slate-600 leading-relaxed mb-6">
              <strong className="text-slate-800">Guest Declaration &amp; Hotel Check-in Policy:</strong>
              <ul className="list-disc pl-4 mt-1 space-y-0.5">
                <li>Standard checkout time is 11:00 AM. Late checkouts are subject to room availability and extra charges.</li>
                <li>Smoking, weapons, and hazardous items are strictly prohibited in guest rooms and indoor corridors.</li>
                <li>The management assumes no liability for money, jewelry, or valuables left unattended in the room.</li>
                <li>I agree that my liability for this bill is not waived and agree to be held personally liable in the event that the indicated person, company, or association fails to pay.</li>
              </ul>
            </div>

            {/* Signatures */}
            <div className="grid grid-cols-2 gap-10 pt-4">
              <div className="border-t border-dashed border-slate-900 pt-1.5 text-center">
                <div className="text-[11px] font-bold text-slate-900">Guest Signature</div>
                <div className="text-[9px] text-slate-500 mt-0.5">
                  I acknowledge &amp; agree to the hotel rules and charges.
                </div>
              </div>
              <div className="border-t border-dashed border-slate-900 pt-1.5 text-center">
                <div className="text-[11px] font-bold text-slate-900">Duty Manager / Front Desk Executive</div>
                <div className="text-[9px] text-slate-500 mt-0.5">{hotelName} Reception Desk</div>
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-3 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => triggerDirectPrint('FOLIO')}
            className="w-full sm:w-auto px-4 py-2.5 text-xs font-semibold text-sky-400 border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            Print Stay Voucher
          </button>
          <button
            type="button"
            onClick={() => triggerDirectPrint('GRC')}
            className="w-full sm:w-auto px-5 py-2.5 text-xs font-bold text-white bg-[#00b894] hover:bg-[#00a884] rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-[#00b894]/20 transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Print Registration Card (GRC)
          </button>
        </div>
      </div>
    </div>
  );
}
