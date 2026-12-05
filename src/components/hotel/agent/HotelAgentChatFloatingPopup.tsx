'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
  MessageSquare,
  Handshake,
  ChevronRight,
  Minus,
  X,
  BedDouble,
  Calendar,
} from 'lucide-react';
import { toast } from 'sonner';
import { playNotificationSound, setupAudioUnlock } from '@/lib/notification-sound';
import AgentBookingChatModal, { type ChatBookingSummary } from '@/components/agent-portal/AgentBookingChatModal';

interface AgentChatAlert {
  id: string;
  agentBookingId: string;
  senderName: string;
  message: string;
  createdAt: string;
  agentBooking: ChatBookingSummary;
}

export const HotelAgentChatFloatingPopup: React.FC = () => {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [unreadChats, setUnreadChats] = useState<AgentChatAlert[]>([]);
  const [isExpanded, setIsExpanded] = useState(true);
  const [isDismissed, setIsDismissed] = useState(false);
  const [activeChatBooking, setActiveChatBooking] = useState<ChatBookingSummary | null>(null);

  const knownIdsRef = useRef<Set<string>>(new Set());
  const isFirstLoadRef = useRef(true);

  useEffect(() => {
    setMounted(true);
    setupAudioUnlock();
  }, []);

  const fetchUnreadChats = useCallback(async () => {
    try {
      const res = await fetch('/api/agent-portal/booking-chat?unreadForHotel=1');
      if (!res.ok) return;
      const json = await res.json();
      if (!json.success || !Array.isArray(json.data)) return;

      const list: AgentChatAlert[] = json.data;

      if (!isFirstLoadRef.current) {
        const newlyArrived = list.filter((c) => !knownIdsRef.current.has(c.id));
        if (newlyArrived.length > 0) {
          playNotificationSound('agent_booking', 1.4);
          setIsExpanded(true);
          setIsDismissed(false);

          const latest = newlyArrived[0];
          toast.info(`💬 New Message from Agent ${latest.senderName}`, {
            description: `${latest.agentBooking?.guestName || 'Booking'}: "${latest.message.slice(0, 80)}${latest.message.length > 80 ? '...' : ''}"`,
            duration: 8000,
            action: {
              label: 'Reply Now',
              onClick: () => {
                if (latest.agentBooking) {
                  setActiveChatBooking(latest.agentBooking);
                }
              },
            },
          });

          const originalTitle = document.title;
          document.title = `(1) 💬 Agent Message! - Hotel PMS`;
          setTimeout(() => {
            document.title = originalTitle;
          }, 8000);
        }
      }

      list.forEach((c) => knownIdsRef.current.add(c.id));
      setUnreadChats(list);
      isFirstLoadRef.current = false;
    } catch {
      // Ignore transient network errors during background polling
    }
  }, []);

  useEffect(() => {
    fetchUnreadChats();
    const interval = setInterval(fetchUnreadChats, 5000);
    return () => clearInterval(interval);
  }, [fetchUnreadChats]);

  if (!mounted) return null;
  if ((unreadChats.length === 0 || isDismissed) && !activeChatBooking) return null;

  const latest = unreadChats[0];
  const uniqueBookingCount = new Set(unreadChats.map((c) => c.agentBookingId)).size;

  const popup =
    unreadChats.length > 0 && !isDismissed && latest ? (
      <div className="fixed bottom-5 left-3 right-3 sm:left-5 sm:right-auto z-[9998] sm:w-[370px] animate-in fade-in slide-in-from-bottom-5 duration-300 pointer-events-auto">
        {!isExpanded ? (
          <div
            onClick={() => setIsExpanded(true)}
            className="w-fit flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-gradient-to-r from-sky-900/95 via-indigo-900/95 to-slate-900/95 border border-sky-400/50 shadow-2xl backdrop-blur-md cursor-pointer hover:scale-105 transition-all text-white group"
          >
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-3 w-3 bg-sky-500" />
            </span>
            <MessageSquare size={15} className="text-sky-300 group-hover:rotate-12 transition-transform" />
            <span className="text-xs font-black tracking-wide">
              {unreadChats.length} Agent Message{unreadChats.length > 1 ? 's' : ''}
            </span>
            <span className="text-[10px] bg-sky-500/30 text-sky-200 px-2 py-0.5 rounded-full font-bold">
              Open
            </span>
          </div>
        ) : (
          <div className="relative rounded-2xl bg-[#090d19]/95 border-2 border-sky-500/45 shadow-[0_20px_50px_rgba(14,165,233,0.22)] backdrop-blur-xl overflow-hidden text-slate-100 ring-1 ring-white/10">
            {/* Top accent bar */}
            <div className="h-1.5 w-full bg-gradient-to-r from-sky-500 via-violet-500 to-indigo-500" />

            {/* Header */}
            <div className="px-4 py-2.5 bg-sky-950/40 border-b border-sky-500/20 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-sky-500/20 border border-sky-500/40 flex items-center justify-center text-sky-300 shrink-0">
                  <MessageSquare size={14} className="animate-bounce" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-black uppercase tracking-wider text-slate-100">
                      Agent Message
                    </span>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-500/20 text-sky-300 text-[9px] font-black border border-sky-500/30">
                      {unreadChats.length} UNREAD
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 font-medium">
                    {uniqueBookingCount} booking conversation{uniqueBookingCount > 1 ? 's' : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setIsExpanded(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  title="Minimize"
                >
                  <Minus size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsDismissed(true)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer"
                  title="Dismiss"
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="p-4 space-y-3">
              <div className="p-2.5 rounded-xl bg-sky-950/35 border border-sky-500/25 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-violet-500/20 border border-violet-500/30 flex items-center justify-center text-violet-300 shrink-0">
                    <Handshake size={13} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-white truncate">
                      {latest.agentBooking?.agent?.name || latest.senderName}
                    </p>
                    <p className="text-[10px] text-sky-300 font-mono truncate">
                      {latest.agentBooking?.agent?.agentCode || 'Partner Agent'} · Guest:{' '}
                      {latest.agentBooking?.guestName}
                    </p>
                  </div>
                </div>
                <span className="text-[9px] text-slate-400 shrink-0">
                  {new Date(latest.createdAt).toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>

              <div className="bg-slate-900/90 rounded-xl p-3 border border-slate-800 space-y-1.5">
                <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-wrap break-words line-clamp-3">
                  &ldquo;{latest.message}&rdquo;
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[10px] text-slate-400">
                  {latest.agentBooking?.roomType && (
                    <span className="inline-flex items-center gap-1 bg-slate-800/80 px-2 py-0.5 rounded-md border border-slate-700/60 text-slate-300">
                      <BedDouble size={10} className="text-violet-400" />
                      {latest.agentBooking.roomType}
                    </span>
                  )}
                  {latest.agentBooking?.checkIn && (
                    <span className="inline-flex items-center gap-1 bg-slate-800/80 px-2 py-0.5 rounded-md border border-slate-700/60 text-slate-300">
                      <Calendar size={10} className="text-sky-400" />
                      {new Date(latest.agentBooking.checkIn).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveChatBooking(latest.agentBooking);
                    setIsExpanded(false);
                  }}
                  className="flex-1 h-9 px-3 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-sky-600/25 active:scale-95 transition-all cursor-pointer"
                >
                  <MessageSquare size={14} />
                  <span>Reply Now</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    router.push('/hotel/agent-bookings');
                    setIsExpanded(false);
                  }}
                  className="h-9 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 hover:text-white font-bold text-xs flex items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer"
                >
                  <span>All Bookings</span>
                  <ChevronRight size={13} />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    ) : null;

  return createPortal(
    <>
      {popup}
      {activeChatBooking && (
        <AgentBookingChatModal
          isOpen={!!activeChatBooking}
          onClose={() => setActiveChatBooking(null)}
          booking={activeChatBooking}
          viewer="HOTEL"
          onMessagesRead={(bookingId) => {
            setUnreadChats((prev) => prev.filter((c) => c.agentBookingId !== bookingId));
          }}
        />
      )}
    </>,
    document.body
  );
};
