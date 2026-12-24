'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Search, ReceiptText, IndianRupee, TrendingUp,
  Calculator, ChevronDown, ChevronUp, Calendar,
  Filter, Package, User, Truck, Hash, Clock,
  BedDouble, LayoutGrid, ShoppingBag, RefreshCw,
  CheckCircle2, CreditCard, X
} from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { useToast } from '@/components/ui/Toast';

interface OrderItem {
  id: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  product: { id: string; name: string; sku?: string };
}

interface Bill {
  id: string;
  orderNo: string;
  orderType: string;
  tableNo?: string;
  roomId?: string;
  roomNumber?: string;
  folioId?: string | null;
  status: string;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  grandTotal: number;
  createdAt: string;
  items: OrderItem[];
  staffMember?: { id: string; name: string };
  driver?: { id: string; name: string };
  guest?: { id: string; firstName?: string; lastName?: string; mobile?: string };
  deliveryCustomerName?: string;
  deliveryPhone?: string;
  deliveryAddress?: string;
  deliveryInstructions?: string;
}

interface BillSummary {
  totalOrders: number;
  totalSubtotal: number;
  totalTax: number;
  totalDiscount: number;
  totalGrand: number;
  averageOrder: number;
}

type DatePreset = 'today' | 'yesterday' | 'week' | 'month' | 'all' | 'custom';

import { useSearchParams } from 'next/navigation';

