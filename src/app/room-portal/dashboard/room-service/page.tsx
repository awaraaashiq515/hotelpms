'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  ShoppingCart, Plus, Minus, Send, Loader2, X, UtensilsCrossed,
  Clock, CheckCircle2, ChefHat, Bell, ChevronRight, RefreshCw, PhoneCall,
  Sparkles, Check, ArrowLeft, Receipt, MapPin, Camera, ExternalLink
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { toast, Toaster } from 'sonner';
import DashboardSubpage from '@/components/room-portal/DashboardSubpage';

interface MenuItem {
  id: string;
  name: string;
  sellingPrice: number;
  description?: string;
  image?: string;
  isVeg: boolean;
  category?: { name: string };
}

interface CartItem extends MenuItem {
  qty: number;
}

interface OrderItemPreview {
  id?: string;
  productId?: string;
  name?: string;
  qty?: number;
  quantity?: number;
  unitPrice?: number;
  sellingPrice?: number;
  totalAmount?: number;
  lineTotal?: number;
  product?: {
    name: string;
    isVeg?: boolean;
    image?: string;
  };
}

interface ActiveOrderData {
  id: string;
  orderNo: string;
  status: string;
  subtotal?: number;
  taxAmount?: number;
  grandTotal?: number;
  totalAmount?: number;
  preparationTime?: number;
  tableNo?: string;
  deliveryInstructions?: string;
  createdAt: string | Date;
  items?: OrderItemPreview[];
  notes?: string;
}

const STATUS_CONFIG: Record<string, { label: string; desc: string; emoji: string; color: string; bg: string; border: string; step: number }> = {
  PENDING: {
    label: 'Order Placed',
    desc: 'Sent to restaurant kitchen',
    emoji: '⏳',
    color: '#60a5fa',
    bg: 'rgba(59,130,246,0.15)',
    border: 'rgba(59,130,246,0.3)',
    step: 1,
  },
  CONFIRMED: {
    label: 'Order Confirmed',
    desc: 'Accepted by kitchen team',
    emoji: '📋',
    color: '#818cf8',
    bg: 'rgba(99,102,241,0.15)',
    border: 'rgba(99,102,241,0.3)',
    step: 1,
  },
  PREPARING: {
    label: 'Cooking in Kitchen',
    desc: 'Chef is preparing your fresh meal',
    emoji: '🍳',
    color: '#fb923c',
    bg: 'rgba(251,146,60,0.15)',
    border: 'rgba(251,146,60,0.35)',
    step: 2,
  },
  READY: {
    label: 'Marked Ready!',
    desc: 'Freshly prepared · Ready for dispatch to your room',
    emoji: '🛎️',
    color: '#2dd4bf',
    bg: 'rgba(45,212,191,0.2)',
    border: 'rgba(45,212,191,0.4)',
    step: 3,
  },
  OUT_FOR_DELIVERY: {
    label: 'On the Way',
    desc: 'Staff is bringing food to your room',
    emoji: '🚀',
    color: '#a78bfa',
    bg: 'rgba(167,139,250,0.2)',
    border: 'rgba(167,139,250,0.4)',
    step: 3,
  },
  SERVED: {
    label: 'Delivered to Room',
    desc: 'Served to your room. Enjoy your meal!',
    emoji: '🎉',
    color: '#4ade80',
    bg: 'rgba(74,222,128,0.15)',
    border: 'rgba(74,222,128,0.3)',
    step: 4,
  },
  COMPLETED: {
    label: 'Delivered & Settled',
    desc: 'Order completed and charged to your room folio',
    emoji: '✅',
    color: '#4ade80',
    bg: 'rgba(74,222,128,0.15)',
    border: 'rgba(74,222,128,0.3)',
    step: 4,
  },
};

