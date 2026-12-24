'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { 
  Store, RefreshCcw, CheckCircle, X, Banknote, CreditCard, 
  Smartphone, User, Hash, IndianRupee, Clock, ChefHat, 
  Search, ArrowRight, TrendingUp, Activity, CheckCircle2, 
  ChevronRight, AlertCircle, Lock, Loader2, Gift, ArrowLeft,
  Users, BedDouble, Image as ImageIcon
} from 'lucide-react';
import { toast } from 'sonner';

const PAYMENT_METHODS = [
  { key: 'CASH',  label: 'Cash',  icon: Banknote,    color: 'bg-emerald-500', textColor: 'text-emerald-600', bg: 'bg-emerald-50 dark:bg-emerald-950/30' },
  { key: 'CARD',  label: 'Card',  icon: CreditCard,  color: 'bg-blue-500',    textColor: 'text-blue-600',    bg: 'bg-blue-50 dark:bg-blue-950/30' },
  { key: 'UPI',   label: 'UPI',   icon: Smartphone,  color: 'bg-violet-500',  textColor: 'text-violet-600',  bg: 'bg-violet-50 dark:bg-violet-950/30' },
];

const STATUS_LABELS: Record<string, { label: string; color: string; icon: any; bg: string }> = {
  OPEN:          { label: 'Open',         color: 'text-slate-500',   icon: Clock,     bg: 'bg-slate-100 dark:bg-slate-800' },
  PLACED:        { label: 'Placed',       color: 'text-orange-500',  icon: Clock,     bg: 'bg-orange-100 dark:bg-orange-900/20' },
  PENDING:       { label: 'Pending',      color: 'text-orange-500',  icon: Clock,     bg: 'bg-orange-100 dark:bg-orange-900/20' },
  IN_KITCHEN:    { label: 'In Kitchen',   color: 'text-blue-500',    icon: ChefHat,   bg: 'bg-blue-100 dark:bg-blue-900/20' },
  PREPARING:     { label: 'Preparing',    color: 'text-blue-500',    icon: ChefHat,   bg: 'bg-blue-100 dark:bg-blue-900/20' },
  READY:         { label: 'Ready',        color: 'text-emerald-500', icon: CheckCircle2, bg: 'bg-emerald-100 dark:bg-emerald-900/20' },
  SERVED:        { label: 'Served',       color: 'text-emerald-500', icon: CheckCircle2, bg: 'bg-emerald-100 dark:bg-emerald-900/20' },
  BILL_PRINTED:  { label: 'Bill Printed', color: 'text-indigo-500',  icon: Hash,      bg: 'bg-indigo-100 dark:bg-indigo-900/20' },
  PAYMENT_AWAITING_APPROVAL: { label: 'Approve Payment', color: 'text-amber-500', icon: Smartphone, bg: 'bg-amber-100 dark:bg-amber-900/20' },
};

// Parse tip info stored by staff portal
function parseTipRef(ref?: string | null): { tip: number; staffName: string } {
  if (!ref) return { tip: 0, staffName: '' };
  try {
    const parsed = JSON.parse(ref);
    if (typeof parsed === 'object' && parsed !== null) {
      return { tip: parseFloat(parsed.tip) || 0, staffName: parsed.staffName || '' };
    }
  } catch {}
  return { tip: 0, staffName: '' };
}

// ── Avatar colour from name ──
const AVATAR_COLORS = [
  'bg-indigo-500','bg-violet-500','bg-pink-500','bg-rose-500',
  'bg-orange-500','bg-amber-500','bg-teal-500','bg-cyan-500',
];
function avatarColor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % AVATAR_COLORS.length;
  return AVATAR_COLORS[h];
}

