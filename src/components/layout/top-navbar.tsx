'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { Search, Plus, Power, Monitor, Clock, History, Bell, Menu, Phone, Lock, X, Wine, AlertTriangle, Music2, BedDouble, Utensils, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useSidebar } from '@/context/sidebar-context';
import { useTheme } from '@/components/providers/ThemeProvider';
import { usePOSSecurity } from '@/components/providers/POSSecurityProvider';
import { GlobalSearch } from './global-search';

export const TopNavbar: React.FC = () => {
  const router = useRouter();
  const params = useParams();
  const propertyCode = params?.propertyCode;
  const p = propertyCode ? `/${propertyCode}` : '';
  const { toggle } = useSidebar();
  const { theme, toggleTheme } = useTheme();
  const { manuallyLock } = usePOSSecurity();
  const [session, setSession] = useState<any>(null);
  const [property, setProperty] = useState<any>(null);
  const [websiteSettings, setWebsiteSettings] = useState<any>(null);

  // Notifications State
  const [unreadCount, setUnreadCount] = useState(0);
  const lastIdRef = useRef<string | null>(null);
  const preferencesRef = useRef<Record<string, boolean>>({});
  const [audioEnabled, setAudioEnabled] = useState(false);

  useEffect(() => {
    const fetchPrefs = async () => {
      try {
        const res = await fetch('/api/settings/notifications');
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          const soundMap: Record<string, boolean> = {};
          json.data.forEach((p: any) => {
            soundMap[p.type] = p.soundEnabled === 1 || p.soundEnabled === true || p.soundEnabled === 'true';
          });
          preferencesRef.current = soundMap;
        }
      } catch (err) {
        console.error('Failed to fetch notification preferences', err);
      }
    };
    fetchPrefs();
    const prefInterval = setInterval(fetchPrefs, 30000);
    return () => clearInterval(prefInterval);
  }, []);

  useEffect(() => {
    const unlockAudio = () => {
      setAudioEnabled(true);
      // Play a silent sound to unlock audio context
      const silentAudio = new Audio('data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=');
      silentAudio.play().catch(() => { });
      window.removeEventListener('click', unlockAudio);
    };
    window.addEventListener('click', unlockAudio);
    return () => window.removeEventListener('click', unlockAudio);
  }, []);

  const playNotificationSound = (message: string, type: string) => {
    const soundEnabled = preferencesRef.current[type] ?? false; // Default to false
    if (!soundEnabled) return;

    console.log("🔔 Triggering sound for:", message);
    try {
      // 1. Play Modern Beep Sound
      const audio = new Audio('https://cdn.pixabay.com/audio/2022/03/15/audio_78383a7589.mp3'); // Clear notification sound
      audio.volume = 1.0;
      audio.play().catch(e => {
        console.warn('Audio play blocked. Click anywhere on page.', e);
      });

      // 2. Voice Announcement (with delay so it doesn't overlap with beep)
      setTimeout(() => {
        if ('speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(message);
          utterance.rate = 0.9; utterance.pitch = 1; utterance.volume = 1;
          window.speechSynthesis.speak(utterance);
        }
      }, 500);
    } catch (e) {
      console.error('Notification sound error:', e);
    }
  };

  const [activeToast, setActiveToast] = useState<string | null>(null);

  const fetchNotifications = async () => {
    try {
      const res = await fetch('/api/notifications?status=UNREAD');
      const data = await res.json();
      if (data.success) {
        setUnreadCount(data.data.length);

        if (data.data.length > 0) {
          const latest = data.data[0];
          const latestKey = `${latest.id}-${latest.type}`;

          if (lastIdRef.current && latestKey !== lastIdRef.current) {
            console.log("✨ NEW ALERT DETECTED!");
            playNotificationSound(latest.message, latest.type);

            // Show visual toast
            setActiveToast(latest.message);
            setTimeout(() => setActiveToast(null), 5000);
          }

          lastIdRef.current = latestKey;
        }
      }
    } catch (err) {
      console.error('Failed to fetch notifications');
    }
  };

  useEffect(() => {
    // Set initial baseline
    fetchNotifications();

    const interval = setInterval(fetchNotifications, 5000); // Check every 5s
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    fetch('/api/auth/session')
      .then(res => res.json())
      .then(data => {
        if (data.authenticated) {
          setSession(data.user);
        }
      })
      .catch(err => console.error('Failed to fetch session', err));

    fetch('/api/setup/properties/current')
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          setProperty(data.data);
        }
      })
      .catch(err => console.error('Failed to fetch property branding', err));

    fetch('/api/website/settings')
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          setWebsiteSettings(data.data);
        }
      })
      .catch(err => console.error('Failed to fetch website settings', err));
  }, []);

  const [showDisplayMenu, setShowDisplayMenu] = useState(false);
  const [showLiveOrderMenu, setShowLiveOrderMenu] = useState(false);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (e) {
      console.error('Logout failed', e);
    }
    window.location.replace('/login');
  };

  // Close dropdown on click outside
  useEffect(() => {
    if (!showDisplayMenu && !showLiveOrderMenu) return;
    const handleClick = () => {
      setShowDisplayMenu(false);
      setShowLiveOrderMenu(false);
    };
    window.addEventListener('click', handleClick);
    return () => window.removeEventListener('click', handleClick);
  }, [showDisplayMenu, showLiveOrderMenu]);

  // Expiry calculation for POS navbar
  const packageEndDate = session?.packageEndDate;
  let daysRemaining = 0;
  let isNearExpiry = false;
  if (packageEndDate) {
    const expiry = new Date(packageEndDate);
    const today = new Date();
    const diffTime = expiry.getTime() - today.getTime();
    daysRemaining = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    isNearExpiry = daysRemaining > 0 && daysRemaining <= 10;
  }

  return (
    <header
      className="flex flex-col sticky top-0 z-50 shadow-sm bg-white dark:bg-[#090d16] transition-all duration-200"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      {/* Expiry Warning Banner */}
      {isNearExpiry && (
        <div className="w-full bg-gradient-to-r from-amber-500/25 to-orange-500/25 dark:from-amber-500/10 dark:to-orange-500/10 border-b border-amber-500/20 py-2 px-3 sm:px-4 flex flex-wrap items-center justify-center gap-2 text-center text-amber-800 dark:text-amber-300 text-[10px] sm:text-[11px] font-black uppercase tracking-wide">
          <AlertTriangle size={14} className="text-amber-600 dark:text-amber-400 shrink-0 animate-bounce" />
          <span>Plan Ending Soon: Only {daysRemaining} day{daysRemaining !== 1 ? 's' : ''} left! Contact support to renew and keep POS features active.</span>
          <button
            onClick={() => router.push(`${p}/settings`)}
            className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[9px] font-black uppercase tracking-widest transition-all shadow-md active:scale-95 shrink-0"
          >
            Manage Plan
          </button>
        </div>
      )}

      {/* Main Navbar Row */}
      <div className="min-h-14 lg:h-16 bg-white dark:bg-[#0f172a]/95 dark:backdrop-blur-md border-b border-pos-border dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between px-3 md:px-6 py-2 lg:py-0 gap-2 lg:gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-6 min-w-0 flex-1">
          <div className="flex items-center justify-between lg:justify-start gap-2 sm:gap-3 min-w-0">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => router.push(p ? `${p}/operations` : '/operations')}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-slate-800/90 hover:bg-gray-200 dark:hover:bg-slate-700 border border-gray-200 dark:border-slate-700 text-xs font-bold text-gray-700 dark:text-slate-200 transition-all cursor-pointer shrink-0"
                title="Back to Operations"
              >
                <ArrowLeft size={14} />
                <span className="hidden sm:inline">Back</span>
              </button>
              <div
                className="flex items-center gap-2 group cursor-pointer min-w-0"
                onClick={() => router.push(p ? `${p}/operations` : '/operations')}
              >
                {(() => {
                  const displayLogo = theme === 'dark'
                    ? (websiteSettings?.logoUrl || websiteSettings?.logoScrolledUrl || property?.logoUrl)
                    : (websiteSettings?.logoScrolledUrl || websiteSettings?.logoUrl || property?.logoUrl);

                  if (displayLogo) {
                    return (
                      <div className="relative flex items-center h-8 sm:h-10 md:h-12 max-w-[140px] sm:max-w-[220px] overflow-hidden">
                        <img
                          src={displayLogo}
                          alt={websiteSettings?.hotelName || property?.name || 'Logo'}
                          className="h-full w-auto object-contain transition-transform duration-300 group-hover:scale-105"
                          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                        />
                      </div>
                    );
                  }

                  return (
                    <>
                      <div className="relative shrink-0">
                        <div className="w-8 h-8 sm:w-10 sm:h-10 bg-pos-primary rounded-xl flex items-center justify-center shadow-lg shadow-pos-primary/20 rotate-3 group-hover:rotate-0 transition-transform duration-300 overflow-hidden">
                          {property?.logoUrl ? (
                            <img
                              src={property.logoUrl}
                              alt={property?.name || 'Logo'}
                              className="w-full h-full object-contain p-0.5"
                              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                            />
                          ) : (
                            <span className="text-white font-black text-base sm:text-xl italic">O</span>
                          )}
                        </div>
                        <div className="absolute -bottom-1 -right-1 w-3.5 h-3.5 sm:w-4 sm:h-4 bg-slate-900 dark:bg-white rounded-md flex items-center justify-center shadow-sm">
                          <div className="w-1.5 h-1.5 bg-pos-primary rounded-full animate-pulse" />
                        </div>
                      </div>
                      <div className="hidden sm:flex flex-col leading-none min-w-0">
                        <span className="text-base sm:text-xl font-black text-slate-800 dark:text-white tracking-tighter uppercase truncate">
                          {(() => {
                            const hName = websiteSettings?.hotelName || 'OrderMint PMS';
                            return (
                              <>{hName.split(' ')[0]}<span className="text-pos-primary font-light">{hName.split(' ').slice(1).join(' ')}</span></>
                            );
                          })()}
                        </span>
                        <span className="text-[9px] text-slate-400 font-bold uppercase tracking-[0.3em] truncate">
                          {websiteSettings?.tagline || 'POS Terminal'}
                        </span>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>

            {/* Mobile-only compact utility icons on top row */}
            <div className="flex lg:hidden items-center gap-1 shrink-0">
              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  onClick={() => setShowDisplayMenu(!showDisplayMenu)}
                  className={`h-8 w-8 flex items-center justify-center rounded-lg border transition-all ${showDisplayMenu ? 'bg-pos-primary/10 border-pos-primary/30 text-pos-primary' : 'bg-gray-50 dark:bg-slate-800 border-gray-200 dark:border-slate-700 text-gray-500 dark:text-slate-400'
                    }`}
                  title="Displays"
                >
                  <Monitor size={15} />
                </button>
                {showDisplayMenu && (
                  <div className="absolute top-full right-0 mt-1.5 w-48 bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-xl shadow-[0_10px_30px_rgba(0,0,0,0.2)] py-1.5 z-[70]">
                    {(property?.restaurantPosEnabled !== false || property?.cafePosEnabled) && (
                      <button
                        onClick={() => {
                          const path = propertyCode ? `/${propertyCode}/kitchen-display` : '/kitchen-display';
                          router.push(path);
                          setShowDisplayMenu(false);
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 hover:text-pos-primary transition-colors"
                      >
                        <Monitor size={14} className="text-pos-primary shrink-0" />
                        Kitchen Display (KDS)
                      </button>
                    )}
                    {property?.barPosEnabled && (
                      <button
                        onClick={() => {
                          const path = propertyCode ? `/${propertyCode}/bar-display` : '/bar-display';
                          router.push(path);
                          setShowDisplayMenu(false);
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 hover:text-pos-primary transition-colors border-t border-gray-50 dark:border-slate-800/50"
                      >
                        <Wine size={14} className="text-violet-500 shrink-0" />
                        Bar Display (BDS)
                      </button>
                    )}
                    {property?.deliveryEnabled && (
                      <button
                        onClick={() => {
                          const path = propertyCode ? `/${propertyCode}/delivery-display` : '/delivery-display';
                          router.push(path);
                          setShowDisplayMenu(false);
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 hover:text-teal-500 transition-colors border-t border-gray-50 dark:border-slate-800/50"
                      >
                        <span>🛵</span>
                        Delivery Display
                      </button>
                    )}
                    {(property?.restaurantPosEnabled !== false || property?.cafePosEnabled) && (
                      <button
                        onClick={() => {
                          router.push('/order-display');
                          setShowDisplayMenu(false);
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 hover:text-pos-primary transition-colors border-t border-gray-50 dark:border-slate-800/50"
                      >
                        <Monitor size={14} className="text-cyan-500 shrink-0" />
                        Customer Display
                      </button>
                    )}
                  </div>
                )}
              </div>
              <button
                onClick={() => router.push(`${p}/music`)}
                className="h-8 w-8 flex items-center justify-center rounded-lg bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-500 dark:text-slate-400"
                title="Music Player"
              >
                <Music2 size={15} />
              </button>
              <button
                onClick={() => { setUnreadCount(0); router.push(`${p}/operations/notifications`); }}
                className="relative h-8 w-8 flex items-center justify-center rounded-lg bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-500 dark:text-slate-400"
                title="Alerts & Notifications"
              >
                <Bell size={15} className={unreadCount > 0 ? 'text-pos-primary' : ''} />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-pos-primary text-white text-[7px] font-black rounded-full flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
              <button
                onClick={manuallyLock}
                className="h-8 w-8 flex items-center justify-center rounded-lg bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-500 dark:text-slate-400"
                title="Lock Terminal"
              >
                <Lock size={14} />
              </button>
              <button
                onClick={handleLogout}
                className="h-8 w-8 flex items-center justify-center rounded-lg bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-500 dark:text-slate-400 hover:bg-rose-500 hover:text-white"
                title="Logout"
              >
                <Power size={15} />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap lg:flex-nowrap items-center gap-1.5 md:gap-2 lg:ml-4">
            {(property?.restaurantPosEnabled !== false || property?.barPosEnabled || property?.cafePosEnabled) && (
              <button
                type="button"
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold h-8 lg:h-10 px-2.5 lg:px-4 rounded-xl shadow-md lg:shadow-lg shadow-indigo-200 dark:shadow-none transition-all uppercase tracking-tighter text-[10px] lg:text-[11px] inline-flex items-center justify-center gap-1.5 shrink-0 active:scale-95"
                onClick={() => router.push(`${p}/operations/tables`)}
                title="Dine In"
              >
                <Monitor size={14} className="shrink-0" />
                <span>Dine In</span>
              </button>
            )}

            {property?.restaurantPosEnabled !== false && (
              <button
                type="button"
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-8 lg:h-10 px-2.5 lg:px-4 rounded-xl shadow-md lg:shadow-lg shadow-emerald-200 dark:shadow-none transition-all uppercase tracking-tighter text-[10px] lg:text-[11px] inline-flex items-center justify-center gap-1.5 shrink-0 active:scale-95"
                onClick={() => router.push(`${p}/billing`)}
                title="Take Away"
              >
                <Plus size={14} className="shrink-0" />
                <span>Take Away</span>
              </button>
            )}

            {/* ── Live Order Dropdown (Delivery / Pick Up) ── */}
            {property?.restaurantPosEnabled !== false && (
              <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className={`font-bold h-8 lg:h-10 px-2.5 lg:px-4 rounded-xl shadow-md lg:shadow-lg transition-all uppercase tracking-tighter text-[10px] lg:text-[11px] inline-flex items-center justify-center gap-1.5 shrink-0 active:scale-95 
                  ${showLiveOrderMenu
                      ? 'bg-violet-700 text-white'
                      : 'bg-violet-600 text-white hover:bg-violet-700 shadow-violet-200 dark:shadow-none'}`}
                  onClick={() => setShowLiveOrderMenu(!showLiveOrderMenu)}
                  title="Live Order"
                >
                  <Plus size={14} className="shrink-0" />
                  <span>Live Order</span>
                </button>

                {showLiveOrderMenu && (
                  <div className="absolute top-full left-0 mt-2 w-52 bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-2xl shadow-2xl py-2 z-[60] animate-in fade-in slide-in-from-top-2 duration-300">
                    <button
                      onClick={() => {
                        router.push(`${p}/billing?type=DELIVERY`);
                        setShowLiveOrderMenu(false);
                      }}
                      className="w-full flex items-center gap-3 px-4 py-3 text-[11px] font-black uppercase tracking-widest text-slate-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-white/5 hover:text-emerald-500 transition-all"
                    >
                      <div className="w-8 h-8 bg-emerald-500/10 rounded-xl flex items-center justify-center text-emerald-500">
                        <Plus size={14} />
                      </div>
                      🏍️ Delivery
                    </button>
                    <button
                      onClick={() => {
                        router.push(`${p}/billing?type=PICKUP`);
                        setShowLiveOrderMenu(false);
                      }}
                      className="w-full flex items-center gap-3 px-4 py-3 text-[11px] font-black uppercase tracking-widest text-slate-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-white/5 hover:text-orange-500 transition-all border-t border-gray-50 dark:border-white/5"
                    >
                      <div className="w-8 h-8 bg-orange-500/10 rounded-xl flex items-center justify-center text-orange-500">
                        <Plus size={14} />
                      </div>
                      🛍️ Pick Up
                    </button>
                    {/* Room Service — only show if property has HMS/Hotel enabled */}
                    {(property?.hmsEnabled || property?.type === 'HOTEL') && (
                      <button
                        onClick={() => {
                          router.push(`${p}/billing?type=ROOM_SERVICE`);
                          setShowLiveOrderMenu(false);
                        }}
                        className="w-full flex items-center gap-3 px-4 py-3 text-[11px] font-black uppercase tracking-widest text-slate-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-white/5 hover:text-indigo-500 transition-all border-t border-gray-100 dark:border-white/5"
                      >
                        <div className="w-8 h-8 bg-indigo-500/10 rounded-xl flex items-center justify-center text-indigo-500">
                          <Plus size={14} />
                        </div>
                        🏨 Room Service
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {property?.restaurantPosEnabled !== false && (
              <>
                <button
                  type="button"
                  className="bg-amber-600 hover:bg-amber-700 text-white font-bold h-8 lg:h-10 px-2.5 lg:px-4 rounded-xl shadow-md lg:shadow-lg shadow-amber-200 dark:shadow-none transition-all uppercase tracking-tighter text-[10px] lg:text-[11px] inline-flex items-center justify-center gap-1.5 shrink-0 active:scale-95"
                  onClick={() => router.push(p ? `${p}/room-orders` : '/hotel/pos/room-orders')}
                  title="Room Order"
                >
                  <BedDouble size={14} className="shrink-0" />
                  <span>Room Order</span>
                </button>

                <button
                  type="button"
                  className="bg-rose-600 hover:bg-rose-700 text-white font-bold h-8 lg:h-10 px-2.5 lg:px-4 rounded-xl shadow-md lg:shadow-lg shadow-rose-200 dark:shadow-none transition-all uppercase tracking-tighter text-[10px] lg:text-[11px] inline-flex items-center justify-center gap-1.5 shrink-0 active:scale-95"
                  onClick={() => router.push(p ? `${p}/meal-display` : '/hotel/pos/meal-display')}
                  title="Meal Plans"
                >
                  <Utensils size={14} className="shrink-0" />
                  <span>Meal Plans</span>
                </button>
              </>
            )}
          </div>

          <div className="hidden lg:flex items-center gap-3 ml-4 flex-1 max-w-[220px]">
            <GlobalSearch />
          </div>
        </div>

        <div className="hidden lg:flex items-center gap-1 md:gap-2 shrink-0">
          <div className="flex items-center border-r border-gray-100 dark:border-slate-800 pr-2 md:pr-3 mr-2 md:mr-3 gap-0">
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                onClick={() => setShowDisplayMenu(!showDisplayMenu)}
                className={`flex flex-col items-center justify-center p-1.5 md:p-2 rounded-xl transition-all group min-w-[36px] md:min-w-[60px] ${showDisplayMenu ? 'bg-pos-primary/10 text-pos-primary shadow-inner' : 'hover:bg-gray-50'
                  }`}
              >
                <span className={`text-gray-400 group-hover:text-pos-primary md:mb-1 transition-colors flex items-center gap-0.5 ${showDisplayMenu ? 'text-pos-primary' : ''}`}>
                  <Monitor size={18} className={showDisplayMenu ? 'animate-pulse' : ''} />
                </span>
                <span className={`hidden md:block text-[9px] font-bold uppercase tracking-tighter text-center ${showDisplayMenu ? 'text-pos-primary' : 'text-gray-400 group-hover:text-gray-900'}`}>Displays</span>
              </button>

              {showDisplayMenu && (
                <div className="absolute top-full left-0 mt-1 w-48 bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-xl shadow-[0_10px_30px_rgba(0,0,0,0.15)] py-1.5 z-[60] animate-in fade-in slide-in-from-top-2 duration-200">
                  {(property?.restaurantPosEnabled !== false || property?.cafePosEnabled) && (
                    <button
                      onClick={() => {
                        const path = propertyCode ? `/${propertyCode}/kitchen-display` : '/kitchen-display';
                        const isCapacitor = typeof window !== 'undefined' &&
                          (typeof (window as any).Capacitor !== 'undefined' || (navigator.userAgent || '').includes('Capacitor'));
                        if (isCapacitor) {
                          router.push(path);
                        } else {
                          window.open(path, '_blank');
                        }
                        setShowDisplayMenu(false);
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 hover:text-pos-primary transition-colors"
                    >
                      <div className="w-7 h-7 bg-pos-primary/10 rounded-lg flex items-center justify-center text-pos-primary">
                        <Monitor size={14} />
                      </div>
                      Kitchen Display (KDS)
                    </button>
                  )}
                  {property?.barPosEnabled && (
                    <button
                      onClick={() => {
                        const path = propertyCode ? `/${propertyCode}/bar-display` : '/bar-display';
                        const isCapacitor = typeof window !== 'undefined' &&
                          (typeof (window as any).Capacitor !== 'undefined' || (navigator.userAgent || '').includes('Capacitor'));
                        if (isCapacitor) {
                          router.push(path);
                        } else {
                          window.open(path, '_blank');
                        }
                        setShowDisplayMenu(false);
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 hover:text-pos-primary transition-colors border-t border-gray-50 dark:border-slate-800/50"
                    >
                      <div className="w-7 h-7 bg-violet-500/10 rounded-lg flex items-center justify-center text-violet-500">
                        <Wine size={14} />
                      </div>
                      Bar Display (BDS)
                    </button>
                  )}
                  {property?.deliveryEnabled && (
                    <button
                      onClick={() => {
                        const path = propertyCode ? `/${propertyCode}/delivery-display` : '/delivery-display';
                        const isCapacitor = typeof window !== 'undefined' &&
                          (typeof (window as any).Capacitor !== 'undefined' || (navigator.userAgent || '').includes('Capacitor'));
                        if (isCapacitor) {
                          router.push(path);
                        } else {
                          window.open(path, '_blank');
                        }
                        setShowDisplayMenu(false);
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 hover:text-teal-500 transition-colors border-t border-gray-50 dark:border-slate-800/50"
                    >
                      <div className="w-7 h-7 bg-teal-500/10 rounded-lg flex items-center justify-center text-teal-500">
                        🛵
                      </div>
                      Delivery Display
                    </button>
                  )}
                  {(property?.restaurantPosEnabled !== false || property?.cafePosEnabled) && (
                    <button
                      onClick={() => {
                        const path = '/order-display';
                        const isCapacitor = typeof window !== 'undefined' &&
                          (typeof (window as any).Capacitor !== 'undefined' || (navigator.userAgent || '').includes('Capacitor'));
                        if (isCapacitor) {
                          router.push(path);
                        } else {
                          window.open(path, '_blank');
                        }
                        setShowDisplayMenu(false);
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 hover:text-pos-primary transition-colors border-t border-gray-50 dark:border-slate-800/50"
                    >
                      <div className="w-7 h-7 bg-cyan-500/10 rounded-lg flex items-center justify-center text-cyan-500">
                        <Monitor size={14} />
                      </div>
                      Customer Display
                    </button>
                  )}
                </div>
              )}
            </div>

            <button
              onClick={() => router.push(`${p}/music`)}
              className="flex flex-col items-center justify-center p-1.5 md:p-2 rounded-xl transition-all group min-w-[36px] md:min-w-[60px] hover:bg-gray-50"
              title="Music Player"
            >
              <span className="text-gray-400 group-hover:text-pos-primary md:mb-1 transition-colors flex items-center">
                <Music2 size={18} />
              </span>
              <span className="hidden md:block text-[9px] font-bold uppercase tracking-tighter text-center text-gray-400 group-hover:text-gray-900">Music</span>
            </button>

            {/* Notification Bell */}
            <button
              onClick={() => {
                setUnreadCount(0);
                router.push(`${p}/operations/notifications`);
              }}
              title="Alerts & Notifications"
              className="relative h-9 w-9 flex items-center justify-center rounded-xl bg-gray-50 dark:bg-slate-800 text-gray-500 dark:text-slate-400 hover:text-pos-primary dark:hover:text-pos-primary transition-all border border-gray-100 dark:border-slate-700 shadow-sm"
            >
              <Bell size={17} className={unreadCount > 0 ? 'text-pos-primary' : ''} />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 bg-pos-primary text-white text-[8px] font-black rounded-full flex items-center justify-center border-2 border-white dark:border-slate-950 animate-pulse">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {/* Quick Lock */}
            <button
              onClick={manuallyLock}
              title="Lock Terminal"
              className="h-9 w-9 flex items-center justify-center rounded-xl bg-gray-50 dark:bg-slate-800 text-gray-500 dark:text-slate-400 hover:text-amber-500 dark:hover:text-amber-400 transition-all border border-gray-100 dark:border-slate-700 shadow-sm"
            >
              <Lock size={16} />
            </button>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2.5 px-3 py-1.5 border border-pos-primary/10 rounded-lg bg-pos-primary/5 hidden lg:flex group hover:bg-pos-primary/10 transition-colors cursor-pointer">
              <div className="p-1 bg-pos-primary rounded text-white group-hover:scale-110 transition-transform">
                <Phone size={12} />
              </div>
              <div className="flex flex-col leading-none">
                <p className="text-[9px] font-bold text-gray-400 dark:text-slate-500 uppercase tracking-widest mb-0.5">Support</p>
                <p className="text-xs font-bold text-pos-primary tracking-tight">+91 86798 00074</p>
              </div>
            </div>

            <button
              onClick={handleLogout}
              className="h-9 w-9 flex items-center justify-center rounded-lg bg-gray-50 dark:bg-slate-800 text-gray-400 dark:text-slate-500 hover:bg-rose-500 hover:text-white transition-all shadow-sm border border-gray-100 dark:border-slate-700"
              title="Logout"
            >
              <Power size={18} />
            </button>
          </div>
        </div>
        {/* Global Notification Toast */}
        {activeToast && (
          <div className="fixed top-24 right-6 z-[999] animate-in slide-in-from-right-20 duration-500">
            <div className="bg-slate-900/90 dark:bg-white/90 backdrop-blur-xl text-white dark:text-slate-900 px-6 py-5 rounded-[28px] shadow-[0_20px_50px_rgba(0,0,0,0.3)] border border-white/10 dark:border-black/5 flex items-center gap-5 min-w-[320px] max-w-md">
              <div className="relative">
                <div className="w-12 h-12 bg-pos-primary rounded-[18px] flex items-center justify-center shadow-lg shadow-pos-primary/40 animate-pulse">
                  <Bell size={22} className="text-white" />
                </div>
                <div className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 border-2 border-white dark:border-slate-900 rounded-full"></div>
              </div>
              <div className="flex-1">
                <p className="text-[10px] font-black text-pos-primary uppercase tracking-[0.2em] mb-0.5">Notification</p>
                <p className="text-[13px] font-bold leading-tight tracking-tight">{activeToast}</p>
              </div>
              <button
                onClick={() => setActiveToast(null)}
                className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-white/10 dark:hover:bg-black/5 transition-colors"
              >
                <X size={18} />
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
};
