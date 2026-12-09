'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { 
  Bell, 
  DoorOpen, 
  Brush, 
  Wrench, 
  ChefHat, 
  Package, 
  HelpCircle, 
  AlertCircle,
  Clock,
  ChevronRight,
  Sparkles,
  Inbox,
  Utensils,
  Receipt,
  CreditCard,
  Calendar,
  Check,
  X,
  Handshake,
  KeyRound
} from 'lucide-react';
import { toast } from 'sonner';
import { playNotificationSound } from '@/lib/notification-sound';

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  status: string;
  priority: string;
  metadata: string | null;
  createdAt: string;
  property?: {
    id: string;
    name: string;
    code: string;
    type: string;
  } | null;
}

function sanitizeLink(link: string): string {
  if (!link) return '/hotel';
  
  // Strip external scheme/domain if present
  const clean = link.replace(/^https?:\/\/[^\/]+/, '');

  // Restaurant operational routes mapping to internal /hotel/pos routes
  if (clean.includes('/orders')) return '/hotel/pos/orders';
  if (clean.includes('/tables')) return '/hotel/pos/tables';
  if (clean.includes('/kots')) return '/hotel/pos/kots';
  if (clean.includes('/billing')) return '/hotel/pos/billing';
  if (clean.includes('/counter-payments') || clean.includes('/counter-request')) return '/hotel/pos/billing';
  if (clean.includes('/delivery')) return '/hotel/pos/delivery';
  if (clean.includes('/notifications')) return '/hotel/notifications';
  if (clean.includes('/checkout')) return '/hotel/checkout';
  if (clean.includes('/checkin') || clean.includes('/bookings')) return '/hotel/bookings';
  if (clean.includes('/room-service')) return '/hotel/room-service';
  if (clean.includes('/housekeeping')) return '/hotel/housekeeping';

  if (clean.startsWith('/operations')) {
    return '/hotel/pos';
  }
  
  if (clean.startsWith('/hotel')) {
    return clean;
  }

  return clean || '/hotel';
}

export function getNotificationRoute(type: string, title: string, message: string, metadataStr: string | null): string {
  if (metadataStr) {
    try {
      const meta = JSON.parse(metadataStr);
      const rawLink = meta.link || meta.url || meta.route;
      if (rawLink) {
        return sanitizeLink(rawLink);
      }
      if (meta.taskId && meta.type !== 'ROOM_SERVICE') {
        return '/hotel/guest-requests';
      }
    } catch (e) {
      // Ignore JSON error
    }
  }

  const text = `${title} ${message} ${type}`.toLowerCase();

  if (type === 'DOOR_ASSISTANCE' || text.includes('locked out') || text.includes('key assistance') || text.includes('door alert')) {
    return '/hotel/rooms';
  }

  if (text.includes('check-out') || text.includes('checkout') || text.includes('checking out')) {
    return '/hotel/checkout';
  }
  if (text.includes('check-in') || text.includes('checkin') || text.includes('checking in')) {
    return '/hotel/bookings';
  }
  if (text.includes('housekeeping request') || text.includes('guest request')) {
    return '/hotel/guest-requests';
  }
  if (text.includes('housekeeping') || text.includes('clean') || text.includes('dirty') || text.includes('broom')) {
    return '/hotel/housekeeping';
  }
  if (text.includes('maintenance') || text.includes('repair') || text.includes('wrench') || text.includes('broken')) {
    return '/hotel/maintenance';
  }
  if (text.includes('room service') || text.includes('room order') || text.includes('room_service')) {
    return '/hotel/room-service';
  }
  if (text.includes('escalated') || text.includes('escalation') || text.includes('unresponded')) {
    return '/hotel/room-service';
  }
  if (text.includes('kot') || text.includes('kitchen order')) {
    return '/hotel/pos/kots';
  }
  if (text.includes('takeaway') || text.includes('take away') || text.includes('pickup') || text.includes('home delivery')) {
    return '/hotel/pos/orders';
  }
  if (text.includes('table') || text.includes('dine-in') || text.includes('waiter call') || text.includes('assistance')) {
    return '/hotel/pos/tables';
  }
  if (text.includes('order') || text.includes('pos order') || text.includes('food') || text.includes('takeaway')) {
    return '/hotel/pos/orders';
  }
  if (text.includes('payment') || text.includes('counter') || text.includes('settle') || text.includes('bill')) {
    return '/hotel/pos/billing';
  }
  if (text.includes('inventory') || text.includes('purchase') || text.includes('stock') || text.includes('vendor')) {
    return '/hotel/inventory';
  }

  if (text.includes('leave') || text.includes('staff_leave')) {
    return '/hotel/hr';
  }

  if (type === 'AGENT_BOOKING' || text.includes('agent booking') || text.includes('agent_booking') || text.includes('agent')) {
    return '/hotel/agent-bookings';
  }

  return '/hotel';
}

