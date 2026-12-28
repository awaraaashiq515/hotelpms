'use client';

import React, { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft, Loader2, User, Bed, CalendarDays, Receipt, CreditCard,
  CheckCircle2, AlertTriangle, TrendingDown, TrendingUp, Wallet,
  Printer, X, Banknote, Smartphone, Building2, Globe, DoorOpen,
  Clock, Phone, Hash, UtensilsCrossed, ShoppingBag, Sparkles,
  Percent, BadgePercent, PlusCircle, RefreshCw, XCircle, Eye, Shirt,
  ChevronRight, FileText, ShieldAlert, Pencil, Trash2, Check,
} from 'lucide-react';
import { toast, Toaster } from 'sonner';
import { validateGstin } from '@/lib/hotel/gst-validation';
import { getSavedPaperSize, extractGstin } from '@/lib/print-utils';

// ─── Modular Component Imports ──────────────────────────────────────────────
import ReceiptModal, { FolioDetail, computeGstBreakdown } from '@/components/hotel/checkout/ReceiptModal';
import BookingDetailModal from '@/components/hotel/checkout/BookingDetailModal';
import DepartmentalSlipModal, { DepartmentalSlipData } from '@/components/hotel/checkout/DepartmentalSlipModal';
import { GuestRegistrationCardModal } from '@/components/hotel/operations/GuestRegistrationCardModal';
import { ReservationItem } from '@/components/hotel/operations/ReservationWidget';
import { PosDiscountApprovalModal } from '@/components/discounts/PosDiscountApprovalModal';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function fmt(n: number) {
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function fmtDate(d: string) {
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function nightsBetween(a: string, b: string) {
  return Math.max(1, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000));
}

const paymentModes = [
  { value: 'CASH', label: 'Cash', icon: <Banknote size={14} /> },
  { value: 'CARD', label: 'Card', icon: <CreditCard size={14} /> },
  { value: 'UPI', label: 'UPI', icon: <Smartphone size={14} /> },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer', icon: <Building2 size={14} /> },
  { value: 'ONLINE', label: 'Online', icon: <Globe size={14} /> },
  { value: 'SPLIT', label: 'Split (Cash + Online)', icon: <Wallet size={14} /> },
];

const GST_RATES = [0, 5, 18, 40]; // slabs in force from 22 Sep 2025

// ─── Main Checkout Detail Page ────────────────────────────────────────────────

function CheckoutDetailContent() {
  const { checkInId } = useParams<{ checkInId: string }>();
  const searchParams = useSearchParams();
  const folioId = searchParams.get('folioId'); // passed from the list page
  const router = useRouter();

  const [folio, setFolio] = useState<FolioDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);
  const [checkedOut, setCheckedOut] = useState(false);
  // Number of the GST invoice stored at checkout (the printed bill must carry the same number)
  const [issuedInvoiceNo, setIssuedInvoiceNo] = useState<string | null>(null);
  const [autoPrintModal, setAutoPrintModal] = useState(false);

  // Payment form state
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState('CASH');

  // Split payment breakdown state
  const [splitCash, setSplitCash] = useState('');
  const [splitOnline, setSplitOnline] = useState('');
  const [splitOnlineMethod, setSplitOnlineMethod] = useState<'UPI' | 'CARD' | 'BANK_TRANSFER' | 'ONLINE'>('UPI');

  // GST state
  const [gstRate, setGstRate] = useState(0);
  const [currentAppliedGstRate, setCurrentAppliedGstRate] = useState(0);
  const [addingGst, setAddingGst] = useState(false);
  const [gstPosted, setGstPosted] = useState(false);

  // ── Folio Discount state ─────────────────────────────────────────────────────
  const [discountValue, setDiscountValue] = useState('');
  const [discountType, setDiscountType] = useState<'PERCENTAGE' | 'FIXED'>('PERCENTAGE');
  const [discountReason, setDiscountReason] = useState('');
  const [applyingDiscount, setApplyingDiscount] = useState(false);
  const [discountPosted, setDiscountPosted] = useState(false);
  const [showDiscountForm, setShowDiscountForm] = useState(false);
  const [showDiscountApprovalModal, setShowDiscountApprovalModal] = useState(false);
  const [approvedDiscountId, setApprovedDiscountId] = useState<string | null>(null);
  const [authorizedStaffList, setAuthorizedStaffList] = useState<
    { id: string; name: string; designation?: string; maxDiscountPercent: number }[]
  >([]);
  const [selectedDiscountStaffId, setSelectedDiscountStaffId] = useState('');
  const [discountSettings, setDiscountSettings] = useState<{
    discountApprovalEnabled: boolean;
    maxStaffDiscountPercent: number;
    maxStaffDiscountAmount: number;
  }>({
    discountApprovalEnabled: true,
    maxStaffDiscountPercent: 10,
    maxStaffDiscountAmount: 200,
  });

  // Corporate / Guest GSTIN details
  const [companyName, setCompanyName] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [savingGstInfo, setSavingGstInfo] = useState(false);
  const [gstInfoSaved, setGstInfoSaved] = useState(false);

  // User-requested Booking View & Departmental Bills states
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [showGrcModal, setShowGrcModal] = useState(false);
  const [activeSlip, setActiveSlip] = useState<DepartmentalSlipData | null>(null);
  const [deptTab, setDeptTab] = useState<'ALL' | 'POS' | 'LAUNDRY' | 'SPA' | 'OTHER'>('ALL');
  const [sendWhatsAppBill, setSendWhatsAppBill] = useState(false);
  const [billsHiddenEverywhere, setBillsHiddenEverywhere] = useState(false);

  useEffect(() => {
    fetch('/api/hotel/bill-visibility')
      .then((r) => r.json())
      .then((d) => {
        if (d?.success && (d.data?.config?.whatsappBills === false || d.data?.hidden)) {
          setBillsHiddenEverywhere(true);
          setSendWhatsAppBill(false);
        }
      })
      .catch(() => {});
  }, []);

  // Load folio directly by folioId (passed as query param from list page)
  const loadFolio = useCallback(async () => {
    if (!folioId) {
      toast.error('Folio ID missing — please go back and try again.');
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      // Direct fetch by folioId — no unreliable matching needed
      const res = await fetch(`/api/hotel/folios?folioId=${folioId}`).then((r) => r.json());
      if (res.success && res.data) {
        setFolio(res.data);
        setSendWhatsAppBill(!res.data.isAgentBooking);
        const due = Math.max(0, res.data.closingBalance);
        setPaymentAmount(due > 0 ? due.toString() : '');

        // Populate GST Details if present
        const currentGst = res.data.reservation?.gstNumber || res.data.guest?.gstNumber || '';
        const currentComp = res.data.reservation?.companyName || res.data.guest?.companyName || '';
        const currentAddr = res.data.reservation?.billingAddress || res.data.guest?.billingAddress || '';
        if (currentGst) setGstNumber(currentGst);
        if (currentComp) setCompanyName(currentComp);
        if (currentAddr) setBillingAddress(currentAddr);
        if (currentGst || currentComp) setGstInfoSaved(true);

        // Check if GST already posted in this folio
        const gstTxn = res.data.transactions?.find(
          (t: { sourceModule: string; debitAmount: number; description?: string }) => t.sourceModule === 'GST'
        );
        if (gstTxn) {
          setGstPosted(true);
          const match = gstTxn.description?.match(/GST\s*@\s*(\d+)%/i);
          if (match?.[1]) {
            const parsedRate = Number(match[1]);
            setGstRate(parsedRate);
            setCurrentAppliedGstRate(parsedRate);
          } else {
            // fallback calculate approx rate
            const approxRate = res.data.totalCharges > 0 && gstTxn.debitAmount > 0
              ? Math.round((gstTxn.debitAmount / Math.max(1, res.data.totalCharges - gstTxn.debitAmount)) * 100)
              : 18;
            setGstRate(approxRate);
            setCurrentAppliedGstRate(approxRate);
          }
        } else {
          setGstPosted(false);
          setCurrentAppliedGstRate(0);
          const categoryGst = res.data.reservation?.roomType?.gstRate;
          if (categoryGst !== undefined && categoryGst !== null) {
            setGstRate(Number(categoryGst));
          }
        }

        // Check if discount already posted in this folio
        const discTxn = res.data.transactions?.find(
          (t: { sourceModule: string }) => t.sourceModule === 'DISCOUNT'
        );
        if (discTxn) {
          setDiscountPosted(true);
        } else {
          setDiscountPosted(false);
        }

        // If folio is already checked out / closed, open receipt modal directly so it auto-prints
        if (res.data.status === 'CLOSED') {
          setCheckedOut(true);
          setAutoPrintModal(true);
          setShowReceipt(true);
        }
      } else {
        toast.error(res.message || 'Folio not found');
      }
    } catch {
      toast.error('Error loading checkout details');
    } finally {
      setLoading(false);
    }
  }, [folioId]);

  useEffect(() => {
    loadFolio();
  }, [loadFolio]);

  // Load property discount policy rules
  useEffect(() => {
    const prop = folio?.reservation?.property;
    if (!prop?.id && !prop?.code) return;
    const query = prop.code ? `propertyCode=${prop.code}` : `propertyId=${prop.id}`;
    fetch(`/api/discounts/settings?${query}`)
      .then((r) => r.json())
      .then((res) => {
        if (res.success && res.data) {
          setDiscountSettings({
            discountApprovalEnabled: res.data.discountApprovalEnabled ?? true,
            maxStaffDiscountPercent: res.data.maxStaffDiscountPercent ?? 10,
            maxStaffDiscountAmount: res.data.maxStaffDiscountAmount ?? 200,
          });
        }
      })
      .catch(() => {});

    Promise.all([
      fetch('/api/staff-members').then((r) => r.json()).catch(() => ({})),
      fetch('/api/hotel/staff-discount-permissions').then((r) => r.json()).catch(() => ({})),
    ]).then(([staffRes, permRes]) => {
      if (staffRes?.success && Array.isArray(staffRes.data)) {
        const perms: Record<string, number> = permRes?.data?.permissions || {};
        setAuthorizedStaffList(
          staffRes.data
            .filter((s: any) => s.isActive !== false)
            .map((s: any) => ({
              id: s.id,
              name: s.name,
              designation: s.designation || 'Staff',
              maxDiscountPercent: Number(perms[s.id] ?? 0),
            }))
        );
      }
    });
  }, [folio?.reservation?.property]);

  // Edit / Remove Invoice Item State
  const [editingTxn, setEditingTxn] = useState<any | null>(null);
  const [editTxnDesc, setEditTxnDesc] = useState('');
  const [editTxnAmount, setEditTxnAmount] = useState('');
  const [savingTxnEdit, setSavingTxnEdit] = useState(false);
  const [deletingTxnId, setDeletingTxnId] = useState<string | null>(null);

  const handleStartEditTxn = (txn: any) => {
    const amt = txn.debitAmount > 0 ? txn.debitAmount : txn.creditAmount;
    setEditingTxn(txn);
    setEditTxnDesc(txn.description || '');
    setEditTxnAmount(String(amt ?? 0));
  };

  const handleSaveEditTxn = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!folio || !editingTxn) return;
    const parsedAmt = Number(editTxnAmount);
    if (!Number.isFinite(parsedAmt) || parsedAmt < 0) {
      toast.error('Please enter a valid non-negative amount.');
      return;
    }
    setSavingTxnEdit(true);
    try {
      const isDebit = editingTxn.debitAmount > 0 || editingTxn.txnType === 'DEBIT';
      const res = await fetch('/api/hotel/folios', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          folioId: folio.id,
          transactionId: editingTxn.id,
          description: editTxnDesc.trim() || editingTxn.description,
          ...(isDebit ? { debitAmount: parsedAmt } : { creditAmount: parsedAmt }),
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Invoice item updated');
        setEditingTxn(null);
        await loadFolio();
      } else {
        toast.error(data.message || 'Failed to update item');
      }
    } catch {
      toast.error('Network error while updating item');
    } finally {
      setSavingTxnEdit(false);
    }
  };

  const handleRemoveTxn = async (txn: any) => {
    if (!folio) return;
    const label = txn.description || txn.sourceModule || 'this item';
    const amt = txn.debitAmount > 0 ? txn.debitAmount : txn.creditAmount;
    if (!confirm(`Remove "${label}" (${fmt(amt)}) from this invoice?`)) return;
    setDeletingTxnId(txn.id);
    try {
      const res = await fetch(`/api/hotel/folios?folioId=${folio.id}&transactionId=${txn.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Item removed from invoice');
        if (editingTxn?.id === txn.id) setEditingTxn(null);
        await loadFolio();
      } else {
        toast.error(data.message || 'Failed to remove item');
      }
    } catch {
      toast.error('Network error while removing item');
    } finally {
      setDeletingTxnId(null);
    }
  };

  const [reCheckingIn, setReCheckingIn] = useState(false);

  const handleReCheckIn = async () => {
    if (!folio) return;
    if (!confirm('Undo accidental checkout and re-check in this guest? The folio and room will be re-opened.')) {
      return;
    }
    setReCheckingIn(true);
    try {
      const res = await fetch('/api/hotel/recheckin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folioId: folio.id, checkInId }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || 'Guest re-checked in! Folio is open again.');
        setCheckedOut(false);
        await loadFolio();
      } else {
        toast.error(data.message || 'Could not re-check in guest');
      }
    } catch {
      toast.error('Network error while re-checking in guest');
    } finally {
      setReCheckingIn(false);
    }
  };

  // Save / Update Guest GST Details
  const handleSaveGstInfo = async () => {
    if (!folio) return;
    if (gstNumber.trim()) {
      const gstCheck = validateGstin(gstNumber);
      if (!gstCheck.valid) {
        toast.error(gstCheck.error || 'Invalid Recipient GSTIN');
        return;
      }
    }
    setSavingGstInfo(true);
    try {
      const res = await fetch('/api/hotel/folios', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          folioId: folio.id,
          gstNumber: gstNumber.trim().toUpperCase(),
          companyName: companyName.trim(),
          billingAddress: billingAddress.trim(),
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Guest GST details updated for B2B Invoice');
        setGstInfoSaved(true);
        // update local folio object
        setFolio((prev: any) => {
          if (!prev) return prev;
          return {
            ...prev,
            reservation: {
              ...prev.reservation,
              gstNumber: gstNumber.trim().toUpperCase(),
              companyName: companyName.trim(),
              billingAddress: billingAddress.trim(),
            },
            guest: {
              ...prev.guest,
              gstNumber: gstNumber.trim().toUpperCase(),
              companyName: companyName.trim(),
              billingAddress: billingAddress.trim(),
            }
          };
        });
      } else {
        toast.error(data.message || 'Failed to update GST info');
      }
    } catch {
      toast.error('Connection error updating GST details');
    } finally {
      setSavingGstInfo(false);
    }
  };

  // ── GST Calculations ────────────────────────────────────────────────────────
  // Calculate taxable base charges strictly without previous GST debits
  const gstTxns = folio?.transactions?.filter((t: any) => t.sourceModule === 'GST') || [];
  const existingGstAmount = gstTxns.reduce((sum: number, t: any) => sum + (Number(t.debitAmount) || 0), 0);
  const baseCharges = Math.max(0, (folio?.totalCharges ?? 0) - existingGstAmount);
  const gstAmount = gstRate > 0 ? Math.round(baseCharges * gstRate) / 100 : 0;
  const cgst = gstAmount / 2;
  const sgst = gstAmount / 2;

  // Handle: Add, Update or Remove GST from folio
  const handleAddOrUpdateGst = async (overrideRate?: number) => {
    const rateToApply = overrideRate !== undefined ? overrideRate : gstRate;
    if (!folio) return;
    setAddingGst(true);
    try {
      // 1. Remove previous GST transaction(s) if any exist
      if (gstPosted || gstTxns.length > 0) {
        await fetch(`/api/hotel/folios?folioId=${folio.id}&sourceModule=GST`, {
          method: 'DELETE',
        });
      }

      // 2. If rate > 0, post new GST transaction
      if (rateToApply > 0) {
        const newGstAmount = Math.round(baseCharges * rateToApply) / 100;
        const res = await fetch('/api/hotel/folios', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            folioId: folio.id,
            txnType: 'DEBIT',
            description: `GST @ ${rateToApply}% on Room Charges (CGST ${rateToApply / 2}% + SGST ${rateToApply / 2}%)`,
            amount: newGstAmount,
            taxAmount: newGstAmount,
            sourceModule: 'GST',
          }),
        });
        const data = await res.json();
        if (data.success) {
          toast.success(currentAppliedGstRate > 0
            ? `GST rate updated from ${currentAppliedGstRate}% to ${rateToApply}% (₹${newGstAmount})`
            : `GST @${rateToApply}% (₹${newGstAmount}) added to bill`
          );
          setGstPosted(true);
          setCurrentAppliedGstRate(rateToApply);
          setGstRate(rateToApply);
        } else {
          toast.error(data.message || 'Failed to update GST');
        }
      } else {
        // Rate is 0%: GST removed
        toast.success('GST removed from bill (0% applied)');
        setGstPosted(false);
        setCurrentAppliedGstRate(0);
        setGstRate(0);
        setGstPosted(false);
      }

      await loadFolio(); // re-fetch to get updated balances
    } catch {
      toast.error('Connection error updating GST');
    } finally {
      setAddingGst(false);
    }
  };

  // Automatically print hotel bill to connected thermal/Bluetooth printer
  const printHotelBill = useCallback(async (folioToPrint: FolioDetail, storedInvoiceNo?: string | null) => {
    toast.loading('🖨️ Printing bill on connected printer...', { id: 'checkout-bill-print' });
    try {
      const roomNum =
        folioToPrint.reservation?.rooms?.[0]?.room?.roomNumber ||
        (folioToPrint.reservation as any)?.checkIns?.[0]?.room?.roomNumber ||
        (folioToPrint as any)?.room?.roomNumber ||
        (folioToPrint.reservation as any)?.assignedRoom?.roomNumber ||
        '101';

      const itemsForPrinter: any[] = [];

      // 1. Room Stay & Accommodation charges
      const stayTxns = folioToPrint.transactions?.filter(
        (t) => t.debitAmount > 0 && t.sourceModule !== 'POS' && t.sourceModule !== 'ROOM_SERVICE' && t.sourceModule !== 'GST'
      ) || [];
      if (stayTxns.length > 0) {
        stayTxns.forEach((t) => {
          itemsForPrinter.push({
            description: t.description || `Room ${roomNum} Stay`,
            quantity: 1,
            amount: t.debitAmount,
          });
        });
      } else {
        itemsForPrinter.push({
          description: `Room ${roomNum} Stay`,
          quantity: 1,
          amount: Number(folioToPrint.reservation?.totalAmount || 0),
        });
      }

      // 2. Individual Food & Beverage items from all orders
      if (folioToPrint.posOrders && folioToPrint.posOrders.length > 0) {
        folioToPrint.posOrders.forEach((order) => {
          if (order.items && order.items.length > 0) {
            order.items.forEach((it) => {
              const itName = it.product?.name || (it as any).name || 'Food Item';
              itemsForPrinter.push({
                description: itName,
                quantity: it.quantity || 1,
                amount: Number(it.totalAmount || (it.unitPrice * it.quantity) || 0),
              });
            });
          } else {
            itemsForPrinter.push({
              description: `F&B Order #${order.orderNo}`,
              quantity: 1,
              amount: order.grandTotal,
            });
          }
        });
      } else {
        const posTxns = folioToPrint.transactions?.filter(
          (t) => t.debitAmount > 0 && (t.sourceModule === 'POS' || t.sourceModule === 'ROOM_SERVICE')
        ) || [];
        posTxns.forEach((t) => {
          itemsForPrinter.push({
            description: t.description || 'Food & Beverage',
            quantity: 1,
            amount: t.debitAmount,
          });
        });
      }

      const gstDetails = computeGstBreakdown(folioToPrint, nights);
      const prop = folioToPrint.reservation?.property;
      const propertyGstin = extractGstin(prop?.taxDetails) || extractGstin((folioToPrint.reservation?.property as any)?.taxDetails) || 'Not Registered / Pending in Settings';
      const guestGstin = folioToPrint.reservation?.gstNumber || folioToPrint.guest?.gstNumber || '';

      const hotelBillPayload = {
        invoiceNo: storedInvoiceNo || (folioToPrint as any).invoiceNo || `INV-${folioToPrint.folioNo.replace(/\D/g, '') || Date.now()}`,
        folioNo: folioToPrint.folioNo,
        guestName: `${folioToPrint.guest.firstName} ${folioToPrint.guest.lastName || ''}`.trim(),
        guestGstin: guestGstin || undefined,
        guestCompany: folioToPrint.reservation?.companyName || folioToPrint.guest?.companyName || undefined,
        hotelGstin: propertyGstin,
        placeOfSupply: gstDetails.placeOfSupply,
        roomNumber: `Room ${roomNum}`,
        checkIn: folioToPrint.reservation?.arrivalDate ? new Date(folioToPrint.reservation.arrivalDate).toLocaleDateString('en-GB') : '',
        checkOut: folioToPrint.reservation?.departureDate ? new Date(folioToPrint.reservation.departureDate).toLocaleDateString('en-GB') : '',
        subtotal: gstDetails.totalTaxable || (folioToPrint.totalCharges - gstDetails.grandTax),
        taxAmount: gstDetails.grandTax,
        grandTotal: folioToPrint.totalCharges,
        totalPayments: folioToPrint.totalPayments,
        closingBalance: folioToPrint.closingBalance,
        taxInWords: gstDetails.taxInWords,
        gstRows: gstDetails.rows.map((r) => ({
          sac: r.sac,
          category: r.category,
          taxable: r.taxableAmount,
          cgstRate: r.cgstRate,
          cgstAmt: r.cgstAmount,
          sgstRate: r.sgstRate,
          sgstAmt: r.sgstAmount,
          igstRate: r.igstRate,
          igstAmt: r.igstAmount,
          totalTax: r.totalTax,
        })),
        items: itemsForPrinter.length > 0 ? itemsForPrinter : [
          { description: 'Room Stay & Charges', quantity: 1, amount: folioToPrint.totalCharges }
        ],
      };

      if (getSavedPaperSize() === 'A4') {
        setAutoPrintModal(true);
        return;
      }

      const res = await fetch('/api/print', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotelBill: hotelBillPayload,
          property: {
            id: prop?.id,
            name: prop?.name || prop?.brandName || 'HOTEL',
            address: prop?.address,
            phone: prop?.phone,
            taxDetails: prop?.taxDetails,
          },
        }),
      });

      const printResult = await res.json().catch(() => ({}));
      if (res.ok && printResult.success) {
        toast.success('✅ Bill printed on connected printer!', { id: 'checkout-bill-print' });
      } else {
        toast.info('Opening A4 / browser print...', { id: 'checkout-bill-print' });
        setAutoPrintModal(true);
      }
    } catch (err: any) {
      console.warn('Auto print failed:', err);
      toast.info('Opening A4 / browser print...', { id: 'checkout-bill-print' });
      setAutoPrintModal(true);
    }
  }, []);

  // Handle final checkout
  const handleCheckout = async (dueApproval?: { reason: string }) => {
    if (!folio || !checkInId) return;

    const isSplit = paymentMode === 'SPLIT';
    const splitCashNum = Number(splitCash || 0);
    const splitOnlineNum = Number(splitOnline || 0);
    const finalAmount = isSplit ? splitCashNum + splitOnlineNum : Number(paymentAmount || 0);

    setSubmitting(true);
    try {
      const res = await fetch('/api/hotel/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checkInId, // use URL param directly — most reliable
          paymentAmount: finalAmount,
          paymentMode,
          splitPayment: isSplit ? {
            cashAmount: splitCashNum,
            onlineAmount: splitOnlineNum,
            onlineMethod: splitOnlineMethod,
          } : undefined,
          sendWhatsAppBill,
          ...(dueApproval ? { allowDue: true, dueReason: dueApproval.reason } : {}),
        }),
      });
      const data = await res.json();

      if (!data.success && data.requiresDueApproval) {
        // Server refused: money still due (amount includes automatic GST)
        if (data.canApproveDue) {
          const reason = window.prompt(
            `₹${Number(data.dueAmount || 0).toLocaleString('en-IN')} is still due.\n\nTo check out anyway (e.g. bill to company / pay later), type the reason. Cancel to go back and collect payment.`,
            ''
          );
          if (reason && reason.trim().length >= 3) {
            setSubmitting(false);
            return handleCheckout({ reason: reason.trim() });
          }
        } else {
          toast.error(data.message || 'Payment still due');
        }
        setPaymentAmount(String(data.amountToCollect ?? data.dueAmount ?? ''));
        await loadFolio();
        return;
      }

      if (data.success && data.data?.groupBillOpen) {
        // Other rooms of this booking are still in-house: no invoice yet
        toast.success(data.message || 'Room released. The booking bill stays open.');
        setCheckedOut(true);
        await loadFolio();
        return;
      }

      if (data.success) {
        toast.success('Guest checked out successfully! Room released.');
        setCheckedOut(true);
        const storedInvoiceNo: string | null = data.data?.invoice?.invoiceNo || null;
        setIssuedInvoiceNo(storedInvoiceNo);

        // Update folio state with final settlement details
        const updatedTotalPayments = (folio.totalPayments || 0) + finalAmount;
        const updatedClosingBalance = Number(data.data?.closingBalance ?? Math.max(0, (folio.totalCharges || 0) - updatedTotalPayments));
        if (data.data?.overpaid > 0) toast.info(`Return ₹${data.data.overpaid} to the guest (paid more than the bill).`);
        const updatedFolio: FolioDetail = {
          ...folio,
          status: 'CLOSED' as const,
          totalPayments: updatedTotalPayments,
          closingBalance: updatedClosingBalance,
          transactions: [
            ...folio.transactions,
            ...(finalAmount > 0 ? [{
              id: 'checkout-payment',
              txnType: 'CREDIT' as const,
              sourceModule: paymentMode,
              description: `Payment at Checkout (${paymentMode})`,
              debitAmount: 0,
              creditAmount: finalAmount,
              taxAmount: 0,
              netAmount: finalAmount,
              txnDate: new Date().toISOString(),
            }] : []),
          ],
        };

        setFolio(updatedFolio);
        setAutoPrintModal(false);
        setShowReceipt(true);

        // 🖨️ Auto-print immediately on Collect & Checkout!
        printHotelBill(updatedFolio, storedInvoiceNo);
      } else {
        toast.error(data.message || 'Checkout failed');
      }
    } catch {
      toast.error('Connection error during checkout');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Derived values ──────────────────────────────────────────────────────────
  const room =
    folio?.reservation?.rooms?.[0]?.room ||
    (folio?.reservation?.checkIns?.[0] as any)?.room ||
    (folio as any)?.room ||
    { roomNumber: '101' };
  const nights =
    folio?.reservation
      ? nightsBetween(folio.reservation.arrivalDate, folio.reservation.departureDate)
      : 0;
  const dueBalance = folio ? Math.max(0, folio.closingBalance) : 0;
  const gstinBlocksCheckout = (folio as any)?.billing?.supplierGstinConfigured === false && ((folio as any)?.billing?.tax || 0) > 0;
  const isSettled = dueBalance <= 0;
  const activeCheckIn = folio?.reservation?.checkIns?.[0];

  // ── Discount-related derived values ────────────────────────────────────────
  const discountTxns = folio?.transactions?.filter((t: any) => t.sourceModule === 'DISCOUNT') || [];
  const existingDiscountAmount = discountTxns.reduce((sum: number, t: any) => sum + (Number(t.creditAmount) || 0), 0);
  const discountValueNum = Number(discountValue) || 0;
  const previewDiscountAmount = discountValueNum > 0
    ? (discountType === 'PERCENTAGE'
      ? Math.round((folio?.totalCharges ?? 0) * discountValueNum) / 100
      : discountValueNum)
    : 0;

  // ── Apply Discount Handler ──────────────────────────────────────────────────
  const handleApplyDiscount = async (overrideApprovedId?: string) => {
    if (!folio || discountValueNum <= 0) return;

    const discAmt = discountType === 'PERCENTAGE'
      ? Math.round((folio.totalCharges) * discountValueNum) / 100
      : discountValueNum;

    if (discAmt <= 0) {
      toast.error('Discount amount must be greater than ₹0');
      return;
    }

    const effectivePercent = folio.totalCharges > 0 ? (discAmt / folio.totalCharges) * 100 : 0;
    const selectedStaff = authorizedStaffList.find((s) => s.id === selectedDiscountStaffId);
    const coveredByStaffPermission =
      Boolean(selectedStaff) &&
      selectedStaff!.maxDiscountPercent > 0 &&
      effectivePercent <= selectedStaff!.maxDiscountPercent;

    const isApprovalNeeded =
      !coveredByStaffPermission &&
      discountSettings.discountApprovalEnabled &&
      (discAmt > discountSettings.maxStaffDiscountAmount || effectivePercent > discountSettings.maxStaffDiscountPercent);

    if (isApprovalNeeded && !overrideApprovedId && !approvedDiscountId) {
      setShowDiscountApprovalModal(true);
      toast.info(
        `Discount of ₹${discAmt.toFixed(0)} (${effectivePercent.toFixed(1)}%) requires Admin Approval or Manager PIN.`
      );
      return;
    }

    setApplyingDiscount(true);
    try {
      // Remove existing discount first if any
      if (discountPosted || discountTxns.length > 0) {
        await fetch(`/api/hotel/folios?folioId=${folio.id}&sourceModule=DISCOUNT`, {
          method: 'DELETE',
        });
      }

      const activeAppId = overrideApprovedId || approvedDiscountId;
      const approvalBadge = activeAppId ? ' [Authorized]' : '';
      const staffBadge = selectedStaff ? ` [By: ${selectedStaff.name}]` : '';

      const label = discountType === 'PERCENTAGE'
        ? `Discount @${discountValueNum}%${discountReason ? ` — ${discountReason}` : ''}${staffBadge}${approvalBadge}`
        : `Discount ₹${discAmt.toFixed(0)}${discountReason ? ` — ${discountReason}` : ''}${staffBadge}${approvalBadge}`;

      const res = await fetch('/api/hotel/folios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          folioId: folio.id,
          txnType: 'CREDIT',
          description: label,
          amount: discAmt,
          sourceModule: 'DISCOUNT',
          discountApprovalId: activeAppId || undefined,
          discountStaffId: selectedStaff?.id,
        }),
      });
      const data = await res.json();
      if (data.success) {
        if (selectedStaff) {
          fetch('/api/hotel/staff-discount-permissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'LOG_USAGE',
              staffId: selectedStaff.id,
              folioId: folio.id,
              guestName: folio?.guest ? `${folio.guest.firstName || ''} ${folio.guest.lastName || ''}`.trim() || 'Guest' : 'Guest',
              roomNumber: folio?.reservation?.rooms?.[0]?.room?.roomNumber || '',
              discountAmount: discAmt,
              discountPercent: Math.round(effectivePercent * 10) / 10,
              reason: discountReason,
            }),
          }).catch(() => {});
        }
        toast.success(`Discount of ₹${discAmt.toFixed(0)} applied to folio!`);
        setDiscountPosted(true);
        setShowDiscountForm(false);
        setApprovedDiscountId(null);
        setSelectedDiscountStaffId('');
        await loadFolio();
      } else {
        toast.error(data.message || 'Failed to apply discount');
      }
    } catch {
      toast.error('Connection error applying discount');
    } finally {
      setApplyingDiscount(false);
    }
  };

  const handleRemoveDiscount = async () => {
    if (!folio) return;
    setApplyingDiscount(true);
    try {
      await fetch(`/api/hotel/folios?folioId=${folio.id}&sourceModule=DISCOUNT`, {
        method: 'DELETE',
      });
      toast.success('Discount removed from bill');
      setDiscountPosted(false);
      setDiscountValue('');
      setDiscountReason('');
      setShowDiscountForm(false);
      await loadFolio();
    } catch {
      toast.error('Failed to remove discount');
    } finally {
      setApplyingDiscount(false);
    }
  };

  // Departmental Orders & Charges
  const posOrdersList = folio?.posOrders || [];
  const laundryList = folio?.laundryRequests || [];
  const spaList = folio?.spaBookings || [];
  // E2E-09: only charges belong here. Payments and advances (credit lines, e.g. sourceModule HMS)
  // were listed as "₹0 Folio Debit"; room rent and POS lines are shown in their own sections.
  const otherTxns = folio?.transactions?.filter(
    (t: any) => (t.txnType === 'DEBIT' || Number(t.debitAmount) > 0)
      && !['ROOM_CHARGES', 'ROOM_RENT', 'NIGHT_AUDIT', 'ROOM', 'POS', 'POS_ORDER', 'ROOM_SERVICE', 'GST', 'PAYMENT', 'CASH', 'UPI', 'CARD', 'ONLINE', 'BANK_TRANSFER', 'SPLIT', 'DISCOUNT', 'INVOICE_REFUND'].includes(t.sourceModule)
  ) || [];

  const totalPosSpend = posOrdersList.reduce((s: number, o: any) => s + (Number(o.grandTotal) || 0), 0);
  const totalLaundrySpend = laundryList.reduce((s: number, l: any) => s + (Number(l.amount) || 0), 0);
  const totalSpaSpend = spaList.reduce((s: number, sp: any) => s + (Number(sp.totalAmount || sp.amount) || 0), 0);
  const totalOtherSpend = otherTxns.reduce((s: number, ot: any) => s + (Number(ot.debitAmount) || 0), 0);

  const mappedReservation: ReservationItem | null = folio ? {
    id: folio.reservation.id,
    guestId: folio.guestId,
    guestName: `${folio.guest.firstName} ${folio.guest.lastName || ''}`.trim(),
    guestFirstName: folio.guest.firstName,
    guestLastName: folio.guest.lastName || undefined,
    guestMobile: folio.guest.mobile || undefined,
    guestEmail: folio.guest.email || undefined,
    guestAddress: folio.guest.address || undefined,
    guestIdType: folio.guest.idType || undefined,
    guestIdNumber: folio.guest.idNumber || undefined,
    guestNationality: folio.guest.nationality || undefined,
    companyName: folio.reservation.companyName || folio.guest.companyName || undefined,
    gstNumber: folio.reservation.gstNumber || folio.guest.gstNumber || undefined,
    reservationNumber: folio.reservation.bookingNo,
    unitNumber: room?.roomNumber || '—',
    roomTypeName: folio.reservation.roomType?.name || 'Standard Room',
    status: activeCheckIn?.status || 'CHECKED_IN',
    arrivalDate: folio.reservation.arrivalDate,
    departureDate: folio.reservation.departureDate,
    nights: nights,
    adults: folio.reservation.adults,
    children: folio.reservation.children,
    totalAmount: folio.totalCharges,
    advanceAmount: folio.totalPayments,
    dueAmount: folio.closingBalance,
  } : null;

  const openPosSlip = (order: any) => {
    setActiveSlip({
      type: 'POS',
      title: `Restaurant Bill #${order.orderNo}`,
      hotelName: folio?.reservation?.property?.name || 'HOTEL RESORT',
      roomNumber: room?.roomNumber,
      guestName: `${folio?.guest?.firstName || ''} ${folio?.guest?.lastName || ''}`.trim(),
      referenceNo: order.orderNo,
      date: new Date(order.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
      status: 'CHARGED TO ROOM',
      outletName: order.outlet?.name || 'Restaurant & Dining',
      items: order.items?.map((it: any) => ({
        name: it.product?.name || 'Item',
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        totalAmount: it.totalAmount,
        isVeg: it.product?.isVeg,
      })) || [],
      subtotal: (order.grandTotal || 0) - (order.taxAmount || 0),
      taxAmount: order.taxAmount || 0,
      grandTotal: order.grandTotal || 0,
    });
  };

  const openLaundrySlip = (req: any) => {
    setActiveSlip({
      type: 'LAUNDRY',
      title: `Laundry Slip #${req.id.slice(-6).toUpperCase()}`,
      hotelName: folio?.reservation?.property?.name || 'HOTEL RESORT',
      roomNumber: req.roomNumber || room?.roomNumber,
      guestName: req.guestName || `${folio?.guest?.firstName || ''} ${folio?.guest?.lastName || ''}`.trim(),
      referenceNo: req.id.slice(-6).toUpperCase(),
      date: new Date(req.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
      status: req.status || 'DELIVERED',
      itemsCount: req.itemsCount,
      itemsDetail: req.itemsDetail || req.notes || 'In-House Laundry & Dry Cleaning Service',
      collectedAt: req.collectedAt,
      deliveredAt: req.deliveredAt,
      subtotal: req.amount || 0,
      taxAmount: 0,
      grandTotal: req.amount || 0,
    });
  };

  const openSpaSlip = (booking: any) => {
    setActiveSlip({
      type: 'SPA',
      title: `Spa Voucher #${booking.bookingNo}`,
      hotelName: folio?.reservation?.property?.name || 'HOTEL RESORT',
      roomNumber: room?.roomNumber,
      guestName: booking.guestName || `${folio?.guest?.firstName || ''} ${folio?.guest?.lastName || ''}`.trim(),
      referenceNo: booking.bookingNo,
      date: new Date(booking.scheduledAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
      status: booking.status || 'COMPLETED',
      spaName: booking.spa?.name || 'Wellness Spa Center',
      serviceName: booking.service?.name || 'Spa Service',
      duration: booking.duration,
      therapistName: booking.therapist?.name,
      subtotal: booking.amount || 0,
      taxAmount: booking.taxAmount || 0,
      grandTotal: booking.totalAmount || booking.amount || 0,
    });
  };

  // ── Loading ──────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-4">
        <div className="relative w-12 h-12">
          <div className="absolute inset-0 border-4 border-orange-500/20 rounded-full" />
          <div className="absolute inset-0 border-4 border-t-orange-500 rounded-full animate-spin" />
        </div>
        <p className="text-slate-500 text-xs font-bold uppercase tracking-widest animate-pulse">
          Loading folio…
        </p>
      </div>
    );
  }

  if (!folio) {
    return (
      <div className="text-center py-24">
        <AlertTriangle size={40} className="text-red-500 mx-auto mb-3" />
        <p className="text-red-400 font-bold">Folio not found for this check-in</p>
        <button
          onClick={() => router.push('/hotel/checkout')}
          className="mt-4 px-4 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold cursor-pointer"
        >
          ← Back to Checkouts
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <Toaster position="top-right" richColors closeButton />

      {/* User Requested: Booking Details Modal */}
      {showBookingModal && (
        <BookingDetailModal
          isOpen={showBookingModal}
          folio={folio}
          nights={nights}
          onClose={() => setShowBookingModal(false)}
          onPrintGrc={() => {
            setShowBookingModal(false);
            setShowGrcModal(true);
          }}
          onPrintBill={() => {
            setShowBookingModal(false);
            setAutoPrintModal(false);
            setShowReceipt(true);
          }}
        />
      )}

      {/* User Requested: Guest Registration Card (GRC) / Stay Voucher Modal */}
      {showGrcModal && mappedReservation && (
        <GuestRegistrationCardModal
          isOpen={showGrcModal}
          reservation={mappedReservation}
          property={{
            name: folio.reservation?.property?.name || 'Hotel Resort',
            address: folio.reservation?.property?.address || undefined,
            city: folio.reservation?.property?.city || undefined,
            state: folio.reservation?.property?.state || undefined,
            country: folio.reservation?.property?.country || undefined,
            pinCode: folio.reservation?.property?.pinCode || undefined,
            phone: folio.reservation?.property?.phone || undefined,
            taxDetails: folio.reservation?.property?.taxDetails || undefined,
            currency: '₹',
          }}
          onClose={() => setShowGrcModal(false)}
        />
      )}

      {/* User Requested: Departmental Bill Slip Modal (Restaurant, Laundry, Spa) */}
      {activeSlip && (
        <DepartmentalSlipModal
          isOpen={Boolean(activeSlip)}
          data={activeSlip}
          onClose={() => setActiveSlip(null)}
        />
      )}

      {/* Receipt Modal */}
      {showReceipt && (
        <ReceiptModal
          folio={folio}
          nights={nights}
          invoiceNo={issuedInvoiceNo || (folio as any)?.invoiceNo || undefined}
          autoPrint={autoPrintModal}
          onClose={() => {
            setShowReceipt(false);
            if (checkedOut) router.push('/hotel/checkout');
          }}
        />
      )}

      {/* Edit Invoice Item Popup Modal */}
      {editingTxn && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => !savingTxnEdit && setEditingTxn(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#0f172a] border border-slate-700/80 shadow-2xl overflow-hidden text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/70">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center text-indigo-300">
                  <Pencil size={15} />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">Edit Invoice Item</h3>
                  <p className="text-[11px] text-slate-400">
                    {editingTxn.sourceModule || 'FOLIO'} · {editingTxn.debitAmount > 0 || editingTxn.txnType === 'DEBIT' ? 'Charge (Debit)' : 'Payment / Credit'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={savingTxnEdit}
                onClick={() => setEditingTxn(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveEditTxn} className="p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                  Item Description
                </label>
                <input
                  type="text"
                  value={editTxnDesc}
                  onChange={(e) => setEditTxnDesc(e.target.value)}
                  placeholder="Enter item description"
                  required
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                  Amount (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={editTxnAmount}
                  onChange={(e) => setEditTxnAmount(e.target.value)}
                  required
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-base font-black text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-800">
                <button
                  type="button"
                  disabled={savingTxnEdit}
                  onClick={() => setEditingTxn(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTxnEdit}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black flex items-center gap-1.5 shadow-lg shadow-indigo-600/25 transition-all cursor-pointer disabled:opacity-50"
                >
                  {savingTxnEdit ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Discount Approval Modal */}
      <PosDiscountApprovalModal
        isOpen={showDiscountApprovalModal}
        onClose={() => setShowDiscountApprovalModal(false)}
        billAmount={folio?.totalCharges || 0}
        discountType={discountType}
        discountValue={discountValueNum}
        discountAmount={previewDiscountAmount}
        maxAllowedPercent={discountSettings.maxStaffDiscountPercent}
        maxAllowedAmount={discountSettings.maxStaffDiscountAmount}
        referenceTitle={`Folio #${folio?.folioNo || checkInId} (${folio?.guest?.firstName || 'Guest'} - Room ${room?.roomNumber || '—'})`}
        propertyCode={folio?.reservation?.property?.code || undefined}
        source="HOTEL_FOLIO"
        onApproved={(app) => {
          setApprovedDiscountId(app.id);
          setShowDiscountApprovalModal(false);
          handleApplyDiscount(app.id);
        }}
      />

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <button
            onClick={() => router.push('/hotel/checkout')}
            className="w-9 h-9 rounded-xl bg-slate-800/60 border border-slate-700/50 flex items-center justify-center text-slate-400 hover:text-white transition-all cursor-pointer"
          >
            <ArrowLeft size={16} />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <DoorOpen className="text-orange-400" size={20} />
              <h1 className="text-xl font-black text-white tracking-tight">Guest Checkout</h1>
              {checkedOut && (
                <span className="flex items-center gap-1 text-[10px] font-black text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20">
                  <CheckCircle2 size={10} /> CHECKED OUT
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 font-bold mt-0.5">
              Folio {folio.folioNo} · Booking #{folio.reservation.bookingNo}
            </p>
          </div>
        </div>

        {/* User Requested Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          {(folio.status === 'CLOSED' || (folio.reservation as any)?.status === 'CHECKED_OUT') && (
            <button
              type="button"
              disabled={reCheckingIn}
              onClick={handleReCheckIn}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-300 text-xs font-black transition-all shadow-sm active:scale-95 cursor-pointer disabled:opacity-50"
              title="Undo accidental checkout and re-check in guest"
            >
              {reCheckingIn ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
              <span>Re-Check-In (Undo Checkout)</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowBookingModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700/60 text-slate-200 text-xs font-bold transition-all shadow-sm active:scale-95 cursor-pointer"
            title="View complete booking voucher & stay details"
          >
            <Eye size={13} className="text-orange-400" /> View Booking
          </button>
          <button
            type="button"
            onClick={() => setShowGrcModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700/60 text-slate-200 text-xs font-bold transition-all shadow-sm active:scale-95 cursor-pointer"
            title="Print Guest Registration Card / Stay Document"
          >
            <Printer size={13} className="text-indigo-400" /> Print GRC / Voucher
          </button>
          <button
            type="button"
            onClick={() => {
              setAutoPrintModal(false);
              setShowReceipt(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-black shadow-md shadow-violet-900/20 active:scale-95 transition-all cursor-pointer"
            title="Preview or print hotel folio invoice"
          >
            <Receipt size={13} /> View / Print Bill
          </button>
        </div>
      </div>

      {/* ── Main Grid ──────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* LEFT: Folio Ledger & Departmental Bills (2 cols) */}
        <div className="xl:col-span-2 space-y-5">
          {/* Guest + Stay Summary Card */}
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/60">
            <div className="flex items-start justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-orange-500/15 flex items-center justify-center font-black text-xl text-orange-400">
                  {(folio.guest.firstName || 'G')[0]}
                </div>
                <div>
                  <p className="font-black text-white text-base">
                    {folio.guest.firstName} {folio.guest.lastName}
                  </p>
                  {folio.guest.mobile && (
                    <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                      <Phone size={10} /> {folio.guest.mobile}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowBookingModal(true)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-300 transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <Eye size={10} className="text-orange-400" /> Booking #{folio.reservation.bookingNo}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-slate-800/50 border border-slate-700/30 text-center">
                <Bed size={14} className="text-slate-500 mx-auto mb-1" />
                <p className="text-lg font-black text-white">{room?.roomNumber || '—'}</p>
                <p className="text-[9px] text-slate-600 font-bold">Room</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-800/50 border border-slate-700/30 text-center">
                <CalendarDays size={14} className="text-slate-500 mx-auto mb-1" />
                <p className="text-lg font-black text-white">{nights}</p>
                <p className="text-[9px] text-slate-600 font-bold">Night{nights !== 1 ? 's' : ''}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-800/50 border border-slate-700/30 text-center">
                <Clock size={14} className="text-slate-500 mx-auto mb-1" />
                <p className="text-xs font-black text-white">{fmtDate(folio.reservation.arrivalDate)}</p>
                <p className="text-[9px] text-slate-600 font-bold">Check-in</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-800/50 border border-slate-700/30 text-center">
                <DoorOpen size={14} className="text-slate-500 mx-auto mb-1" />
                <p className="text-xs font-black text-white">{fmtDate(folio.reservation.departureDate)}</p>
                <p className="text-[9px] text-slate-600 font-bold">Check-out</p>
              </div>
            </div>
          </div>

          {/* User Requested: Departmental Bills & In-Room Services (Restaurant, Laundry, Spa, Extra) */}
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/60 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Receipt className="text-violet-400" size={16} />
                <h3 className="font-black text-white text-sm">Departmental Bills & In-House Services</h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-500/30 text-violet-300">
                  {posOrdersList.length + laundryList.length + spaList.length + otherTxns.length} Total Bills
                </span>
              </div>
              <span className="text-xs font-black text-amber-300 bg-amber-500/10 px-2.5 py-1 rounded-xl border border-amber-500/20">
                Total Dept Charges: {fmt(totalPosSpend + totalLaundrySpend + totalSpaSpend + totalOtherSpend)}
              </span>
            </div>

            {/* Department Quick Filter Tabs */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
              <button
                type="button"
                onClick={() => setDeptTab('ALL')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                  deptTab === 'ALL'
                    ? 'bg-violet-600 text-white shadow-md'
                    : 'bg-slate-800/60 text-slate-400 hover:text-white border border-slate-700/40'
                }`}
              >
                All Bills ({posOrdersList.length + laundryList.length + spaList.length + otherTxns.length})
              </button>
              <button
                type="button"
                onClick={() => setDeptTab('POS')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                  deptTab === 'POS'
                    ? 'bg-amber-600 text-white shadow-md'
                    : 'bg-slate-800/60 text-slate-400 hover:text-white border border-slate-700/40'
                }`}
              >
                <UtensilsCrossed size={12} /> Restaurant & KOT ({posOrdersList.length}) · {fmt(totalPosSpend)}
              </button>
              <button
                type="button"
                onClick={() => setDeptTab('LAUNDRY')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                  deptTab === 'LAUNDRY'
                    ? 'bg-sky-600 text-white shadow-md'
                    : 'bg-slate-800/60 text-slate-400 hover:text-white border border-slate-700/40'
                }`}
              >
                <Shirt size={12} /> Laundry ({laundryList.length}) · {fmt(totalLaundrySpend)}
              </button>
              <button
                type="button"
                onClick={() => setDeptTab('SPA')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                  deptTab === 'SPA'
                    ? 'bg-purple-600 text-white shadow-md'
                    : 'bg-slate-800/60 text-slate-400 hover:text-white border border-slate-700/40'
                }`}
              >
                <Sparkles size={12} /> Spa & Wellness ({spaList.length}) · {fmt(totalSpaSpend)}
              </button>
              {otherTxns.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDeptTab('OTHER')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                    deptTab === 'OTHER'
                      ? 'bg-slate-700 text-white shadow-md'
                      : 'bg-slate-800/60 text-slate-400 hover:text-white border border-slate-700/40'
                  }`}
                >
                  Other Add-ons ({otherTxns.length}) · {fmt(totalOtherSpend)}
                </button>
              )}
            </div>

            {/* List Content */}
            <div className="space-y-2.5">
              {/* POS Orders */}
              {(deptTab === 'ALL' || deptTab === 'POS') && posOrdersList.map((order) => (
                <div
                  key={order.id}
                  className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 hover:border-amber-500/30 transition-all flex items-center justify-between flex-wrap gap-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                      <UtensilsCrossed size={16} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-black text-white text-xs">
                          {order.outlet?.name || 'Restaurant & Dining'} — Bill #{order.orderNo}
                        </span>
                        <span className="text-[9px] px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 font-bold">
                          Room Charge
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {new Date(order.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} · {order.items.length} dish{order.items.length !== 1 ? 'es' : ''} ({order.items.map((i: any) => `${i.quantity}x ${i.product?.name || 'Item'}`).join(', ').slice(0, 45)}{order.items.length > 2 ? '…' : ''})
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <span className="text-sm font-black text-amber-400 block">{fmt(order.grandTotal)}</span>
                      {order.taxAmount > 0 && (
                        <span className="text-[9px] text-slate-500">incl. {fmt(order.taxAmount)} tax</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openPosSlip(order)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700/60 text-slate-200 text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                        title="View KOT / Bill Details"
                      >
                        <Eye size={11} className="text-amber-400" /> View
                      </button>
                      <button
                        type="button"
                        onClick={() => openPosSlip(order)}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/30 text-amber-300 text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                        title="Print Restaurant Bill Slip"
                      >
                        <Printer size={11} /> Print
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              {/* Laundry Requests */}
              {(deptTab === 'ALL' || deptTab === 'LAUNDRY') && laundryList.map((req: any) => (
                <div
                  key={req.id}
                  className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 hover:border-sky-500/30 transition-all flex items-center justify-between flex-wrap gap-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
                      <Shirt size={16} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-black text-white text-xs">
                          Laundry Slip #{req.id.slice(-6).toUpperCase()}
                        </span>
                        <span className="text-[9px] px-2 py-0.5 rounded-full bg-sky-500/10 border border-sky-500/20 text-sky-300 font-bold uppercase">
                          {req.status}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {req.itemsCount} piece(s) · {req.itemsDetail || req.notes || 'Washing & Dry Clean'} · {new Date(req.createdAt).toLocaleDateString('en-GB')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <span className="text-sm font-black text-sky-400 block">{fmt(req.amount)}</span>
                      <span className="text-[9px] text-slate-500">Room {req.roomNumber}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openLaundrySlip(req)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700/60 text-slate-200 text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                      >
                        <Eye size={11} className="text-sky-400" /> View
                      </button>
                      <button
                        type="button"
                        onClick={() => openLaundrySlip(req)}
                        className="px-2.5 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/30 text-sky-300 text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                      >
                        <Printer size={11} /> Print
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              {/* Spa Bookings */}
              {(deptTab === 'ALL' || deptTab === 'SPA') && spaList.map((spa: any) => (
                <div
                  key={spa.id}
                  className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 hover:border-purple-500/30 transition-all flex items-center justify-between flex-wrap gap-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400 shrink-0">
                      <Sparkles size={16} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-black text-white text-xs">
                          {spa.service?.name || 'Spa Service'} — #{spa.bookingNo}
                        </span>
                        <span className="text-[9px] px-2 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-300 font-bold">
                          {spa.status}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {spa.duration ? `${spa.duration} Mins · ` : ''}{spa.therapist?.name ? `Therapist: ${spa.therapist.name} · ` : ''}{new Date(spa.scheduledAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <span className="text-sm font-black text-purple-400 block">{fmt(spa.totalAmount || spa.amount)}</span>
                      <span className="text-[9px] text-slate-500">{spa.paymentStatus || 'Charged'}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openSpaSlip(spa)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700/60 text-slate-200 text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                      >
                        <Eye size={11} className="text-purple-400" /> View
                      </button>
                      <button
                        type="button"
                        onClick={() => openSpaSlip(spa)}
                        className="px-2.5 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-purple-300 text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                      >
                        <Printer size={11} /> Print
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              {/* Other Departmental Debits (Minibar, Room Service, etc.) */}
              {(deptTab === 'ALL' || deptTab === 'OTHER') && otherTxns.map((t: any) => (
                <div
                  key={t.id}
                  className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 hover:border-slate-700 transition-all flex items-center justify-between flex-wrap gap-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 shrink-0">
                      <ShoppingBag size={16} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-black text-white text-xs">{t.description || t.sourceModule}</span>
                        <span className="text-[9px] px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-400 font-bold uppercase">
                          {t.sourceModule}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        Posted on {fmtDate(t.txnDate)} · Room Charge Debit
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <span className="text-sm font-black text-red-400 block">{fmt(t.debitAmount)}</span>
                      <span className="text-[9px] text-slate-500">Folio Debit</span>
                    </div>
                    {folio.status === 'OPEN' && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleStartEditTxn(t)}
                          title="Edit item"
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-indigo-500/20 text-slate-400 hover:text-indigo-300 border border-slate-700 transition-colors cursor-pointer"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          disabled={deletingTxnId === t.id}
                          onClick={() => handleRemoveTxn(t)}
                          title="Remove item"
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-500/20 text-slate-400 hover:text-red-400 border border-slate-700 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {deletingTxnId === t.id ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {/* Empty state when no orders in selected tab */}
              {((deptTab === 'ALL' && posOrdersList.length === 0 && laundryList.length === 0 && spaList.length === 0 && otherTxns.length === 0) ||
                (deptTab === 'POS' && posOrdersList.length === 0) ||
                (deptTab === 'LAUNDRY' && laundryList.length === 0) ||
                (deptTab === 'SPA' && spaList.length === 0) ||
                (deptTab === 'OTHER' && otherTxns.length === 0)) && (
                <div className="py-8 text-center border border-dashed border-slate-800/80 rounded-2xl">
                  <Receipt size={24} className="mx-auto text-slate-600 mb-1.5" />
                  <p className="text-xs font-bold text-slate-400">No departmental bills found for this category</p>
                  <p className="text-[10px] text-slate-600 mt-0.5">Only room stay & taxes are currently posted to this folio</p>
                </div>
              )}
            </div>
          </div>

          {/* Corporate / Guest GST (B2B Invoice) Card */}
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/60">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Building2 size={16} className="text-amber-400" />
                <h3 className="font-black text-white text-sm">Guest / Corporate GST Billing (B2B Tax Invoice)</h3>
              </div>
              {(gstNumber || companyName) && (
                <span className="text-[10px] font-black text-amber-400 bg-amber-500/10 px-2.5 py-0.5 rounded-full border border-amber-500/20">
                  B2B Tax Invoice
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mb-4">
              Add the guest&apos;s Company Name and GST Number (GSTIN) here to issue a B2B Tax Invoice under their GSTIN.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                  Company / Business Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Acme Enterprises Pvt Ltd"
                  value={companyName}
                  onChange={(e) => {
                    setCompanyName(e.target.value);
                    setGstInfoSaved(false);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-800/60 border border-slate-700/40 text-white font-medium text-xs focus:outline-none focus:border-amber-500/50"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                  Guest GSTIN (GST Number)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 07AAAAA0000A1Z5"
                  maxLength={15}
                  value={gstNumber}
                  onChange={(e) => {
                    setGstNumber(e.target.value.toUpperCase());
                    setGstInfoSaved(false);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-800/60 border border-slate-700/40 text-amber-300 font-mono font-bold text-xs uppercase focus:outline-none focus:border-amber-500/50"
                />
              </div>
            </div>

            <div className="mb-3">
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
                Billing Address (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. 123 Business Park, New Delhi - 110001"
                value={billingAddress}
                onChange={(e) => {
                  setBillingAddress(e.target.value);
                  setGstInfoSaved(false);
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-800/60 border border-slate-700/40 text-white font-medium text-xs focus:outline-none focus:border-amber-500/50"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[10px] text-slate-500 font-medium">
                {gstNumber ? `✓ Recipient GSTIN: ${gstNumber} will be printed on the invoice` : 'Adding a GST number will generate a B2B Tax Invoice'}
              </span>
              <button
                type="button"
                onClick={handleSaveGstInfo}
                disabled={savingGstInfo || (!gstNumber && !companyName)}
                className="px-3.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                {savingGstInfo ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
                {savingGstInfo ? 'Saving…' : gstInfoSaved ? 'GST Details Saved' : 'Save GST Details'}
              </button>
            </div>
          </div>

          {/* Folio Transactions Table */}
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/60">
            <div className="flex items-center gap-2 mb-4">
              <Receipt size={14} className="text-orange-400" />
              <h3 className="font-black text-white text-sm">Folio Ledger</h3>
              <span className="ml-auto text-[10px] text-slate-600 font-bold">
                {folio.transactions.length} entries
              </span>
            </div>

            {folio.transactions.length === 0 ? (
              <p className="text-slate-500 text-xs text-center py-6">No transactions recorded</p>
            ) : (
              <div className="space-y-1">
                {/* Header */}
                <div className={`grid ${folio.status === 'OPEN' ? 'grid-cols-[1fr_2fr_auto_auto_auto]' : 'grid-cols-[1fr_2fr_auto_auto]'} gap-2 px-3 py-1.5 text-[10px] font-black text-slate-600 uppercase tracking-wider`}>
                  <span>Date</span>
                  <span>Description</span>
                  <span className="text-right">Charges</span>
                  <span className="text-right">Payments</span>
                  {folio.status === 'OPEN' && <span className="text-right">Actions</span>}
                </div>
                {/* Rows */}
                {folio.transactions.map((txn) => (
                  <div
                    key={txn.id}
                    className={`grid ${folio.status === 'OPEN' ? 'grid-cols-[1fr_2fr_auto_auto_auto]' : 'grid-cols-[1fr_2fr_auto_auto]'} gap-2 px-3 py-2 rounded-xl items-center transition-colors ${
                      txn.sourceModule === 'GST'
                        ? 'bg-amber-500/5 border border-amber-500/10'
                        : 'hover:bg-slate-800/30'
                    }`}
                  >
                    <span className="text-[10px] text-slate-600 font-semibold">
                      {fmtDate(txn.txnDate)}
                    </span>
                    <div>
                      <p className="text-xs text-slate-300 font-semibold">{txn.description}</p>
                      <p className={`text-[9px] font-bold ${txn.sourceModule === 'GST' ? 'text-amber-500' : 'text-slate-600'}`}>
                        {txn.sourceModule}
                      </p>
                    </div>
                    <span className="text-xs font-bold text-right text-red-400">
                      {txn.debitAmount > 0 ? fmt(txn.debitAmount) : '—'}
                    </span>
                    <span className="text-xs font-bold text-right text-emerald-400">
                      {txn.creditAmount > 0 ? fmt(txn.creditAmount) : '—'}
                    </span>
                    {folio.status === 'OPEN' && (
                      <div className="flex items-center justify-end gap-1 ml-2">
                        <button
                          type="button"
                          onClick={() => handleStartEditTxn(txn)}
                          title="Edit item"
                          className="p-1 rounded-lg hover:bg-indigo-500/20 text-slate-500 hover:text-indigo-300 transition-colors cursor-pointer"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          disabled={deletingTxnId === txn.id}
                          onClick={() => handleRemoveTxn(txn)}
                          title="Remove item"
                          className="p-1 rounded-lg hover:bg-red-500/20 text-slate-500 hover:text-red-400 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {deletingTxnId === txn.id ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* POS Orders if any */}
            {folio.posOrders && folio.posOrders.length > 0 && (
              <div className="mt-4 pt-4 border-t border-slate-800/50">
                <div className="flex items-center gap-2 mb-3">
                  <UtensilsCrossed size={12} className="text-indigo-400" />
                  <p className="text-xs font-black text-slate-400">Linked POS Orders</p>
                </div>
                <div className="space-y-2">
                  {folio.posOrders.map((order) => (
                    <div
                      key={order.id}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-800/30 border border-slate-700/20"
                    >
                      <div className="flex items-center gap-2">
                        <ShoppingBag size={12} className="text-slate-500" />
                        <div>
                          <p className="text-xs font-bold text-slate-300">
                            #{order.orderNo} — {order.outlet?.name || 'Outlet'}
                          </p>
                          <p className="text-[9px] text-slate-600">
                            {order.items.length} item{order.items.length !== 1 ? 's' : ''}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-black text-red-400">{fmt(order.grandTotal)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Summary + GST + Payment (1 col) */}
        <div className="space-y-5">

          {/* ── GST Card (automatic) ─────────────────────────────────────────
              GST is calculated by the server from the room tariff slab and F&B rules
              (src/lib/hotel/folio-ledger.ts), so the bill, folio and invoice always match. */}
          {!checkedOut && (
            <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/60">
              <div className="flex items-center gap-2 mb-3">
                <BadgePercent size={14} className="text-amber-400" />
                <h3 className="font-black text-white text-sm">GST / Tax</h3>
                <span className="ml-auto flex items-center gap-1 text-[9px] font-black text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                  <CheckCircle2 size={8} /> Automatic
                </span>
              </div>
              {(() => {
                const billing: any = (folio as any)?.billing;
                const lines: any[] = billing?.autoGst || [];
                const insideTax = Math.max(0, Math.round(((billing?.tax || 0) - lines.reduce((s: number, l: any) => s + (l.tax || 0), 0)) * 100) / 100);
                if (billing?.complimentary) {
                  return <p className="text-[11px] text-slate-400">Complimentary stay — no GST.</p>;
                }
                return (
                  <div className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/15 space-y-2">
                    {lines.map((l: any) => (
                      <div key={l.sourceRefId} className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-400">{l.kind === 'ROOM' ? 'Room rent' : 'Food & beverage'} {fmt(l.base)}</span>
                          <span className="font-bold text-amber-400">GST {l.rate}% = {fmt(l.tax)}</span>
                        </div>
                        <div className="flex justify-between text-[10px] text-slate-500">
                          <span>CGST {l.rate / 2}% + SGST {l.rate / 2}%</span>
                          <span>{fmt(l.tax / 2)} + {fmt(l.tax / 2)}</span>
                        </div>
                      </div>
                    ))}
                    {insideTax > 0 && (
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">GST already in restaurant / night-audit bills</span>
                        <span className="font-bold text-amber-400">{fmt(insideTax)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-[12px] font-black border-t border-amber-500/15 pt-2">
                      <span className="text-amber-300">Total GST</span>
                      <span className="text-amber-300">{fmt(billing?.tax || 0)}</span>
                    </div>
                    {lines.length === 0 && insideTax === 0 && (
                      <p className="text-[10px] text-slate-500">No GST applies (room tariff up to ₹1,000 per night is exempt).</p>
                    )}
                    <p className="text-[9px] text-slate-600 pt-1">
                      Room: up to ₹7,500/night 5%, above ₹7,500 18%. F&amp;B: 5% (18% at specified premises).
                    </p>
                    {billing?.supplierGstinConfigured === false && (billing?.tax || 0) > 0 && (
                      <div className="mt-2 p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-[11px] text-red-300 font-bold">
                        Hotel GSTIN is missing, so checkout cannot issue the tax invoice.{' '}
                        <a href="/hotel/setup" className="underline text-red-200">Add it in Quick Setup Wizard</a>{' '}
                        before collecting payment.
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* ── Discount Card ─────────────────────────────────────────────────── */}
          {!checkedOut && (
            <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/60">
              <div className="flex items-center gap-2 mb-3">
                <Percent size={14} className="text-emerald-400" />
                <h3 className="font-black text-white text-sm">Discount on Bill</h3>
                {discountPosted ? (
                  <div className="ml-auto flex items-center gap-2">
                    <span className="flex items-center gap-1 text-[9px] font-black text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                      <CheckCircle2 size={8} /> ₹{existingDiscountAmount.toFixed(0)} Off Applied
                    </span>
                    <button
                      type="button"
                      onClick={handleRemoveDiscount}
                      disabled={applyingDiscount}
                      className="text-[9px] font-bold text-slate-400 hover:text-rose-400 hover:underline transition-all cursor-pointer disabled:opacity-40"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowDiscountForm(!showDiscountForm)}
                    className="ml-auto text-[9px] font-bold text-emerald-400 hover:text-emerald-300 transition-all flex items-center gap-1"
                  >
                    {showDiscountForm ? '✕ Cancel' : '+ Add Discount'}
                  </button>
                )}
              </div>

              {/* Current discount summary */}
              {discountPosted && existingDiscountAmount > 0 && (
                <div className="mb-3 px-3 py-2 rounded-xl bg-emerald-500/8 border border-emerald-500/20">
                  {discountTxns.map((t: any) => (
                    <div key={t.id} className="flex items-center justify-between">
                      <span className="text-[10px] text-emerald-300 font-bold">{t.description}</span>
                      <span className="text-sm font-black text-emerald-400">-{fmt(t.creditAmount)}</span>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowDiscountForm(true)}
                    className="mt-1.5 text-[9px] font-bold text-slate-500 hover:text-emerald-400 transition-all"
                  >
                    ✏️ Modify Discount
                  </button>
                </div>
              )}

              {/* Discount Form */}
              {(showDiscountForm || (!discountPosted && false)) && (
                <div className="space-y-3 animate-in slide-in-from-top-1 duration-200">
                  {/* Type Toggle */}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setDiscountType('PERCENTAGE')}
                      className={`flex-1 py-2 rounded-xl text-xs font-black transition-all ${
                        discountType === 'PERCENTAGE'
                          ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 shadow-md'
                          : 'bg-slate-800/50 border border-slate-700/40 text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      % Percentage
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountType('FIXED')}
                      className={`flex-1 py-2 rounded-xl text-xs font-black transition-all ${
                        discountType === 'FIXED'
                          ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 shadow-md'
                          : 'bg-slate-800/50 border border-slate-700/40 text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      ₹ Fixed Amount
                    </button>
                  </div>

                  {/* Value Input */}
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-400 font-black text-sm">
                      {discountType === 'PERCENTAGE' ? '%' : '₹'}
                    </span>
                    <input
                      type="number"
                      min="0"
                      max={discountType === 'PERCENTAGE' ? 100 : undefined}
                      placeholder={discountType === 'PERCENTAGE' ? 'e.g. 10' : 'e.g. 500'}
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                      className="w-full pl-8 pr-3 py-2.5 rounded-xl bg-slate-800/60 border border-slate-700/40 focus:border-emerald-500/50 text-white font-bold text-sm outline-none transition-all"
                    />
                    {previewDiscountAmount > 0 && (
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-black text-emerald-400">
                        = ₹{previewDiscountAmount.toFixed(0)} off
                      </span>
                    )}
                  </div>

                  {/* Given / Authorized By Staff Dropdown */}
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                      Discount Given By Staff (Optional)
                    </label>
                    <select
                      value={selectedDiscountStaffId}
                      onChange={(e) => setSelectedDiscountStaffId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-800/60 border border-slate-700/40 focus:border-emerald-500/50 text-white font-bold text-xs outline-none transition-all cursor-pointer"
                    >
                      <option value="" className="bg-slate-900 text-slate-400">-- Select Staff Member (if any) --</option>
                      {authorizedStaffList.map((st) => (
                        <option key={st.id} value={st.id} className="bg-slate-900 text-white">
                          {st.name} ({st.maxDiscountPercent > 0 ? `Max ${st.maxDiscountPercent}% Allowed` : '0% Limit'})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Reason Input */}
                  <input
                    type="text"
                    placeholder="Reason (e.g. Loyalty, Complaint, VIP)  optional"
                    value={discountReason}
                    onChange={(e) => setDiscountReason(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-800/60 border border-slate-700/40 focus:border-emerald-500/50 text-white font-bold text-xs outline-none transition-all placeholder:text-slate-600"
                  />

                  {/* Approval requirement indicator */}
                  {(() => {
                    const effectivePct = (folio?.totalCharges ?? 0) > 0 ? (previewDiscountAmount / (folio?.totalCharges ?? 1)) * 100 : 0;
                    const selectedStaff = authorizedStaffList.find((s) => s.id === selectedDiscountStaffId);
                    const coveredByStaff =
                      Boolean(selectedStaff) &&
                      selectedStaff!.maxDiscountPercent > 0 &&
                      effectivePct <= selectedStaff!.maxDiscountPercent;

                    if (coveredByStaff && previewDiscountAmount > 0) {
                      return (
                        <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-2">
                          <CheckCircle2 size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                          <div className="text-[11px] text-emerald-200">
                            <p className="font-bold">Authorized by {selectedStaff!.name}</p>
                            <p className="text-emerald-400/80 text-[10px]">
                              Within {selectedStaff!.name}&apos;s {selectedStaff!.maxDiscountPercent}% discount permission — will be logged in their portal.
                            </p>
                          </div>
                        </div>
                      );
                    }

                    const isApprovalRequired = discountSettings.discountApprovalEnabled && (
                      previewDiscountAmount > discountSettings.maxStaffDiscountAmount ||
                      effectivePct > discountSettings.maxStaffDiscountPercent
                    );

                    if (!isApprovalRequired) return null;

                    return (
                      <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2">
                        <ShieldAlert size={14} className="text-amber-400 shrink-0 mt-0.5" />
                        <div className="text-[11px] text-amber-200">
                          <p className="font-bold">Admin Approval Required</p>
                          <p className="text-amber-400/80 text-[10px]">
                            {selectedStaff
                              ? `Exceeds ${selectedStaff.name}'s ${selectedStaff.maxDiscountPercent}% limit. `
                              : `Exceeds staff limit (${discountSettings.maxStaffDiscountPercent}% / ₹${discountSettings.maxStaffDiscountAmount}). `}
                            Manager PIN or remote Admin approval needed.
                          </p>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Apply Button */}
                  <button
                    type="button"
                    onClick={() => handleApplyDiscount()}
                    disabled={applyingDiscount || discountValueNum <= 0}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-black text-white transition-all disabled:opacity-40 disabled:cursor-not-allowed bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-lg shadow-emerald-900/20 active:scale-95 cursor-pointer"
                  >
                    {applyingDiscount ? <Loader2 size={13} className="animate-spin" /> : <Percent size={13} />}
                    {applyingDiscount
                      ? 'Applying…'
                      : (() => {
                          const effectivePct = (folio?.totalCharges ?? 0) > 0 ? (previewDiscountAmount / (folio?.totalCharges ?? 1)) * 100 : 0;
                          const selectedStaff = authorizedStaffList.find((s) => s.id === selectedDiscountStaffId);
                          const coveredByStaff =
                            Boolean(selectedStaff) &&
                            selectedStaff!.maxDiscountPercent > 0 &&
                            effectivePct <= selectedStaff!.maxDiscountPercent;
                          const isApprovalRequired =
                            !coveredByStaff &&
                            discountSettings.discountApprovalEnabled &&
                            (previewDiscountAmount > discountSettings.maxStaffDiscountAmount ||
                              effectivePct > discountSettings.maxStaffDiscountPercent);
                          if (isApprovalRequired) {
                            return `Request Approval & Apply (${discountType === 'PERCENTAGE' ? `${discountValueNum}%` : `₹${discountValueNum}`})`;
                          }
                          return `Apply ${discountType === 'PERCENTAGE' ? `${discountValueNum}%` : `₹${discountValueNum}`} Discount`;
                        })()}
                  </button>
                </div>
              )}

              {/* Prompt to open form if no discount */}
              {!showDiscountForm && !discountPosted && (
                <button
                  type="button"
                  onClick={() => setShowDiscountForm(true)}
                  className="w-full py-3 rounded-xl border border-dashed border-emerald-500/30 text-emerald-500/60 hover:text-emerald-400 hover:border-emerald-500/60 text-xs font-black uppercase tracking-widest transition-all hover:bg-emerald-500/5 flex items-center justify-center gap-2"
                >
                  <Percent size={12} /> Click to Add Discount on Folio
                </button>
              )}
            </div>
          )}

          {/* Balance Summary Card */}
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/60">
            <div className="flex items-center gap-2 mb-4">
              <Wallet size={14} className="text-orange-400" />
              <h3 className="font-black text-white text-sm">Bill Summary</h3>
            </div>

            <div className="space-y-2.5 mb-4">
              {/* Room Stay */}
              <div className="flex items-center justify-between py-1.5 text-xs border-b border-slate-800/40">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Bed size={12} className="text-sky-400" /> Room Stay ({nights} Night{nights !== 1 ? 's' : ''})
                </span>
                <span className="font-bold text-slate-200">
                  {fmt(
                    (() => {
                      const hmsTotal = folio.transactions
                        .filter((t: any) => t.debitAmount > 0 && !['POS', 'ROOM_SERVICE', 'GST'].includes(t.sourceModule))
                        .reduce((sum: number, t: any) => sum + t.debitAmount, 0);
                      if (hmsTotal > 0) return hmsTotal;
                      return Number((folio.reservation as any)?.totalAmount || 0);
                    })()
                  )}
                </span>
              </div>

              {/* Restaurant / Room Service POS Orders */}
              {((totalPosSpend > 0) || folio.transactions.some(t => t.debitAmount > 0 && ['POS', 'ROOM_SERVICE'].includes(t.sourceModule))) && (
                <div className="flex items-center justify-between py-1.5 text-xs border-b border-slate-800/40">
                  <span className="text-slate-400 flex items-center gap-1.5">
                    <UtensilsCrossed size={12} className="text-amber-400" /> Restaurant & Food Orders {posOrdersList.length > 0 ? `(${posOrdersList.length})` : ''}
                  </span>
                  <span className="font-bold text-amber-300">
                    {fmt(
                      totalPosSpend > 0
                        ? totalPosSpend
                        : folio.transactions
                            .filter((t) => t.debitAmount > 0 && ['POS', 'ROOM_SERVICE'].includes(t.sourceModule))
                            .reduce((sum, t) => sum + t.debitAmount, 0)
                    )}
                  </span>
                </div>
              )}

              {/* Laundry Services (if any) */}
              {totalLaundrySpend > 0 && (
                <div className="flex items-center justify-between py-1.5 text-xs border-b border-slate-800/40">
                  <span className="text-slate-400 flex items-center gap-1.5">
                    <Shirt size={12} className="text-sky-400" /> Laundry Services
                  </span>
                  <span className="font-bold text-sky-300">
                    {fmt(totalLaundrySpend)}
                  </span>
                </div>
              )}

              {/* Spa Services (if any) */}
              {totalSpaSpend > 0 && (
                <div className="flex items-center justify-between py-1.5 text-xs border-b border-slate-800/40">
                  <span className="text-slate-400 flex items-center gap-1.5">
                    <Sparkles size={12} className="text-purple-400" /> Spa Services
                  </span>
                  <span className="font-bold text-purple-300">
                    {fmt(totalSpaSpend)}
                  </span>
                </div>
              )}

              {/* GST breakdown in summary (if posted) */}
              {gstPosted && folio.transactions
                .filter((t) => t.sourceModule === 'GST')
                .map((t) => (
                  <div key={t.id} className="flex items-center justify-between py-1 px-2 rounded-lg bg-amber-500/5 border border-amber-500/10">
                    <div className="flex items-center gap-1.5 text-xs text-amber-400">
                      <Percent size={10} /> GST (added to the bill)
                    </div>
                    <span className="text-xs font-bold text-amber-400">{fmt(t.debitAmount)}</span>
                  </div>
                ))
              }

              {/* Discount breakdown in summary (if posted) */}
              {discountPosted && existingDiscountAmount > 0 && (
                <div className="flex items-center justify-between py-1 px-2 rounded-lg bg-emerald-500/8 border border-emerald-500/15">
                  <div className="flex items-center gap-1.5 text-xs text-emerald-400">
                    <Percent size={10} /> Discount Applied
                  </div>
                  <span className="text-xs font-black text-emerald-400">-{fmt(existingDiscountAmount)}</span>
                </div>
              )}

              {/* Total Bill Amount */}
              <div className="flex items-center justify-between py-2 border-t border-b border-slate-700/60 bg-slate-800/25 px-2.5 rounded-xl">
                <div className="flex items-center gap-1.5 text-xs font-black text-white">
                  <TrendingUp size={12} className="text-red-400" /> Total Bill Amount
                </div>
                <span className="text-base font-black text-red-400">{fmt(folio.totalCharges)}</span>
              </div>

              {/* Total Paid */}
              <div className="flex items-center justify-between py-1.5 text-xs">
                <div className="flex items-center gap-1.5 text-slate-400">
                  <TrendingDown size={11} className="text-emerald-400" /> Total Paid
                </div>
                <span className="text-sm font-black text-emerald-400">{fmt(folio.totalPayments)}</span>
              </div>

              {/* Balance Due */}
              <div
                className={`flex items-center justify-between py-3 px-3 rounded-xl ${
                  isSettled
                    ? 'bg-emerald-950/30 border border-emerald-500/20'
                    : 'bg-red-950/30 border border-red-500/20'
                }`}
              >
                <span className="text-xs font-black text-slate-300">Balance Due</span>
                <span
                  className={`text-xl font-black ${isSettled ? 'text-emerald-400' : 'text-red-400'}`}
                >
                  {fmt(dueBalance)}
                </span>
              </div>
            </div>

            {isSettled && (
              <div className="flex items-center justify-center gap-2 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs font-black text-emerald-400">
                <CheckCircle2 size={12} /> Fully Paid
              </div>
            )}
          </div>

          {/* Payment Settlement Form */}
          {!checkedOut && (
            <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/60">
              <div className="flex items-center gap-2 mb-4">
                <CreditCard size={14} className="text-orange-400" />
                <h3 className="font-black text-white text-sm">Settle & Checkout</h3>
              </div>

              {/* Payment Mode */}
              <div className="mb-4">
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-2">
                  Payment Mode
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {paymentModes.map((mode) => (
                    <button
                      key={mode.value}
                      type="button"
                      onClick={() => {
                        setPaymentMode(mode.value);
                        if (mode.value === 'SPLIT' && (!splitCash && !splitOnline)) {
                          const due = dueBalance;
                          const half = Math.floor(due / 2);
                          setSplitCash(half.toString());
                          setSplitOnline((due - half).toString());
                        }
                      }}
                      className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                        paymentMode === mode.value
                          ? 'bg-orange-500/20 border border-orange-500/40 text-orange-300 shadow-md shadow-orange-950/40'
                          : 'bg-slate-800/50 border border-slate-700/40 text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      {mode.icon} {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Standard Single Mode Amount */}
              {paymentMode !== 'SPLIT' && dueBalance > 0 && (
                <div className="mb-5">
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-2">
                    Amount to Collect (₹)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-orange-400 font-black text-sm">₹</span>
                    <input
                      type="number"
                      value={paymentAmount}
                      onChange={(e) => setPaymentAmount(e.target.value)}
                      min={0}
                      className="w-full pl-7 pr-3 py-3 rounded-xl bg-slate-800/60 border border-slate-700/40 text-white font-black text-lg focus:outline-none focus:border-orange-500/50 transition-all"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPaymentAmount(dueBalance.toString())}
                    className="mt-1.5 text-[10px] text-orange-400 font-bold hover:underline"
                  >
                    Set full balance: {fmt(dueBalance)}
                  </button>
                </div>
              )}

              {/* Split (Cash + Online) Section */}
              {paymentMode === 'SPLIT' && (
                <div className="mb-5 p-4 rounded-2xl bg-gradient-to-b from-orange-950/20 via-slate-900/60 to-slate-900/90 border border-orange-500/30 space-y-4">
                  <div className="flex items-center justify-between border-b border-orange-500/20 pb-2.5">
                    <span className="text-[11px] font-black uppercase tracking-wider text-orange-300 flex items-center gap-1.5">
                      <Wallet size={14} /> Split Payment (Cash + Online)
                    </span>
                    <span className="text-[9px] font-bold text-slate-400">
                      Balance Due: <strong className="text-white">{fmt(dueBalance)}</strong>
                    </span>
                  </div>

                  {/* Cash input */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[10px] font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1">
                        <Banknote size={12} /> Cash Received (₹)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const currentOnline = Number(splitOnline || 0);
                          setSplitCash(Math.max(0, dueBalance - currentOnline).toString());
                        }}
                        className="text-[9px] text-amber-400 hover:text-amber-300 font-bold underline"
                      >
                        Auto-fill remaining
                      </button>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-amber-400 font-black text-xs">₹</span>
                      <input
                        type="number"
                        value={splitCash}
                        onChange={(e) => setSplitCash(e.target.value)}
                        min={0}
                        placeholder="0"
                        className="w-full pl-7 pr-3 py-2.5 rounded-xl bg-slate-950 border border-amber-500/30 text-amber-200 font-mono font-black text-base focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>

                  {/* Online / Digital input */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[10px] font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-1">
                        <Smartphone size={12} /> Online / Digital Received (₹)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const currentCash = Number(splitCash || 0);
                          setSplitOnline(Math.max(0, dueBalance - currentCash).toString());
                        }}
                        className="text-[9px] text-cyan-400 hover:text-cyan-300 font-bold underline"
                      >
                        Auto-fill remaining
                      </button>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-cyan-400 font-black text-xs">₹</span>
                      <input
                        type="number"
                        value={splitOnline}
                        onChange={(e) => setSplitOnline(e.target.value)}
                        min={0}
                        placeholder="0"
                        className="w-full pl-7 pr-3 py-2.5 rounded-xl bg-slate-950 border border-cyan-500/30 text-cyan-200 font-mono font-black text-base focus:outline-none focus:border-cyan-400"
                      />
                    </div>
                  </div>

                  {/* Online Method Sub-Type */}
                  <div>
                    <label className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                      Online Payment Sub-Method
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {[
                        { id: 'UPI', label: 'UPI' },
                        { id: 'CARD', label: 'Card' },
                        { id: 'BANK_TRANSFER', label: 'Bank' },
                        { id: 'ONLINE', label: 'Gateway' },
                      ].map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setSplitOnlineMethod(m.id as any)}
                          className={`py-1.5 rounded-lg text-[10px] font-black uppercase transition-all ${
                            splitOnlineMethod === m.id
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                              : 'bg-slate-800/60 text-slate-400 hover:text-slate-200 border border-slate-700/30'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Calculation & Validation Live Summary */}
                  {(() => {
                    const cashN = Number(splitCash || 0);
                    const onlineN = Number(splitOnline || 0);
                    const totalSplit = cashN + onlineN;
                    const diff = dueBalance - totalSplit;

                    return (
                      <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5 text-xs">
                        <div className="flex justify-between text-slate-400 text-[11px]">
                          <span>💵 Cash Collected:</span>
                          <span className="font-bold text-amber-300">₹{cashN.toLocaleString('en-IN')}</span>
                        </div>
                        <div className="flex justify-between text-slate-400 text-[11px]">
                          <span>📱 {splitOnlineMethod} Collected:</span>
                          <span className="font-bold text-cyan-300">₹{onlineN.toLocaleString('en-IN')}</span>
                        </div>
                        <div className="h-px bg-slate-800 my-1" />
                        <div className="flex justify-between text-xs font-black">
                          <span className="text-white">Total Split Collected:</span>
                          <span className="text-orange-400 font-mono">₹{totalSplit.toLocaleString('en-IN')}</span>
                        </div>

                        {/* Match Status Badge */}
                        <div className="pt-1 text-[10px]">
                          {diff === 0 && dueBalance > 0 ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400 font-black">
                              <CheckCircle2 size={11} /> Exact Match with Due Balance ({fmt(dueBalance)})
                            </span>
                          ) : diff > 0 ? (
                            <span className="inline-flex items-center gap-1 text-amber-400 font-bold">
                              <AlertTriangle size={11} /> ₹{diff.toLocaleString('en-IN')} remaining balance
                            </span>
                          ) : diff < 0 ? (
                            <span className="inline-flex items-center gap-1 text-sky-400 font-bold">
                              ₹{(-diff).toLocaleString('en-IN')} excess / change to return
                            </span>
                          ) : null}
                        </div>

                        {/* Quick Presets */}
                        <div className="flex gap-1.5 pt-1.5 border-t border-slate-800/80">
                          <button
                            type="button"
                            onClick={() => {
                              const half = Math.floor(dueBalance / 2);
                              setSplitCash(half.toString());
                              setSplitOnline((dueBalance - half).toString());
                            }}
                            className="flex-1 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[9px] font-bold text-slate-300 transition-colors"
                          >
                            50% Cash / 50% Online
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSplitCash('0');
                              setSplitOnline(dueBalance.toString());
                            }}
                            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[9px] font-bold text-cyan-300 transition-colors"
                          >
                            100% Online
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSplitCash(dueBalance.toString());
                              setSplitOnline('0');
                            }}
                            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[9px] font-bold text-amber-300 transition-colors"
                          >
                            100% Cash
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* WhatsApp Bill Option */}
              <div className="mb-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                <label className={`flex items-start gap-2.5 select-none ${billsHiddenEverywhere ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
                  <input
                    type="checkbox"
                    disabled={billsHiddenEverywhere}
                    checked={billsHiddenEverywhere ? false : sendWhatsAppBill}
                    onChange={(e) => setSendWhatsAppBill(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-700 accent-emerald-500"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">Send Bill on WhatsApp</span>
                      {(folio as any)?.isAgentBooking && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-bold text-amber-300">
                          Agent Booking
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {billsHiddenEverywhere
                        ? 'Disabled by "Hide All Bills Everywhere" in Hotel Setup.'
                        : (folio as any)?.isAgentBooking
                        ? `Booked via ${(folio as any)?.agentBooking?.agentName || 'Travel Agent'} — bill is OFF by default so guest does not receive agent rate.`
                        : folio?.guest?.mobile
                        ? `Send GST bill receipt to ${folio.guest.mobile}`
                        : 'Guest mobile number required to send WhatsApp bill'}
                    </p>
                  </div>
                </label>
              </div>

              {/* Checkout Button */}
              <button
                onClick={() => handleCheckout()}
                disabled={submitting || !activeCheckIn || gstinBlocksCheckout}
                className={`w-full flex items-center justify-center gap-2 py-3.5 rounded-xl text-sm font-black text-white transition-all shadow-lg disabled:opacity-50 disabled:cursor-not-allowed ${
                  dueBalance > 0
                    ? 'bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 shadow-red-900/30'
                    : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-emerald-900/30'
                }`}
              >
                {submitting ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : dueBalance > 0 ? (
                  <CreditCard size={16} />
                ) : (
                  <CheckCircle2 size={16} />
                )}
                {submitting
                  ? 'Processing…'
                  : dueBalance > 0
                  ? 'Collect & Checkout'
                  : 'Express Checkout'}
              </button>

              {!activeCheckIn && (
                <p className="text-center text-[10px] text-red-400 mt-2 font-bold">
                  ⚠ No active check-in record found
                </p>
              )}
              {gstinBlocksCheckout && (
                <p className="text-center text-[10px] text-red-400 mt-2 font-bold">
                  ⚠ Add the hotel GSTIN in Quick Setup Wizard to issue the tax invoice and check out
                </p>
              )}
            </div>
          )}

          {/* Already checked out */}
          {checkedOut && (
            <div className="p-5 rounded-2xl bg-emerald-950/20 border border-emerald-500/25 text-center space-y-3">
              <CheckCircle2 size={32} className="text-emerald-400 mx-auto" />
              <p className="text-emerald-400 font-black text-sm">Guest Checked Out</p>
              <p className="text-slate-500 text-xs">Room released · Folio closed</p>
              <button
                onClick={() => setShowReceipt(true)}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition-all"
              >
                <Printer size={12} /> View / Print Receipt
              </button>
              <button
                onClick={() => router.push('/hotel/checkout')}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-900/60 text-slate-400 text-xs font-bold hover:text-white transition-all"
              >
                <ArrowLeft size={12} /> Back to Checkouts
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CheckoutDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-32">
          <Loader2 className="animate-spin text-orange-400" size={32} />
        </div>
      }
    >
      <CheckoutDetailContent />
    </Suspense>
  );
}
