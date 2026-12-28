  'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  UtensilsCrossed, Sparkles, Wifi, Dumbbell,
  FileText, Phone, Star, LogOut, Loader2,
  Hotel, LogIn, RefreshCw,
  Bell, Lock, PhoneCall, Clock, MapPin, ChefHat, CheckCircle2,
  Sun, Moon, Sunset, Coffee, ArrowRight,
  Crown, MessageSquare,
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import KioskWrapper from '@/components/room-portal/KioskWrapper';
import { RoomPortalData, RoomPortalConfig } from '@/components/room-portal/types';
import { DEFAULT_DAILY_MEAL_SPREADS, DailyMealSpread } from '@/lib/daily-menus';
import GuestConciergeChatModal from '@/components/room-portal/GuestConciergeChatModal';
import { playNotificationSound, setupAudioUnlock } from '@/lib/notification-sound';

interface ServiceCard {
  id: string;
  icon: React.ElementType;
  label: string;
  sublabel: string;
  href: string;
  gradient: string;
  glow: string;
  emoji: string;
  showKey: keyof RoomPortalConfig | null;
}

const SERVICE_CARDS: ServiceCard[] = [
  {
    id: 'concierge-chat',
    icon: MessageSquare,
    label: 'AI Concierge',
    sublabel: '24/7 Chat & Help',
    href: '#chat',
    gradient: 'linear-gradient(135deg, rgba(139,92,246,0.25) 0%, rgba(99,102,241,0.18) 100%)',
    glow: 'rgba(139,92,246,0.45)',
    emoji: '🤖',
    showKey: null,
  },
  {
    id: 'room-service',
    icon: UtensilsCrossed,
    label: 'Room Service',
    sublabel: 'Food & in-room dining',
    href: '/room-portal/dashboard/room-service',
    gradient: 'linear-gradient(135deg, rgba(251,146,60,0.2) 0%, rgba(239,68,68,0.1) 100%)',
    glow: 'rgba(251,146,60,0.4)',
    emoji: '🍽️',
    showKey: 'showRoomService',
  },
  {
    id: 'daily-menu',
    icon: ChefHat,
    label: "Today's Menu",
    sublabel: 'Buffet & daily spreads',
    href: '/room-portal/dashboard/daily-menu',
    gradient: 'linear-gradient(135deg, rgba(245,158,11,0.2) 0%, rgba(234,88,12,0.1) 100%)',
    glow: 'rgba(245,158,11,0.4)',
    emoji: '👨‍🍳',
    showKey: null,
  },
  {
    id: 'housekeeping',
    icon: Sparkles,
    label: 'Housekeeping',
    sublabel: 'Cleaning & laundry',
    href: '/room-portal/dashboard/housekeeping',
    gradient: 'linear-gradient(135deg, rgba(34,211,238,0.2) 0%, rgba(59,130,246,0.1) 100%)',
    glow: 'rgba(34,211,238,0.4)',
    emoji: '🧹',
    showKey: 'showHousekeeping',
  },
  {
    id: 'wifi',
    icon: Wifi,
    label: 'Wi-Fi Info',
    sublabel: 'Password & details',
    href: '/room-portal/dashboard/wifi',
    gradient: 'linear-gradient(135deg, rgba(99,102,241,0.2) 0%, rgba(139,92,246,0.1) 100%)',
    glow: 'rgba(99,102,241,0.4)',
    emoji: '📶',
    showKey: 'showWifi',
  },
  {
    id: 'amenities',
    icon: Dumbbell,
    label: 'Amenities',
    sublabel: 'Gym, pool & spa',
    href: '/room-portal/dashboard/amenities',
    gradient: 'linear-gradient(135deg, rgba(16,185,129,0.2) 0%, rgba(5,150,105,0.1) 100%)',
    glow: 'rgba(16,185,129,0.4)',
    emoji: '🏊',
    showKey: 'showAmenities',
  },
  {
    id: 'bill',
    icon: FileText,
    label: 'My Bill',
    sublabel: 'View charges',
    href: '/room-portal/dashboard/bill',
    gradient: 'linear-gradient(135deg, rgba(251,191,36,0.2) 0%, rgba(245,158,11,0.1) 100%)',
    glow: 'rgba(251,191,36,0.4)',
    emoji: '📄',
    showKey: 'showBill',
  },
  {
    id: 'contact',
    icon: Phone,
    label: 'Front Desk',
    sublabel: 'Call reception',
    href: '/room-portal/dashboard/contact',
    gradient: 'linear-gradient(135deg, rgba(236,72,153,0.2) 0%, rgba(219,39,119,0.1) 100%)',
    glow: 'rgba(236,72,153,0.4)',
    emoji: '☎️',
    showKey: 'showContact',
  },
  {
    id: 'feedback',
    icon: Star,
    label: 'Feedback',
    sublabel: 'Rate your stay',
    href: '/room-portal/dashboard/feedback',
    gradient: 'linear-gradient(135deg, rgba(167,139,250,0.2) 0%, rgba(139,92,246,0.1) 100%)',
    glow: 'rgba(167,139,250,0.4)',
    emoji: '⭐',
    showKey: 'showFeedback',
  },
  {
    id: 'checkout',
    icon: LogOut,
    label: 'Check-out',
    sublabel: 'Request checkout',
    href: '/room-portal/dashboard/checkout',
    gradient: 'linear-gradient(135deg, rgba(239,68,68,0.2) 0%, rgba(220,38,38,0.1) 100%)',
    glow: 'rgba(239,68,68,0.4)',
    emoji: '🚪',
    showKey: 'showCheckout',
  },
];