export default function RoomServicePage() {
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [showCart, setShowCart] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [notes, setNotes] = useState('');
  const [guestMobile, setGuestMobile] = useState('');
  const [isGroupBooking, setIsGroupBooking] = useState(false);
  const [propertyUpiId, setPropertyUpiId] = useState<string>('');
  const [propertyUpiName, setPropertyUpiName] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'GPay' | 'PhonePe' | 'Paytm' | 'Navi' | 'CARD' | 'ONLINE'>('UPI');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentScreenshot, setPaymentScreenshot] = useState('');
  const [orderWindow, setOrderWindow] = useState<{
    enabled: boolean;
    isOpen: boolean;
    formattedWindow: string;
    displayMessage: string;
  } | null>(null);

  // Advance Scheduling & Packaging Preferences
  const [scheduleMode, setScheduleMode] = useState<'ASAP' | 'SCHEDULED'>('ASAP');
  const [scheduledDate, setScheduledDate] = useState<'TODAY' | 'TOMORROW'>('TODAY');
  const [scheduledTime, setScheduledTime] = useState<string>('08:00 AM');
  const [customTimeInput, setCustomTimeInput] = useState<string>('');
  const [packagingType, setPackagingType] = useState<'SERVE_IN_ROOM' | 'PACK_IN_ROOM' | 'TRAVEL_PACK'>('SERVE_IN_ROOM');
  const [preorderMealParam, setPreorderMealParam] = useState<string | null>(null);

  // Active Order Live Tracking State
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [activeOrder, setActiveOrder] = useState<ActiveOrderData | null>(null);
  const [sessionOrders, setSessionOrders] = useState<ActiveOrderData[]>([]);
  const [currentReservationId, setCurrentReservationId] = useState<string | null>(null);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date>(new Date());

  const clearSavedActiveOrder = useCallback(() => {
    try {
      localStorage.removeItem('room_portal_active_order_id');
      localStorage.removeItem('room_portal_active_order_reservation_id');
      localStorage.removeItem('room_portal_session_orders');
    } catch {}
    setActiveOrderId(null);
    setActiveOrder(null);
    setSessionOrders([]);
    setSubmitted(false);
  }, []);

  const upsertSessionOrder = useCallback((order: ActiveOrderData) => {
    setSessionOrders((prev) => {
      const idx = prev.findIndex((o) => o.id === order.id);
      const next = idx >= 0
        ? prev.map((o) => (o.id === order.id ? { ...o, ...order } : o))
        : [order, ...prev];
      try {
        localStorage.setItem('room_portal_session_orders', JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  // Check existing active order and pre-order query params on mount
  useEffect(() => {
    try {
      const savedList = localStorage.getItem('room_portal_session_orders');
      if (savedList) {
        const parsed = JSON.parse(savedList);
        if (Array.isArray(parsed)) {
          setSessionOrders(parsed);
        }
      }
    } catch {}
    const savedOrderId = localStorage.getItem('room_portal_active_order_id');
    if (savedOrderId) {
      setActiveOrderId(savedOrderId);
      setSubmitted(true);
    }
    const savedPhone = localStorage.getItem('room_portal_guest_mobile') || '';
    if (savedPhone) {
      setGuestMobile(savedPhone);
    }
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const isPre = sp.get('preorder') === 'true';
      const meal = sp.get('meal');
      if (isPre || meal) {
        const m = (meal || 'BREAKFAST').toUpperCase();
        setPreorderMealParam(m);
        setScheduleMode('SCHEDULED');
        if (m === 'BREAKFAST') {
          setScheduledDate('TOMORROW');
          setScheduledTime('08:00 AM');
        } else if (m === 'LUNCH') {
          setScheduledDate('TODAY');
          setScheduledTime('01:00 PM');
        } else if (m === 'DINNER') {
          setScheduledDate('TODAY');
          setScheduledTime('08:00 PM');
        }
      }
    }
  }, []);

  // Fetch Menu
  useEffect(() => {
    const token = localStorage.getItem('room_portal_token') || '';
    const propCode = localStorage.getItem('room_portal_property') || '';
    const propId = localStorage.getItem('room_portal_property_id') || '';
    const query = new URLSearchParams();
    if (propCode) query.set('propertyCode', propCode);
    if (propId) query.set('propertyId', propId);

    fetch(`/api/room-portal/menu${query.toString() ? `?${query.toString()}` : ''}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.items)) {
          setMenu(d.items);
        } else if (d.success && Array.isArray(d.data)) {
          setMenu(d.data);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));

    fetch(`/api/hotel/order-timings${propId ? `?propertyId=${propId}` : ''}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.data) setOrderWindow(d.data);
      })
      .catch(() => {});

    if (token) {
      fetch('/api/room-portal/me', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
        .then(async (r) => {
          if (r.status === 401) {
            localStorage.removeItem('room_portal_token');
            clearSavedActiveOrder();
            window.location.replace('/room-portal');
            return null;
          }
          return r.json();
        })
        .then((d) => {
          if (!d) return;
          if (d.success && d.data) {
            const isGrp = Boolean(d.data.isGroupBooking || d.data.reservation?.isGroupBooking);
            setIsGroupBooking(isGrp);
            const activeResId = d.data.reservation?.id || d.data.reservationId || null;
            setCurrentReservationId(activeResId);

            // Prevent an old booking's saved order tracker from showing up for a new booking
            const savedOrderId = localStorage.getItem('room_portal_active_order_id');
            const savedOrderResId = localStorage.getItem('room_portal_active_order_reservation_id');
            if (savedOrderId && activeResId && savedOrderResId !== activeResId) {
              clearSavedActiveOrder();
            }

            if (d.data.reservation?.property?.upiId) {
              setPropertyUpiId(d.data.reservation.property.upiId);
            }
            if (d.data.reservation?.property?.upiName) {
              setPropertyUpiName(d.data.reservation.property.upiName);
            }
          }
        })
        .catch(() => {});
    }
  }, []);

  // Poll active order status
  const fetchOrderStatus = useCallback(async (orderId: string, showToast = false) => {
    try {
      if (showToast) setRefreshingStatus(true);
      const res = await fetch(`/api/pos-orders/${orderId}`, { cache: 'no-store' });
      if (res.status === 404) {
        clearSavedActiveOrder();
        return;
      }
      if (res.ok) {
        const d = await res.json();
        if (d.success && d.data) {
          const st = String(d.data.status || '').toUpperCase();
          const savedResId = localStorage.getItem('room_portal_active_order_reservation_id');
          // If this is a legacy saved order without a reservation tag and it's already finished, clear it
          if (!savedResId && (st === 'COMPLETED' || st === 'SETTLED' || st === 'CANCELLED')) {
            clearSavedActiveOrder();
            return;
          }
          setActiveOrder(d.data);
          upsertSessionOrder(d.data);
          setLastRefreshedAt(new Date());
          if (showToast) toast.success(`Status updated: ${d.data.status}`);
        } else {
          clearSavedActiveOrder();
        }
      }
    } catch {
    } finally {
      if (showToast) setRefreshingStatus(false);
    }
  }, []);

  useEffect(() => {
    if (!activeOrderId) return;
    fetchOrderStatus(activeOrderId);
    const interval = setInterval(() => {
      fetchOrderStatus(activeOrderId);
    }, 4000);
    return () => clearInterval(interval);
  }, [activeOrderId, fetchOrderStatus]);

  const addToCart = (item: MenuItem) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.id === item.id);
      if (existing) return prev.map((c) => c.id === item.id ? { ...c, qty: c.qty + 1 } : c);
      return [...prev, { ...item, qty: 1 }];
    });
    toast.success(`${item.name} added to cart`);
  };

  const updateQty = (id: string, delta: number) => {
    setCart((prev) =>
      prev.map((c) => c.id === id ? { ...c, qty: c.qty + delta } : c)
        .filter((c) => c.qty > 0)
    );
  };

  const cartTotal = cart.reduce((sum, c) => sum + c.sellingPrice * c.qty, 0);
  const cartCount = cart.reduce((sum, c) => sum + c.qty, 0);

  const handleOrder = async () => {
    if (orderWindow && !orderWindow.isOpen) {
      toast.error(orderWindow.displayMessage || 'Room service ordering is currently closed.');
      return;
    }
    if (cart.length === 0) return;

    const cleanPhone = guestMobile.replace(/\D/g, '').slice(-10);
    if (!cleanPhone || cleanPhone.length < 10) {
      toast.error('Please enter your 10-digit mobile number so our team can reach you for delivery.');
      return;
    }
    localStorage.setItem('room_portal_guest_mobile', cleanPhone);

    if (isGroupBooking && paymentReference.trim().length < 4 && !paymentScreenshot) {
      toast.error('Group Booking rooms must pay first. Please pay via UPI and enter your UTR / Transaction ID or upload the payment screenshot.');
      return;
    }

    setSubmitting(true);
    try {
      const token = localStorage.getItem('room_portal_token') || '';
      const orderItemsSnapshot = cart.map((c) => ({
        id: c.id,
        productId: c.id,
        name: c.name,
        sellingPrice: c.sellingPrice,
        unitPrice: c.sellingPrice,
        qty: c.qty,
        quantity: c.qty,
        totalAmount: c.sellingPrice * c.qty,
        product: { name: c.name, isVeg: c.isVeg, image: c.image },
      }));

      const chosenTime = customTimeInput.trim() || scheduledTime;
      const res = await fetch('/api/room-portal/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          type: 'ROOM_SERVICE',
          category: 'FOOD_ORDER',
          items: orderItemsSnapshot,
          notes,
          scheduleMode,
          scheduledDate,
          scheduledTime: chosenTime,
          packagingType,
          guestMobile: cleanPhone,
          contactPhone: cleanPhone,
          isPrepaid: isGroupBooking,
          paymentMethod: isGroupBooking ? paymentMethod : undefined,
          paymentReference: isGroupBooking ? paymentReference.trim() : undefined,
          paymentScreenshot: isGroupBooking && paymentScreenshot ? paymentScreenshot : undefined,
        }),
      });
      const data = await res.json();
      if (data.success) {
        const orderId = data.orderId || data.data?.orderId || data.data?.order?.id || data.order?.id;
        const orderNo = data.orderNo || data.data?.orderNo || 'RS-NEW';

        const createdOrder: ActiveOrderData = data.order || data.data?.order || {
          id: orderId || `temp-${Date.now()}`,
          orderNo,
          status: 'CONFIRMED',
          subtotal: cartTotal,
          taxAmount: Math.round(cartTotal * 0.05),
          grandTotal: cartTotal + Math.round(cartTotal * 0.05),
          createdAt: new Date(),
          items: orderItemsSnapshot,
          notes,
        };

        if (orderId) {
          localStorage.setItem('room_portal_active_order_id', orderId);
          if (currentReservationId) {
            localStorage.setItem('room_portal_active_order_reservation_id', currentReservationId);
          }
          setActiveOrderId(orderId);
        }
        try {
          localStorage.setItem('hotel_room_service_order_placed', JSON.stringify({ orderId, orderNo, at: Date.now() }));
        } catch {}
        setActiveOrder(createdOrder);
        upsertSessionOrder(createdOrder);
        setSubmitted(true);
        setCart([]);
        setShowCart(false);
        setNotes('');
        setPaymentReference('');
        setPaymentScreenshot('');
        toast.success(`Order #${orderNo} placed successfully!`);
      } else {
        toast.error(data.message || 'Order failed. Please try again.');
      }
    } catch {
      toast.error('Connection error.');
    } finally {
      setSubmitting(false);
    }
  };

  // Group by category
  const grouped = menu.reduce((acc, item) => {
    const cat = item.category?.name || 'Menu';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(item);
    return acc;
  }, {} as Record<string, MenuItem[]>);

  // Status config resolution
  const currentStatus = activeOrder?.status?.toUpperCase() || 'CONFIRMED';
  const statusInfo = STATUS_CONFIG[currentStatus] || STATUS_CONFIG.CONFIRMED;

  // Extract room number, scheduled timing and packaging
  const roomMatch = activeOrder?.deliveryInstructions?.match(/ROOM:([^|]+)/);
  const displayRoom = roomMatch ? roomMatch[1] : (activeOrder?.tableNo?.replace(/^Room\s*/i, '') || 'Your Room');

  const serveTimeMatch = activeOrder?.deliveryInstructions?.match(/SERVE_TIME:([^|]+)/);
  const packagingMatch = activeOrder?.deliveryInstructions?.match(/PACKAGING:([^|]+)/);
  const activeServeTiming = serveTimeMatch ? serveTimeMatch[1] : null;
  const activePackaging = packagingMatch ? packagingMatch[1] : null;

  // Elapsed / time helpers
  const orderDate = activeOrder?.createdAt ? new Date(activeOrder.createdAt) : new Date();
  const timeFormatted = orderDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

  // ══════════════════════════════════════════════════════════════════════════════
  // LIVE ORDER TRACKER VIEW
  // ══════════════════════════════════════════════════════════════════════════════
  if (submitted && activeOrder) {
    const steps = [
      { step: 1, label: 'Confirmed', icon: '📋' },
      { step: 2, label: 'Cooking', icon: '🍳' },
      { step: 3, label: 'Marked Ready', icon: '🛎️' },
      { step: 4, label: 'Delivered', icon: '🎉' },
    ];

    const grandTotal = activeOrder.grandTotal || activeOrder.totalAmount || 0;
    const subtotal = activeOrder.subtotal || Math.round(grandTotal / 1.05);
    const taxAmount = activeOrder.taxAmount || (grandTotal - subtotal);
    const itemsList = activeOrder.items || [];

    return (
      <>
        <Toaster richColors position="top-center" />
        <DashboardSubpage title="Room Service Tracker" emoji="🍽️" accentColor="rgba(251,146,60,0.4)">
          <div style={{ maxWidth: '820px', margin: '0 auto', padding: '10px 0 60px' }}>

            {/* Multi-Order Switcher (shows all orders placed in this stay) */}
            {sessionOrders.length > 1 && (
              <div style={{ marginBottom: '16px' }}>
                <p style={{ margin: '0 0 8px 4px', color: '#94a3b8', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                  Your Orders ({sessionOrders.length})
                </p>
                <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '4px' }}>
                  {sessionOrders.map((ord) => {
                    const isSelected = ord.id === activeOrder.id;
                    const st = (ord.status || 'CONFIRMED').toUpperCase();
                    const stMeta = STATUS_CONFIG[st] || STATUS_CONFIG.CONFIRMED;
                    const ordTotal = ord.grandTotal || ord.totalAmount || 0;
                    return (
                      <button
                        key={ord.id}
                        type="button"
                        onClick={() => {
                          setActiveOrderId(ord.id);
                          setActiveOrder(ord);
                          try { localStorage.setItem('room_portal_active_order_id', ord.id); } catch {}
                        }}
                        style={{
                          padding: '10px 14px', borderRadius: '14px', cursor: 'pointer',
                          whiteSpace: 'nowrap', flexShrink: 0, textAlign: 'left',
                          background: isSelected ? 'rgba(249,115,22,0.18)' : 'rgba(15,23,42,0.75)',
                          border: isSelected ? '1.5px solid rgba(249,115,22,0.65)' : '1px solid rgba(255,255,255,0.08)',
                          color: isSelected ? '#fff' : '#cbd5e1',
                        }}
                      >
                        <div style={{ fontSize: '12px', fontWeight: 800 }}>#{ord.orderNo} · ₹{Number(ordTotal).toFixed(0)}</div>
                        <div style={{ fontSize: '10px', fontWeight: 700, color: isSelected ? '#fb923c' : '#94a3b8', marginTop: '2px' }}>
                          {stMeta.label}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Top Live Status Bar */}
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              marginBottom: '20px', padding: '12px 18px',
              background: 'rgba(15, 23, 42, 0.7)', backdropFilter: 'blur(16px)',
              borderRadius: '16px', border: '1px solid rgba(255,255,255,0.08)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{
                  display: 'inline-block', width: '9px', height: '9px', borderRadius: '50%',
                  background: '#22c55e', boxShadow: '0 0 12px #22c55e',
                  animation: 'pulse 2s infinite'
                }} />
                <span style={{ color: '#94a3b8', fontSize: '12px', fontWeight: 700, letterSpacing: '0.5px' }}>
                  Live Kitchen Connection · Updates in real-time
                </span>
              </div>
              <button
                onClick={() => activeOrderId && fetchOrderStatus(activeOrderId, true)}
                disabled={refreshingStatus}
                style={{
                  display: 'flex', alignItems: 'center', gap: '6px',
                  background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)',
                  borderRadius: '10px', padding: '6px 14px', color: '#e2e8f0',
                  fontSize: '12px', fontWeight: 700, cursor: 'pointer'
                }}
              >
                <RefreshCw size={13} className={refreshingStatus ? 'animate-spin' : ''} />
                Refresh
              </button>
            </div>

            {/* Main Status Hero Card */}
            <div style={{
              background: `linear-gradient(135deg, ${statusInfo.bg}, rgba(15, 23, 42, 0.95))`,
              border: `1.5px solid ${statusInfo.border}`,
              borderRadius: '24px', padding: '32px 24px', textAlign: 'center',
              boxShadow: `0 16px 40px ${statusInfo.color}15`, marginBottom: '24px',
              position: 'relative', overflow: 'hidden'
            }}>
              <div style={{ fontSize: '64px', marginBottom: '12px' }}>{statusInfo.emoji}</div>
              <div style={{
                display: 'inline-block', padding: '4px 14px', borderRadius: '20px',
                background: statusInfo.bg, border: `1px solid ${statusInfo.border}`,
                color: statusInfo.color, fontSize: '11px', fontWeight: 900,
                letterSpacing: '1px', textTransform: 'uppercase', marginBottom: '10px'
              }}>
                {statusInfo.label}
              </div>
              <h2 style={{ color: '#ffffff', fontSize: '26px', fontWeight: 900, margin: '0 0 6px 0', letterSpacing: '-0.5px' }}>
                {statusInfo.label}
              </h2>
              <p style={{ color: '#cbd5e1', fontSize: '14px', margin: '0 0 28px 0', maxWidth: '440px', marginLeft: 'auto', marginRight: 'auto' }}>
                {statusInfo.desc}
              </p>

              {/* 4-Stage Stepper */}
              <div
                className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-2 relative max-w-[600px] mx-auto px-2 sm:px-2.5"
              >
                {steps.map((st) => {
                  const isDone = statusInfo.step > st.step;
                  const isCurrent = statusInfo.step === st.step;
                  const stepColor = isDone ? '#22c55e' : isCurrent ? statusInfo.color : 'rgba(255,255,255,0.2)';
                  const stepBg = isDone ? 'rgba(34, 197, 94, 0.2)' : isCurrent ? statusInfo.bg : 'rgba(255,255,255,0.04)';

                  return (
                    <div key={st.step} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                      <div style={{
                        width: '44px', height: '44px', borderRadius: '14px',
                        background: stepBg, border: `2px solid ${stepColor}`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '18px', color: '#fff',
                        boxShadow: isCurrent ? `0 0 20px ${statusInfo.color}50` : 'none',
                        transition: 'all 0.3s'
                      }}>
                        {isDone ? <Check size={20} color="#22c55e" strokeWidth={3} /> : st.icon}
                      </div>
                      <span style={{
                        fontSize: '11px', fontWeight: isCurrent ? 900 : 700,
                        color: isCurrent ? '#ffffff' : isDone ? '#86efac' : '#64748b',
                        textAlign: 'center', letterSpacing: '0.3px'
                      }}>
                        {st.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Quick Details Row (Order No, Room, Estimated Time) */}
            <div style={{
              display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px',
              marginBottom: '24px'
            }}>
              {/* Order Number */}
              <div style={{
                background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: '18px', padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '14px'
              }}>
                <div style={{
                  width: '42px', height: '42px', borderRadius: '12px',
                  background: 'rgba(99, 102, 241, 0.15)', border: '1px solid rgba(99, 102, 241, 0.3)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#818cf8'
                }}>
                  <Receipt size={20} />
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: '11px', color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase' }}>Order Number</p>
                  <p style={{ margin: '2px 0 0', fontSize: '16px', color: '#fff', fontWeight: 900, fontFamily: 'monospace' }}>#{activeOrder.orderNo}</p>
                </div>
              </div>

              {/* Delivery Room */}
              <div style={{
                background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: '18px', padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '14px'
              }}>
                <div style={{
                  width: '42px', height: '42px', borderRadius: '12px',
                  background: 'rgba(236, 72, 153, 0.15)', border: '1px solid rgba(236, 72, 153, 0.3)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#f472b6'
                }}>
                  <MapPin size={20} />
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: '11px', color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase' }}>Delivering To</p>
                  <p style={{ margin: '2px 0 0', fontSize: '16px', color: '#fff', fontWeight: 900 }}>Room {displayRoom}</p>
                </div>
              </div>

              {/* Estimated Delivery / Scheduled Time */}
              <div style={{
                background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: '18px', padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '14px'
              }}>
                <div style={{
                  width: '42px', height: '42px', borderRadius: '12px',
                  background: 'rgba(249, 115, 22, 0.15)', border: '1px solid rgba(249, 115, 22, 0.3)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fb923c'
                }}>
                  <Clock size={20} />
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: '11px', color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase' }}>
                    {activeServeTiming && activeServeTiming !== 'ASAP' ? 'Scheduled Serve Time' : 'Estimated Time'}
                  </p>
                  <p style={{ margin: '2px 0 0', fontSize: '15px', color: '#fff', fontWeight: 900 }}>
                    {statusInfo.step >= 4
                      ? 'Delivered 🎉'
                      : statusInfo.step === 3
                      ? 'Ready now 🛎️'
                      : activeServeTiming && activeServeTiming !== 'ASAP'
                      ? `⏰ ${activeServeTiming}`
                      : '20 - 30 mins'}
                  </p>
                </div>
              </div>

              {/* Packaging / Service Style Card */}
              <div style={{
                background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: '18px', padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '14px'
              }}>
                <div style={{
                  width: '42px', height: '42px', borderRadius: '12px',
                  background: activePackaging === 'TRAVEL_PACK' ? 'rgba(168, 85, 247, 0.15)' : 'rgba(45, 212, 191, 0.15)',
                  border: `1px solid ${activePackaging === 'TRAVEL_PACK' ? 'rgba(168, 85, 247, 0.3)' : 'rgba(45, 212, 191, 0.3)'}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '20px'
                }}>
                  {activePackaging === 'TRAVEL_PACK' ? '🎒' : activePackaging === 'PACK_IN_ROOM' ? '📦' : '🍽️'}
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: '11px', color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase' }}>Service Style</p>
                  <p style={{ margin: '2px 0 0', fontSize: '14px', color: '#fff', fontWeight: 800 }}>
                    {activePackaging === 'TRAVEL_PACK'
                      ? '🎒 Travel / Departure Pack'
                      : activePackaging === 'PACK_IN_ROOM'
                      ? '📦 Packed in Room (Boxed)'
                      : '🍽️ Plated Table Service'}
                  </p>
                </div>
              </div>
            </div>

            {/* Order Items Breakdown Card (Kya Order Kiya) */}
            <div style={{
              background: 'rgba(15, 23, 42, 0.85)', border: '1px solid rgba(255,255,255,0.09)',
              borderRadius: '24px', padding: '24px', marginBottom: '24px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '20px' }}>🍽️</span>
                  <div>
                    <h3 style={{ margin: 0, color: '#fff', fontSize: '16px', fontWeight: 900 }}>Your Order Summary</h3>
                    <p style={{ margin: 0, color: '#94a3b8', fontSize: '12px' }}>Placed at {timeFormatted}</p>
                  </div>
                </div>
                <span style={{
                  background: 'rgba(249,115,22,0.15)', border: '1px solid rgba(249,115,22,0.3)',
                  color: '#fb923c', padding: '4px 12px', borderRadius: '10px', fontSize: '12px', fontWeight: 800
                }}>
                  {itemsList.length} {itemsList.length === 1 ? 'Item' : 'Items'}
                </span>
              </div>

              {/* Items List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '20px' }}>
                {itemsList.map((item, idx) => {
                  const name = item.name || item.product?.name || 'Menu Item';
                  const qty = item.qty || item.quantity || 1;
                  const price = item.unitPrice || item.sellingPrice || 0;
                  const lineTotal = item.totalAmount || item.lineTotal || (price * qty);
                  const isVeg = item.product?.isVeg ?? true;

                  return (
                    <div
                      key={item.id || idx}
                      style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        padding: '12px 14px', borderRadius: '14px',
                        background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <span style={{
                          display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%',
                          background: isVeg ? '#22c55e' : '#ef4444',
                          border: `2px solid ${isVeg ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'}`
                        }} />
                        <div>
                          <p style={{ margin: 0, color: '#fff', fontSize: '14px', fontWeight: 700 }}>
                            {name}
                          </p>
                          <p style={{ margin: '2px 0 0', color: '#94a3b8', fontSize: '12px' }}>
                            Qty: <strong style={{ color: '#fff' }}>{qty}</strong> × ₹{price}
                          </p>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <p style={{ margin: 0, color: '#f8fafc', fontSize: '15px', fontWeight: 900 }}>
                          ₹{lineTotal.toFixed(0)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Special Instructions */}
              {(activeOrder.notes || activeOrder.deliveryInstructions?.includes('NOTE:')) && (
                <div style={{
                  marginBottom: '20px', padding: '12px 16px', borderRadius: '12px',
                  background: 'rgba(255,255,255,0.03)', border: '1px dashed rgba(255,255,255,0.12)',
                  fontSize: '13px', color: '#cbd5e1'
                }}>
                  <strong style={{ color: '#fb923c' }}>📝 Special Instructions:</strong>{' '}
                  {activeOrder.notes || activeOrder.deliveryInstructions?.split('NOTE:')[1]?.split('|')[0]}
                </div>
              )}

              {/* Totals Section */}
              <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#94a3b8', fontSize: '13px', fontWeight: 600 }}>
                  <span>Subtotal</span>
                  <span style={{ color: '#e2e8f0' }}>₹{subtotal.toFixed(2)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#94a3b8', fontSize: '13px', fontWeight: 600 }}>
                  <span>Taxes &amp; GST (5%)</span>
                  <span style={{ color: '#e2e8f0' }}>₹{taxAmount.toFixed(2)}</span>
                </div>
                <div style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  marginTop: '8px', paddingTop: '12px', borderTop: '1px dashed rgba(255,255,255,0.1)'
                }}>
                  <div>
                    <span style={{ color: '#fff', fontSize: '16px', fontWeight: 900 }}>Grand Total</span>
                    <p style={{ margin: 0, color: isGroupBooking ? '#34d399' : '#818cf8', fontSize: '11px', fontWeight: 700 }}>
                      {isGroupBooking
                        ? `💳 Prepaid (${paymentMethod}${paymentReference ? ` · Ref: ${paymentReference}` : ''})`
                        : '📋 Billed to Room Folio (Pay upon checkout)'}
                    </p>
                  </div>
                  <span style={{ color: '#fb923c', fontSize: '24px', fontWeight: 900 }}>
                    ₹{grandTotal.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
              <button
                onClick={() => setSubmitted(false)}
                style={{
                  flex: 1, minWidth: '200px', padding: '16px 24px', borderRadius: '16px',
                  background: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
                  color: 'white', border: 'none', fontSize: '15px', fontWeight: 800,
                  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  gap: '8px', boxShadow: '0 8px 24px rgba(249,115,22,0.3)'
                }}
              >
                <UtensilsCrossed size={18} />
                Order More Items
              </button>
            </div>

          </div>
        </DashboardSubpage>
      </>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // MENU & ORDERING VIEW
  // ══════════════════════════════════════════════════════════════════════════════
  return (
    <>
      <Toaster richColors position="top-center" />
      <DashboardSubpage title="Room Service" emoji="🍽️" accentColor="rgba(251,146,60,0.4)">

        {/* Your Orders Panel (keeps ALL previous orders visible while ordering more items) */}
        {(sessionOrders.length > 0 || (activeOrderId && activeOrder)) && (
          <div style={{ marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {sessionOrders.length > 1 && (
              <div style={{ color: '#94a3b8', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', paddingLeft: '4px' }}>
                Your Stay Orders ({sessionOrders.length}) — Tap any order to track
              </div>
            )}
            {(sessionOrders.length > 0 ? sessionOrders : (activeOrder ? [activeOrder] : [])).map((ord) => {
              const st = (ord.status || 'CONFIRMED').toUpperCase();
              const ordStatusInfo = STATUS_CONFIG[st] || STATUS_CONFIG.CONFIRMED;
              const ordTotal = ord.grandTotal || ord.totalAmount || 0;
              const itemSummary = Array.isArray(ord.items) && ord.items.length > 0
                ? ord.items.map((it: any) => `${it.itemName || it.name || 'Item'} ×${it.qty || it.quantity || 1}`).join(', ')
                : '';
              return (
                <div
                  key={ord.id}
                  onClick={() => {
                    setActiveOrderId(ord.id);
                    setActiveOrder(ord);
                    try { localStorage.setItem('room_portal_active_order_id', ord.id); } catch {}
                    setSubmitted(true);
                  }}
                  style={{
                    padding: '14px 18px', borderRadius: '16px',
                    background: 'linear-gradient(135deg, rgba(99,102,241,0.18) 0%, rgba(249,115,22,0.13) 100%)',
                    border: '1.5px solid rgba(249,115,22,0.38)',
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
                    cursor: 'pointer', boxShadow: '0 6px 20px rgba(249,115,22,0.12)'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                    <span style={{ fontSize: '22px', flexShrink: 0 }}>🛎️</span>
                    <div style={{ minWidth: 0 }}>
                      <p style={{ margin: 0, color: '#fff', fontSize: '13.5px', fontWeight: 800 }}>
                        Order #{ord.orderNo} · ₹{Number(ordTotal).toFixed(0)}
                      </p>
                      <p style={{ margin: '2px 0 0', color: '#fb923c', fontSize: '11.5px', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {ordStatusInfo.label}{itemSummary ? ` · ${itemSummary}` : ''}
                      </p>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#fff', fontWeight: 800, fontSize: '12px', whiteSpace: 'nowrap', flexShrink: 0 }}>
                    Track Order <ChevronRight size={16} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '60px' }}>
            <Loader2 size={32} color="rgb(251,146,60)" className="animate-spin" />
          </div>
        ) : menu.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px', color: 'rgb(100,116,139)' }}>
            <UtensilsCrossed size={48} style={{ margin: '0 auto 16px', opacity: 0.4 }} />
            <p style={{ fontWeight: 600 }}>Room service menu not available right now.</p>
            <p style={{ fontSize: '13px' }}>Please call the front desk to place your order.</p>
          </div>
        ) : (
          <div>
            {/* Cart FAB */}
            {cartCount > 0 && !showCart && (
              <button
                onClick={() => setShowCart(true)}
                className="fixed bottom-16 right-3.5 sm:bottom-16 sm:right-8 z-[100] rounded-2xl sm:rounded-[20px] px-4 py-3 sm:px-6 sm:py-4 text-white font-extrabold text-xs sm:text-[15px] cursor-pointer flex items-center gap-2 sm:gap-2.5 border-0"
                style={{
                  background: 'linear-gradient(135deg, #f97316, #ea580c)',
                  boxShadow: '0 8px 32px rgba(249,115,22,0.4)',
                }}
              >
                <ShoppingCart size={20} />
                View Cart ({cartCount} items · ₹{cartTotal.toFixed(0)})
              </button>
            )}

            {/* Cart Panel */}
            {showCart && (
              <div style={{
                position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 200,
                background: 'rgba(9,14,28,0.98)', backdropFilter: 'blur(32px)',
                border: '1px solid rgba(249,115,22,0.3)', borderRadius: '24px 24px 0 0',
                padding: '24px', maxHeight: '70vh', overflowY: 'auto',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                  <h3 style={{ color: 'white', fontWeight: 900, fontSize: '18px', margin: 0 }}>
                    🛒 Your Order
                  </h3>
                  <button onClick={() => setShowCart(false)} style={{ background: 'none', border: 'none', color: 'rgb(148,163,184)', cursor: 'pointer' }}>
                    <X size={24} />
                  </button>
                </div>
                {cart.map((c) => (
                  <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <div style={{ flex: 1 }}>
                      <p style={{ color: 'white', fontWeight: 700, margin: 0, fontSize: '14px' }}>{c.name}</p>
                      <p style={{ color: 'rgb(249,115,22)', fontWeight: 700, margin: 0, fontSize: '13px' }}>₹{c.sellingPrice}</p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <button onClick={() => updateQty(c.id, -1)} style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(255,255,255,0.08)', border: 'none', color: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Minus size={14} />
                      </button>
                      <span style={{ color: 'white', fontWeight: 800, fontSize: '16px', minWidth: '20px', textAlign: 'center' }}>{c.qty}</span>
                      <button onClick={() => updateQty(c.id, 1)} style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(249,115,22,0.2)', border: '1px solid rgba(249,115,22,0.4)', color: 'rgb(249,115,22)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Plus size={14} />
                      </button>
                    </div>
                    <p style={{ color: 'white', fontWeight: 800, margin: '0 0 0 16px', minWidth: '60px', textAlign: 'right' }}>
                      ₹{(c.sellingPrice * c.qty).toFixed(0)}
                    </p>
                  </div>
                ))}
                {/* ── Advance Timing & Delivery Schedule ── */}
                <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '16px', marginTop: '14px', marginBottom: '16px' }}>
                  <p style={{ color: '#e2e8f0', fontSize: '13px', fontWeight: 800, margin: '0 0 10px 0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Clock size={15} color="#fb923c" /> When would you like this served?
                  </p>

                  {/* Mode Selector */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
                    <button
                      type="button"
                      onClick={() => setScheduleMode('ASAP')}
                      style={{
                        padding: '10px 12px', borderRadius: '12px', cursor: 'pointer',
                        background: scheduleMode === 'ASAP' ? 'rgba(249,115,22,0.2)' : 'rgba(255,255,255,0.04)',
                        border: `1.5px solid ${scheduleMode === 'ASAP' ? '#f97316' : 'rgba(255,255,255,0.08)'}`,
                        color: scheduleMode === 'ASAP' ? '#fff' : '#94a3b8',
                        fontWeight: 800, fontSize: '12px', textAlign: 'center', transition: 'all 0.2s'
                      }}
                    >
                      ⚡ Deliver ASAP (20-30m)
                    </button>
                    <button
                      type="button"
                      onClick={() => setScheduleMode('SCHEDULED')}
                      style={{
                        padding: '10px 12px', borderRadius: '12px', cursor: 'pointer',
                        background: scheduleMode === 'SCHEDULED' ? 'rgba(249,115,22,0.2)' : 'rgba(255,255,255,0.04)',
                        border: `1.5px solid ${scheduleMode === 'SCHEDULED' ? '#f97316' : 'rgba(255,255,255,0.08)'}`,
                        color: scheduleMode === 'SCHEDULED' ? '#fff' : '#94a3b8',
                        fontWeight: 800, fontSize: '12px', textAlign: 'center', transition: 'all 0.2s'
                      }}
                    >
                      ⏰ Pre-Order / Schedule
                    </button>
                  </div>

                  {/* Scheduled Date & Time Pickers */}
                  {scheduleMode === 'SCHEDULED' && (
                    <div style={{
                      padding: '12px', borderRadius: '14px', background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(255,255,255,0.08)', marginBottom: '12px'
                    }}>
                      <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                        <button
                          type="button"
                          onClick={() => setScheduledDate('TODAY')}
                          style={{
                            flex: 1, padding: '8px 10px', borderRadius: '8px', cursor: 'pointer',
                            background: scheduledDate === 'TODAY' ? 'rgba(249,115,22,0.25)' : 'rgba(255,255,255,0.05)',
                            border: `1px solid ${scheduledDate === 'TODAY' ? '#f97316' : 'rgba(255,255,255,0.1)'}`,
                            color: scheduledDate === 'TODAY' ? '#fff' : '#94a3b8',
                            fontSize: '12px', fontWeight: 800
                          }}
                        >
                          Today
                        </button>
                        <button
                          type="button"
                          onClick={() => setScheduledDate('TOMORROW')}
                          style={{
                            flex: 1, padding: '8px 10px', borderRadius: '8px', cursor: 'pointer',
                            background: scheduledDate === 'TOMORROW' ? 'rgba(249,115,22,0.25)' : 'rgba(255,255,255,0.05)',
                            border: `1px solid ${scheduledDate === 'TOMORROW' ? '#f97316' : 'rgba(255,255,255,0.1)'}`,
                            color: scheduledDate === 'TOMORROW' ? '#fff' : '#94a3b8',
                            fontSize: '12px', fontWeight: 800
                          }}
                        >
                          🌅 Tomorrow Morning
                        </button>
                      </div>

                      <p style={{ margin: '0 0 6px', color: '#94a3b8', fontSize: '11px', fontWeight: 700 }}>
                        Select Target Delivery Time:
                      </p>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                        {(scheduledDate === 'TOMORROW'
                          ? ['07:00 AM', '07:30 AM', '08:00 AM', '08:30 AM', '09:00 AM', '09:30 AM', '10:00 AM']
                          : ['01:00 PM', '01:30 PM', '02:00 PM', '07:30 PM', '08:00 PM', '08:30 PM', '09:00 PM']
                        ).map((slot) => (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => { setScheduledTime(slot); setCustomTimeInput(''); }}
                            style={{
                              padding: '5px 10px', borderRadius: '8px', cursor: 'pointer',
                              background: scheduledTime === slot && !customTimeInput ? '#f97316' : 'rgba(255,255,255,0.06)',
                              border: 'none', color: '#fff', fontSize: '11px', fontWeight: 700
                            }}
                          >
                            {slot}
                          </button>
                        ))}
                      </div>

                      <input
                        type="text"
                        value={customTimeInput}
                        onChange={(e) => setCustomTimeInput(e.target.value)}
                        placeholder="Or specify custom time (e.g. 06:45 AM)..."
                        style={{
                          width: '100%', padding: '8px 12px', borderRadius: '8px',
                          border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(15,23,42,0.7)',
                          color: '#fff', fontSize: '12px', outline: 'none', boxSizing: 'border-box'
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* ── Packaging & Service Style ── */}
                <div style={{ marginBottom: '16px' }}>
                  <p style={{ color: '#e2e8f0', fontSize: '13px', fontWeight: 800, margin: '0 0 10px 0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>📦</span> Packaging &amp; Service Style
                  </p>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px' }}>
                    {[
                      {
                        key: 'SERVE_IN_ROOM' as const,
                        icon: '🍽️',
                        title: 'Serve in Room',
                        desc: 'Plated table service with cutlery & glassware',
                      },
                      {
                        key: 'PACK_IN_ROOM' as const,
                        icon: '📦',
                        title: 'Pack in Room',
                        desc: 'Sealed hygienic boxes placed in your room',
                      },
                      {
                        key: 'TRAVEL_PACK' as const,
                        icon: '🎒',
                        title: 'Travel / Morning Pack',
                        desc: 'Grab-and-go sealed takeaway for early checkout or road trip',
                      },
                    ].map((opt) => {
                      const isSelected = packagingType === opt.key;
                      return (
                        <div
                          key={opt.key}
                          onClick={() => setPackagingType(opt.key)}
                          style={{
                            padding: '12px', borderRadius: '12px', cursor: 'pointer',
                            background: isSelected ? 'rgba(249,115,22,0.18)' : 'rgba(255,255,255,0.03)',
                            border: `1.5px solid ${isSelected ? '#f97316' : 'rgba(255,255,255,0.08)'}`,
                            transition: 'all 0.2s', display: 'flex', flexDirection: 'column', gap: '4px'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '18px' }}>{opt.icon}</span>
                            <span style={{ color: '#fff', fontSize: '12px', fontWeight: 800 }}>{opt.title}</span>
                          </div>
                          <span style={{ color: '#94a3b8', fontSize: '10px', lineHeight: 1.3 }}>{opt.desc}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* ── Contact Phone Number (Required for Order Delivery Call) ── */}
                <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '16px', marginTop: '8px', marginBottom: '14px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#fb923c', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '8px' }}>
                    <span>📱 Contact Mobile Number</span>
                    <span style={{ fontSize: '10px', color: guestMobile.replace(/\D/g, '').length === 10 ? '#4ade80' : '#94a3b8' }}>
                      {guestMobile.replace(/\D/g, '').length}/10 digits
                    </span>
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={guestMobile}
                    onChange={(e) => setGuestMobile(e.target.value)}
                    placeholder="Enter 10-digit mobile number for delivery updates"
                    maxLength={15}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: guestMobile.replace(/\D/g, '').length === 10 ? '1.5px solid #22c55e' : '1.5px solid rgba(249,115,22,0.4)',
                      background: 'rgba(15,23,42,0.9)',
                      color: 'white',
                      fontSize: '15px',
                      fontWeight: 800,
                      letterSpacing: '1px',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                  <p style={{ color: '#94a3b8', fontSize: '11px', margin: '6px 0 0' }}>
                    Kitchen &amp; room service staff will call this number when arriving at your room door.
                  </p>
                </div>

                <div style={{ marginBottom: '16px' }}>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Special instructions (allergies, extra crispy, less spicy...)"
                    rows={2}
                    style={{ width: '100%', padding: '12px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(15,23,42,0.8)', color: 'white', fontSize: '14px', resize: 'none', outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <p style={{ color: 'rgb(148,163,184)', fontWeight: 700, margin: 0 }}>
                    {isGroupBooking ? 'Total Payable (incl. 5% GST)' : 'Total'}
                  </p>
                  <p style={{ color: 'white', fontWeight: 900, fontSize: '20px', margin: 0 }}>
                    ₹{(isGroupBooking ? cartTotal + Math.round(cartTotal * 0.05) : cartTotal).toFixed(2)}
                  </p>
                </div>

                {isGroupBooking && (() => {
                  const payableAmt = (cartTotal + Math.round(cartTotal * 0.05)).toFixed(2);
                  // PAY-04: never fall back to a made-up UPI ID — the guest's money would not reach the hotel
                  const activeUpi = propertyUpiId || '';
                  if (!activeUpi) {
                    return (
                      <div style={{ marginBottom: '14px', padding: '14px', borderRadius: '14px', background: 'rgba(245, 158, 11, 0.12)', border: '1.5px solid rgba(245, 158, 11, 0.4)', fontSize: '12px', color: '#fcd34d' }}>
                        Online payment is not set up for this hotel yet. Please call the front desk to pay ₹{payableAmt} for this order.
                      </div>
                    );
                  }
                  const activeUpiName = propertyUpiName || 'Hotel Room Service';
                  const upiParams = `pa=${encodeURIComponent(activeUpi)}&pn=${encodeURIComponent(activeUpiName)}&am=${payableAmt}&cu=INR&tn=${encodeURIComponent('Room Service Order')}`;

                  return (
                    <div style={{
                      marginBottom: '14px',
                      padding: '14px',
                      borderRadius: '14px',
                      background: 'rgba(6, 182, 212, 0.1)',
                      border: '1.5px solid rgba(6, 182, 212, 0.35)',
                    }}>
                      <div style={{ fontSize: '12.5px', fontWeight: 900, color: '#22d3ee', marginBottom: '4px' }}>
                        👥 Group Room — Pay First to Place Order
                      </div>
                      <p style={{ fontSize: '11px', color: '#cbd5e1', margin: '0 0 10px 0', lineHeight: 1.4 }}>
                        Tap any UPI app below or scan the QR code to pay <strong>₹{payableAmt}</strong>, then upload your payment screenshot or enter the UTR / Transaction ID.
                      </p>

                      {/* Direct UPI App Launchers: GPay, PhonePe, Paytm, Navi, Any UPI */}
                      <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 mb-2.5">
                        {[
                          { label: 'GPay', method: 'GPay' as const, href: `tez://upi/pay?${upiParams}`, bg: 'rgba(37, 99, 235, 0.22)', border: 'rgba(59, 130, 246, 0.5)', color: '#60a5fa' },
                          { label: 'PhonePe', method: 'PhonePe' as const, href: `phonepe://pay?${upiParams}`, bg: 'rgba(126, 34, 206, 0.25)', border: 'rgba(168, 85, 247, 0.5)', color: '#c084fc' },
                          { label: 'Paytm', method: 'Paytm' as const, href: `paytmmp://pay?${upiParams}`, bg: 'rgba(14, 165, 233, 0.22)', border: 'rgba(56, 189, 248, 0.5)', color: '#38bdf8' },
                          { label: 'Navi', method: 'Navi' as const, href: `navi://pay?${upiParams}`, bg: 'rgba(16, 185, 129, 0.22)', border: 'rgba(52, 211, 153, 0.5)', color: '#34d399' },
                          { label: 'Any UPI', method: 'UPI' as const, href: `upi://pay?${upiParams}`, bg: 'rgba(255, 255, 255, 0.08)', border: 'rgba(255, 255, 255, 0.2)', color: '#e2e8f0' },
                        ].map((app) => (
                          <a
                            key={app.label}
                            href={app.href}
                            onClick={() => setPaymentMethod(app.method)}
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: '8px 4px',
                              borderRadius: '10px',
                              background: app.bg,
                              border: paymentMethod === app.method ? `2px solid ${app.color}` : `1px solid ${app.border}`,
                              color: app.color,
                              fontSize: '11px',
                              fontWeight: 900,
                              textDecoration: 'none',
                              textAlign: 'center',
                              cursor: 'pointer',
                            }}
                          >
                            <span>{app.label}</span>
                            <ExternalLink size={10} style={{ marginTop: 2, opacity: 0.8 }} />
                          </a>
                        ))}
                      </div>

                      {/* QR Code + UPI ID */}
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        padding: '10px',
                        borderRadius: '12px',
                        background: 'rgba(15, 23, 42, 0.9)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        marginBottom: '10px',
                      }}>
                        <div style={{ background: '#fff', padding: '6px', borderRadius: '8px', flexShrink: 0 }}>
                          <QRCodeSVG value={`upi://pay?${upiParams}`} size={76} />
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase' }}>Scan QR or Pay to UPI ID</div>
                          <div style={{ fontSize: '12.5px', fontWeight: 900, color: '#34d399', wordBreak: 'break-all', marginTop: 2 }}>{activeUpi}</div>
                          <div style={{ fontSize: '10.5px', color: '#cbd5e1', marginTop: 2 }}>{activeUpiName} · ₹{payableAmt}</div>
                        </div>
                      </div>

                      {/* Screenshot Upload + UTR Reference */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                          <label style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '8px 12px',
                            borderRadius: '10px',
                            background: 'rgba(16, 185, 129, 0.16)',
                            border: '1px solid rgba(52, 211, 153, 0.45)',
                            color: '#34d399',
                            fontSize: '11.5px',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}>
                            <Camera size={14} />
                            <span>{paymentScreenshot ? 'Change Payment Screenshot' : 'Upload Payment Screenshot'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              style={{ display: 'none' }}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                if (file.size > 5 * 1024 * 1024) {
                                  toast.error('Screenshot must be under 5MB.');
                                  return;
                                }
                                const reader = new FileReader();
                                reader.onload = () => {
                                  if (typeof reader.result === 'string') {
                                    setPaymentScreenshot(reader.result);
                                  }
                                };
                                reader.readAsDataURL(file);
                              }}
                            />
                          </label>
                          {paymentScreenshot && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <img
                                src={paymentScreenshot}
                                alt="Payment Screenshot"
                                style={{ width: '40px', height: '40px', borderRadius: '8px', objectFit: 'cover', border: '1.5px solid #34d399' }}
                              />
                              <button
                                type="button"
                                onClick={() => setPaymentScreenshot('')}
                                style={{ background: 'none', border: 'none', color: '#f87171', fontSize: '11px', fontWeight: 800, cursor: 'pointer' }}
                              >
                                Remove
                              </button>
                            </div>
                          )}
                        </div>

                        <input
                          type="text"
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          placeholder={paymentScreenshot ? 'UTR / Transaction ID (optional if screenshot uploaded)' : 'Enter UTR / Transaction ID *'}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            borderRadius: '10px',
                            border: '1px solid rgba(34,211,238,0.4)',
                            background: 'rgba(15,23,42,0.9)',
                            color: 'white',
                            fontSize: '13px',
                            fontWeight: 700,
                            outline: 'none',
                            boxSizing: 'border-box',
                          }}
                        />
                      </div>
                    </div>
                  );
                })()}

                <button
                  onClick={handleOrder}
                  disabled={submitting || Boolean(orderWindow && !orderWindow.isOpen)}
                  style={{ width: '100%', padding: '16px', borderRadius: '14px', border: 'none', background: orderWindow && !orderWindow.isOpen ? '#334155' : isGroupBooking ? 'linear-gradient(135deg, #06b6d4, #2563eb)' : 'linear-gradient(135deg, #f97316, #ea580c)', color: 'white', fontSize: '16px', fontWeight: 800, cursor: orderWindow && !orderWindow.isOpen ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}
                >
                  {orderWindow && !orderWindow.isOpen
                    ? `Ordering Closed (${orderWindow.formattedWindow})`
                    : submitting
                    ? <><Loader2 size={20} className="animate-spin" /> Placing Order...</>
                    : isGroupBooking
                    ? <><Send size={20} /> Pay &amp; Place Order (₹{(cartTotal + Math.round(cartTotal * 0.05)).toFixed(2)})</>
                    : <><Send size={20} /> Place Order</>}
                </button>
              </div>
            )}

            {/* Group Booking Pay-First Notice Banner */}
            {isGroupBooking && (
              <div style={{
                marginBottom: '20px',
                padding: '14px 18px',
                borderRadius: '18px',
                background: 'rgba(6, 182, 212, 0.12)',
                border: '1.5px solid rgba(6, 182, 212, 0.4)',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
              }}>
                <span style={{ fontSize: '20px', flexShrink: 0 }}>💳</span>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 900, color: '#22d3ee' }}>
                    Group Booking Room — Pay-First Ordering
                  </div>
                  <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>
                    For rooms under a Group Booking, orders require advance payment at checkout before being sent to the kitchen.
                  </div>
                </div>
              </div>
            )}

            {/* Closed Ordering Window Banner */}
            {orderWindow && !orderWindow.isOpen && (
              <div style={{
                marginBottom: '20px',
                padding: '16px 20px',
                borderRadius: '18px',
                background: 'rgba(239, 68, 68, 0.12)',
                border: '1.5px solid rgba(239, 68, 68, 0.4)',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
              }}>
                <Clock size={22} color="#f87171" style={{ flexShrink: 0 }} />
                <div>
                  <div style={{ fontSize: '15px', fontWeight: 900, color: '#fca5a5' }}>
                    Kitchen &amp; Room Ordering is Currently Closed
                  </div>
                  <div style={{ fontSize: '12px', color: '#e2e8f0', marginTop: '3px' }}>
                    {orderWindow.displayMessage}
                  </div>
                </div>
              </div>
            )}

            {/* Pre-Order Banner if arrived from Dashboard or meal schedule */}
            {preorderMealParam && (
              <div style={{
                marginBottom: '24px', padding: '16px 20px', borderRadius: '18px',
                background: 'linear-gradient(135deg, rgba(249,115,22,0.18), rgba(15,23,42,0.9))',
                border: '1.5px solid rgba(249,115,22,0.35)',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px', flexWrap: 'wrap'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{
                    width: '42px', height: '42px', borderRadius: '12px',
                    background: 'rgba(249,115,22,0.2)', border: '1px solid rgba(249,115,22,0.4)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px'
                  }}>
                    🌅
                  </div>
                  <div>
                    <p style={{ margin: 0, color: '#fff', fontSize: '15px', fontWeight: 900 }}>
                      Advance Pre-Order for {preorderMealParam.charAt(0) + preorderMealParam.slice(1).toLowerCase()}
                    </p>
                    <p style={{ margin: '2px 0 0', color: '#cbd5e1', fontSize: '12px' }}>
                      Items will be prepared fresh and delivered at your scheduled time or packed for early travel.
                    </p>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{
                    padding: '6px 14px', borderRadius: '20px', background: 'rgba(249,115,22,0.25)',
                    border: '1px solid rgba(249,115,22,0.4)', color: '#fdba74', fontSize: '11px', fontWeight: 900
                  }}>
                    ⏰ {scheduledDate === 'TOMORROW' ? 'Tomorrow Morning' : 'Today'} · {customTimeInput.trim() || scheduledTime}
                  </span>
                </div>
              </div>
            )}

            {/* Menu */}
            {Object.entries(grouped).map(([category, items]) => (
              <div key={category} style={{ marginBottom: '32px' }}>
                <p style={{ color: 'rgb(100,116,139)', fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '2px', marginBottom: '12px' }}>
                  {category}
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '12px' }}>
                  {items.map((item) => {
                    const cartItem = cart.find((c) => c.id === item.id);
                    return (
                      <div
                        key={item.id}
                        style={{
                          background: 'rgba(15,23,42,0.85)', border: '1px solid rgba(255,255,255,0.07)',
                          borderRadius: '16px', overflow: 'hidden',
                          transition: 'border-color 0.2s',
                          borderColor: cartItem ? 'rgba(249,115,22,0.4)' : 'rgba(255,255,255,0.07)',
                        }}
                      >
                        {item.image && (
                          <img src={item.image} alt={item.name} style={{ width: '100%', height: '120px', objectFit: 'cover' }} />
                        )}
                        <div style={{ padding: '14px' }}>
                          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px', marginBottom: '4px' }}>
                            <p style={{ color: 'white', fontWeight: 700, fontSize: '14px', margin: 0, lineHeight: 1.3 }}>{item.name}</p>
                            <span style={{ fontSize: '10px', padding: '2px 6px', borderRadius: '4px', border: `1px solid ${item.isVeg ? 'rgb(34,197,94)' : 'rgb(239,68,68)'}`, color: item.isVeg ? 'rgb(34,197,94)' : 'rgb(239,68,68)', flexShrink: 0 }}>
                              {item.isVeg ? 'V' : 'NV'}
                            </span>
                          </div>
                          {item.description && <p style={{ color: 'rgb(71,85,105)', fontSize: '11px', margin: '0 0 10px 0', lineHeight: 1.4 }}>{item.description.slice(0, 60)}{item.description.length > 60 ? '...' : ''}</p>}
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <p style={{ color: 'rgb(249,115,22)', fontWeight: 800, fontSize: '15px', margin: 0 }}>₹{item.sellingPrice}</p>
                            {cartItem ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <button onClick={() => updateQty(item.id, -1)} style={{ width: '28px', height: '28px', borderRadius: '8px', background: 'rgba(255,255,255,0.08)', border: 'none', color: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                  <Minus size={12} />
                                </button>
                                <span style={{ color: 'white', fontWeight: 800, minWidth: '16px', textAlign: 'center' }}>{cartItem.qty}</span>
                                <button onClick={() => updateQty(item.id, 1)} style={{ width: '28px', height: '28px', borderRadius: '8px', background: 'rgba(249,115,22,0.2)', border: '1px solid rgba(249,115,22,0.4)', color: 'rgb(249,115,22)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                  <Plus size={12} />
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => addToCart(item)}
                                style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '6px 12px', borderRadius: '8px', border: '1px solid rgba(249,115,22,0.4)', background: 'rgba(249,115,22,0.1)', color: 'rgb(249,115,22)', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                              >
                                <Plus size={12} /> Add
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </DashboardSubpage>
    </>
  );
}
