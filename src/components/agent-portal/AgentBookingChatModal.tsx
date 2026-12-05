'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  Send,
  MessageSquare,
  Building2,
  Handshake,
  Calendar,
  BedDouble,
  Loader2,
  RefreshCw,
} from 'lucide-react';

export interface ChatBookingSummary {
  id: string;
  guestName: string;
  roomType?: string;
  status?: string;
  checkIn?: string;
  checkOut?: string;
  property?: { id?: string; name?: string; city?: string; phone?: string };
  agent?: { id?: string; name?: string; agentCode?: string; phone?: string };
}

interface ChatMessage {
  id: string;
  agentBookingId: string;
  senderType: 'AGENT' | 'HOTEL' | string;
  senderName: string;
  message: string;
  createdAt: string;
}

interface AgentBookingChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  booking: ChatBookingSummary | null;
  viewer: 'AGENT' | 'HOTEL';
  agentId?: string;
  onMessagesRead?: (bookingId: string) => void;
}

const QUICK_REPLIES_AGENT = [
  'Early check-in possible?',
  'Room number allotted?',
  'Please share invoice / payment update',
  'Guest arrival time updated',
];

const QUICK_REPLIES_HOTEL = [
  'Room allotted & ready ✓',
  'Booking confirmed from hotel desk',
  'Please share guest ID proof',
  'Early check-in approved',
];