export default function RoomPortalDashboard() {
  const router = useRouter();
  const [data, setData] = useState<RoomPortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [time, setTime] = useState(new Date());
  const [token, setToken] = useState('');
  const [isChatModalOpen, setIsChatModalOpen] = useState(false);
  const [chatUnreadCount, setChatUnreadCount] = useState(0);

  // Live clock
  useEffect(() => {
    setupAudioUnlock();
    const interval = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  const fetchData = useCallback(() => {
    const t = localStorage.getItem('room_portal_token') || '';
    if (!t) { router.replace('/room-portal'); return; }
    setToken(t);
    fetch(`/api/room-portal/me?_t=${Date.now()}`, {
      headers: { Authorization: `Bearer ${t}`, 'Cache-Control': 'no-cache' },
      cache: 'no-store',
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setData(d.data);
          setError('');
        } else {
          setError(d.message || 'Session expired.');
          localStorage.removeItem('room_portal_token');
          localStorage.removeItem('room_portal_active_order_id');
          localStorage.removeItem('room_portal_active_order_reservation_id');
          localStorage.removeItem('room_portal_session_orders');
          setTimeout(() => router.replace('/room-portal'), 2000);
        }
      })
      .catch(() => setError('Connection error.'))
      .finally(() => setLoading(false));
  }, [router]);

  useEffect(() => {
    fetchData();

    // 1. Instant cross-tab sync via BroadcastChannel
    let channel: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      channel = new BroadcastChannel('room_portal_sync');
      channel.onmessage = (event) => {
        const payload = event.data;
        if (payload?.type === 'LOCK_TOGGLED') {
          // Instantly update lock state in memory
          setData((prev: any) => {
            if (!prev) return prev;
            return { ...prev, kioskLocked: Boolean(payload.kioskLocked) };
          });
          // Also fetch full fresh data immediately
          fetchData();
        }
      };
    }

    // 2. Storage event listener fallback (same browser cross-tab)
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'room_portal_sync_event' && e.newValue) {
        try {
          const payload = JSON.parse(e.newValue);
          if (payload?.type === 'LOCK_TOGGLED') {
            setData((prev: any) => {
              if (!prev) return prev;
              return { ...prev, kioskLocked: Boolean(payload.kioskLocked) };
            });
            fetchData();
          }
        } catch {}
      }
    };
    window.addEventListener('storage', handleStorage);

    // 3. Concierge chat live sync channel
    let conciergeChannel: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      conciergeChannel = new BroadcastChannel('concierge_chat_channel');
      conciergeChannel.onmessage = (event) => {
        const payload = event.data;
        if (payload?.type === 'STAFF_REPLY') {
          playNotificationSound('lead');
          setChatUnreadCount((prev) => prev + 1);
          toast.info(`Hotel Reception: "${payload.message?.slice(0, 50) || 'New reply received'}"`, {
            action: {
              label: 'Open Chat',
              onClick: () => setIsChatModalOpen(true),
            },
          });
        }
      };
    }

    // 4. Fallback background poll (every 1 second for instant sync)
    const interval = setInterval(() => {
      const t = localStorage.getItem('room_portal_token') || '';
      if (!t) return;
      fetch(`/api/room-portal/me?_t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${t}`, 'Cache-Control': 'no-cache' },
        cache: 'no-store',
      })
        .then((r) => r.json())
        .then((d) => {
          if (d.success && d.data) {
            setData((prev: any) => prev ? {
              ...prev,
              kioskLocked: d.data.kioskLocked,
              config: d.data.config,
            } : d.data);
          }
        })
        .catch(() => {});
    }, 1000);

    return () => {
      clearInterval(interval);
      window.removeEventListener('storage', handleStorage);
      if (channel) channel.close();
      if (conciergeChannel) conciergeChannel.close();
    };
  }, [fetchData]);

  const handleLogout = async () => {
    const t = localStorage.getItem('room_portal_token');
    if (t) {
      await fetch('/api/room-portal/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${t}` },
      }).catch(() => {});
    }
    localStorage.removeItem('room_portal_token');
    localStorage.removeItem('room_portal_active_order_id');
    localStorage.removeItem('room_portal_active_order_reservation_id');
    localStorage.removeItem('room_portal_session_orders');
    router.replace('/room-portal');
  };

  const timeStr = time.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  const dateStr = time.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  const visibleCards = SERVICE_CARDS.filter((card) => {
    if (card.id === 'bill' && (data as any)?.billsHidden) return false;
    if (!data?.config || !card.showKey) return true;
    return (data.config as RoomPortalConfig)[card.showKey as keyof RoomPortalConfig] !== false;
  });

  const sessionTimeoutMin = data?.config?.sessionTimeoutMin ?? 30;
  const kioskExitPin = '1234'; // Will come from config in production

  if (loading) {
    return (
      <div style={{
        minHeight: '100vh', background: '#030712',
        display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '16px',
      }}>
        <Loader2 size={40} color="rgb(99,102,241)" className="animate-spin" />
        <p style={{ color: 'rgb(100,116,139)', fontSize: '14px', fontWeight: 600 }}>Loading your room portal...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={{
        minHeight: '100vh', background: '#030712',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px',
      }}>
        <div style={{
          background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)',
          borderRadius: '24px', padding: '40px', textAlign: 'center', maxWidth: '360px',
        }}>
          <div style={{ fontSize: '40px', marginBottom: '12px' }}>⚠️</div>
          <p style={{ color: 'rgb(252,165,165)', fontWeight: 700, marginBottom: '16px' }}>{error || 'Session expired'}</p>
          <button
            onClick={() => router.replace('/room-portal')}
            style={{
              padding: '12px 28px', borderRadius: '12px', border: 'none',
              background: 'rgba(99,102,241,0.8)', color: 'white', fontWeight: 700, cursor: 'pointer',
            }}
          >
            Back to Login
          </button>
        </div>
      </div>
    );
  }

  const { guest, room, reservation } = data;
  const propertyName = reservation.property.brandName || reservation.property.name;
  const nights = Math.ceil(
    (new Date(reservation.departureDate).getTime() - new Date(reservation.arrivalDate).getTime()) / (1000 * 60 * 60 * 24)
  );
  const checkoutDate = new Date(reservation.departureDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

  // ── Offer Resolution (Guest Booking Offer has 1st priority, then Hotel-Wide Promo) ──
  const guestSpecialOffer = reservation.specialOffer;
  const guestOfferCode = reservation.offerCode;
  const hotelPromoTitle = data.config?.showPromotionalOffer !== false ? data.config?.promotionalOfferTitle : null;
  const hotelPromoDesc = data.config?.showPromotionalOffer !== false ? data.config?.promotionalOfferDesc : null;
  const hotelPromoCode = data.config?.showPromotionalOffer !== false ? data.config?.promotionalOfferCode : null;

  const activeOfferTitle = guestSpecialOffer || hotelPromoTitle;
  const activeOfferDesc = guestSpecialOffer ? '' : (hotelPromoDesc || '');
  const activeOfferCode = guestOfferCode || hotelPromoCode;
  const isGuestSpecific = Boolean(guestSpecialOffer);

  return (
    <>
      <Toaster richColors position="top-center" />
      <KioskWrapper sessionTimeoutMin={sessionTimeoutMin} exitPin={kioskExitPin} kioskLocked={Boolean(data?.kioskLocked)}>

        <div style={{ minHeight: '100vh', background: '#030712', display: 'flex', flexDirection: 'column' }}>

          {/* Ambient background */}
          <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 0 }}>
            <div style={{ position: 'absolute', top: '-20%', left: '10%', width: '700px', height: '700px', background: 'radial-gradient(circle, rgba(99,102,241,0.08) 0%, transparent 65%)', borderRadius: '50%' }} />
            <div style={{ position: 'absolute', bottom: '10%', right: '5%', width: '500px', height: '500px', background: 'radial-gradient(circle, rgba(139,92,246,0.06) 0%, transparent 65%)', borderRadius: '50%' }} />
          </div>

          {/* Header */}
          <header
            className="relative z-10 px-3.5 py-2.5 sm:px-7 sm:py-0"
            style={{
              paddingTop: 'env(safe-area-inset-top, 0px)',
              background: 'rgba(5,10,20,0.85)',
              backdropFilter: 'blur(20px)',
              borderBottom: '1px solid rgba(99,102,241,0.15)',
            }}
          >
            <div className="flex items-center justify-between gap-2 sm:h-[72px] max-w-[1100px] mx-auto">
              {/* Hotel info */}
              <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                <div
                  data-kiosk-logo
                  className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl sm:rounded-[14px] flex items-center justify-center shrink-0 cursor-pointer select-none"
                  style={{
                    background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                    boxShadow: '0 4px 16px rgba(99,102,241,0.3)',
                  }}
                  title="Hold for 5 seconds to access admin exit"
                >
                  <Hotel size={20} color="white" />
                </div>
                <div className="min-w-0">
                  <p className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-[1.5px] sm:tracking-[2px] text-indigo-400 truncate m-0">
                    {propertyName}
                  </p>
                  <p className="text-xs sm:text-sm font-black text-white truncate m-0">
                    Room {room.roomNumber}
                    {room.floor && <span className="text-slate-500 font-medium text-[11px] sm:text-[13px]"> · Floor {room.floor}</span>}
                  </p>
                </div>
              </div>

              {/* Center: Clock (Desktop) */}
              <div className="hidden sm:block text-center shrink-0">
                <div style={{ color: 'white', fontSize: '20px', fontWeight: 900, letterSpacing: '-0.5px' }}>{timeStr}</div>
                <div style={{ color: 'rgb(100,116,139)', fontSize: '11px' }}>{dateStr}</div>
              </div>

              {/* Right: Guest info & Actions */}
              <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                <div className="text-right hidden xs:block sm:block">
                  <p className="text-slate-400 text-[10px] sm:text-[11px] m-0">Welcome</p>
                  <p className="text-white text-xs sm:text-sm font-extrabold m-0 max-w-[110px] sm:max-w-none truncate">
                    {guest.firstName} {guest.lastName || ''}
                  </p>
                </div>
                <div className="flex gap-1.5 sm:gap-2">
                  <button
                    onClick={fetchData}
                    title="Refresh"
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center cursor-pointer text-indigo-400"
                    style={{
                      background: 'rgba(99,102,241,0.1)',
                      border: '1px solid rgba(99,102,241,0.25)',
                    }}
                  >
                    <RefreshCw size={15} />
                  </button>
                  <button
                    onClick={handleLogout}
                    title="Sign Out"
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center cursor-pointer text-rose-500"
                    style={{
                      background: 'rgba(239,68,68,0.1)',
                      border: '1px solid rgba(239,68,68,0.25)',
                    }}
                  >
                    <LogIn size={15} style={{ transform: 'rotate(180deg)' }} />
                  </button>
                </div>
              </div>
            </div>

            {/* Mobile Clock & Guest Strip */}
            <div className="flex sm:hidden items-center justify-between gap-2 pt-2 mt-2 border-t border-indigo-500/15 text-[11px]">
              <div className="flex items-center gap-1.5 text-slate-300 font-bold">
                <span>{timeStr}</span>
                <span className="text-slate-600">•</span>
                <span className="text-slate-400 font-medium truncate">{dateStr}</span>
              </div>
              <div className="text-slate-300 font-semibold truncate max-w-[140px]">
                Hi, <span className="text-white font-bold">{guest.firstName}</span>
              </div>
            </div>
          </header>

          {/* Main Content */}
          <main className="flex-1 relative z-[1] px-3.5 pt-4 pb-28 sm:p-7 sm:pb-24 max-w-[1100px] mx-auto w-full box-border">

            {/* Welcome banner */}
            <div
              className="rounded-[20px] p-4 sm:px-6 sm:py-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
              style={{
                background: 'linear-gradient(135deg, rgba(99,102,241,0.15) 0%, rgba(139,92,246,0.08) 100%)',
                border: '1px solid rgba(99,102,241,0.25)',
                marginBottom: activeOfferTitle ? '16px' : '24px',
              }}
            >
              <div>
                {reservation.isOwnerGuest && (
                  <div style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    background: 'linear-gradient(135deg, rgba(245,158,11,0.25), rgba(217,119,6,0.15))',
                    border: '1px solid rgba(245,158,11,0.5)',
                    padding: '4px 12px',
                    borderRadius: '20px',
                    marginBottom: '8px',
                  }}>
                    <Crown size={12} color="#fbbf24" />
                    <span style={{ color: '#fbbf24', fontSize: '11px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '1px' }}>
                      Honored VIP Guest {reservation.ownerName ? `• ${reservation.ownerName}` : ''}
                    </span>
                  </div>
                )}
                <p style={{ color: reservation.isOwnerGuest ? '#fbbf24' : 'rgb(99,102,241)', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '2px', margin: '0 0 4px 0' }}>
                  ✨ {data.config?.welcomeTitle || 'Welcome to Your Stay'}
                </p>
                <h2 style={{ color: 'white', fontSize: '22px', fontWeight: 900, margin: 0 }}>
                  Good {time.getHours() < 12 ? 'Morning' : time.getHours() < 17 ? 'Afternoon' : 'Evening'}, {guest.firstName}! 👋
                </h2>
                <p style={{ color: 'rgb(100,116,139)', fontSize: '13px', margin: '4px 0 0 0' }}>
                  {data.config?.welcomeSubtitle || 'How can we make your stay more comfortable?'}
                </p>
              </div>
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2.5 sm:gap-3 w-full lg:w-auto items-stretch sm:items-center">
                <InfoBadge icon="🏨" label="Check-out" value={checkoutDate} />
                <InfoBadge icon="🌙" label="Nights" value={`${nights} nights`} />
                <InfoBadge
                  icon="🍽️"
                  label="Meal Plan"
                  value={
                    (reservation.mealPlan || 'EP').toUpperCase() === 'CP'
                      ? 'CP (Breakfast Inc.)'
                      : (reservation.mealPlan || 'EP').toUpperCase() === 'MAP'
                      ? 'MAP (Bfast + Dinner)'
                      : (reservation.mealPlan || 'EP').toUpperCase() === 'AP'
                      ? 'AP (All Meals Inc.)'
                      : 'EP (Room Only)'
                  }
                />
                {(data.config?.frontDeskPhone || data.reservation?.property?.phone) && (
                  <a
                    href={`tel:${String(data.config?.frontDeskPhone || data.reservation?.property?.phone).replace(/[^+\d]/g, '')}`}
                    className="rounded-xl px-3 py-2.5 sm:px-3.5 min-w-0 sm:min-w-[120px] no-underline flex flex-col justify-center"
                    style={{
                      background: 'rgba(16,185,129,0.14)',
                      border: '1px solid rgba(52,211,153,0.4)',
                    }}
                    title="Tap to Call Reception"
                  >
                    <p className="text-emerald-400 text-[9px] sm:text-[10px] font-bold uppercase m-0 mb-0.5 tracking-wider flex items-center gap-1 truncate">
                      <PhoneCall size={10} /> Reception
                    </p>
                    <p className="text-white text-xs sm:text-sm font-extrabold m-0 truncate">
                      {data.config?.frontDeskPhone || data.reservation?.property?.phone}
                    </p>
                  </a>
                )}
                {activeOfferTitle && (
                  <div
                    onClick={() => {
                      if (activeOfferCode) {
                        navigator.clipboard?.writeText(activeOfferCode);
                        toast.success(`Promo Code "${activeOfferCode}" copied! 🎉`);
                      }
                    }}
                    style={{
                      background: 'linear-gradient(135deg, rgba(245,158,11,0.25), rgba(234,88,12,0.18))',
                      border: '1px solid rgba(245,158,11,0.5)',
                      borderRadius: '12px',
                      padding: '8px 14px',
                      cursor: activeOfferCode ? 'pointer' : 'default',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      boxShadow: '0 4px 14px rgba(245,158,11,0.2)',
                    }}
                    title={activeOfferCode ? 'Click to copy promo code' : undefined}
                  >
                    <span style={{ fontSize: '18px' }}>🎁</span>
                    <div>
                      <span style={{ display: 'block', fontSize: '9px', color: '#fcd34d', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px' }}>
                        {isGuestSpecific ? 'Guest Deal' : 'Hot Offer'}
                      </span>
                      <span style={{ display: 'block', fontSize: '12px', color: '#fff', fontWeight: 800 }}>
                        {activeOfferCode ? `CODE: ${activeOfferCode}` : 'VIP Deal'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ━━━ 🎁 Luxury Featured Offer Showcase Banner ━━━ */}
            {activeOfferTitle && (
              <div style={{
                background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.18) 0%, rgba(234, 88, 12, 0.12) 40%, rgba(99, 102, 241, 0.08) 100%)',
                border: '1.5px solid rgba(245, 158, 11, 0.45)',
                borderRadius: '20px',
                padding: '18px 24px',
                marginBottom: '26px',
                boxShadow: '0 10px 32px rgba(245, 158, 11, 0.18)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '16px',
                position: 'relative',
                overflow: 'hidden',
              }}>
                {/* Decorative glow background element */}
                <div style={{
                  position: 'absolute', top: '-50px', right: '-50px', width: '160px', height: '160px',
                  background: 'radial-gradient(circle, rgba(245, 158, 11, 0.3) 0%, transparent 70%)',
                  borderRadius: '50%', pointerEvents: 'none',
                }} />

                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flex: '1 1 320px', zIndex: 1 }}>
                  <div style={{
                    width: '54px', height: '54px', borderRadius: '16px',
                    background: 'linear-gradient(135deg, #f59e0b, #ea580c)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    boxShadow: '0 6px 20px rgba(245, 158, 11, 0.4)',
                    flexShrink: 0, fontSize: '26px',
                  }}>
                    🎁
                  </div>

                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                      <span style={{
                        padding: '3px 8px', borderRadius: '6px',
                        background: 'rgba(245, 158, 11, 0.25)', border: '1px solid rgba(245, 158, 11, 0.4)',
                        color: '#fde68a', fontSize: '10px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '1px',
                      }}>
                        {isGuestSpecific ? `EXCLUSIVE GUEST DEAL · ROOM ${room.roomNumber}` : 'TODAY’S HOTEL SPECIAL'}
                      </span>
                      {activeOfferCode && (
                        <span style={{
                          padding: '3px 8px', borderRadius: '6px',
                          background: 'rgba(15, 23, 42, 0.85)', border: '1px solid rgba(245, 158, 11, 0.35)',
                          color: '#fbbf24', fontSize: '11px', fontFamily: 'monospace', fontWeight: 800,
                        }}>
                          PROMO: {activeOfferCode}
                        </span>
                      )}
                    </div>

                    <h3 style={{ color: 'white', fontSize: '17px', fontWeight: 900, margin: '0 0 2px 0', lineHeight: 1.3 }}>
                      {activeOfferTitle}
                    </h3>
                    {activeOfferDesc && (
                      <p style={{ color: '#cbd5e1', fontSize: '12px', margin: 0, lineHeight: 1.4 }}>
                        {activeOfferDesc}
                      </p>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', zIndex: 1 }}>
                  {activeOfferCode && (
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(activeOfferCode);
                        toast.success(`Promo Code "${activeOfferCode}" copied to clipboard! 📋`);
                      }}
                      style={{
                        padding: '10px 16px', borderRadius: '12px',
                        background: 'rgba(255, 255, 255, 0.08)', border: '1px solid rgba(255, 255, 255, 0.2)',
                        color: '#fff', fontSize: '13px', fontWeight: 700, cursor: 'pointer',
                        display: 'flex', alignItems: 'center', gap: '6px',
                      }}
                    >
                      📋 Copy Code
                    </button>
                  )}

                  <button
                    onClick={() => {
                      const lower = (activeOfferTitle + ' ' + (activeOfferDesc || '')).toLowerCase();
                      if (lower.includes('spa') || lower.includes('massage')) {
                        router.push('/room-portal/dashboard/amenities');
                      } else if (lower.includes('food') || lower.includes('dining') || lower.includes('cocktail') || lower.includes('drink') || lower.includes('room service')) {
                        router.push('/room-portal/dashboard/room-service');
                      } else {
                        router.push('/room-portal/dashboard/contact');
                      }
                    }}
                    style={{
                      padding: '10px 20px', borderRadius: '12px', border: 'none',
                      background: 'linear-gradient(135deg, #f59e0b, #ea580c)',
                      color: 'white', fontSize: '13px', fontWeight: 800, cursor: 'pointer',
                      display: 'flex', alignItems: 'center', gap: '6px',
                      boxShadow: '0 4px 16px rgba(245, 158, 11, 0.35)',
                    }}
                  >
                    <span>Claim Offer</span>
                    <ArrowRight size={15} />
                  </button>
                </div>
              </div>
            )}

            {/* ━━━ 🛎️ Our Services — Main Action Center ━━━ */}
            <div className="mb-6 sm:mb-7">
              <p className="text-slate-500 text-[11px] sm:text-xs font-extrabold uppercase tracking-[1.5px] sm:tracking-[2px] mb-3 sm:mb-4 m-0">
                🛎️ Our Services — Tap to access
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                {visibleCards.map((card) => {
                  const receptionPhone = data.config?.frontDeskPhone || data.reservation?.property?.phone || '';
                  const cardWithPhone =
                    card.id === 'contact' && receptionPhone
                      ? { ...card, sublabel: `Call ${receptionPhone}` }
                      : card;
                  return (
                    <ServiceCardButton
                      key={card.id}
                      card={cardWithPhone}
                      router={router}
                      receptionPhone={receptionPhone}
                      onOpenChat={() => {
                        setIsChatModalOpen(true);
                        setChatUnreadCount(0);
                      }}
                    />
                  );
                })}
              </div>
            </div>



            {/* Quick notification banner if checkout requested */}
            {reservation.checkoutRequested && (
              <div style={{
                background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)',
                borderRadius: '14px', padding: '14px 20px',
                display: 'flex', alignItems: 'center', gap: '12px', marginTop: '16px',
              }}>
                <Bell size={18} color="rgb(34,197,94)" />
                <p style={{ color: 'rgb(134,239,172)', fontSize: '13px', fontWeight: 600, margin: 0 }}>
                  ✓ Checkout request submitted — our team will be with you shortly!
                </p>
              </div>
            )}
          </main>

          {/* Floating AI Concierge Chat Button */}
          <button
            onClick={() => {
              setIsChatModalOpen(true);
              setChatUnreadCount(0);
            }}
            className="fixed bottom-16 right-3.5 sm:bottom-16 sm:right-6 z-[9990] px-3.5 py-2.5 sm:px-5 sm:py-3 rounded-full text-white flex items-center gap-2 sm:gap-2.5 cursor-pointer font-extrabold text-xs sm:text-[13px] tracking-wide transition-all"
            style={{
              background: 'linear-gradient(135deg, #8b5cf6, #6366f1)',
              border: '1.5px solid rgba(255, 255, 255, 0.25)',
              boxShadow: '0 8px 30px rgba(139, 92, 246, 0.45)',
            }}
          >
            <span className="text-base sm:text-lg">🤖</span>
            <span>AI Concierge</span>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#34d399' }} className="animate-pulse" />
            {chatUnreadCount > 0 && (
              <span style={{
                background: '#ef4444',
                color: 'white',
                borderRadius: '50%',
                padding: '2px 7px',
                fontSize: '10px',
                fontWeight: 900,
              }}>
                {chatUnreadCount}
              </span>
            )}
          </button>

          {/* In-Room Guest Concierge Chat Modal */}
          <GuestConciergeChatModal
            isOpen={isChatModalOpen}
            onClose={() => setIsChatModalOpen(false)}
            guestName={`${guest.firstName} ${guest.lastName || ''}`.trim()}
            roomNumber={room.roomNumber}
            token={token}
            hotelName={propertyName}
          />

          {/* Footer hint */}
          <div style={{
            position: 'relative', zIndex: 1,
            padding: '12px 28px',
            borderTop: '1px solid rgba(255,255,255,0.04)',
            textAlign: 'center',
          }}>
            <p style={{ color: 'rgb(51,65,85)', fontSize: '11px', margin: 0 }}>
              Hold the hotel logo for 5 seconds to access admin exit • Powered by{' '}
              <span style={{ color: 'rgb(99,102,241)' }}>OrderMint PMS</span>
            </p>
          </div>
        </div>
      </KioskWrapper>
    </>
  );
}

