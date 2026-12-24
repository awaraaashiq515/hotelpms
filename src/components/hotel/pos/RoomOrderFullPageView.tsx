'use client';

import React, { useState, useEffect, useMemo, useRef, useId } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  BedDouble, Search, X, Users, CheckCircle2, 
  ArrowRight, Sparkles, Building, RefreshCw, AlertCircle,
  LayoutGrid, ArrowLeft, Plus, ShieldCheck, Utensils,
  ChevronRight, Filter, DoorOpen, Phone, Calendar, Clock,
  ClipboardList, Eye, Receipt, ShoppingBag, Layers, Pencil, Check, CreditCard
} from 'lucide-react';

export interface RoomServiceOrderItem {
  id: string;
  productId?: string;
  name: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  note?: string | null;
}

export interface RoomOrderAmountEdit {
  originalTotal: number;
  previousTotal: number;
  newTotal: number;
  editedBy: string;
  reason: string;
  editedAt: string;
  editCount?: number;
}

export interface RoomServiceOrderSummary {
  id: string;
  orderNo: string;
  roomId?: string | null;
  roomNumber: string;
  guestName?: string | null;
  orderType: string;
  tableNo?: string | null;
  status: string;
  items: RoomServiceOrderItem[];
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  amountEdit?: RoomOrderAmountEdit | null;
  amountEditHistory?: Array<RoomOrderAmountEdit & { id: string }>;
  specialNote?: string;
  serveTiming?: string;
  packagingType?: string;
  postedToFolio?: boolean;
  createdAt: string;
}

export interface RoomOrderItem {
  id: string;
  roomNumber: string;
  floor: number;
  status: string;
  roomTypeName?: string;
  baseRate?: number;
  activeGuest?: {
    reservationId?: string;
    bookingNo?: string;
    guestName?: string;
    guestId?: string;
    phone?: string;
    status?: string;
    arrivalDate?: string;
    departureDate?: string;
    totalAmount?: number;
    dueAmount?: number;
  } | null;
}

interface FolioBillingSummary {
  reservation?: {
    totalAmount?: number;
    paidAmount?: number;
    dueAmount?: number;
    arrivalDate?: string;
    departureDate?: string;
  };
  folios?: Array<{
    id: string;
    folioNo?: string;
    totalCharges?: number;
    totalPayments?: number;
    closingBalance?: number;
  }>;
  transactions?: Array<{
    id: string;
    description?: string;
    sourceModule?: string;
    txnType?: string;
    debitAmount?: number;
    creditAmount?: number;
    txnDate?: string;
  }>;
  summary?: {
    totalRestaurantBill?: number;
    totalRoomCharges?: number;
    totalOrdersCount?: number;
    grandTotalWithFood?: number;
  };
}

export interface RoomOrderFullPageViewProps {
  basePosPath?: string;
  backPath?: string;
  tablesPath?: string;
  propertyCode?: string;
}