export default function OrdersPage() {
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get('search') || '';

  const { showToast } = useToast();
  const [drivers, setDrivers] = useState<any[]>([]);

  useEffect(() => {
    fetch('/api/drivers')
      .then(res => res.json())
      .then(json => {
        if (json.success) setDrivers(json.data);
      })
      .catch(err => console.error(err));
  }, []);

  const [bills, setBills] = useState<Bill[]>([]);
  const [summary, setSummary] = useState<BillSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(initialSearch);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customDate, setCustomDate] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'ROOM_SERVICE' | 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'KITCHEN' | 'READY' | 'SERVED' | 'SETTLED'>('ALL');

  // Action states
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [settleModalOrder, setSettleModalOrder] = useState<Bill | null>(null);
  const [settleOption, setSettleOption] = useState<'PAY_NOW' | 'ROOM_BILL'>('PAY_NOW');
  const [settleMethod, setSettleMethod] = useState<'CASH' | 'UPI' | 'CARD'>('CASH');
  const [occupiedRooms, setOccupiedRooms] = useState<any[]>([]);
  const [selectedBookingId, setSelectedBookingId] = useState<string>('');
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [matchedRoomCheckedIn, setMatchedRoomCheckedIn] = useState<boolean>(true);

  const handleCompleteOrder = async (order: Bill) => {
    setActionLoadingId(order.id);
    try {
      const res = await fetch(`/api/pos-orders/${order.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'COMPLETED' }),
      });
      const json = await res.json();
      if (res.ok && json.success !== false) {
        showToast(`Order #${order.orderNo} marked as completed`, 'success');
        fetchBills();
      } else {
        showToast(json.message || 'Failed to complete order', 'error');
      }
    } catch {
      showToast('Failed to complete order', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  const openOrderSettlement = (order: Bill) => {
    setSettleModalOrder(order);
    setSettleMethod('CASH');
    setSettleOption('PAY_NOW');
    setSelectedBookingId('');
    setMatchedRoomCheckedIn(true);

    setLoadingRooms(true);
    fetch('/api/hotel/bookings')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.data)) {
          const active = d.data.filter((b: any) => b.status === 'CHECKED_IN' && b.rooms?.[0]?.room);
          setOccupiedRooms(active);
          if (isRoomOrder(order)) {
            const targetRoomNo = extractRoomNo(order).toLowerCase();
            const match = active.find(
              (b: any) =>
                String(b.rooms?.[0]?.room?.roomNumber || '').toLowerCase() === targetRoomNo ||
                String(b.rooms?.[0]?.room?.id || '').toLowerCase() === targetRoomNo
            );
            if (match) {
              setSelectedBookingId(match.id);
              setMatchedRoomCheckedIn(true);
            } else {
              setMatchedRoomCheckedIn(false);
              setSettleOption('PAY_NOW');
            }
          } else {
            // Table / Takeaway / Delivery order: allow attaching to any checked-in room if available
            setMatchedRoomCheckedIn(active.length > 0);
          }
        } else {
          setOccupiedRooms([]);
          setMatchedRoomCheckedIn(false);
        }
      })
      .catch(() => {
        setOccupiedRooms([]);
        setMatchedRoomCheckedIn(false);
      })
      .finally(() => setLoadingRooms(false));
  };

  const handleConfirmSettlement = async () => {
    if (!settleModalOrder) return;
    setActionLoadingId(settleModalOrder.id);
    try {
      if (settleOption === 'ROOM_BILL') {
        const booking = occupiedRooms.find((b) => b.id === selectedBookingId);
        const roomNumber = booking?.rooms?.[0]?.room?.roomNumber || settleModalOrder.roomNumber;
        let folioId = booking?.folios?.[0]?.id;

        if (!folioId && roomNumber) {
          const lookupRes = await fetch(`/api/hotel/post-to-room?roomNumber=${encodeURIComponent(roomNumber)}`);
          const lookupJson = await lookupRes.json();
          if (lookupJson.success && lookupJson.data?.folioId) {
            folioId = lookupJson.data.folioId;
          }
        }
        if (!folioId) {
          showToast('Please select an occupied room with an open bill', 'error');
          return;
        }

        const res = await fetch('/api/hotel/folios/link-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            folioId,
            posOrderId: settleModalOrder.id,
            roomId: booking?.rooms?.[0]?.room?.id || undefined,
            alreadyPaid: false,
          }),
        });
        const json = await res.json();
        if (res.ok && json.success !== false) {
          showToast(`Order #${settleModalOrder.orderNo} added to Room ${roomNumber} bill`, 'success');
          setSettleModalOrder(null);
          fetchBills();
        } else {
          showToast(json.message || 'Failed to add to room bill', 'error');
        }
      } else {
        const res = await fetch('/api/pos-orders/counter-settle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: settleModalOrder.id,
            paymentMethod: settleMethod,
          }),
        });
        const json = await res.json();
        if (res.ok && json.success !== false) {
          showToast(`Order #${settleModalOrder.orderNo} settled via ${settleMethod}`, 'success');
          setSettleModalOrder(null);
          fetchBills();
        } else {
          showToast(json.message || 'Failed to settle order', 'error');
        }
      }
    } catch {
      showToast('Failed to process settlement', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  // Auto-fill from URL on mount or param change
  useEffect(() => {
    if (initialSearch) {
      setSearch(initialSearch);
      // Optional: switch date preset to 'all' if searching, so we find it regardless of date
      setDatePreset('all');
    }
  }, [initialSearch]);

  const fetchBills = async () => {
    setLoading(true);
    try {
      let url = '/api/bills';
      const params = new URLSearchParams();
      params.set('includeAllStatuses', 'true');
      params.set('scope', 'org');

      const toLocalYMD = (d: Date) => d.toLocaleDateString('en-CA');

      if (datePreset === 'today') {
        params.set('date', toLocalYMD(new Date()));
      } else if (datePreset === 'yesterday') {
        const y = new Date();
        y.setDate(y.getDate() - 1);
        params.set('date', toLocalYMD(y));
      } else if (datePreset === 'week') {
        const end = new Date();
        const start = new Date();
        start.setDate(start.getDate() - 7);
        params.set('startDate', toLocalYMD(start));
        params.set('endDate', toLocalYMD(end));
      } else if (datePreset === 'month') {
        const end = new Date();
        const start = new Date();
        start.setDate(start.getDate() - 30);
        params.set('startDate', toLocalYMD(start));
        params.set('endDate', toLocalYMD(end));
      } else if (datePreset === 'custom' && customDate) {
        params.set('date', customDate);
      }

      const qs = params.toString();
      if (qs) url += '?' + qs;

      const res = await fetch(url);
      const json = await res.json();
      if (json.success) {
        setBills(json.data.orders || []);
        setSummary(json.data.summary || null);
      } else {
        showToast(json.message || 'Failed to load orders', 'error');
      }
    } catch (err) {
      console.error('Failed to fetch bills:', err);
      showToast('Failed to load orders', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBills();
    const interval = setInterval(() => {
      fetchBills();
    }, 15000);
    return () => clearInterval(interval);
  }, [datePreset, customDate]);

  const isRoomOrder = (b: Bill) =>
    b.orderType === 'ROOM_SERVICE' ||
    Boolean(b.roomId || b.roomNumber) ||
    (b.tableNo || '').toLowerCase().startsWith('room');
  const isSettledStatus = (s: string) => ['SETTLED', 'COMPLETED', 'PAID'].includes(s);
  const extractRoomNo = (b: Bill) =>
    String(b.roomNumber || b.roomId || b.tableNo || '')
      .replace(/^room\s*/i, '')
      .trim();

  const filteredBills = useMemo(() => {
    return bills.filter((b) => {
      if (typeFilter === 'ROOM_SERVICE') {
        if (!isRoomOrder(b)) return false;
      } else if (typeFilter !== 'ALL') {
        if (b.orderType !== typeFilter) return false;
      }

      if (statusFilter === 'ACTIVE') {
        if (isSettledStatus(b.status) || b.status === 'CANCELLED') return false;
      } else if (statusFilter === 'KITCHEN') {
        if (!['OPEN', 'PENDING', 'PLACED', 'ACCEPTED', 'IN_KITCHEN', 'KOT_RUNNING', 'PREPARING'].includes(b.status)) return false;
      } else if (statusFilter === 'READY') {
        if (!['READY', 'READY_TO_SERVE'].includes(b.status)) return false;
      } else if (statusFilter === 'SERVED') {
        if (!['SERVED', 'BILL_PRINTED'].includes(b.status)) return false;
      } else if (statusFilter === 'SETTLED') {
        if (!isSettledStatus(b.status)) return false;
      }

      if (!search) return true;
      const q = search.toLowerCase();
      return (
        b.orderNo.toLowerCase().includes(q) ||
        b.tableNo?.toLowerCase().includes(q) ||
        b.roomNumber?.toLowerCase().includes(q) ||
        b.roomId?.toLowerCase().includes(q) ||
        b.staffMember?.name?.toLowerCase().includes(q) ||
        b.driver?.name?.toLowerCase().includes(q) ||
        b.guest?.firstName?.toLowerCase().includes(q) ||
        b.guest?.lastName?.toLowerCase().includes(q) ||
        b.deliveryCustomerName?.toLowerCase().includes(q)
      );
    });
  }, [bills, search, typeFilter, statusFilter]);

  const orderCounts = useMemo(() => {
    const room = bills.filter(isRoomOrder);
    const dineIn = bills.filter((b) => b.orderType === 'DINE_IN' && !isRoomOrder(b));
    const takeaway = bills.filter((b) => b.orderType === 'TAKEAWAY');
    const delivery = bills.filter((b) => b.orderType === 'DELIVERY');
    const active = bills.filter((b) => !isSettledStatus(b.status) && b.status !== 'CANCELLED');
    return {
      all: bills.length,
      active: active.length,
      room: room.length,
      roomActive: room.filter((b) => !isSettledStatus(b.status) && b.status !== 'CANCELLED').length,
      dineIn: dineIn.length,
      dineInActive: dineIn.filter((b) => !isSettledStatus(b.status) && b.status !== 'CANCELLED').length,
      takeaway: takeaway.length,
      takeawayActive: takeaway.filter((b) => !isSettledStatus(b.status) && b.status !== 'CANCELLED').length,
      delivery: delivery.length,
      deliveryActive: delivery.filter((b) => !isSettledStatus(b.status) && b.status !== 'CANCELLED').length,
    };
  }, [bills]);

  // Compute filtered totals
  const filteredTotal = useMemo(() => {
    return filteredBills.reduce((sum, b) => sum + b.grandTotal, 0);
  }, [filteredBills]);

  const summaryCards = [
    {
      label: 'Total Bills',
      value: summary?.totalOrders?.toString() || '0',
      icon: ReceiptText,
      color: 'from-pos-primary to-pos-primary-dark',
      bg: 'bg-pos-primary/10',
      text: 'text-pos-primary',
    },
    {
      label: 'Total Revenue',
      value: `₹${(summary?.totalGrand || 0).toFixed(2)}`,
      icon: IndianRupee,
      color: 'from-emerald-500 to-teal-600',
      bg: 'bg-emerald-50',
      text: 'text-emerald-600',
    },
    {
      label: 'Total Tax',
      value: `₹${(summary?.totalTax || 0).toFixed(2)}`,
      icon: Calculator,
      color: 'from-amber-500 to-orange-600',
      bg: 'bg-amber-50',
      text: 'text-amber-600',
    },
    {
      label: 'Avg Order',
      value: `₹${(summary?.averageOrder || 0).toFixed(2)}`,
      icon: TrendingUp,
      color: 'from-rose-500 to-pink-600',
      bg: 'bg-rose-50',
      text: 'text-rose-600',
    },
  ];

  const datePresets: { key: DatePreset; label: string }[] = [
    { key: 'today', label: 'Today' },
    { key: 'yesterday', label: 'Yesterday' },
    { key: 'week', label: '7 Days' },
    { key: 'month', label: '30 Days' },
    { key: 'all', label: 'All' },
    { key: 'custom', label: 'Pick Date' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeader
          title="Orders Control"
          subtitle={`All Room, Table & Takeaway orders · Revenue ₹${(summary?.totalGrand || 0).toFixed(0)}`}
          showBack
          backUrl="/operations"
        />
        <button
          type="button"
          onClick={fetchBills}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-xs font-bold text-gray-700 dark:text-slate-200 hover:border-pos-primary/50 transition-all cursor-pointer disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* ── Order Type Breakdown Cards (Click to Filter) ──── */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { key: 'ALL', label: 'All Orders', count: orderCounts.all, activeCount: orderCounts.active, icon: ReceiptText, cls: 'text-pos-primary bg-pos-primary/10 border-pos-primary/30' },
          { key: 'ROOM_SERVICE', label: 'Room Orders', count: orderCounts.room, activeCount: orderCounts.roomActive, icon: BedDouble, cls: 'text-indigo-500 bg-indigo-500/10 border-indigo-500/30' },
          { key: 'DINE_IN', label: 'Table (Dine-In)', count: orderCounts.dineIn, activeCount: orderCounts.dineInActive, icon: LayoutGrid, cls: 'text-orange-500 bg-orange-500/10 border-orange-500/30' },
          { key: 'TAKEAWAY', label: 'Takeaway', count: orderCounts.takeaway, activeCount: orderCounts.takeawayActive, icon: ShoppingBag, cls: 'text-amber-500 bg-amber-500/10 border-amber-500/30' },
          { key: 'DELIVERY', label: 'Delivery', count: orderCounts.delivery, activeCount: orderCounts.deliveryActive, icon: Truck, cls: 'text-rose-500 bg-rose-500/10 border-rose-500/30' },
        ].map((card) => {
          const isSelected = typeFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setTypeFilter(card.key as any)}
              className={`text-left rounded-2xl border p-4 transition-all cursor-pointer ${
                isSelected
                  ? 'bg-white dark:bg-slate-900 border-pos-primary shadow-md ring-2 ring-pos-primary/20'
                  : 'bg-white dark:bg-slate-900 border-gray-100 dark:border-slate-800 hover:border-gray-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${card.cls}`}>
                  <card.icon size={16} />
                </div>
                {card.activeCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                    {card.activeCount} Live
                  </span>
                )}
              </div>
              <p className="text-xl font-black text-gray-900 dark:text-white">{card.count}</p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500 mt-0.5">
                {card.label}
              </p>
            </button>
          );
        })}
      </div>

      {/* ── Filters Bar ────────────────────────────────────── */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-100 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-50 dark:border-slate-800 bg-gray-50/30 dark:bg-slate-800/30 flex flex-wrap items-center justify-between gap-3">
          {/* Search */}
          <div className="relative w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500" size={16} />
            <input
              type="text"
              placeholder="Search order no, room, table, staff..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10 pr-4 py-2.5 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-xs w-full focus:ring-2 focus:ring-pos-primary/20 transition-all font-medium text-gray-900 dark:text-white outline-none"
            />
          </div>

          {/* Order Type Filter Tabs */}
          <div className="flex flex-wrap bg-gray-100 dark:bg-slate-800 p-1 rounded-xl gap-1">
            {[
              { key: 'ALL', label: 'All' },
              { key: 'ROOM_SERVICE', label: 'Room Orders' },
              { key: 'DINE_IN', label: 'Table (Dine-In)' },
              { key: 'TAKEAWAY', label: 'Takeaway' },
              { key: 'DELIVERY', label: 'Delivery' },
            ].map((t) => (
              <button
                key={t.key}
                onClick={() => setTypeFilter(t.key as any)}
                className={`px-3 py-1.5 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                  typeFilter === t.key
                    ? 'bg-white dark:bg-slate-700 text-pos-primary shadow-sm'
                    : 'text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Status Filter Tabs */}
          <div className="flex flex-wrap bg-gray-100 dark:bg-slate-800 p-1 rounded-xl gap-1">
            {[
              { key: 'ALL', label: 'All Status' },
              { key: 'ACTIVE', label: 'Running' },
              { key: 'KITCHEN', label: 'In Kitchen' },
              { key: 'READY', label: 'Ready' },
              { key: 'SERVED', label: 'Served' },
              { key: 'SETTLED', label: 'Settled' },
            ].map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setStatusFilter(s.key as any)}
                className={`px-3 py-1.5 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                  statusFilter === s.key
                    ? 'bg-white dark:bg-slate-700 text-pos-primary shadow-sm'
                    : 'text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* Date Presets */}
          <div className="flex items-center gap-2">
            <div className="flex bg-gray-100 dark:bg-slate-800 p-1 rounded-xl">
              {datePresets.map((dp) => (
                <button
                  key={dp.key}
                  onClick={() => setDatePreset(dp.key)}
                  className={`px-3 py-1.5 text-[10px] font-bold rounded-lg transition-all ${
                    datePreset === dp.key
                    ? 'bg-white dark:bg-slate-700 text-pos-primary shadow-sm'
                      : 'text-gray-400 dark:text-slate-500 hover:text-gray-600 dark:hover:text-slate-300'
                  }`}
                >
                  {dp.label}
                </button>
              ))}
            </div>
            {datePreset === 'custom' && (
              <input
                type="date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="px-3 py-2 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-medium bg-white dark:bg-slate-800 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-pos-primary/20"
              />
            )}
          </div>
        </div>

        {/* ── Bills Table ────────────────────────────────────── */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50/80 dark:bg-slate-800/50 border-b border-gray-100 dark:border-slate-800">
                <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-slate-400 w-8"></th>
                <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-slate-400">Bill No</th>
                <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-slate-400">Date & Time</th>
                <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-slate-400">Type</th>
                <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-slate-400">Room / Table</th>
                <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-slate-400">Status</th>
                <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-slate-400">Items</th>
                <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-slate-400">Staff</th>
                <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-slate-400 text-right">Subtotal</th>
                <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-slate-400 text-right">Tax</th>
                <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-slate-400 text-right">Grand Total</th>
                <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-slate-400 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    {Array.from({ length: 12 }).map((_, j) => (
                      <td key={j} className="px-5 py-5">
                        <div className="h-4 bg-gray-100 dark:bg-slate-800 rounded w-full"></div>
                      </td>
                    ))}
                  </tr>
                ))
              ) : filteredBills.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-6 py-20 text-center">
                    <div className="flex flex-col items-center gap-3 text-gray-300 dark:text-slate-700">
                      <ReceiptText size={48} />
                      <p className="text-xs font-bold uppercase tracking-widest">No bills found</p>
                      <p className="text-[10px] font-medium text-gray-400 dark:text-slate-600">Try changing the date filter or search term</p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredBills.map((bill) => (
                  <React.Fragment key={bill.id}>
                    {/* Main Row */}
                    <tr
                      className="hover:bg-pos-primary/5 dark:hover:bg-pos-primary/10 transition-colors cursor-pointer group"
                      onClick={() => setExpandedId(expandedId === bill.id ? null : bill.id)}
                    >
                      <td className="px-5 py-4">
                        <button className="w-6 h-6 rounded-lg bg-gray-100 dark:bg-slate-800 group-hover:bg-pos-primary/10 flex items-center justify-center text-gray-400 group-hover:text-pos-primary transition-all">
                          {expandedId === bill.id ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-pos-primary/10 flex items-center justify-center text-pos-primary">
                            <Hash size={13} />
                          </div>
                          <span className="text-xs font-bold text-gray-900 dark:text-white tracking-tight">{bill.orderNo}</span>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-col">
                          <span className="text-xs font-bold text-gray-800 dark:text-slate-200">
                            {new Date(bill.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </span>
                          <span className="text-[10px] text-gray-400 dark:text-slate-500 font-medium flex items-center gap-1 mt-0.5">
                            <Clock size={9} />
                            {new Date(bill.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md ${
                          bill.orderType === 'DINE_IN' ? 'bg-pos-primary/10 text-pos-primary'
                            : bill.orderType === 'ROOM_SERVICE' ? 'bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400'
                            : bill.orderType === 'TAKEAWAY' ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400'
                            : bill.orderType === 'DELIVERY' ? 'bg-orange-50 dark:bg-orange-950/30 text-orange-600 dark:text-orange-400'
                            : 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400'
                        }`}>
                          {bill.orderType.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(bill.roomNumber || bill.roomId || (bill.tableNo || '').toLowerCase().startsWith('room')) && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 border border-indigo-500/30">
                              Room {extractRoomNo(bill)}
                            </span>
                          )}
                          {bill.tableNo && !(bill.tableNo || '').toLowerCase().startsWith('room') && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-pos-primary/10 text-pos-primary">
                              Table {bill.tableNo}
                            </span>
                          )}
                          {!bill.roomNumber && !bill.roomId && !bill.tableNo && (
                            bill.orderType === 'TAKEAWAY' ? (
                              <span className="text-xs font-bold text-amber-600 dark:text-amber-400">Takeaway Counter</span>
                            ) : (
                              <span className="text-xs font-bold text-gray-500 dark:text-slate-400">—</span>
                            )
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${
                          ['SETTLED', 'COMPLETED', 'PAID'].includes(bill.status)
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : bill.status === 'CANCELLED'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        }`}>
                          {bill.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <span className="text-xs font-bold text-gray-800 dark:text-slate-200 bg-gray-100 dark:bg-slate-800 px-2 py-1 rounded-md">
                          {bill.items?.length || 0}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-1.5">
                          {bill.staffMember ? (
                            <>
                              <User size={11} className="text-gray-400 dark:text-slate-500" />
                              <span className="text-xs font-bold text-gray-600 dark:text-slate-400 capitalize">{bill.staffMember.name}</span>
                            </>
                          ) : bill.driver ? (
                            <>
                              <Truck size={11} className="text-gray-400 dark:text-slate-500" />
                              <span className="text-xs font-bold text-gray-600 dark:text-slate-400 capitalize">{bill.driver.name}</span>
                            </>
                          ) : (
                            <span className="text-xs text-gray-300 dark:text-slate-700 font-medium">—</span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <span className="text-xs font-bold text-gray-700 dark:text-slate-300">₹{bill.subtotal.toFixed(2)}</span>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <span className="text-xs font-bold text-amber-600 dark:text-amber-400">₹{bill.taxAmount.toFixed(2)}</span>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <span className="text-sm font-bold text-gray-900 dark:text-white">₹{bill.grandTotal.toFixed(2)}</span>
                      </td>
                      <td className="px-5 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                          {bill.folioId && (
                            <span className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                              isSettledStatus(bill.status)
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
                                : 'bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 border-indigo-500/30'
                            }`}>
                              {isSettledStatus(bill.status) ? 'Room Bill (Paid)' : 'On Room Bill'}
                            </span>
                          )}
                          {!isSettledStatus(bill.status) && bill.status !== 'CANCELLED' && (
                            <>
                              <button
                                type="button"
                                disabled={actionLoadingId === bill.id}
                                onClick={() => handleCompleteOrder(bill)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25 border border-emerald-500/30 transition-all cursor-pointer disabled:opacity-50"
                                title="Mark Order Complete"
                              >
                                <CheckCircle2 size={12} />
                                <span>Complete</span>
                              </button>
                              {!bill.folioId && (
                                <button
                                  type="button"
                                  disabled={actionLoadingId === bill.id}
                                  onClick={() => openOrderSettlement(bill)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold bg-pos-primary/15 text-pos-primary hover:bg-pos-primary/25 border border-pos-primary/30 transition-all cursor-pointer disabled:opacity-50"
                                  title="Order Settlement"
                                >
                                  <CreditCard size={12} />
                                  <span>Settle</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* Expanded Items Row */}
                    {expandedId === bill.id && (
                      <tr className="bg-gray-50/60 dark:bg-slate-900/50">
                        <td colSpan={12} className="px-8 py-4">
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {/* Items Table */}
                            <div className="md:col-span-2 bg-white dark:bg-slate-900 rounded-xl border border-gray-100 dark:border-slate-800 shadow-sm overflow-hidden">
                              <div className="px-4 py-2.5 bg-pos-primary/5 dark:bg-pos-primary/10 border-b border-pos-primary/10 dark:border-pos-primary/20 flex items-center gap-2">
                                <Package size={12} className="text-pos-primary" />
                                <span className="text-[10px] font-bold uppercase tracking-widest text-pos-primary">
                                  Order Items — {bill.orderNo}
                                </span>
                              </div>
                              <table className="w-full">
                                <thead>
                                  <tr className="border-b border-gray-100 dark:border-slate-800">
                                    <th className="px-4 py-2.5 text-[9px] font-bold uppercase tracking-widest text-gray-400 dark:text-slate-500 text-left">#</th>
                                    <th className="px-4 py-2.5 text-[9px] font-bold uppercase tracking-widest text-gray-400 dark:text-slate-500 text-left">Item Name</th>
                                    <th className="px-4 py-2.5 text-[9px] font-bold uppercase tracking-widest text-gray-400 dark:text-slate-500 text-center">Qty</th>
                                    <th className="px-4 py-2.5 text-[9px] font-bold uppercase tracking-widest text-gray-400 dark:text-slate-500 text-right">Rate</th>
                                    <th className="px-4 py-2.5 text-[9px] font-bold uppercase tracking-widest text-gray-400 dark:text-slate-500 text-right">Amount</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-50 dark:divide-slate-800">
                                  {bill.items?.map((item, idx) => (
                                    <tr key={item.id} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/50">
                                      <td className="px-4 py-2.5 text-[11px] font-bold text-gray-400 dark:text-slate-500">{idx + 1}</td>
                                      <td className="px-4 py-2.5 text-[11px] font-bold text-gray-800 dark:text-slate-200">{item.product?.name || 'Unknown'}</td>
                                      <td className="px-4 py-2.5 text-[11px] font-bold text-gray-900 dark:text-white text-center">{item.quantity}</td>
                                      <td className="px-4 py-2.5 text-[11px] font-bold text-gray-600 dark:text-slate-400 text-right">₹{item.unitPrice.toFixed(2)}</td>
                                      <td className="px-4 py-2.5 text-[11px] font-bold text-gray-900 dark:text-white text-right">₹{item.totalAmount.toFixed(2)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>

                            {/* Customer & Delivery Card */}
                            {(bill.orderType === 'DELIVERY' || bill.orderType === 'TAKEAWAY' || bill.deliveryCustomerName) && (
                              <div className="bg-white dark:bg-slate-900 rounded-xl border border-gray-100 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col">
                                <div className="px-4 py-2.5 bg-rose-500/5 dark:bg-rose-500/10 border-b border-rose-500/10 dark:border-rose-500/20 flex items-center gap-2">
                                  <Truck size={12} className="text-rose-500" />
                                  <span className="text-[10px] font-bold uppercase tracking-widest text-rose-500">
                                    {bill.orderType === 'DELIVERY' ? 'Delivery Details' : 'Pickup Details'}
                                  </span>
                                </div>
                                <div className="p-4 space-y-3.5 flex-1">
                                  <div className="space-y-1">
                                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block">Customer Name</span>
                                    <span className="text-xs font-black text-slate-800 dark:text-slate-100 block">{bill.deliveryCustomerName || 'Guest'}</span>
                                  </div>
                                  <div className="space-y-1">
                                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block">Phone Number</span>
                                    <span className="text-xs font-black text-slate-800 dark:text-slate-100 block">{bill.deliveryPhone || 'N/A'}</span>
                                  </div>
                                  {bill.orderType === 'DELIVERY' && (
                                    <div className="space-y-1">
                                      <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block">Delivery Address</span>
                                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300 block whitespace-pre-wrap leading-relaxed">{bill.deliveryAddress || 'N/A'}</span>
                                    </div>
                                  )}
                                  {bill.deliveryInstructions && (
                                    <div className="space-y-1">
                                      <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block">Special Instructions</span>
                                      <span className="text-xs font-semibold text-rose-500 block italic">"{bill.deliveryInstructions}"</span>
                                    </div>
                                  )}

                                  {/* Delivery & Rider Management Section */}
                                  {bill.orderType === 'DELIVERY' && (
                                    <div className="space-y-4 pt-3.5 border-t border-slate-100 dark:border-slate-850">
                                      {/* Driver Selector */}
                                      <div className="space-y-1.5">
                                        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block">Assign Delivery Rider</span>
                                        <select
                                          value={bill.driver?.id || ''}
                                          onChange={async (e) => {
                                            const dId = e.target.value;
                                            try {
                                              const res = await fetch(`/api/pos-orders/${bill.id}`, {
                                                method: 'PUT',
                                                headers: { 'Content-Type': 'application/json' },
                                                body: JSON.stringify({ driverId: dId }),
                                              });
                                              if (res.ok) {
                                                fetchBills();
                                                showToast('Delivery rider assigned successfully', 'success');
                                              }
                                            } catch (err) {
                                              showToast('Failed to assign rider', 'error');
                                            }
                                          }}
                                          className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold rounded-xl px-3 py-2 text-slate-850 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-pos-primary"
                                        >
                                          <option value="">No Rider Assigned</option>
                                          {drivers.map((drv: any) => (
                                            <option key={drv.id} value={drv.id}>
                                              {drv.name} ({drv.vehicleNumber || 'No Vehicle'})
                                            </option>
                                          ))}
                                        </select>
                                      </div>

                                      {/* Status Action Buttons */}
                                      <div className="space-y-1.5">
                                        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block">Order Status Controls</span>
                                        <div className="grid grid-cols-2 gap-2">
                                          <button
                                            onClick={async () => {
                                              try {
                                                const res = await fetch(`/api/pos-orders/${bill.id}`, {
                                                  method: 'PUT',
                                                  headers: { 'Content-Type': 'application/json' },
                                                  body: JSON.stringify({ status: 'IN_KITCHEN' }),
                                                });
                                                if (res.ok) {
                                                  fetchBills();
                                                  showToast('Order moved to kitchen preparation', 'success');
                                                }
                                              } catch (err) {
                                                showToast('Failed to update status', 'error');
                                              }
                                            }}
                                            className={`px-2 py-1.5 text-[9px] font-black uppercase tracking-wider rounded-lg border transition-all ${
                                              bill.status === 'IN_KITCHEN'
                                                ? 'bg-blue-600 border-blue-600 text-white shadow-md'
                                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                                            }`}
                                          >
                                            Preparing
                                          </button>

                                          <button
                                            onClick={async () => {
                                              try {
                                                const res = await fetch(`/api/pos-orders/${bill.id}`, {
                                                  method: 'PUT',
                                                  headers: { 'Content-Type': 'application/json' },
                                                  body: JSON.stringify({ status: 'READY' }),
                                                });
                                                if (res.ok) {
                                                  fetchBills();
                                                  showToast('Order marked as ready', 'success');
                                                }
                                              } catch (err) {
                                                showToast('Failed to update status', 'error');
                                              }
                                            }}
                                            className={`px-2 py-1.5 text-[9px] font-black uppercase tracking-wider rounded-lg border transition-all ${
                                              bill.status === 'READY'
                                                ? 'bg-amber-500 border-amber-500 text-white shadow-md'
                                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                                            }`}
                                          >
                                            Ready
                                          </button>

                                          <button
                                            onClick={async () => {
                                              try {
                                                const res = await fetch(`/api/pos-orders/${bill.id}`, {
                                                  method: 'PUT',
                                                  headers: { 'Content-Type': 'application/json' },
                                                  body: JSON.stringify({ status: 'SETTLED' }),
                                                });
                                                if (res.ok) {
                                                  fetchBills();
                                                  showToast('Order dispatched (Out for Delivery)', 'success');
                                                }
                                              } catch (err) {
                                                showToast('Failed to update status', 'error');
                                              }
                                            }}
                                            className={`px-2 py-1.5 text-[9px] font-black uppercase tracking-wider rounded-lg border transition-all ${
                                              bill.status === 'SETTLED'
                                                ? 'bg-indigo-600 border-indigo-600 text-white shadow-md'
                                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                                            }`}
                                          >
                                            Dispatched
                                          </button>

                                          <button
                                            onClick={async () => {
                                              try {
                                                const res = await fetch(`/api/pos-orders/${bill.id}`, {
                                                  method: 'PUT',
                                                  headers: { 'Content-Type': 'application/json' },
                                                  body: JSON.stringify({ status: 'COMPLETED' }),
                                                });
                                                if (res.ok) {
                                                  fetchBills();
                                                  showToast('Order marked as delivered/completed', 'success');
                                                }
                                              } catch (err) {
                                                showToast('Failed to update status', 'error');
                                              }
                                            }}
                                            className={`px-2 py-1.5 text-[9px] font-black uppercase tracking-wider rounded-lg border transition-all ${
                                              bill.status === 'COMPLETED'
                                                ? 'bg-emerald-600 border-emerald-600 text-white shadow-md'
                                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                                            }`}
                                          >
                                            Delivered
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))
              )}
            </tbody>

            {/* ── Grand Total Footer ──────────────────────────── */}
            {!loading && filteredBills.length > 0 && (
              <tfoot>
                <tr className="bg-gray-900 dark:bg-black text-white">
                  <td colSpan={8} className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center">
                        <Calculator size={14} />
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Grand Total</p>
                        <p className="text-[10px] font-medium text-gray-500">{filteredBills.length} bill(s)</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-4 text-right">
                    <span className="text-xs font-bold text-gray-300">
                      ₹{filteredBills.reduce((s, b) => s + b.subtotal, 0).toFixed(2)}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-right">
                    <span className="text-xs font-bold text-amber-400">
                      ₹{filteredBills.reduce((s, b) => s + b.taxAmount, 0).toFixed(2)}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-right">
                    <span className="text-lg font-bold text-white">
                      ₹{filteredTotal.toFixed(2)}
                    </span>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
      {/* ── Order Settlement Modal ── */}
      {settleModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setSettleModalOrder(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 p-5 shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-gray-900 dark:text-white">Order Settlement</h3>
                <p className="text-xs text-gray-500 dark:text-slate-400">
                  Order #{settleModalOrder.orderNo} · Total: ₹{settleModalOrder.grandTotal.toFixed(2)}
                </p>
              </div>
              <button type="button" onClick={() => setSettleModalOrder(null)} className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>

            {/* Pay Now vs Add to Room Bill (for Room orders OR Table/Takeaway orders when checked-in rooms exist) */}
            {loadingRooms ? (
              <p className="text-xs text-gray-500 dark:text-slate-400">Checking room check-in status...</p>
            ) : matchedRoomCheckedIn ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSettleOption('PAY_NOW')}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    settleOption === 'PAY_NOW'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                      : 'bg-gray-50 dark:bg-slate-800 text-gray-700 dark:text-slate-300 border-gray-200 dark:border-slate-700'
                  }`}
                >
                  Pay Now
                  <span className="block text-[10px] font-normal opacity-80">Settle Food Bill</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSettleOption('ROOM_BILL')}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    settleOption === 'ROOM_BILL'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                      : 'bg-gray-50 dark:bg-slate-800 text-gray-700 dark:text-slate-300 border-gray-200 dark:border-slate-700'
                  }`}
                >
                  Add to Room Bill
                  <span className="block text-[10px] font-normal opacity-80">Pay at Checkout</span>
                </button>
              </div>
            ) : isRoomOrder(settleModalOrder) ? (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 font-semibold">
                Room {extractRoomNo(settleModalOrder) || ''} is not checked in. This order cannot be added to a room bill — please settle payment directly below.
              </div>
            ) : null}

            {settleOption === 'PAY_NOW' ? (
              <div className="space-y-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 block">
                  Select Payment Method
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(['CASH', 'UPI', 'CARD'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSettleMethod(m)}
                      className={`py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        settleMethod === m
                          ? 'bg-pos-primary text-white border-pos-primary shadow-md'
                          : 'bg-gray-50 dark:bg-slate-800 text-gray-700 dark:text-slate-300 border-gray-200 dark:border-slate-700'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 block">
                  Select Checked-In Room
                </span>
                {loadingRooms ? (
                  <p className="text-xs text-gray-500 py-3">Loading occupied rooms...</p>
                ) : occupiedRooms.length === 0 ? (
                  <p className="text-xs text-rose-500 py-3">No checked-in rooms found.</p>
                ) : (
                  <select
                    value={selectedBookingId}
                    onChange={(e) => setSelectedBookingId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-xs font-bold text-gray-900 dark:text-white outline-none"
                  >
                    <option value="">-- Choose Room --</option>
                    {occupiedRooms.map((b) => {
                      const rNo = b.rooms?.[0]?.room?.roomNumber || 'Room';
                      const gName = `${b.guest?.firstName || ''} ${b.guest?.lastName || ''}`.trim() || 'Guest';
                      return (
                        <option key={b.id} value={b.id}>
                          Room {rNo} — {gName}
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={actionLoadingId === settleModalOrder.id || (settleOption === 'ROOM_BILL' && !selectedBookingId)}
              onClick={handleConfirmSettlement}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50"
            >
              {actionLoadingId === settleModalOrder.id
                ? 'Processing...'
                : settleOption === 'ROOM_BILL'
                ? 'Send to Room Bill'
                : `Confirm ${settleMethod} Settlement`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