export default function AgentBookingChatModal({
  isOpen,
  onClose,
  booking,
  viewer,
  agentId,
  onMessagesRead,
}: AgentBookingChatModalProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [bookingInfo, setBookingInfo] = useState<ChatBookingSummary | null>(booking);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const onMessagesReadRef = useRef(onMessagesRead);

  useEffect(() => {
    onMessagesReadRef.current = onMessagesRead;
  }, [onMessagesRead]);

  const fetchMessages = useCallback(
    async (silent = false) => {
      if (!booking?.id) return;
      if (!silent) setLoading(true);
      try {
        const params = new URLSearchParams({
          bookingId: booking.id,
          viewer,
          ...(viewer === 'AGENT' && agentId ? { agentId } : {}),
        });
        const res = await fetch(`/api/agent-portal/booking-chat?${params.toString()}`);
        const json = await res.json();
        if (json.success) {
          setMessages(json.messages || []);
          if (json.booking) setBookingInfo(json.booking);
          setError(null);
          onMessagesReadRef.current?.(booking.id);
        } else if (!silent) {
          setError(json.message || 'Could not load chat.');
        }
      } catch {
        if (!silent) setError('Network error while loading chat.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [booking?.id, viewer, agentId]
  );

  useEffect(() => {
    if (!isOpen || !booking?.id) return;
    setBookingInfo(booking);
    setMessages([]);
    setError(null);
    fetchMessages(false);

    const interval = setInterval(() => {
      fetchMessages(true);
    }, 4000);

    return () => clearInterval(interval);
  }, [isOpen, booking?.id, fetchMessages]);

  useEffect(() => {
    if (isOpen) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isOpen]);

  const sendMessage = async (overrideText?: string) => {
    const content = (overrideText ?? text).trim();
    if (!content || !booking?.id || sending) return;

    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/agent-portal/booking-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingId: booking.id,
          senderType: viewer,
          message: content,
          ...(viewer === 'AGENT' && agentId ? { agentId } : {}),
        }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setMessages((prev) => [...prev, json.data]);
        if (!overrideText) setText('');
        inputRef.current?.focus();
      } else {
        setError(json.message || 'Failed to send message.');
      }
    } catch {
      setError('Network error while sending message.');
    } finally {
      setSending(false);
    }
  };

  if (!isOpen || !booking) return null;

  const info = bookingInfo || booking;
  const counterpartTitle =
    viewer === 'AGENT'
      ? info.property?.name || 'Hotel Front Desk'
      : info.agent?.name || 'Travel Agent';
  const counterpartSub =
    viewer === 'AGENT'
      ? [info.property?.city, info.property?.phone].filter(Boolean).join(' · ') || 'Hotel Team'
      : [info.agent?.agentCode, info.agent?.phone].filter(Boolean).join(' · ') || 'Partner Agent';
  const quickReplies = viewer === 'AGENT' ? QUICK_REPLIES_AGENT : QUICK_REPLIES_HOTEL;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-[#090f1e] border border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-violet-950/60 via-slate-900 to-indigo-950/60 border-b border-slate-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center shrink-0">
              {viewer === 'AGENT' ? (
                <Building2 size={18} className="text-violet-300" />
              ) : (
                <Handshake size={18} className="text-violet-300" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black text-white truncate">{counterpartTitle}</h3>
                <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                  Booking Chat
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate mt-0.5">{counterpartSub}</p>
              <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[10px] text-slate-400">
                <span className="font-bold text-slate-200">Guest: {info.guestName}</span>
                {info.roomType && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-800/80 text-slate-300">
                    <BedDouble size={10} /> {info.roomType}
                  </span>
                )}
                {info.checkIn && (
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <Calendar size={10} />{' '}
                    {new Date(info.checkIn).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                    })}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => fetchMessages(false)}
              title="Refresh messages"
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 transition-colors cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 transition-colors cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-[#050814]">
          {loading && messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-500 gap-2">
              <Loader2 size={22} className="animate-spin text-violet-400" />
              <p className="text-xs font-bold">Loading conversation...</p>
            </div>
          ) : messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center">
                <MessageSquare size={20} className="text-violet-400" />
              </div>
              <p className="text-xs font-black text-slate-300">No messages yet</p>
              <p className="text-[11px] text-slate-500 max-w-xs">
                {viewer === 'AGENT'
                  ? 'Ask the hotel desk about room allotment, check-in timing, guest requests, or payment updates.'
                  : 'Send an update to the travel agent about this booking.'}
              </p>
            </div>
          ) : (
            messages.map((m) => {
              const isMe = m.senderType === viewer;
              return (
                <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                  <div className="flex items-center gap-1.5 mb-1 px-1">
                    <span className="text-[10px] font-bold text-slate-400">
                      {isMe ? 'You' : m.senderName}
                    </span>
                    <span className="text-[9px] text-slate-600">
                      {new Date(m.createdAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                      isMe
                        ? 'bg-violet-600 text-white rounded-br-sm shadow-md shadow-violet-900/30'
                        : 'bg-slate-900 text-slate-100 border border-slate-800 rounded-bl-sm'
                    }`}
                  >
                    {m.message}
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Quick Replies */}
        <div className="px-4 py-2 bg-[#090f1e] border-t border-slate-800/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {quickReplies.map((qr) => (
            <button
              key={qr}
              type="button"
              disabled={sending}
              onClick={() => sendMessage(qr)}
              className="shrink-0 px-2.5 py-1 rounded-full bg-slate-900 hover:bg-violet-600/20 border border-slate-800 hover:border-violet-500/40 text-[10px] font-bold text-slate-300 hover:text-violet-200 transition-colors cursor-pointer"
            >
              {qr}
            </button>
          ))}
        </div>

        {/* Error */}
        {error && (
          <div className="px-4 py-1.5 bg-rose-950/50 border-t border-rose-500/30 text-[11px] font-bold text-rose-300">
            {error}
          </div>
        )}

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="p-3 bg-[#090f1e] border-t border-slate-800 flex items-end gap-2"
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
            placeholder={
              viewer === 'AGENT' ? 'Message hotel desk...' : 'Reply to travel agent...'
            }
            className="flex-1 resize-none bg-slate-950 border border-slate-800 focus:border-violet-500 rounded-2xl px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 outline-none max-h-28"
          />
          <button
            type="submit"
            disabled={!text.trim() || sending}
            className="h-10 px-4 rounded-2xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
          >
            {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            <span>Send</span>
          </button>
        </form>
      </div>
    </div>
  );
}