export function RoomOrderFullPageView({
  basePosPath = '/hotel/pos',
  backPath = '/hotel',
  tablesPath,
  propertyCode,
}: RoomOrderFullPageViewProps) {
  const resolvedTablesPath = tablesPath || `${basePosPath}/tables`;
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rooms, setRooms] = useState<RoomOrderItem[]>([]);
  const [floors, setFloors] = useState<number[]>([]);
  const [roomTypes, setRoomTypes] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OCCUPIED' | 'AVAILABLE' | 'WITH_ORDERS'>('ALL');
  const [selectedFloor, setSelectedFloor] = useState<number | 'ALL'>('ALL');
  const [selectedRoomType, setSelectedRoomType] = useState<string>('ALL');
  const [viewDensity, setViewDensity] = useState<'comfortable' | 'compact'>('comfortable');
  const [roomOrdersList, setRoomOrdersList] = useState<RoomServiceOrderSummary[]>([]);
  const [selectedRoomForOrders, setSelectedRoomForOrders] = useState<RoomOrderItem | null>(null);
  const [showAllOrdersMode, setShowAllOrdersMode] = useState(false);
  const [modalTab, setModalTab] = useState<'ORDERS' | 'BILLING'>('ORDERS');
  const [folioBillingData, setFolioBillingData] = useState<FolioBillingSummary | null>(null);
  const [folioLoading, setFolioLoading] = useState(false);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editAmountInput, setEditAmountInput] = useState<string>('');
  const [editReasonInput, setEditReasonInput] = useState<string>('');
  const [editSaving, setEditSaving] = useState<boolean>(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [settlingOrderId, setSettlingOrderId] = useState<string | null>(null);
  const [settlePayMethod, setSettlePayMethod] = useState<'CASH' | 'UPI' | 'CARD'>('CASH');
  const [settleSaving, setSettleSaving] = useState<boolean>(false);
  const [settleFeedback, setSettleFeedback] = useState<{ orderId: string; type: 'success' | 'error'; text: string } | null>(null);
  const ordersDialogRef = useRef<HTMLDialogElement>(null);
  const pressedOutsideRef = useRef(false);
  const dialogTitleId = useId();

  const startEditOrderAmount = (order: RoomServiceOrderSummary) => {
    setEditingOrderId(order.id);
    setEditAmountInput(String(order.totalAmount ?? 0));
    setEditReasonInput('');
    setEditError(null);
  };

  const cancelEditOrderAmount = () => {
    setEditingOrderId(null);
    setEditAmountInput('');
    setEditReasonInput('');
    setEditError(null);
  };

  const handleSaveOrderAmount = async (order: RoomServiceOrderSummary) => {
    const parsedAmount = Number(editAmountInput);
    const trimmedReason = editReasonInput.trim();
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setEditError('Please enter a valid non-negative amount.');
      return;
    }
    if (!trimmedReason) {
      setEditError('Please enter a reason for changing the amount.');
      return;
    }

    setEditSaving(true);
    setEditError(null);
    try {
      const res = await fetch('/api/hotel/room-service', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'EDIT_AMOUNT',
          orderId: order.id,
          newAmount: parsedAmount,
          reason: trimmedReason,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setEditError(data?.message || data?.error || 'Failed to update amount.');
        return;
      }

      setEditingOrderId(null);
      setEditAmountInput('');
      setEditReasonInput('');

      // Refresh room orders & board + folio breakdown so totals update everywhere
      await loadRoomsData(true);
      if (selectedRoomForOrders?.activeGuest?.reservationId) {
        fetch(`/api/hotel/folios?reservationId=${encodeURIComponent(selectedRoomForOrders.activeGuest.reservationId)}`)
          .then((r) => r.json())
          .then((fRes) => {
            if (fRes?.success && fRes.data) {
              setFolioBillingData(fRes.data);
            }
          })
          .catch(() => {});
      }
    } catch {
      setEditError('Network error while saving updated amount.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleSettleRoomOrder = async (order: RoomServiceOrderSummary) => {
    setSettleSaving(true);
    setSettleFeedback(null);
    try {
      const res = await fetch('/api/pos-orders/counter-settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.id,
          paymentMethod: settlePayMethod,
          allowFolioSettle: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setSettleFeedback({
          orderId: order.id,
          type: 'error',
          text: data?.message || data?.error || 'Failed to settle order.',
        });
        return;
      }

      setSettlingOrderId(null);
      setSettleFeedback({
        orderId: order.id,
        type: 'success',
        text: `Settled via ${settlePayMethod}${data.data?.invoiceNo ? ` · Invoice #${data.data.invoiceNo}` : ''}`,
      });

      await loadRoomsData(true);
      if (selectedRoomForOrders?.activeGuest?.reservationId) {
        fetch(`/api/hotel/folios?reservationId=${encodeURIComponent(selectedRoomForOrders.activeGuest.reservationId)}`)
          .then((r) => r.json())
          .then((fRes) => {
            if (fRes?.success && fRes.data) {
              setFolioBillingData(fRes.data);
            }
          })
          .catch(() => {});
      }
    } catch {
      setSettleFeedback({
        orderId: order.id,
        type: 'error',
        text: 'Network error while settling order.',
      });
    } finally {
      setSettleSaving(false);
    }
  };

  // Load Rooms Data
  const loadRoomsData = async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const propertyQuery = propertyCode ? `propertyCode=${encodeURIComponent(propertyCode)}` : '';
      const boardUrl = propertyQuery ? `/api/hotel/rooms/board?${propertyQuery}` : '/api/hotel/rooms/board';
      const ordersUrl = `/api/hotel/room-service?date=all&status=PENDING,CONFIRMED,OPEN,PLACED,ACCEPTED,IN_KITCHEN,KOT_RUNNING,PREPARING,IN_PROGRESS,HOLD,BILL_PRINTED,READY,SERVED,COMPLETED,PAID,SETTLED${propertyQuery ? `&${propertyQuery}` : ''}`;

      // Fetch rooms board and today's room service orders in parallel
      const [res, ordersRes] = await Promise.all([
        fetch(boardUrl),
        fetch(ordersUrl)
          .then((r) => r.json())
          .catch(() => ({ success: false, data: [] })),
      ]);
      const data = await res.json();

      const rawOrders: RoomServiceOrderSummary[] =
        ordersRes?.success && Array.isArray(ordersRes.data)
          ? ordersRes.data
          : Array.isArray(ordersRes)
            ? ordersRes
            : [];

      const loadedRooms: RoomOrderItem[] = data.success && data.data?.rooms ? data.data.rooms : [];
      const occupiedRoomIds = new Set(
        loadedRooms
          .filter((r) => r.status === 'OCCUPIED' || Boolean(r.activeGuest))
          .map((r) => r.id)
      );
      const todayStr = new Date().toDateString();
      const relevantOrders = rawOrders.filter((o) => {
        const st = (o.status || '').toUpperCase();
        const isSettled = ['COMPLETED', 'PAID', 'SETTLED'].includes(st);
        if (!isSettled) return true; // Keep all active/unsettled orders regardless of date
        if (o.roomId && occupiedRoomIds.has(o.roomId)) return true; // Keep in-house guest stay orders
        return new Date(o.createdAt).toDateString() === todayStr; // Otherwise today's settled orders
      });
      setRoomOrdersList(relevantOrders);

      if (data.success && data.data?.rooms) {
        setRooms(data.data.rooms);

        // Floors
        if (Array.isArray(data.data.floors) && data.data.floors.length > 0) {
          setFloors(data.data.floors);
        } else {
          const uniqueFloors = Array.from(new Set(data.data.rooms.map((r: any) => r.floor || 1))).sort((a: any, b: any) => a - b) as number[];
          setFloors(uniqueFloors);
        }

        // Room Types
        const types = Array.from(new Set(data.data.rooms.map((r: any) => r.roomTypeName || 'Standard'))).filter(Boolean) as string[];
        setRoomTypes(types);
      } else {
        // Fallback: fetch basic rooms & bookings
        const [roomsRes, bookingsRes] = await Promise.all([
          fetch('/api/hotel/rooms').then(r => r.json()).catch(() => ({ data: [] })),
          fetch('/api/hotel/bookings').then(r => r.json()).catch(() => ({ data: [] })),
        ]);

        const rawRooms = Array.isArray(roomsRes) ? roomsRes : (roomsRes.data || []);
        const rawBookings = Array.isArray(bookingsRes) ? bookingsRes : (bookingsRes.data || []);
        const activeBookings = rawBookings.filter((b: any) => b.status === 'CHECKED_IN');

        const bookingMap = new Map<string, any>();
        activeBookings.forEach((b: any) => {
          b.rooms?.forEach((br: any) => {
            if (br.roomId) {
              bookingMap.set(br.roomId, {
                reservationId: b.id,
                bookingNo: b.bookingNo,
                guestName: b.guest ? `${b.guest.firstName} ${b.guest.lastName || ''}`.trim() : 'Guest',
                guestId: b.guestId,
                phone: b.guest?.mobile,
                status: b.status,
                arrivalDate: b.arrivalDate,
                departureDate: b.departureDate,
              });
            }
          });
        });

        const mapped: RoomOrderItem[] = rawRooms.map((r: any) => {
          const guest = bookingMap.get(r.id) || null;
          return {
            id: r.id,
            roomNumber: r.roomNumber,
            floor: parseInt(String(r.floor || '1')) || 1,
            status: guest ? 'OCCUPIED' : (r.status || 'AVAILABLE'),
            roomTypeName: r.roomType?.name || 'Standard Room',
            baseRate: r.roomType?.baseRate || 3000,
            activeGuest: guest,
          };
        });

        setRooms(mapped);
        const uniqueFloors = Array.from(new Set(mapped.map((r) => r.floor))).sort((a, b) => a - b);
        setFloors(uniqueFloors);

        const types = Array.from(new Set(mapped.map(r => r.roomTypeName || 'Standard'))).filter(Boolean);
        setRoomTypes(types);
      }
    } catch (err) {
      console.error('Failed to load hotel rooms for POS ordering:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadRoomsData();
  }, []);

  // Filtered rooms calculation
  const filteredRooms = useMemo(() => {
    return rooms.filter((room) => {
      // 1. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchNumber = room.roomNumber.toLowerCase().includes(q);
        const matchGuest = room.activeGuest?.guestName?.toLowerCase().includes(q) || false;
        const matchPhone = room.activeGuest?.phone?.toLowerCase().includes(q) || false;
        const matchType = room.roomTypeName?.toLowerCase().includes(q) || false;
        if (!matchNumber && !matchGuest && !matchPhone && !matchType) return false;
      }

      // 2. Status Filter
      const isOccupied = room.status === 'OCCUPIED' || Boolean(room.activeGuest);
      if (statusFilter === 'OCCUPIED' && !isOccupied) return false;
      if (statusFilter === 'AVAILABLE' && isOccupied) return false;
      if (statusFilter === 'WITH_ORDERS') {
        const hasRoomOrder = roomOrdersList.some(
          (o) =>
            o.roomId === room.id ||
            (o.roomNumber && o.roomNumber.trim().toLowerCase() === room.roomNumber.trim().toLowerCase())
        );
        if (!hasRoomOrder) return false;
      }

      // 3. Floor Filter
      if (selectedFloor !== 'ALL' && room.floor !== selectedFloor) return false;

      // 4. Room Type Filter
      if (selectedRoomType !== 'ALL' && room.roomTypeName !== selectedRoomType) return false;

      return true;
    });
  }, [rooms, searchQuery, statusFilter, selectedFloor, selectedRoomType, roomOrdersList]);

  // Statistics
  const totalRooms = rooms.length;
  const occupiedCount = useMemo(() => rooms.filter(r => r.status === 'OCCUPIED' || Boolean(r.activeGuest)).length, [rooms]);
  const availableCount = totalRooms - occupiedCount;
  const occupancyPercentage = totalRooms > 0 ? Math.round((occupiedCount / totalRooms) * 100) : 0;

  // Group room orders by room id (matching roomId or normalized roomNumber)
  const ordersByRoomId = useMemo(() => {
    const map = new Map<string, RoomServiceOrderSummary[]>();
    if (rooms.length === 0 || roomOrdersList.length === 0) return map;

    const roomByNumber = new Map<string, string>();
    rooms.forEach((r) => {
      roomByNumber.set(r.roomNumber.trim().toLowerCase(), r.id);
    });

    roomOrdersList.forEach((order) => {
      let matchedRoomId = order.roomId || null;
      if (!matchedRoomId && order.roomNumber) {
        matchedRoomId = roomByNumber.get(order.roomNumber.trim().toLowerCase()) || null;
      }
      if (!matchedRoomId) return;

      const existing = map.get(matchedRoomId) || [];
      existing.push(order);
      map.set(matchedRoomId, existing);
    });

    return map;
  }, [rooms, roomOrdersList]);

  // Open/Close Room Orders View Modal
  const openRoomOrdersModal = (room: RoomOrderItem, initialTab: 'ORDERS' | 'BILLING' = 'ORDERS') => {
    setShowAllOrdersMode(false);
    setSelectedRoomForOrders(room);
    setModalTab(initialTab);
    setFolioBillingData(null);

    if (room.activeGuest?.reservationId) {
      setFolioLoading(true);
      fetch(`/api/hotel/folios?reservationId=${encodeURIComponent(room.activeGuest.reservationId)}`)
        .then((r) => r.json())
        .then((res) => {
          if (res?.success && res.data) {
            setFolioBillingData(res.data);
          }
        })
        .catch(() => {})
        .finally(() => setFolioLoading(false));
    }

    requestAnimationFrame(() => {
      const dialog = ordersDialogRef.current;
      if (dialog && !dialog.open) {
        dialog.showModal();
      }
    });
  };

  const openAllOrdersModal = () => {
    setSelectedRoomForOrders(null);
    setShowAllOrdersMode(true);
    setModalTab('ORDERS');
    setFolioBillingData(null);
    requestAnimationFrame(() => {
      const dialog = ordersDialogRef.current;
      if (dialog && !dialog.open) {
        dialog.showModal();
      }
    });
  };

  const closeRoomOrdersModal = () => {
    const dialog = ordersDialogRef.current;
    if (dialog && dialog.open) {
      dialog.close();
    }
    setSelectedRoomForOrders(null);
    setShowAllOrdersMode(false);
    setFolioBillingData(null);
  };

  const roomsWithOrdersCount = ordersByRoomId.size;
  const totalRoomBillingAmount = useMemo(
    () => roomOrdersList.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0),
    [roomOrdersList]
  );

  const formatElapsed = (createdAt: string) => {
    const diffMins = Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000));
    if (diffMins < 60) return `${diffMins}m`;
    return `${Math.floor(diffMins / 60)}h ${diffMins % 60}m`;
  };

  // On Room Card Click -> Navigate to POS Billing for Room
  const handleSelectRoom = (room: RoomOrderItem) => {
    const guestParam = room.activeGuest?.guestName ? `&guestName=${encodeURIComponent(room.activeGuest.guestName)}` : '';
    const bookingParam = room.activeGuest?.reservationId ? `&bookingId=${encodeURIComponent(room.activeGuest.reservationId)}` : '';
    const targetUrl = `${basePosPath}/billing?type=ROOM_SERVICE&room=${encodeURIComponent(room.roomNumber)}&roomId=${encodeURIComponent(room.id)}${guestParam}${bookingParam}`;
    router.push(targetUrl);
  };

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 flex flex-col p-2.5 sm:p-4 md:p-6 lg:p-8 space-y-4 sm:space-y-6">
      
      {/* ── TOP NAVIGATION & HEADER ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 pb-3 sm:pb-4 border-b border-white/10">
        <div className="flex items-start sm:items-center gap-2.5 sm:gap-4">
          <Link
            href={backPath}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-700 hover:bg-slate-850 flex items-center justify-center text-slate-300 hover:text-white transition-all shadow-sm shrink-0 active:scale-95"
            title="Back"
          >
            <ArrowLeft size={16} className="sm:w-[18px] sm:h-[18px]" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2 sm:gap-2.5">
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400 shrink-0">
                <BedDouble size={16} className="sm:w-[18px] sm:h-[18px]" />
              </div>
              <h1 className="text-base sm:text-xl md:text-2xl font-black tracking-tight text-white truncate">
                Room Service POS Ordering
              </h1>
              <span className="hidden sm:inline px-2.5 py-0.5 rounded-full bg-gradient-to-r from-indigo-500/20 to-blue-500/20 border border-indigo-500/30 text-[10px] font-black uppercase tracking-widest text-indigo-300 shrink-0">
                In-Room Dining
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-400 font-medium mt-1">
              Select any guest room to open the POS terminal, generate kitchen KOTs, and charge to room folio
            </p>
          </div>
        </div>

        {/* Quick Nav Switches */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
          <button
            type="button"
            onClick={openAllOrdersModal}
            className="h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 hover:border-amber-400 text-amber-300 hover:text-amber-200 text-[10px] sm:text-xs font-black uppercase tracking-wider flex items-center gap-1.5 sm:gap-2 transition-all whitespace-nowrap shrink-0 shadow-sm cursor-pointer"
          >
            <Eye size={13} className="shrink-0 sm:w-[14px] sm:h-[14px]" />
            <span>View Orders ({roomOrdersList.length})</span>
            {totalRoomBillingAmount > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-200 text-[9.5px] font-black tabular-nums">
                ₹{totalRoomBillingAmount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </span>
            )}
          </button>

          <Link
            href={resolvedTablesPath}
            className="h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-[10px] sm:text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 sm:gap-2 transition-all whitespace-nowrap shrink-0 shadow-sm"
          >
            <LayoutGrid size={13} className="text-amber-400 shrink-0 sm:w-[14px] sm:h-[14px]" />
            <span>Table Layout (Dine In)</span>
          </Link>

          <Link
            href={`${basePosPath}/billing`}
            className="h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-[10px] sm:text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 sm:gap-2 transition-all whitespace-nowrap shrink-0 shadow-sm"
          >
            <Plus size={13} className="text-emerald-400 shrink-0 sm:w-[14px] sm:h-[14px]" />
            <span>Express Counter</span>
          </Link>

          <button
            onClick={() => loadRoomsData(true)}
            disabled={refreshing || loading}
            className="h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-[10px] sm:text-xs font-bold transition-all flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 disabled:opacity-50"
            title="Refresh room list"
          >
            <RefreshCw size={13} className={`${refreshing ? 'animate-spin text-indigo-400' : ''} shrink-0 sm:w-[14px] sm:h-[14px]`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* ── KPI METRICS CARDS ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 md:gap-4">
        {/* Total Rooms */}
        <div className="p-3 sm:p-4 rounded-2xl bg-gradient-to-br from-[#0c1424] to-[#080d19] border border-slate-800 shadow-xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider text-slate-400 leading-tight">Total Rooms</p>
            <p className="text-xl sm:text-2xl md:text-3xl font-black text-white mt-0.5 sm:mt-1">{totalRooms}</p>
            <span className="text-[9.5px] sm:text-[10px] font-medium text-slate-500 block leading-tight">Across {floors.length} Floor{floors.length > 1 ? 's' : ''}</span>
          </div>
          <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shrink-0 [&>svg]:w-4 [&>svg]:h-4 sm:[&>svg]:w-[22px] sm:[&>svg]:h-[22px]">
            <Building size={22} />
          </div>
        </div>

        {/* In-House Occupied */}
        <div className="p-3 sm:p-4 rounded-2xl bg-gradient-to-br from-[#091a1a] to-[#071313] border border-emerald-500/30 shadow-xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider text-emerald-400 leading-tight">In-House Guests</p>
            <p className="text-xl sm:text-2xl md:text-3xl font-black text-emerald-400 mt-0.5 sm:mt-1">{occupiedCount}</p>
            <span className="text-[9.5px] sm:text-[10px] font-semibold text-emerald-500/80 block leading-tight">Folio Billing Ready</span>
          </div>
          <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0 [&>svg]:w-4 [&>svg]:h-4 sm:[&>svg]:w-[22px] sm:[&>svg]:h-[22px]">
            <Users size={22} />
          </div>
        </div>

        {/* Available Rooms */}
        <div className="p-3 sm:p-4 rounded-2xl bg-gradient-to-br from-[#0c1424] to-[#080d19] border border-slate-800 shadow-xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider text-slate-400 leading-tight">Available / Vacant</p>
            <p className="text-xl sm:text-2xl md:text-3xl font-black text-slate-200 mt-0.5 sm:mt-1">{availableCount}</p>
            <span className="text-[9.5px] sm:text-[10px] font-medium text-slate-500 block leading-tight">Cash / UPI / Card KOT</span>
          </div>
          <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-slate-800/50 border border-slate-700/50 flex items-center justify-center text-slate-400 shrink-0 [&>svg]:w-4 [&>svg]:h-4 sm:[&>svg]:w-[22px] sm:[&>svg]:h-[22px]">
            <DoorOpen size={22} />
          </div>
        </div>

        {/* Occupancy Rate */}
        <div className="p-3 sm:p-4 rounded-2xl bg-gradient-to-br from-[#120d24] to-[#0a0718] border border-violet-500/30 shadow-xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider text-violet-400 leading-tight">Occupancy Rate</p>
            <p className="text-xl sm:text-2xl md:text-3xl font-black text-violet-300 mt-0.5 sm:mt-1">{occupancyPercentage}%</p>
            <span className="text-[9.5px] sm:text-[10px] font-medium text-violet-400/80 block leading-tight">Current In-House Load</span>
          </div>
          <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-violet-500/10 border border-violet-500/30 flex items-center justify-center text-violet-400 shrink-0 [&>svg]:w-4 [&>svg]:h-4 sm:[&>svg]:w-[22px] sm:[&>svg]:h-[22px]">
            <Sparkles size={22} />
          </div>
        </div>
      </div>

      {/* ── FILTER & SEARCH CONTROLS ── */}
      <div className="p-3 sm:p-4 rounded-2xl bg-[#090e1a]/95 border border-slate-800 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
        {/* Search input */}
        <div className="relative flex-1 max-w-md">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search room number (e.g. 102), guest name, or type..."
            className="w-full h-11 pl-10 pr-9 text-xs font-semibold text-white bg-slate-900/90 border border-slate-700/80 rounded-xl focus:border-indigo-500 focus:outline-none placeholder:text-slate-500 transition-all shadow-inner"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {/* Filters Group */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Status Pills */}
          <div className="flex w-full sm:w-auto items-center gap-1 p-1 bg-slate-900 rounded-xl border border-slate-800 overflow-x-auto no-scrollbar">
            <button
              onClick={() => setStatusFilter('ALL')}
              className={`h-8 px-2.5 sm:px-3 rounded-lg text-[10.5px] sm:text-[11px] font-black uppercase tracking-wider whitespace-nowrap shrink-0 transition-all ${
                statusFilter === 'ALL'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All ({rooms.length})
            </button>
            <button
              onClick={() => setStatusFilter('OCCUPIED')}
              className={`h-8 px-2.5 sm:px-3 rounded-lg text-[10.5px] sm:text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                statusFilter === 'OCCUPIED'
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                  : 'text-emerald-400 hover:bg-emerald-950/30'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              In-House ({occupiedCount})
            </button>
            <button
              onClick={() => setStatusFilter('WITH_ORDERS')}
              className={`h-8 px-2.5 sm:px-3 rounded-lg text-[10.5px] sm:text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                statusFilter === 'WITH_ORDERS'
                  ? 'bg-amber-600 text-white shadow-md shadow-amber-600/30'
                  : 'text-amber-400 hover:bg-amber-950/30'
              }`}
            >
              <Receipt size={11} className="shrink-0" />
              With Orders ({roomsWithOrdersCount})
            </button>
            <button
              onClick={() => setStatusFilter('AVAILABLE')}
              className={`h-8 px-2.5 sm:px-3 rounded-lg text-[10.5px] sm:text-[11px] font-black uppercase tracking-wider whitespace-nowrap shrink-0 transition-all ${
                statusFilter === 'AVAILABLE'
                  ? 'bg-slate-700 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Available ({availableCount})
            </button>
          </div>

          {/* Floor Filter Tabs */}
          {floors.length > 1 && (
            <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-xl border border-slate-800">
              <span className="text-[10px] font-bold text-slate-500 uppercase px-2 hidden sm:inline">
                Floor:
              </span>
              <button
                onClick={() => setSelectedFloor('ALL')}
                className={`h-8 px-2.5 rounded-lg text-[10px] font-black transition-all ${
                  selectedFloor === 'ALL'
                    ? 'bg-indigo-500/30 text-indigo-300 border border-indigo-500/50'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                All
              </button>
              {floors.map((fl) => (
                <button
                  key={fl}
                  onClick={() => setSelectedFloor(fl)}
                  className={`h-8 px-2.5 rounded-lg text-[10px] font-black transition-all ${
                    selectedFloor === fl
                      ? 'bg-indigo-500/30 text-indigo-300 border border-indigo-500/50'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  F{fl}
                </button>
              ))}
            </div>
          )}

          {/* Room Type Selector */}
          {roomTypes.length > 1 && (
            <div className="relative">
              <select
                value={selectedRoomType}
                onChange={(e) => setSelectedRoomType(e.target.value)}
                className="h-10 px-3 bg-slate-900 border border-slate-800 rounded-xl text-xs font-bold text-slate-200 focus:outline-none focus:border-indigo-500"
              >
                <option value="ALL">All Categories</option>
                {roomTypes.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* ── ROOMS GRID ── */}
      <div className="flex-1">
        {loading ? (
          <div className="min-h-[400px] flex flex-col items-center justify-center gap-3 text-slate-400">
            <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
              Loading Hotel Rooms & In-House Guest Data...
            </p>
          </div>
        ) : filteredRooms.length === 0 ? (
          <div className="min-h-[400px] flex flex-col items-center justify-center p-8 border border-dashed border-white/10 rounded-3xl text-center bg-[#090e1a]/40">
            <AlertCircle size={44} className="text-slate-600 mb-2" />
            <h3 className="text-base font-bold text-white">
              {rooms.length === 0 ? 'No rooms configured' : 'No rooms matched your criteria'}
            </h3>
            <p className="text-xs text-slate-400 max-w-sm mt-1">
              {rooms.length === 0
                ? 'You can still place a walk-in or counter order without selecting a room.'
                : searchQuery
                  ? `No room or guest matches "${searchQuery}". Please check the spelling or room number.`
                  : 'No rooms match the selected floor or status filters.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              {rooms.length > 0 && (
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('ALL');
                    setSelectedFloor('ALL');
                    setSelectedRoomType('ALL');
                  }}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-md shadow-indigo-600/30"
                >
                  Reset Filters
                </button>
              )}
              <Link
                href={`${basePosPath}/billing`}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-md shadow-emerald-600/30 flex items-center gap-1.5"
              >
                <Plus size={14} />
                <span>Order Without Room (Express Counter)</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3.5 md:gap-4">
            {filteredRooms.map((room) => {
              const isOccupied = room.status === 'OCCUPIED' || Boolean(room.activeGuest);
              const guest = room.activeGuest;
              const roomOrders = ordersByRoomId.get(room.id) || [];
              const hasOrders = roomOrders.length > 0;
              const totalOrderAmount = roomOrders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
              const totalItemsCount = roomOrders.reduce(
                (sum, o) => sum + o.items.reduce((iSum, item) => iSum + (item.qty || 0), 0),
                0
              );
              const latestOrder = roomOrders[0];
              const latestStatus = (latestOrder?.status || '').toUpperCase();
              const isKotRunning = ['PENDING', 'CONFIRMED', 'OPEN', 'KOT_RUNNING', 'PREPARING', 'IN_PROGRESS'].includes(latestStatus);
              const isOrderReady = ['READY', 'SERVED'].includes(latestStatus);
              const roomBillAmount = Number(guest?.totalAmount) || 0;
              const unpostedFoodAmount = roomOrders.reduce(
                (sum, o) => sum + (!o.postedToFolio ? (Number(o.totalAmount) || 0) : 0),
                0
              );
              const combinedTotalBill = isOccupied ? (roomBillAmount + unpostedFoodAmount) : totalOrderAmount;

              return (
                <div
                  key={room.id}
                  onClick={() => handleSelectRoom(room)}
                  className={`group relative cursor-pointer p-3 sm:p-4 rounded-2xl sm:rounded-3xl border transition-all duration-300 flex flex-col justify-between overflow-hidden active:scale-[0.98] ${
                    hasOrders
                      ? 'bg-gradient-to-b from-[#171828] via-[#0e1524] to-[#080d18] border-amber-500/40 hover:border-amber-400 hover:shadow-2xl hover:shadow-amber-950/40'
                      : isOccupied
                      ? 'bg-gradient-to-b from-[#111d2e] via-[#0d1624] to-[#080e18] border-emerald-500/35 hover:border-emerald-400 hover:shadow-2xl hover:shadow-emerald-950/60'
                      : 'bg-slate-900/70 border-slate-800 hover:border-indigo-500/40 hover:bg-slate-850 hover:shadow-2xl hover:shadow-indigo-950/40'
                  }`}
                >
                  {/* Top 3px Status Accent Bar (TableCard style) */}
                  <div
                    className={`absolute top-0 inset-x-0 h-[3px] ${
                      isKotRunning
                        ? 'bg-gradient-to-r from-orange-400 via-amber-400 to-orange-500'
                        : isOrderReady
                        ? 'bg-gradient-to-r from-teal-400 via-cyan-400 to-teal-500'
                        : hasOrders
                        ? 'bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500'
                        : isOccupied
                        ? 'bg-gradient-to-r from-emerald-400 via-teal-400 to-emerald-500'
                        : 'bg-gradient-to-r from-slate-600 via-slate-500 to-slate-600'
                    }`}
                  />

                  {/* Top Bar: Room # & Status Badge */}
                  <div>
                    <div className="flex items-start justify-between gap-1 w-full">
                      <div className="flex items-baseline gap-1 min-w-0">
                        <span className="text-xl sm:text-2xl md:text-3xl font-black text-white group-hover:text-indigo-300 transition-colors">
                          {room.roomNumber}
                        </span>
                        <span className="text-[9.5px] sm:text-[10px] font-bold text-slate-500 uppercase tracking-wider shrink-0">
                          F{room.floor}
                        </span>
                      </div>

                      {hasOrders ? (
                        <span
                          className={`px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md sm:rounded-lg border text-[8px] sm:text-[9px] font-black uppercase tracking-wider flex items-center gap-1 whitespace-nowrap shrink-0 ${
                            isKotRunning
                              ? 'bg-orange-500/20 border-orange-500/35 text-orange-300'
                              : isOrderReady
                              ? 'bg-teal-500/20 border-teal-500/35 text-teal-300'
                              : 'bg-amber-500/20 border-amber-500/35 text-amber-300'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              isKotRunning
                                ? 'bg-orange-400 animate-pulse'
                                : isOrderReady
                                ? 'bg-teal-400 animate-pulse'
                                : 'bg-amber-400'
                            }`}
                          />
                          {latestStatus ? latestStatus.replace(/_/g, ' ') : 'Ordered'}
                        </span>
                      ) : isOccupied ? (
                        <span className="px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-md sm:rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[8px] sm:text-[9px] font-black text-emerald-400 uppercase tracking-wider flex items-center gap-1 whitespace-nowrap shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                          In-House
                        </span>
                      ) : (
                        <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700/50 text-[8px] sm:text-[9px] font-bold text-slate-400 uppercase tracking-wider whitespace-nowrap shrink-0">
                          Vacant
                        </span>
                      )}
                    </div>

                    {/* Room Category */}
                    <div className="flex items-center gap-1.5 mt-1.5">
                      <span className="text-[11px] font-bold text-slate-300 truncate">
                        {room.roomTypeName || 'Room'}
                      </span>
                    </div>
                  </div>

                  {/* Middle: Guest & TableCard-style Billing Details */}
                  <div className="my-3 py-2.5 border-y border-white/5 space-y-2">
                    {isOccupied && guest ? (
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 text-xs text-slate-200">
                          <span className="text-[10px] uppercase font-bold text-slate-500">Guest:</span>
                          <span className="font-black text-white truncate group-hover:text-emerald-300 transition-colors">
                            {guest.guestName || 'Guest Customer'}
                          </span>
                        </div>
                        {guest.bookingNo && (
                          <div className="text-[10px] font-mono text-slate-400 truncate">
                            #{guest.bookingNo}
                          </div>
                        )}
                        <div className="flex items-center gap-1 text-[9px] font-bold text-emerald-400 pt-0.5">
                          <CheckCircle2 size={11} />
                          <span>Room Folio Linked</span>
                        </div>
                      </div>
                    ) : !hasOrders ? (
                      <div className="py-2 text-center">
                        <span className="text-[11px] font-medium text-slate-500 italic">
                          Ready for Walk-in or Guest
                        </span>
                        <p className="text-[9px] font-bold text-slate-600 uppercase mt-0.5">
                          Immediate Settlement
                        </p>
                      </div>
                    ) : null}

                    {(hasOrders || isOccupied) && (
                      <div className={`space-y-2 ${isOccupied && guest ? 'pt-2 border-t border-white/5' : ''}`}>
                        {/* Billing Amount & Items Row (TableCard style) */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/25 flex items-center justify-center shrink-0">
                              <ShoppingBag size={14} className="text-amber-300" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 leading-none">
                                {isOccupied ? 'Total Bill' : 'Restaurant'}
                              </p>
                              <p className="text-sm sm:text-base font-black text-white leading-tight tabular-nums mt-0.5">
                                ₹{combinedTotalBill.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 leading-none">
                              {hasOrders ? 'Items' : 'Orders'}
                            </p>
                            <p className="text-sm sm:text-base font-black text-white leading-tight tabular-nums mt-0.5">
                              {hasOrders ? totalItemsCount : 0}
                            </p>
                          </div>
                        </div>

                        {/* Room vs Restaurant Mini Breakdown */}
                        {isOccupied && (
                          <div className="grid grid-cols-2 gap-1.5 text-[9.5px] bg-slate-900/60 rounded-lg px-2 py-1.5 border border-white/5">
                            <div className="min-w-0">
                              <span className="text-slate-500 block leading-none">Room</span>
                              <span className="font-bold text-slate-200 tabular-nums">
                                ₹{roomBillAmount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                              </span>
                            </div>
                            <div className="min-w-0 text-right">
                              <span className="text-slate-500 block leading-none">Food</span>
                              <span className="font-bold text-amber-300 tabular-nums">
                                ₹{totalOrderAmount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Elapsed Time & Order/KOT Count */}
                        {hasOrders && (
                          <div className="flex items-center justify-between pt-1 border-t border-white/5 text-[10px] font-bold text-slate-400">
                            <div className="flex items-center gap-1">
                              <Clock size={11} className="text-slate-500" />
                              <span>{latestOrder ? formatElapsed(latestOrder.createdAt) : '0m'}</span>
                            </div>
                            <div className="flex items-center gap-1 text-amber-300">
                              <Layers size={11} />
                              <span>
                                {roomOrders.length} Order{roomOrders.length > 1 ? 's' : ''}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Bottom: Action CTA Buttons */}
                  <div className="pt-1">
                    {isOccupied || hasOrders ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openRoomOrdersModal(room, hasOrders ? 'ORDERS' : 'BILLING');
                          }}
                          className="flex-1 h-8 px-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 hover:border-amber-400/60 text-amber-300 hover:text-amber-200 text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer truncate"
                        >
                          <Eye size={12} className="shrink-0" />
                          <span className="truncate">
                            {hasOrders ? `View Order (${roomOrders.length})` : 'View Bill'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectRoom(room);
                          }}
                          title="Take Room Order"
                          className="h-8 px-2.5 rounded-xl bg-indigo-600/25 hover:bg-indigo-600 border border-indigo-500/40 text-indigo-200 hover:text-white text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-all cursor-pointer shrink-0"
                        >
                          <Plus size={12} className="shrink-0" />
                          <span>Order</span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider text-slate-400 group-hover:text-white transition-colors truncate">
                          Order to Room
                        </span>
                        <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-white/5 group-hover:bg-indigo-600 text-slate-400 group-hover:text-white flex items-center justify-center transition-all shadow-md group-hover:shadow-indigo-600/40 shrink-0">
                          <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform sm:w-[14px] sm:h-[14px]" />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── FOOTER GUIDELINES ── */}
      <div className="p-3.5 sm:p-4 rounded-2xl bg-[#090e1a]/80 border border-white/5 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 text-xs text-slate-400">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-6">
          <div className="flex items-start sm:items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0 mt-1 sm:mt-0" />
            <span>
              <span className="font-semibold text-slate-300">Occupied Room:</span>{' '}
              Food order automatically tags to guest and posts to active room folio.
            </span>
          </div>
          <div className="flex items-start sm:items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-500 shrink-0 mt-1 sm:mt-0" />
            <span>
              <span className="font-semibold text-slate-300">Vacant Room:</span>{' '}
              Allows fast kitchen KOT with direct Cash / Card / UPI settlement.
            </span>
          </div>
        </div>

        <div className="text-[11px] text-slate-500 font-medium">
          Showing <span className="text-white font-bold">{filteredRooms.length}</span> of <span className="text-white font-bold">{totalRooms}</span> rooms
        </div>
      </div>

      {/* ── ROOM ORDERS VIEW MODAL ── */}
      <dialog
        ref={ordersDialogRef}
        aria-labelledby={dialogTitleId}
        {...({ closedby: 'any' } as Record<string, string>)}
        onClose={() => {
          setSelectedRoomForOrders(null);
          setShowAllOrdersMode(false);
        }}
        onPointerDown={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          pressedOutsideRef.current =
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom;
        }}
        onPointerUp={(e) => {
          if (!pressedOutsideRef.current) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const releasedOutside =
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom;
          if (releasedOutside) {
            closeRoomOrdersModal();
          }
          pressedOutsideRef.current = false;
        }}
        className="m-auto w-[calc(100%-1.5rem)] max-w-2xl rounded-3xl bg-[#0c1424] text-slate-100 border border-slate-700/80 shadow-2xl p-0 backdrop:bg-black/75 backdrop:backdrop-blur-sm overflow-hidden"
      >
        {(selectedRoomForOrders || showAllOrdersMode) && (() => {
          const modalOrders = selectedRoomForOrders
            ? (ordersByRoomId.get(selectedRoomForOrders.id) || [])
            : roomOrdersList;
          const modalTotal = modalOrders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);

          const getStatusStyle = (status: string) => {
            const s = (status || '').toUpperCase();
            if (['COMPLETED', 'PAID', 'SETTLED'].includes(s)) {
              return 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300';
            }
            if (['READY', 'SERVED'].includes(s)) {
              return 'bg-sky-500/15 border-sky-500/35 text-sky-300';
            }
            if (['PREPARING', 'IN_PROGRESS', 'KOT_RUNNING'].includes(s)) {
              return 'bg-amber-500/15 border-amber-500/35 text-amber-300';
            }
            return 'bg-indigo-500/15 border-indigo-500/35 text-indigo-300';
          };

          const roomBaseBill =
            folioBillingData?.summary?.totalRoomCharges ??
            Number(selectedRoomForOrders?.activeGuest?.totalAmount || 0);
          const restaurantBill = modalTotal;
          const postedFood = modalOrders.reduce(
            (sum, o) => sum + (o.postedToFolio ? (Number(o.totalAmount) || 0) : 0),
            0
          );
          const roomOnlyBill = Math.max(0, roomBaseBill - postedFood);
          const combinedGrandTotal = selectedRoomForOrders?.activeGuest
            ? (roomOnlyBill + restaurantBill)
            : restaurantBill;
          const totalPaid = (folioBillingData?.folios || []).reduce(
            (sum, f) => sum + (Number(f.totalPayments) || 0),
            0
          );
          const netDueBalance = Math.max(0, combinedGrandTotal - totalPaid);

          return (
            <div className="flex flex-col max-h-[85vh]">
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-white/10 bg-[#090f1c]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300 shrink-0">
                      <ClipboardList size={17} />
                    </div>
                    <h1 id={dialogTitleId} className="text-lg font-black text-white tracking-tight">
                      {selectedRoomForOrders
                        ? `Room ${selectedRoomForOrders.roomNumber} — Orders & Billing`
                        : 'All Room Service Orders'}
                    </h1>
                    {selectedRoomForOrders && (
                      <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-300 uppercase">
                        Floor {selectedRoomForOrders.floor}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                    <span>
                      {selectedRoomForOrders
                        ? (selectedRoomForOrders.roomTypeName || 'Room')
                        : 'Today’s active & settled room orders'}
                    </span>
                    {selectedRoomForOrders?.activeGuest?.guestName && (
                      <>
                        <span className="text-slate-600">•</span>
                        <span className="text-emerald-300 font-semibold">
                          Guest: {selectedRoomForOrders.activeGuest.guestName}
                        </span>
                      </>
                    )}
                    <span className="text-slate-600">•</span>
                    <span className="text-amber-300 font-bold">
                      {modalOrders.length} Order{modalOrders.length !== 1 ? 's' : ''}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  autoFocus
                  onClick={closeRoomOrdersModal}
                  aria-label="Close room orders modal"
                  className="w-8 h-8 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-slate-300 hover:text-white transition-colors shrink-0 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* 3-Card Billing Summary + Tabs (for single room view) */}
              {selectedRoomForOrders && (
                <div className="px-5 pt-4 pb-3 border-b border-white/10 bg-[#0a1120] space-y-3">
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
                      <p className="text-[9px] font-black uppercase tracking-wider text-slate-400">
                        Room Bill
                      </p>
                      <p className="text-sm sm:text-base font-black text-white tabular-nums mt-0.5">
                        ₹{roomOnlyBill.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25">
                      <p className="text-[9px] font-black uppercase tracking-wider text-amber-300">
                        Restaurant
                      </p>
                      <p className="text-sm sm:text-base font-black text-amber-200 tabular-nums mt-0.5">
                        ₹{restaurantBill.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                      <p className="text-[9px] font-black uppercase tracking-wider text-emerald-300">
                        Combined Total
                      </p>
                      <p className="text-sm sm:text-base font-black text-white tabular-nums mt-0.5">
                        ₹{combinedGrandTotal.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-900 border border-slate-800">
                    <button
                      type="button"
                      onClick={() => setModalTab('ORDERS')}
                      className={`flex-1 h-8 rounded-lg text-[10.5px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                        modalTab === 'ORDERS'
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Restaurant Orders ({modalOrders.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalTab('BILLING')}
                      className={`flex-1 h-8 rounded-lg text-[10.5px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                        modalTab === 'BILLING'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Room &amp; Total Bill
                    </button>
                  </div>
                </div>
              )}

              {/* Modal Body: Orders List or Room & Total Bill */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
                {selectedRoomForOrders && modalTab === 'BILLING' ? (
                  <div className="space-y-3.5">
                    {folioLoading ? (
                      <div className="py-10 text-center text-xs font-bold text-slate-400">
                        Loading room folio &amp; billing breakdown...
                      </div>
                    ) : (
                      <>
                        <div className="rounded-2xl bg-[#090f1c] border border-slate-800 p-4 space-y-2.5 text-xs">
                          <div className="flex items-center justify-between text-slate-300">
                            <span>Room / Stay Charges</span>
                            <span className="font-bold text-white tabular-nums">
                              ₹{roomOnlyBill.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-slate-300">
                            <span>Restaurant / Room Service ({modalOrders.length} orders)</span>
                            <span className="font-bold text-amber-300 tabular-nums">
                              ₹{restaurantBill.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </span>
                          </div>
                          <div className="flex items-center justify-between pt-2 border-t border-white/10 text-sm font-black text-white">
                            <span>Combined Grand Total</span>
                            <span className="tabular-nums">
                              ₹{combinedGrandTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </span>
                          </div>
                          {totalPaid > 0 && (
                            <div className="flex items-center justify-between text-emerald-400">
                              <span>Payments / Advance Received</span>
                              <span className="font-bold tabular-nums">
                                - ₹{totalPaid.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs font-black text-emerald-300">
                            <span>Net Balance Due</span>
                            <span className="tabular-nums text-sm">
                              ₹{netDueBalance.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </span>
                          </div>
                        </div>

                        {folioBillingData?.transactions && folioBillingData.transactions.length > 0 && (
                          <div className="rounded-2xl bg-[#090f1c] border border-slate-800 p-4 space-y-2">
                            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                              Folio Transactions
                            </p>
                            <div className="divide-y divide-white/5">
                              {folioBillingData.transactions.slice(0, 8).map((txn) => (
                                <div key={txn.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                                  <div className="min-w-0">
                                    <p className="font-semibold text-slate-200 truncate">
                                      {txn.description || txn.sourceModule || 'Charge'}
                                    </p>
                                    {txn.txnDate && (
                                      <p className="text-[10px] text-slate-500">
                                        {new Date(txn.txnDate).toLocaleDateString('en-IN', {
                                          day: '2-digit',
                                          month: 'short',
                                        })}
                                      </p>
                                    )}
                                  </div>
                                  <span
                                    className={`font-bold tabular-nums shrink-0 ${
                                      Number(txn.creditAmount) > 0 ? 'text-emerald-400' : 'text-slate-200'
                                    }`}
                                  >
                                    {Number(txn.creditAmount) > 0
                                      ? `-₹${Number(txn.creditAmount).toLocaleString('en-IN')}`
                                      : `₹${Number(txn.debitAmount || 0).toLocaleString('en-IN')}`}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                ) : modalOrders.length === 0 ? (
                  <div className="py-12 text-center text-slate-400">
                    <Receipt size={36} className="mx-auto mb-2 text-slate-600" />
                    <p className="text-sm font-bold text-slate-300">No orders found for this room</p>
                    <p className="text-xs text-slate-500 mt-1">
                      Place a new order using the button below.
                    </p>
                  </div>
                ) : (
                  modalOrders.map((order) => (
                    <div
                      key={order.id}
                      className="rounded-2xl bg-[#090f1c] border border-slate-800 p-4 space-y-3"
                    >
                      {/* Order Header */}
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            {!selectedRoomForOrders && (order.roomNumber || order.tableNo) && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[10px] font-black text-amber-300 uppercase tracking-wider">
                                Room {order.roomNumber || order.tableNo?.replace(/^Room\s*/i, '')}
                              </span>
                            )}
                            <span className="text-sm font-black text-white font-mono">
                              #{order.orderNo}
                            </span>
                            <span className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase tracking-wider ${getStatusStyle(order.status)}`}>
                              {order.status.replace(/_/g, ' ')}
                            </span>
                            {order.postedToFolio && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-bold text-emerald-400">
                                Folio Linked
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-400">
                            <Clock size={11} className="text-slate-500" />
                            <span>
                              {new Date(order.createdAt).toLocaleString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {order.guestName && (
                              <>
                                <span className="text-slate-600">•</span>
                                <span>{order.guestName}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="text-right flex flex-col items-end gap-1">
                          <div className="flex items-center gap-2">
                            <p className="text-base font-black text-white tabular-nums">
                              ₹{(Number(order.totalAmount) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </p>
                            {!['COMPLETED', 'PAID', 'SETTLED', 'CANCELLED'].includes((order.status || '').toUpperCase()) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingOrderId(null);
                                  setSettlePayMethod('CASH');
                                  setSettleFeedback(null);
                                  setSettlingOrderId(settlingOrderId === order.id ? null : order.id);
                                }}
                                title="Settle Order & Generate GST Invoice"
                                className="h-6 px-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer"
                              >
                                <CreditCard size={10} />
                                <span>Settle</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSettlingOrderId(null);
                                editingOrderId === order.id
                                  ? cancelEditOrderAmount()
                                  : startEditOrderAmount(order);
                              }}
                              title="Edit Order Amount"
                              className="h-6 px-2 rounded-lg bg-slate-800 hover:bg-amber-500/20 border border-slate-700 hover:border-amber-500/50 text-slate-300 hover:text-amber-300 text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer"
                            >
                              <Pencil size={10} />
                              <span>Edit</span>
                            </button>
                          </div>
                          <p className="text-[10px] font-semibold text-slate-500">
                            {order.items.reduce((acc, item) => acc + (item.qty || 0), 0)} item(s)
                          </p>
                        </div>
                      </div>

                      {/* Settlement Feedback Banner */}
                      {settleFeedback?.orderId === order.id && (
                        <div className={`rounded-xl px-3 py-2 text-[11px] font-bold border ${
                          settleFeedback.type === 'success'
                            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                            : 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                        }`}>
                          {settleFeedback.text}
                        </div>
                      )}

                      {/* Inline Order Settlement Form */}
                      {settlingOrderId === order.id && (
                        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-3 space-y-2.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-emerald-300 uppercase tracking-wider">
                              Order Settlement (Invoice + GST + Reports)
                            </span>
                            <span className="font-black text-white tabular-nums">
                              ₹{(Number(order.totalAmount) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            {(['CASH', 'UPI', 'CARD'] as const).map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setSettlePayMethod(m)}
                                className={`h-8 rounded-lg text-[11px] font-black border transition-all cursor-pointer ${
                                  settlePayMethod === m
                                    ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                                }`}
                              >
                                {m}
                              </button>
                            ))}
                          </div>
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setSettlingOrderId(null)}
                              disabled={settleSaving}
                              className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSettleRoomOrder(order)}
                              disabled={settleSaving}
                              className="h-8 px-3.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Check size={13} />
                              <span>{settleSaving ? 'Settling...' : `Confirm ${settlePayMethod} Settlement`}</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Inline Edit Amount Form */}
                      {editingOrderId === order.id && (
                        <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-3 space-y-2.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-amber-300 uppercase tracking-wider">
                              Edit Order Amount
                            </span>
                            <span className="text-slate-300 tabular-nums">
                              Current: <strong className="text-white">₹{(Number(order.totalAmount) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</strong>
                              {order.amountEdit && (
                                <span className="text-slate-400 ml-1.5">
                                  (Original: ₹{Number(order.amountEdit.originalTotal).toLocaleString('en-IN', { maximumFractionDigits: 2 })})
                                </span>
                              )}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                                New Amount (₹)
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={editAmountInput}
                                onChange={(e) => setEditAmountInput(e.target.value)}
                                className="w-full h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 focus:border-amber-400 focus:outline-none text-xs font-bold text-white tabular-nums"
                                placeholder="e.g. 150"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                                Reason for Amount Change *
                              </label>
                              <input
                                type="text"
                                value={editReasonInput}
                                onChange={(e) => setEditReasonInput(e.target.value)}
                                className="w-full h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 focus:border-amber-400 focus:outline-none text-xs text-white placeholder:text-slate-500"
                                placeholder="e.g. Guest discount / complimentary item / billing correction"
                              />
                            </div>
                          </div>

                          {editError && (
                            <p className="text-[11px] font-semibold text-rose-400">
                              {editError}
                            </p>
                          )}

                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={cancelEditOrderAmount}
                              disabled={editSaving}
                              className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveOrderAmount(order)}
                              disabled={editSaving}
                              className="h-8 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Check size={13} />
                              <span>{editSaving ? 'Saving...' : 'Save Amount'}</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Edited Amount Audit Trail Banner */}
                      {order.amountEdit && (
                        <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-[11px] space-y-1">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="font-black text-amber-300 uppercase tracking-wider text-[10px]">
                              Amount Edited{order.amountEdit.editCount && order.amountEdit.editCount > 1 ? ` (${order.amountEdit.editCount}×)` : ''}
                            </span>
                            <span className="text-slate-200 font-bold tabular-nums">
                              <span className="line-through text-slate-400 mr-1.5">
                                Original ₹{Number(order.amountEdit.originalTotal).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                              </span>
                              →{' '}
                              <span className="text-emerald-300">
                                ₹{Number(order.totalAmount).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                              </span>
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 flex-wrap text-slate-300">
                            <span>
                              Edited by: <strong className="text-white">{order.amountEdit.editedBy}</strong>
                            </span>
                            <span className="text-slate-400 text-[10px]">
                              {new Date(order.amountEdit.editedAt).toLocaleString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="text-amber-200/90">
                            Reason: <span className="text-white font-medium">{order.amountEdit.reason}</span>
                          </p>
                        </div>
                      )}

                      {/* Order Items */}
                      <div className="rounded-xl bg-slate-900/70 border border-white/5 divide-y divide-white/5">
                        {order.items.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-black text-[10px] tabular-nums shrink-0">
                                  {item.qty}×
                                </span>
                                <span className="font-semibold text-slate-200 truncate">
                                  {item.name}
                                </span>
                              </div>
                              {item.note && (
                                <p className="text-[10px] text-amber-300/80 mt-0.5 pl-7">
                                  Note: {item.note}
                                </p>
                              )}
                            </div>
                            <span className="font-bold text-slate-300 tabular-nums shrink-0">
                              ₹{(Number(item.lineTotal) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </span>
                          </div>
                        ))}
                      </div>

                      {/* Special Note & Breakdown */}
                      {(order.specialNote || order.taxAmount > 0) && (
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 pt-0.5 flex-wrap">
                          {order.specialNote ? (
                            <span className="text-amber-300/90">
                              Note: {order.specialNote}
                            </span>
                          ) : <span />}
                          {order.taxAmount > 0 && (
                            <span className="text-slate-400 tabular-nums">
                              Subtotal ₹{order.subtotal.toFixed(0)} + Tax ₹{order.taxAmount.toFixed(0)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-white/10 bg-[#090f1c]">
                <button
                  type="button"
                  onClick={closeRoomOrdersModal}
                  className="h-9 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 transition-colors cursor-pointer"
                >
                  Close
                </button>
                {selectedRoomForOrders && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetRoom = selectedRoomForOrders;
                      closeRoomOrdersModal();
                      handleSelectRoom(targetRoom);
                    }}
                    className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-lg shadow-indigo-600/30 transition-all cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Add New Order</span>
                  </button>
                )}
              </div>
            </div>
          );
        })()}
      </dialog>
    </div>
  );
}