function InfoBadge({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <div
      className="rounded-xl px-3 py-2.5 sm:px-3.5 sm:py-2.5 min-w-0 sm:min-w-[90px]"
      style={{
        background: 'rgba(15,23,42,0.7)',
        border: '1px solid rgba(99,102,241,0.2)',
      }}
    >
      <p className="text-slate-500 text-[9px] sm:text-[10px] font-bold uppercase m-0 mb-0.5 tracking-wider truncate">
        {icon} {label}
      </p>
      <p className="text-white text-xs sm:text-sm font-extrabold m-0 truncate">{value}</p>
    </div>
  );
}

function ServiceCardButton({ 
  card, 
  router, 
  receptionPhone,
  onOpenChat 
}: { 
  card: ServiceCard; 
  router: ReturnType<typeof useRouter>; 
  receptionPhone?: string;
  onOpenChat?: () => void;
}) {
  const [pressed, setPressed] = useState(false);

  const handleClick = () => {
    if (card.id === 'concierge-chat' || card.href === '#chat') {
      if (onOpenChat) onOpenChat();
      return;
    }
    if (card.id === 'contact' && receptionPhone) {
      const cleanDial = receptionPhone.replace(/[^+\d]/g, '');
      if (cleanDial) {
        window.location.href = `tel:${cleanDial}`;
        return;
      }
    }
    router.push(card.href);
  };

  return (
    <button
      id={`service-card-${card.id}`}
      onClick={handleClick}
      onMouseDown={() => setPressed(true)}
      onMouseUp={() => setPressed(false)}
      onTouchStart={() => setPressed(true)}
      onTouchEnd={() => setPressed(false)}
      className="rounded-[18px] sm:rounded-[20px] p-4 sm:p-5 flex flex-col items-center justify-center gap-2.5 sm:gap-3 min-h-[120px] sm:min-h-[140px] cursor-pointer transition-transform"
      style={{
        background: pressed ? card.gradient.replace('0.2', '0.35').replace('0.1', '0.2') : card.gradient,
        border: `1px solid ${card.glow.replace('0.4', '0.35')}`,
        transform: pressed ? 'scale(0.96)' : 'scale(1)',
        boxShadow: pressed
          ? `0 0 0 2px ${card.glow}, 0 8px 32px ${card.glow.replace('0.4', '0.2')}`
          : `0 0 0 0 transparent, 0 4px 16px ${card.glow.replace('0.4', '0.1')}`,
      }}
    >
      <div
        className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl sm:rounded-[18px] flex items-center justify-center text-2xl sm:text-[28px]"
        style={{
          background: `${card.glow.replace('0.4', '0.15')}`,
          border: `1px solid ${card.glow.replace('0.4', '0.4')}`,
          boxShadow: `0 0 20px ${card.glow.replace('0.4', '0.2')}`,
        }}
      >
        {card.emoji}
      </div>
      <div className="text-center">
        <p className="text-white text-xs sm:text-[15px] font-extrabold m-0 mb-0.5 leading-tight">{card.label}</p>
        <p className="text-slate-400 text-[10px] sm:text-[11px] font-medium m-0 leading-snug">{card.sublabel}</p>
      </div>
    </button>
  );
}