export function getNotificationIcon(type: string, title: string, message: string) {
  const text = `${title} ${message} ${type}`.toLowerCase();

  if (type === 'DOOR_ASSISTANCE' || text.includes('locked out') || text.includes('key assistance') || text.includes('door alert')) {
    return (
      <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0">
        <KeyRound className="text-amber-400 w-4 h-4" />
      </div>
    );
  }

  if (type === 'AGENT_BOOKING' || text.includes('agent booking') || text.includes('agent_booking') || text.includes('agent')) {
    return (
      <div className="w-8 h-8 rounded-lg bg-violet-500/20 border border-violet-500/40 flex items-center justify-center shrink-0">
        <Handshake className="text-violet-400 w-4 h-4" />
      </div>
    );
  }

  if (text.includes('check-out') || text.includes('checkout')) {
    return (
      <div className="w-8 h-8 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0">
        <DoorOpen className="text-rose-400 w-4 h-4" />
      </div>
    );
  }
  if (text.includes('leave') || text.includes('staff_leave')) {
    return (
      <div className="w-8 h-8 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center justify-center shrink-0">
        <Calendar className="text-purple-400 w-4 h-4" />
      </div>
    );
  }
  if (text.includes('check-in') || text.includes('checkin')) {
    return (
      <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
        <Sparkles className="text-emerald-400 w-4 h-4" />
      </div>
    );
  }
  if (text.includes('housekeeping') || text.includes('clean') || text.includes('dirty')) {
    return (
      <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
        <Brush className="text-amber-400 w-4 h-4" />
      </div>
    );
  }
  if (text.includes('maintenance') || text.includes('repair') || text.includes('broken')) {
    return (
      <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center shrink-0">
        <Wrench className="text-sky-400 w-4 h-4" />
      </div>
    );
  }
  if (text.includes('payment') || text.includes('counter') || text.includes('settle') || text.includes('bill') || text.includes('cash')) {
    return (
      <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
        <CreditCard className="text-emerald-400 w-4 h-4" />
      </div>
    );
  }
  if (text.includes('kot') || text.includes('kitchen')) {
    return (
      <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
        <Receipt className="text-amber-400 w-4 h-4" />
      </div>
    );
  }
  if (text.includes('room service') || text.includes('room order') || text.includes('room_service_order')) {
    return (
      <div className="w-8 h-8 rounded-lg bg-violet-500/10 border border-violet-500/20 flex items-center justify-center shrink-0">
        <ChefHat className="text-violet-400 w-4 h-4" />
      </div>
    );
  }
  if (text.includes('escalated') || text.includes('escalation') || text.includes('unresponded')) {
    return (
      <div className="w-8 h-8 rounded-lg bg-rose-500/20 border border-rose-500/40 flex items-center justify-center shrink-0 animate-pulse">
        <AlertCircle className="text-rose-400 w-4 h-4" />
      </div>
    );
  }
  if (text.includes('order') || text.includes('food') || text.includes('takeaway') || text.includes('table')) {
    return (
      <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center shrink-0">
        <Utensils className="text-cyan-400 w-4 h-4" />
      </div>
    );
  }
  if (text.includes('assistance') || text.includes('help') || text.includes('call') || text.includes('waiter')) {
    return (
      <div className="w-8 h-8 rounded-lg bg-orange-500/10 border border-orange-500/20 flex items-center justify-center shrink-0">
        <HelpCircle className="text-orange-400 w-4 h-4" />
      </div>
    );
  }
  if (text.includes('inventory') || text.includes('purchase') || text.includes('stock')) {
    return (
      <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0">
        <Package className="text-indigo-400 w-4 h-4" />
      </div>
    );
  }
  return (
    <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
      <AlertCircle className="text-slate-400 w-4 h-4" />
    </div>
  );
}