export default function CounterPaymentsPage() {
  const router = useRouter();
  const params = useParams();
  const propertyCode = params?.propertyCode as string | undefined;
  const backUrl = propertyCode ? `/${propertyCode}/operations` : '/operations';

  const [activeTab, setActiveTab] = useState<'PENDING' | 'PAID' | 'BOOKINGS'>('PENDING');
  const [orders, setOrders] = useState<any[]>([]);
  const [paidOrders, setPaidOrders] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [roomPayments, setRoomPayments] = useState<any[]>([]);
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string; subtitle?: string } | null>(null);
  const [bookingFilter, setBookingFilter] = useState<'ALL' | 'GROUP' | 'PAID' | 'DUE'>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settling, setSettling] = useState<string | null>(null);
  const [settled, setSettled] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [payMethod, setPayMethod] = useState<'CASH' | 'CARD' | 'UPI'>('CASH');
  const [tipAmount, setTipAmount] = useState('');
  const [search, setSearch] = useState('');
  const [property, setProperty] = useState<any>(null);

  // Tip Report
  const [tipReport, setTipReport] = useState<{ name: string; tip: number; orders: number }[]>([]);
  const [tipTotal, setTipTotal] = useState(0);
  const [tipReportLoading, setTipReportLoading] = useState(false);
  const [showTipReport, setShowTipReport] = useState(false);

  const [autoClearEnabled, setAutoClearEnabled] = useState(() => {
    if (typeof window !== 'undefined') return localStorage.getItem('counter_auto_clear') === 'true';
    return true;
  });
  const [autoClearHours, setAutoClearHours] = useState(() => {
    if (typeof window !== 'undefined') return parseInt(localStorage.getItem('counter_auto_clear_hours') || '24');
    return 24;
  });
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    fetch('/api/setup/properties/current')
      .then(res => res.json())
      .then(data => { if (data.success) setProperty(data.data); })
      .catch(err => console.error('Failed to fetch property', err));
  }, []);

  const fetchOrders = useCallback(async () => {
    try {
      const url = new URL('/api/pos-orders/counter-pending', window.location.origin);
      url.searchParams.set('scope', 'org');
      if (autoClearEnabled) {
        url.searchParams.set('thresholdHours', String(autoClearHours));
      }
      const propId = property?.id;
      if (propId) {
        url.searchParams.set('propertyId', propId);
      }
      const [pendingRes, paidRes, bookingsRes, roomPayRes] = await Promise.all([
        fetch(url.toString()),
        fetch('/api/bills?includeAllStatuses=true&scope=org'),
        fetch('/api/hotel/bookings'),
        fetch('/api/hotel/room-payments?scope=org'),
      ]);

      const data = await pendingRes.json();
      if (data.success) {
        setOrders(data.data);
        setError(null);
      } else {
        setError(data.message || 'Failed to fetch orders');
      }

      const paidJson = await paidRes.json().catch(() => null);
      if (paidJson?.success && Array.isArray(paidJson.data?.orders)) {
        setPaidOrders(
          paidJson.data.orders.filter((o: any) => ['SETTLED', 'COMPLETED', 'PAID'].includes(o.status))
        );
      }

      const bookingsJson = await bookingsRes.json().catch(() => null);
      if (bookingsJson?.success && Array.isArray(bookingsJson.data)) {
        setBookings(bookingsJson.data);
      }

      const roomPayJson = await roomPayRes.json().catch(() => null);
      if (roomPayJson?.success && Array.isArray(roomPayJson.data)) {
        setRoomPayments(roomPayJson.data);
      }
    } catch (err) {
      console.error(err);
      setError('Connection error');
    } finally {
      setLoading(false);
    }
  }, [autoClearEnabled, autoClearHours, property?.id]);

  const fetchTipReport = useCallback(async () => {
    setTipReportLoading(true);
    try {
      const propId = property?.id;
      const url = propId ? `/api/pos-orders/tip-report?propertyId=${propId}` : '/api/pos-orders/tip-report';
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) {
        setTipReport(data.data.report || []);
        setTipTotal(data.data.totalTip || 0);
      }
    } catch (err) { console.error('Failed to fetch tip report', err); }
    finally { setTipReportLoading(false); }
  }, [property?.id]);

  useEffect(() => {
    fetchOrders();
    const interval = setInterval(fetchOrders, 10000);
    return () => clearInterval(interval);
  }, [fetchOrders]);

  // Fetch tip report on mount and whenever showTipReport opens
  useEffect(() => {
    fetchTipReport();
    const interval = setInterval(fetchTipReport, 30000);
    return () => clearInterval(interval);
  }, [fetchTipReport]);

  useEffect(() => {
    localStorage.setItem('counter_auto_clear', String(autoClearEnabled));
    localStorage.setItem('counter_auto_clear_hours', String(autoClearHours));
  }, [autoClearEnabled, autoClearHours]);

  const handleSettle = async () => {
    if (!selectedOrder) return;
    const orderToSettle = selectedOrder;
    const finalTip = parseFloat(tipAmount) || 0;
    
    setSettling(orderToSettle.id);
    try {
      const res = await fetch('/api/pos-orders/counter-settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: orderToSettle.id,
          paymentMethod: payMethod,
          tipAmount: finalTip,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setSettled(orderToSettle.id);
        setSelectedOrder(null);
        setTipAmount('');
        setPayMethod('CASH');

        fetch('/api/print', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bill: {
              orderNo: orderToSettle.orderNo,
              tableNo: orderToSettle.parkingSlot ? `Parking: ${orderToSettle.parkingSlot.name}` : orderToSettle.table?.name || orderToSettle.tableNo || 'WALK-IN',
              items: orderToSettle.items.map((i: any) => ({
                name: i.product?.name || 'Item',
                quantity: i.quantity,
                price: i.unitPrice
              })),
              subtotal: orderToSettle.subtotal,
              tax: orderToSettle.taxAmount,
              membershipDiscount: orderToSettle.membershipDiscount || 0,
              grandTotal: orderToSettle.grandTotal + finalTip
            },
            property: property
          })
        })
        .then(async (printRes) => {
          const printResult = await printRes.json().catch(() => ({}));
          if (!printRes.ok || !printResult.success) {
            toast.error(`❌ Print Failed: ${printResult.message || 'Direct printing failed'}`);
          } else {
            if (printResult.webSerialJobs && printResult.webSerialJobs.length > 0) {
              const { WebSerialPrinter } = await import('@/lib/web-serial-printer');
              for (const job of printResult.webSerialJobs) {
                 try {
                     await WebSerialPrinter.print(job.data, job.ipAddress);
                 } catch (e: any) {
                     toast.error(`Web Serial Print Failed: ${e.message}`);
                     throw e;
                 }
              }
            }
            toast.success(`✅ Bill printed successfully!`);
          }
        })
        .catch(err => {
          console.error('Print failed', err);
          toast.error(`❌ Print Failed: Network or Server error`);
        });

        setTimeout(() => {
          setSettled(null);
          fetchOrders();
          fetchTipReport(); // refresh tip report after settle
        }, 1000);
      } else {
        alert(data.message || 'Failed');
      }
    } catch (err) {
      alert('Network error');
    } finally {
      setSettling(null);
    }
  };

  const filteredOrders = useMemo(() => {
    if (!search) return orders;
    const q = search.toLowerCase();
    return orders.filter(o => 
      o.orderNo?.toLowerCase().includes(q) ||
      o.tableNo?.toLowerCase().includes(q) ||
      o.table?.name?.toLowerCase().includes(q) ||
      o.parkingSlot?.name?.toLowerCase().includes(q) ||
      o.guest?.firstName?.toLowerCase().includes(q) ||
      o.guest?.mobile?.includes(q)
    );
  }, [orders, search]);

  const sortedOrders = useMemo(() => {
    return [...filteredOrders].sort((a, b) => {
      if (a.status === 'PAYMENT_AWAITING_APPROVAL' && b.status !== 'PAYMENT_AWAITING_APPROVAL') return -1;
      if (a.status !== 'PAYMENT_AWAITING_APPROVAL' && b.status === 'PAYMENT_AWAITING_APPROVAL') return 1;
      if (a.paymentRequested && !b.paymentRequested) return -1;
      if (!a.paymentRequested && b.paymentRequested) return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [filteredOrders]);

  const totalPayable = selectedOrder ? selectedOrder.grandTotal + (parseFloat(tipAmount) || 0) : 0;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-3 lg:p-5">
      <div className="max-w-[1600px] mx-auto space-y-4">
        
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => router.push(backUrl)}
              className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-all cursor-pointer"
              title="Back to Operations"
            >
              <ArrowLeft size={16} />
            </button>
            <div className="w-10 h-10 bg-orange-500 rounded-xl flex items-center justify-center text-white shadow-lg shadow-orange-500/20">
              <Store size={20} />
            </div>
            <div>
              <h1 className="text-lg font-black text-slate-900 dark:text-white uppercase tracking-tight">Counter Payments</h1>
              <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest">
                {orders.length} Pending · {paidOrders.length} Paid · {bookings.length} Bookings
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-1 max-w-xl justify-end">
            <div className="relative flex-1 max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search..."
                className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-orange-500/20"
              />
            </div>
            <button
              onClick={() => { setShowTipReport(!showTipReport); if (!showTipReport) fetchTipReport(); }}
              className={`p-2 rounded-xl border transition-colors ${showTipReport ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-200 dark:border-slate-800 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'}`}
              title="Today's Tip Report"
            >
              <Gift size={16} />
            </button>
            <button onClick={() => setShowSettings(!showSettings)} className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800">
              <Clock size={16} />
            </button>
            <button onClick={() => { setLoading(true); fetchOrders(); }} className="p-2 rounded-xl bg-orange-500 text-white shadow-lg shadow-orange-500/20 hover:bg-orange-600">
              <RefreshCcw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* ── TODAY'S TIP REPORT PANEL ── */}
        {showTipReport && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-emerald-500 rounded-xl flex items-center justify-center text-white">
                  <Gift size={16} />
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Today's</p>
                  <h2 className="text-sm font-black text-slate-900 dark:text-white">Tip Report</h2>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {tipReportLoading && <Loader2 size={14} className="animate-spin text-slate-400" />}
                <div className="text-right">
                  <p className="text-[9px] text-slate-400 font-bold uppercase">Total Tips Today</p>
                  <p className="text-2xl font-black text-emerald-600">₹{tipTotal.toFixed(0)}</p>
                </div>
              </div>
            </div>

            {tipReport.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-2xl mb-2">🙏</p>
                <p className="text-xs font-black text-slate-400 uppercase tracking-widest">
                  {tipReportLoading ? 'Loading...' : 'No tips received so far today'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {tipReport.map((row, i) => (
                  <div key={row.name} className="flex items-center gap-4 px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                    {/* Rank */}
                    <div className="w-6 text-center">
                      {i === 0 ? <span className="text-lg">🥇</span>
                       : i === 1 ? <span className="text-lg">🥈</span>
                       : i === 2 ? <span className="text-lg">🥉</span>
                       : <span className="text-xs font-black text-slate-400">#{i + 1}</span>}
                    </div>

                    {/* Avatar */}
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-black shrink-0 ${avatarColor(row.name)}`}>
                      {row.name.charAt(0).toUpperCase()}
                    </div>

                    {/* Name + orders */}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-black text-slate-800 dark:text-white truncate">{row.name}</p>
                      <p className="text-[10px] text-slate-400 font-bold">{row.orders} order{row.orders !== 1 ? 's' : ''} with tip</p>
                    </div>

                    {/* Tip amount */}
                    <div className="text-right shrink-0">
                      <p className="text-lg font-black text-emerald-600">₹{row.tip.toFixed(0)}</p>
                      <p className="text-[9px] text-slate-400 font-bold uppercase">
                        {tipTotal > 0 ? `${((row.tip / tipTotal) * 100).toFixed(0)}% of total` : ''}
                      </p>
                    </div>

                    {/* Bar */}
                    <div className="w-24 hidden sm:block">
                      <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                          style={{ width: tipTotal > 0 ? `${(row.tip / tipTotal) * 100}%` : '0%' }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/30 text-right">
              <button
                onClick={fetchTipReport}
                className="text-[10px] font-black text-slate-400 uppercase tracking-widest hover:text-emerald-600 transition-colors flex items-center gap-1 ml-auto"
              >
                <RefreshCcw size={10} /> Refresh
              </button>
            </div>
          </div>
        )}

        {/* View Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {[
            { key: 'PENDING', label: 'Pending Orders', count: orders.length },
            { key: 'PAID', label: 'Paid / Pre-Paid Orders', count: paidOrders.length },
            { key: 'BOOKINGS', label: 'Group & Room Advances', count: bookings.length },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key as any)}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer border ${
                activeTab === tab.key
                  ? 'bg-orange-500 text-white border-orange-500 shadow-md shadow-orange-500/20'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-orange-500/40'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                activeTab === tab.key ? 'bg-black/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
              }`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: 'Pending Rev', value: `₹${orders.reduce((s, o) => s + (o.grandTotal || 0), 0).toFixed(0)}`, color: 'text-orange-600' },
            { label: 'Paid Orders', value: `₹${paidOrders.reduce((s, o) => s + (o.grandTotal || 0), 0).toFixed(0)}`, color: 'text-emerald-600' },
            { label: 'Booking Advances', value: `₹${bookings.reduce((s, b) => s + (b.advanceAmount || 0), 0).toFixed(0)}`, color: 'text-indigo-600' },
            { label: 'Tips Today', value: `₹${tipTotal.toFixed(0)}`, color: 'text-emerald-600' },
          ].map(s => (
            <div key={s.label} className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{s.label}</span>
              <span className={`text-sm font-black ${s.color}`}>{s.value}</span>
            </div>
          ))}
        </div>

        {activeTab === 'PAID' && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Paid &amp; Pre-Paid Orders
              </h2>
              <span className="text-[11px] font-bold text-emerald-500">{paidOrders.length} Settled</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-400">
                    <th className="px-4 py-3">Order No</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Room / Table</th>
                    <th className="px-4 py-3">Items</th>
                    <th className="px-4 py-3">Date &amp; Time</th>
                    <th className="px-4 py-3">Payment Status</th>
                    <th className="px-4 py-3">Screenshot / UTR</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {paidOrders
                    .filter((o) => {
                      if (!search.trim()) return true;
                      const q = search.toLowerCase();
                      return (
                        String(o.orderNo || '').toLowerCase().includes(q) ||
                        String(o.tableNo || '').toLowerCase().includes(q) ||
                        String(o.roomNumber || '').toLowerCase().includes(q)
                      );
                    })
                    .map((o) => {
                      const matchedPay = roomPayments.find((rp) => rp.id === o.id || rp.orderNo === o.orderNo);
                      const shotUrl = matchedPay?.paymentScreenshot || null;
                      const utrRef = matchedPay?.paymentReference || o.onlinePaymentReference || '';
                      return (
                        <tr key={o.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3 font-black text-slate-900 dark:text-white">#{o.orderNo}</td>
                          <td className="px-4 py-3 font-bold text-slate-500">{String(o.orderType || '').replace(/_/g, ' ')}</td>
                          <td className="px-4 py-3 font-bold text-slate-700 dark:text-slate-300">
                            {o.roomNumber ? `Room ${o.roomNumber}` : o.tableNo || 'Counter'}
                          </td>
                          <td className="px-4 py-3 text-slate-500">{o.items?.length || 0} items</td>
                          <td className="px-4 py-3 text-slate-500">
                            {new Date(o.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 size={11} />
                              {o.folioId ? 'Paid (Linked to Room)' : 'Paid'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {shotUrl ? (
                              <button
                                type="button"
                                onClick={() => setPreviewPhoto({
                                  url: shotUrl,
                                  title: `Payment Screenshot · #${o.orderNo}`,
                                  subtitle: `${o.roomNumber ? `Room ${o.roomNumber}` : o.tableNo || 'Order'} · ₹${Number(o.grandTotal || 0).toFixed(0)}${utrRef ? ` · UTR: ${utrRef}` : ''}`,
                                })}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30 text-[10px] font-bold hover:bg-cyan-500/25 cursor-pointer"
                              >
                                <ImageIcon size={12} />
                                <span>View Photo</span>
                              </button>
                            ) : utrRef ? (
                              <span className="text-[10px] font-mono text-slate-500">{utrRef}</span>
                            ) : (
                              <span className="text-[10px] text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-black text-slate-900 dark:text-white">
                            ₹{Number(o.grandTotal || 0).toFixed(2)}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'BOOKINGS' && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users size={16} className="text-indigo-500" />
                <h2 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Group &amp; Room Booking Advances
                </h2>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: 'ALL', label: 'All Bookings' },
                  { key: 'GROUP', label: 'Group Bookings' },
                  { key: 'PAID', label: 'Advance Received' },
                  { key: 'DUE', label: 'Payment Pending' },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setBookingFilter(f.key as any)}
                    className={`px-3 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                      bookingFilter === f.key
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-400">
                    <th className="px-4 py-3">Booking No</th>
                    <th className="px-4 py-3">Guest</th>
                    <th className="px-4 py-3">Booking Type</th>
                    <th className="px-4 py-3">Rooms</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Paid / Advance</th>
                    <th className="px-4 py-3 text-right">Pending Due</th>
                    <th className="px-4 py-3">Payment Status</th>
                    <th className="px-4 py-3">Photo / Screenshot</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {bookings
                    .filter((b) => {
                      const isGroup = (b.rooms?.length || 0) > 1;
                      const folioPaid = (b.folios || []).reduce((s: number, f: any) => s + (Number(f.totalPayments) || 0), 0);
                      const paid = Math.max(Number(b.advanceAmount) || 0, folioPaid);
                      const due = Number(b.dueAmount ?? Math.max(0, (Number(b.totalAmount) || 0) - paid));

                      if (bookingFilter === 'GROUP' && !isGroup) return false;
                      if (bookingFilter === 'PAID' && paid <= 0) return false;
                      if (bookingFilter === 'DUE' && due <= 0) return false;

                      if (!search.trim()) return true;
                      const q = search.toLowerCase();
                      const gName = `${b.guest?.firstName || ''} ${b.guest?.lastName || ''}`.toLowerCase();
                      const roomsStr = (b.rooms || []).map((r: any) => r.room?.roomNumber || '').join(' ').toLowerCase();
                      return (
                        String(b.bookingNo || '').toLowerCase().includes(q) ||
                        gName.includes(q) ||
                        roomsStr.includes(q)
                      );
                    })
                    .map((b) => {
                      const isGroup = (b.rooms?.length || 0) > 1;
                      const gName = `${b.guest?.firstName || ''} ${b.guest?.lastName || ''}`.trim() || 'Guest';
                      const roomNos = (b.rooms || []).map((r: any) => r.room?.roomNumber).filter(Boolean);
                      const folioPaid = (b.folios || []).reduce((s: number, f: any) => s + (Number(f.totalPayments) || 0), 0);
                      const paid = Math.max(Number(b.advanceAmount) || 0, folioPaid);
                      const total = Number(b.totalAmount) || 0;
                      const due = Math.max(0, Number(b.dueAmount ?? total - paid));
                      const matchingRoomPayment = roomPayments.find(
                        (rp) => rp.paymentScreenshot && roomNos.includes(rp.roomNumber)
                      );
                      const docPhoto = matchingRoomPayment?.paymentScreenshot || b.guest?.documents?.[0]?.documentUrl || null;

                      return (
                        <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3 font-black text-slate-900 dark:text-white">{b.bookingNo}</td>
                          <td className="px-4 py-3 font-bold text-slate-700 dark:text-slate-200">{gName}</td>
                          <td className="px-4 py-3">
                            {isGroup ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30">
                                <Users size={11} />
                                Group ({b.rooms.length} Rooms)
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                <BedDouble size={11} />
                                Single Room
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-bold text-slate-600 dark:text-slate-300">
                            {roomNos.length > 0 ? roomNos.join(', ') : 'Unassigned'}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-slate-700 dark:text-slate-200">
                            ₹{total.toFixed(0)}
                          </td>
                          <td className="px-4 py-3 text-right font-black text-emerald-600 dark:text-emerald-400">
                            ₹{paid.toFixed(0)}
                          </td>
                          <td className="px-4 py-3 text-right font-black text-rose-600 dark:text-rose-400">
                            ₹{due.toFixed(0)}
                          </td>
                          <td className="px-4 py-3">
                            {due <= 0 ? (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                                Paid in Full
                              </span>
                            ) : paid > 0 ? (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-500/15 text-amber-600 dark:text-amber-400">
                                Advance Received
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-rose-500/15 text-rose-600 dark:text-rose-400">
                                Payment Pending
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {docPhoto ? (
                              <button
                                type="button"
                                onClick={() => setPreviewPhoto({
                                  url: docPhoto,
                                  title: `${b.bookingNo} · ${gName}`,
                                  subtitle: `Rooms: ${roomNos.join(', ') || 'N/A'}`,
                                })}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30 text-[10px] font-bold hover:bg-cyan-500/25 cursor-pointer"
                              >
                                <ImageIcon size={12} />
                                <span>View Photo</span>
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            {/* Group / Prepaid Room Order Screenshots Strip */}
            {roomPayments.filter((rp) => rp.paymentScreenshot).length > 0 && (
              <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-black uppercase tracking-wider text-cyan-500 flex items-center gap-1.5">
                    <ImageIcon size={14} />
                    <span>Uploaded Payment Screenshots (Group &amp; Prepaid Room Orders)</span>
                  </h3>
                  <span className="text-[10px] font-bold text-slate-400">
                    {roomPayments.filter((rp) => rp.paymentScreenshot).length} Screenshots
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                  {roomPayments
                    .filter((rp) => rp.paymentScreenshot)
                    .map((rp) => (
                      <button
                        key={rp.id}
                        type="button"
                        onClick={() => setPreviewPhoto({
                          url: rp.paymentScreenshot,
                          title: `Room ${rp.roomNumber} · #${rp.orderNo}`,
                          subtitle: `${rp.guestName} · ₹${Number(rp.grandTotal || 0).toFixed(0)}${rp.paymentReference ? ` · UTR: ${rp.paymentReference}` : ''}`,
                        })}
                        className="group rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 hover:border-cyan-500/60 p-2 text-left transition-all cursor-pointer"
                      >
                        <img
                          src={rp.paymentScreenshot}
                          alt={`Payment #${rp.orderNo}`}
                          className="w-full h-24 object-cover rounded-lg mb-1.5 bg-slate-900"
                        />
                        <p className="text-[10px] font-black text-slate-900 dark:text-white truncate">
                          Room {rp.roomNumber} · ₹{Number(rp.grandTotal || 0).toFixed(0)}
                        </p>
                        <p className="text-[9px] text-slate-500 truncate">{rp.guestName}</p>
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Orders Grid */}
        {activeTab === 'PENDING' && (
        loading && !orders.length ? (
          <div className="flex flex-col items-center justify-center py-32 space-y-4">
            <Loader2 className="w-8 h-8 text-orange-500 animate-spin" />
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Loading...</p>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-32 text-center opacity-50">
            <Store size={40} className="mb-4 text-slate-300" />
            <p className="font-black text-slate-400 uppercase tracking-widest text-xs">No pending bills</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
            {sortedOrders.map(order => {
              const statusInfo = STATUS_LABELS[order.status] || STATUS_LABELS['OPEN'];
              const isHighPriority = order.status === 'PAYMENT_AWAITING_APPROVAL' || order.paymentRequested;
              
              const roomNoLabel =
                order.roomNumber ||
                (order.tableNo && String(order.tableNo).toLowerCase().startsWith('room')
                  ? String(order.tableNo).replace(/^room\s*/i, '').trim()
                  : '') ||
                '';

              const loc = order.parkingSlot
                ? `P-${order.parkingSlot.name}`
                : roomNoLabel && order.table
                ? `Room ${roomNoLabel} · T-${order.table.name || order.tableNo}`
                : roomNoLabel
                ? `Room ${roomNoLabel}`
                : order.table
                ? `T-${order.table.name || order.tableNo}`
                : order.orderType === 'DELIVERY'
                ? 'Delivery'
                : order.orderType === 'TAKEAWAY'
                ? 'Takeaway'
                : 'Walk-in';
              const staff = order.servedBy?.fullName?.split(' ')[0] || order.staffMember?.name?.split(' ')[0];
              
              let sourceTitle = '';
              let sourceColor = '';
              if (staff) {
                sourceTitle = roomNoLabel ? `Room ${roomNoLabel} (${staff})` : `Staff Portal (${staff})`;
                sourceColor = 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-400 dark:border-indigo-800/50';
              } else if (roomNoLabel) {
                sourceTitle = `Room ${roomNoLabel}`;
                sourceColor = 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-400 dark:border-indigo-800/50';
              } else if (order.parkingSlot) {
                sourceTitle = `Parking QR`;
                sourceColor = 'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-900/30 dark:text-pink-400 dark:border-pink-800/50';
              } else if (order.table) {
                sourceTitle = `Table QR`;
                sourceColor = 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 dark:bg-fuchsia-900/30 dark:text-fuchsia-400 dark:border-fuchsia-800/50';
              } else {
                sourceTitle = `Counter`;
                sourceColor = 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700';
              }

              const tipInfo = parseTipRef(order.onlinePaymentReference);
              const hasTip = tipInfo.tip > 0;
              const cardStaffName = tipInfo.staffName || (order.servedBy?.fullName?.split(' ')[0]) || (order.staffMember?.name?.split(' ')[0]);

              return (
                <div
                  key={order.id}
                  onClick={() => { setSelectedOrder(order); setTipAmount(hasTip ? String(tipInfo.tip) : ''); setPayMethod(order.status === 'PAYMENT_AWAITING_APPROVAL' ? 'UPI' : 'CASH'); }}
                  className={`bg-white dark:bg-slate-900 rounded-xl border-2 p-3 transition-all cursor-pointer hover:shadow-md ${
                    settled === order.id ? 'border-emerald-500' : isHighPriority ? 'border-orange-500/50 bg-orange-50/10' : 'border-slate-100 dark:border-slate-800'
                  }`}
                >
                  <div className={`px-3 py-2 rounded-lg mb-3 border-2 text-xs font-black uppercase tracking-widest text-center ${sourceColor}`}>
                    {sourceTitle}
                  </div>

                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-slate-900 dark:text-white">#{order.orderNo?.slice(-6)}</span>
                      <div className={`flex items-center px-1.5 py-0.5 rounded text-[7px] font-black uppercase tracking-wider ${
                        order.parkingSlot ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-400' : 
                        roomNoLabel || order.orderType === 'ROOM_SERVICE' ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300' :
                        order.table ? 'bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-900/40 dark:text-fuchsia-400' : 
                        order.orderType === 'TAKEAWAY' ? 'bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-400' :
                        order.orderType === 'DELIVERY' ? 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-400' :
                        'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400'
                      }`}>
                        {order.parkingSlot ? 'PARKING' : (roomNoLabel || order.orderType === 'ROOM_SERVICE') ? `ROOM ${roomNoLabel || ''}`.trim() : order.table ? 'TABLE' : order.orderType || 'WALK-IN'}
                      </div>
                    </div>
                    <div className={`flex items-center gap-1 px-2 py-0.5 rounded-lg ${statusInfo.bg} ${statusInfo.color} border border-current/10`}>
                      <statusInfo.icon size={10} />
                      <span className="text-[8px] font-black uppercase">{statusInfo.label}</span>
                    </div>
                  </div>

                  <div className="space-y-2 mb-3">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-bold uppercase">Location</span>
                      <span className="font-black text-slate-700 dark:text-slate-200 truncate max-w-[150px] text-right">
                        {loc}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-bold uppercase">Guest</span>
                      <span className="font-black text-slate-700 dark:text-slate-200 truncate max-w-[100px]">
                        {order.guest?.firstName || (order.vehicleNumber ? order.vehicleNumber : 'Walk-in')}
                      </span>
                    </div>
                    {cardStaffName && (
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-slate-400 font-bold uppercase">Staff</span>
                        <span className="font-black text-indigo-600 dark:text-indigo-400 truncate max-w-[100px] flex items-center gap-1">
                          <User size={9} />{cardStaffName}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <div className="flex flex-col">
                      <p className="text-base font-black text-orange-600">₹{order.grandTotal?.toFixed(0)}</p>
                      {hasTip && (
                        <span className="text-[9px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest">+₹{tipInfo.tip.toFixed(0)} tip 🙏</span>
                      )}
                    </div>
                    <button className={`p-2 rounded-lg text-white shadow-sm transition-all active:scale-95 ${order.status === 'PAYMENT_AWAITING_APPROVAL' ? 'bg-amber-500' : 'bg-orange-500'}`}>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* Settle Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            
            <div className="bg-slate-900 p-5 flex items-center justify-between text-white">
              <div>
                <p className="text-[10px] font-black uppercase text-orange-400 tracking-widest">Settle Bill</p>
                <h2 className="text-xl font-black">#{selectedOrder.orderNo}</h2>
              </div>
              <button onClick={() => setSelectedOrder(null)} className="p-2 hover:bg-white/10 rounded-xl transition-colors">
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 no-scrollbar">
              
              {selectedOrder.status === 'PAYMENT_AWAITING_APPROVAL' && (() => {
                const tipInfo = parseTipRef(selectedOrder.onlinePaymentReference);
                const staffName = tipInfo.staffName || selectedOrder.servedBy?.fullName || selectedOrder.staffMember?.name || '';
                return (
                  <div className="space-y-2">
                    {/* UPI notice */}
                    <div className="bg-amber-50 dark:bg-amber-950/20 p-4 rounded-2xl border border-amber-200 dark:border-amber-800/50 flex items-center gap-3">
                      <Smartphone className="text-amber-500" size={24} />
                      <div>
                        <p className="text-[10px] font-black text-amber-600 uppercase">Verify UPI Payment</p>
                        <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Sent from Staff Portal</p>
                      </div>
                    </div>

                    {/* Staff name panel */}
                    {staffName && (
                      <div className="bg-indigo-50 dark:bg-indigo-950/20 p-3 rounded-2xl border border-indigo-200 dark:border-indigo-800/50 flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-black shrink-0 ${avatarColor(staffName)}`}>
                          {staffName.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p className="text-[9px] font-black text-indigo-500 uppercase tracking-widest">Served By</p>
                          <p className="text-sm font-black text-slate-800 dark:text-white">{staffName}</p>
                        </div>
                      </div>
                    )}

                    {/* Tip panel */}
                    {tipInfo.tip > 0 && (
                      <div className="bg-emerald-50 dark:bg-emerald-950/20 p-3 rounded-2xl border border-emerald-200 dark:border-emerald-800/50 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-xl">🙏</span>
                          <div>
                            <p className="text-[9px] font-black text-emerald-600 uppercase tracking-widest">Tip Added by Staff</p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">Pre-filled below</p>
                          </div>
                        </div>
                        <p className="text-2xl font-black text-emerald-600">₹{tipInfo.tip.toFixed(0)}</p>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl space-y-2">
                <div className="flex justify-between text-[10px] font-bold text-slate-500 uppercase">
                  <span>Subtotal</span><span>₹{selectedOrder.subtotal?.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-[10px] font-bold text-slate-500 uppercase">
                  <span>Tax (GST)</span><span>₹{selectedOrder.taxAmount?.toFixed(2)}</span>
                </div>
                <div className="pt-3 mt-1 border-t border-slate-200 dark:border-slate-700 flex justify-between items-end">
                   <div>
                     <p className="text-[9px] font-black text-slate-400 uppercase mb-1">Total</p>
                     <p className="text-3xl font-black text-orange-600 italic">₹{totalPayable.toFixed(0)}</p>
                   </div>
                   <div className="px-3 py-1 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 text-[10px] font-black uppercase">Pending</div>
                </div>
              </div>

              {/* Tip input */}
              <div>
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">💰 Add / Adjust Tip</p>
                <div className="grid grid-cols-4 gap-2">
                  {[10, 20, 50].map(t => (
                    <button key={t} onClick={() => setTipAmount(tipAmount === String(t) ? '' : String(t))}
                      className={`py-2 rounded-xl text-[10px] font-black border ${tipAmount === String(t) ? 'bg-orange-500 border-orange-500 text-white' : 'border-slate-200 dark:border-slate-800 hover:border-orange-500/50'}`}>
                      ₹{t}
                    </button>
                  ))}
                  <input type="number" value={tipAmount} onChange={e => setTipAmount(e.target.value)} placeholder="Tip"
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-[10px] font-black focus:outline-none" />
                </div>
              </div>

              {/* Payment Methods */}
              <div className="grid grid-cols-3 gap-2">
                {PAYMENT_METHODS.map(pm => {
                  const isSelected = payMethod === pm.key;
                  const isDisabled = selectedOrder.status === 'PAYMENT_AWAITING_APPROVAL' && pm.key !== 'UPI';
                  return (
                    <button key={pm.key} onClick={() => !isDisabled && setPayMethod(pm.key as any)} disabled={isDisabled}
                      className={`flex flex-col items-center gap-2 p-3 rounded-2xl border-2 transition-all ${isSelected ? `border-orange-500 ${pm.bg}` : isDisabled ? 'opacity-30' : 'border-slate-100 dark:border-slate-800'}`}>
                      <pm.icon size={18} className={isSelected ? 'text-orange-500' : 'text-slate-400'} />
                      <span className={`text-[9px] font-black uppercase ${isSelected ? 'text-orange-600' : 'text-slate-400'}`}>{pm.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-3 pt-4">
                <button onClick={() => setSelectedOrder(null)} disabled={!!settling} className="flex-1 py-4 bg-slate-100 dark:bg-slate-800 rounded-2xl font-black text-xs uppercase text-slate-500">Cancel</button>
                <button onClick={handleSettle} disabled={!!settling} className="flex-[2] py-4 bg-orange-500 text-white rounded-2xl font-black text-sm uppercase shadow-lg shadow-orange-500/20 active:scale-95 disabled:opacity-50">
                  {settling ? 'Settling...' : selectedOrder.status === 'PAYMENT_AWAITING_APPROVAL' ? 'Confirm & Print' : `Settle ₹${totalPayable.toFixed(0)}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Payment Screenshot / Photo Preview Modal */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">{previewPhoto.title}</h3>
                {previewPhoto.subtitle && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{previewPhoto.subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-4 bg-slate-950 flex items-center justify-center">
              <img
                src={previewPhoto.url}
                alt={previewPhoto.title}
                className="max-h-[70vh] w-auto object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