export function formatTimeAgo(dateInput: string | Date): string {
  const date = new Date(dateInput);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHr = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHr / 24);

  if (diffSec < 60) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${diffDays}d ago`;
}

export function NotificationBell() {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const prevCountRef = useRef<number>(0);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const isFirstLoadRef = useRef<boolean>(true);

  /** Play a soft chime using Web Audio API — no external sound file needed */
  const playChime = () => {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);       // A5
      osc.frequency.setValueAtTime(1047, ctx.currentTime + 0.12); // C6
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.5);
    } catch (_) {
      // Web Audio not supported — silently ignore
    }
  };

  const fetchNotifications = async (signal?: AbortSignal) => {
    try {
      const res = await fetch('/api/notifications?status=UNREAD', { signal });

      // If the session has no propertyId (e.g. hotel page not linked to a property),
      // the API returns 401 — silently ignore, don't log error spam.
      if (!res.ok) return;

      const data = await res.json();
      if (data.success) {
        const newNotifs: Notification[] = data.data || [];
        setNotifications(newNotifs);
        const newCount = newNotifs.length;
        setUnreadCount(newCount);

        // Play sound & show rich popup when any new notification arrives (skip on first page load)
        const newlyArrived = isFirstLoadRef.current
          ? []
          : newNotifs.filter((n) => !seenIdsRef.current.has(n.id));

        newNotifs.forEach((n) => seenIdsRef.current.add(n.id));

        if (!isFirstLoadRef.current && newlyArrived.length > 0) {
          let playedSound = false;

          for (const n of newlyArrived) {
            const titleLower = (n.title || '').toLowerCase();
            if (n.type === 'AGENT_BOOKING' || titleLower.includes('agent')) {
              if (!playedSound) {
                playNotificationSound('agent_booking', 1.3);
                playedSound = true;
              }
              toast.info(n.title || '🔔 New Agent Booking Received!', {
                description: n.message,
                duration: 8000,
                action: {
                  label: 'View Booking',
                  onClick: () => router.push('/hotel/agent-bookings'),
                },
              });
            } else if (n.type === 'ROOM_SERVICE_ORDER' || titleLower.includes('room service') || titleLower.includes('room order') || titleLower.includes('housekeeping request')) {
              const targetRoute = getNotificationRoute(n.type, n.title, n.message, n.metadata);
              const isGuestReq = targetRoute === '/hotel/guest-requests';
              if (!playedSound) {
                playNotificationSound('booking', 1.2);
                playedSound = true;
              }
              toast.info(n.title || (isGuestReq ? '🧹 New Guest Request!' : '🛎️ New Room Service Order!'), {
                description: n.message,
                duration: 9000,
                action: {
                  label: isGuestReq ? 'View Requests' : 'View Room Orders',
                  onClick: () => router.push(targetRoute),
                },
              });
            } else if (n.type === 'KITCHEN' || titleLower.includes('table order') || titleLower.includes('kot')) {
              if (!playedSound) {
                playNotificationSound('booking', 1.2);
                playedSound = true;
              }
              toast.info(n.title || '🍽️ New Restaurant Table Order!', {
                description: n.message,
                duration: 9000,
                action: {
                  label: 'View Tables',
                  onClick: () => router.push('/hotel/pos/tables'),
                },
              });
            }
          }

          if (!playedSound) {
            playNotificationSound('ding');
          }
        }
        prevCountRef.current = newCount;
        isFirstLoadRef.current = false;
      }
    } catch (error: any) {
      // Ignore AbortError — this is expected when the component unmounts
      if (error?.name === 'AbortError') return;
      // Only log unexpected network errors
      console.error('NotificationBell: fetch failed:', error);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchNotifications(controller.signal);
    const interval = setInterval(() => fetchNotifications(controller.signal), 8000);
    return () => {
      controller.abort();
      clearInterval(interval);
    };
  }, []);

  // Handle outside clicks to close dropdown
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleNotificationClick = async (notif: Notification) => {
    setIsOpen(false);
    
    // Optimistically update badge count/list
    setNotifications(prev => prev.filter(n => n.id !== notif.id));
    setUnreadCount(prev => Math.max(0, prev - 1));

    try {
      await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: notif.id, status: 'READ' })
      });
    } catch (err) {
      console.error('Failed to mark notification as read:', err);
    }

    // Determine path and route
    const path = getNotificationRoute(notif.type, notif.title, notif.message, notif.metadata);
    router.push(path);
  };

  const markAllAsRead = async () => {
    try {
      const promises = notifications.map(n => 
        fetch('/api/notifications', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: n.id, status: 'READ' })
        })
      );
      await Promise.all(promises);
      setNotifications([]);
      setUnreadCount(0);
    } catch (err) {
      console.error('Failed to mark all as read:', err);
    }
  };

  const handleQuickLeaveAction = async (leaveId: string, notifId: string, status: 'APPROVED' | 'REJECTED') => {
    try {
      const res = await fetch(`/api/leave-requests/${leaveId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        toast.success(`Leave request ${status.toLowerCase()} successfully`);
        setNotifications(prev => prev.filter(n => n.id !== notifId));
        setUnreadCount(prev => Math.max(0, prev - 1));
      } else {
        toast.error(`Failed to ${status.toLowerCase()} leave`);
      }
    } catch {
      toast.error('Network error updating leave');
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Bell Trigger Icon */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        title="Notifications"
        className="relative w-9 h-9 rounded-xl bg-slate-800/60 hover:bg-slate-700 border border-slate-700/50 hover:border-slate-600 flex items-center justify-center text-slate-400 hover:text-white transition-all focus:outline-none"
      >
        <Bell size={16} />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-4 w-4 bg-rose-500 text-[9px] font-black text-white items-center justify-center shadow-md">
              {unreadCount}
            </span>
          </span>
        )}
      </button>

      {/* Floating Dropdown Panel */}
      {isOpen && (
        <div className="absolute right-0 mt-3 w-80 sm:w-96 bg-[#0f172a]/95 border border-slate-800/90 rounded-[20px] shadow-2xl backdrop-blur-md z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
          
          {/* Header */}
          <div className="px-4 py-3.5 border-b border-slate-800/60 bg-[#0f172a]/50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-sm font-black text-slate-100">Live Notifications</span>
              {unreadCount > 0 && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 font-bold uppercase">
                  {unreadCount} New
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button 
                onClick={markAllAsRead}
                className="text-[10px] font-bold text-indigo-400 hover:text-indigo-300 transition-colors uppercase tracking-wider"
              >
                Mark all read
              </button>
            )}
          </div>

          {/* List Content */}
          <div className="max-h-[360px] overflow-y-auto no-scrollbar divide-y divide-slate-800/50">
            {notifications.length > 0 ? (
              notifications.map((notif) => {
                let leaveReqId: string | null = null;
                if (notif.type === 'STAFF_LEAVE' || notif.title.toLowerCase().includes('leave')) {
                  try {
                    const meta = notif.metadata ? JSON.parse(notif.metadata) : null;
                    leaveReqId = meta?.leaveRequestId || null;
                  } catch (_) {}
                }

                return (
                  <div
                    key={notif.id}
                    onClick={() => handleNotificationClick(notif)}
                    className="px-4 py-3 hover:bg-slate-800/40 transition-colors cursor-pointer flex gap-3 group text-left"
                  >
                    {getNotificationIcon(notif.type, notif.title, notif.message)}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-xs font-bold text-slate-200 truncate group-hover:text-white transition-colors">
                            {notif.title}
                          </p>
                          {notif.property?.type === 'RESTAURANT' && (
                            <span className="text-[8px] font-bold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 shrink-0">
                              Restaurant
                            </span>
                          )}
                          {notif.type === 'AGENT_BOOKING' && (
                            <span className="text-[8px] font-bold px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 border border-violet-500/30 shrink-0">
                              Agent Booking
                            </span>
                          )}
                        </div>
                        <span className="text-[9px] font-semibold text-slate-500 flex items-center gap-1 shrink-0 mt-0.5">
                          <Clock size={10} />
                          {formatTimeAgo(notif.createdAt)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 line-clamp-2 mt-1 font-medium leading-relaxed">
                        {notif.message}
                      </p>

                      {/* Quick Approve / Reject Buttons for Leave */}
                      {leaveReqId && (
                        <div className="flex items-center gap-2 mt-2 pt-1 border-t border-slate-800/60" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => handleQuickLeaveAction(leaveReqId!, notif.id, 'APPROVED')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 font-bold text-[10px] flex items-center gap-1 transition-all active:scale-95"
                          >
                            <Check size={11} strokeWidth={2.5} />
                            <span>Approve</span>
                          </button>
                          <button
                            onClick={() => handleQuickLeaveAction(leaveReqId!, notif.id, 'REJECTED')}
                            className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-bold text-[10px] flex items-center gap-1 transition-all active:scale-95"
                          >
                            <X size={11} strokeWidth={2.5} />
                            <span>Reject</span>
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-center shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                      <ChevronRight size={14} className="text-indigo-400" />
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="py-12 flex flex-col items-center justify-center text-center px-4">
                <div className="w-12 h-12 rounded-full bg-slate-800/40 border border-slate-700/50 flex items-center justify-center mb-3">
                  <Inbox className="text-slate-500 w-5 h-5" />
                </div>
                <p className="text-xs font-bold text-slate-300">All caught up!</p>
                <p className="text-[11px] text-slate-500 mt-1 max-w-[200px]">
                  No unread notifications right now.
                </p>
              </div>
            )}
          </div>

          {/* Footer View All */}
          <Link
            href="/hotel/notifications"
            onClick={() => setIsOpen(false)}
            className="block py-3 text-center border-t border-slate-800/60 bg-slate-900/40 text-[11px] font-bold text-slate-400 hover:text-white hover:bg-slate-800/40 transition-all uppercase tracking-wider"
          >
            Open Notifications Center
          </Link>
        </div>
      )}
    </div>
  );
}
