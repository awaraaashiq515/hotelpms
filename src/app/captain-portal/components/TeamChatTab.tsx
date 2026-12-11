'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Send, Users, User, Loader2, MessageSquare } from 'lucide-react';
import { toast } from 'sonner';
import { CaptainOverviewData, CaptainWaiter } from '../types';

interface ChatMessage {
  id: string;
  staffId: string;
  staffName: string;
  senderRole: string;
  senderName: string;
  message: string;
  channelType?: string;
  recipientId?: string | null;
  createdAt: string;
}

interface TeamChatTabProps {
  user: CaptainOverviewData['user'];
  property: CaptainOverviewData['property'];
  waiters: CaptainWaiter[];
  initialRecipientId?: string | null;
}

export default function TeamChatTab({
  user,
  property,
  waiters,
  initialRecipientId = null,
}: TeamChatTabProps) {
  const [channelMode, setChannelMode] = useState<'GROUP' | 'DIRECT'>(
    initialRecipientId ? 'DIRECT' : 'GROUP'
  );
  const [selectedRecipientId, setSelectedRecipientId] = useState<string>(
    initialRecipientId || ''
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialRecipientId) {
      setChannelMode('DIRECT');
      setSelectedRecipientId(initialRecipientId);
    }
  }, [initialRecipientId]);

  const fetchMessages = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const params = new URLSearchParams({
          propertyCode: property.code,
          channelType: channelMode,
        });
        if (channelMode === 'DIRECT' && selectedRecipientId) {
          params.set('recipientId', selectedRecipientId);
          params.set('staffId', selectedRecipientId);
        }
        const res = await fetch(`/api/staff-chat?${params.toString()}`, {
          cache: 'no-store',
        });
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setMessages(json.data);
        }
      } catch {
        // silent poll failure
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [property.code, channelMode, selectedRecipientId]
  );

  useEffect(() => {
    if (channelMode === 'DIRECT' && !selectedRecipientId) {
      setMessages([]);
      setLoading(false);
      return;
    }
    fetchMessages(false);
    const id = setInterval(() => fetchMessages(true), 4000);
    return () => clearInterval(id);
  }, [fetchMessages, channelMode, selectedRecipientId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (customText?: string) => {
    const msg = (customText ?? text).trim();
    if (!msg || sending) return;
    if (channelMode === 'DIRECT' && !selectedRecipientId) {
      toast.error('Select a team member to chat with');
      return;
    }

    setSending(true);
    try {
      const body: any = {
        propertyCode: property.code,
        propertyId: property.id,
        channelType: channelMode,
        message: msg,
        senderName: user.fullName,
        senderRole: 'STAFF',
        staffId: user.id,
      };
      if (channelMode === 'DIRECT' && selectedRecipientId) {
        body.recipientId = selectedRecipientId;
      }

      const res = await fetch('/api/staff-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (json.success) {
        if (!customText) setText('');
        await fetchMessages(true);
      } else {
        toast.error(json.message || 'Failed to send message');
      }
    } catch {
      toast.error('Network error sending message');
    } finally {
      setSending(false);
    }
  };

  const quickReplies =
    user.captainScope === 'ROOM_SERVICE'
      ? [
          'Order ready for room pickup',
          'Please deliver to room ASAP',
          'Clear tray from room',
          'Guest calling for room service',
        ]
      : [
          'Food ready, please serve table',
          'New KOT fired',
          'Guest asking for water / cutlery',
          'Please check on table',
        ];

  const otherMembers = waiters.filter((w) => w.id !== user.id);

  return (
    <div className="flex flex-col h-[calc(100vh-200px)] min-h-[420px] rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden">
      {/* Top Channel Selector */}
      <div className="p-3 bg-[#080d1e] border-b border-slate-800 space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => setChannelMode('GROUP')}
            className={`py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
              channelMode === 'GROUP'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-900 text-slate-400 border border-slate-800'
            }`}
          >
            <Users size={14} /> Team Group Chat
          </button>
          <button
            onClick={() => {
              setChannelMode('DIRECT');
              if (!selectedRecipientId && otherMembers[0]) {
                setSelectedRecipientId(otherMembers[0].id);
              }
            }}
            className={`py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
              channelMode === 'DIRECT'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-900 text-slate-400 border border-slate-800'
            }`}
          >
            <User size={14} /> Direct Message
          </button>
        </div>

        {channelMode === 'DIRECT' && (
          <select
            value={selectedRecipientId}
            onChange={(e) => setSelectedRecipientId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold text-white"
          >
            <option value="">Select team member...</option>
            {otherMembers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.isOnDuty ? '🟢' : '⚪'} {w.name} ({w.role})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
        {loading ? (
          <div className="h-full flex items-center justify-center">
            <Loader2 className="animate-spin text-indigo-400" size={24} />
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-500 gap-2">
            <MessageSquare size={32} className="opacity-30" />
            <p className="text-xs font-bold">
              {channelMode === 'DIRECT' && !selectedRecipientId
                ? 'Select a team member above to start chatting'
                : 'No messages yet. Say hello to your team!'}
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.senderName === user.fullName || m.staffId === user.id;
            const timeStr = new Date(m.createdAt).toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: true,
            });
            return (
              <div
                key={m.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs space-y-1 ${
                    isMine
                      ? 'bg-indigo-600 text-white rounded-br-sm'
                      : 'bg-slate-800/90 text-slate-100 rounded-bl-sm border border-slate-700/60'
                  }`}
                >
                  {!isMine && (
                    <p className="text-[10px] font-black text-indigo-300">
                      {m.senderName || m.staffName}
                    </p>
                  )}
                  <p className="leading-relaxed whitespace-pre-wrap">{m.message}</p>
                  <p
                    className={`text-[9px] ${
                      isMine ? 'text-indigo-200' : 'text-slate-400'
                    } text-right`}
                  >
                    {timeStr}
                  </p>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Quick Reply Chips */}
      <div className="px-3 py-1.5 bg-[#080d1e]/80 border-t border-slate-800/70 flex gap-1.5 overflow-x-auto no-scrollbar">
        {quickReplies.map((qr) => (
          <button
            key={qr}
            type="button"
            onClick={() => handleSend(qr)}
            disabled={sending}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[10px] font-bold text-slate-300 whitespace-nowrap shrink-0"
          >
            {qr}
          </button>
        ))}
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="p-2.5 bg-[#080d1e] border-t border-slate-800 flex items-center gap-2"
      >
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            channelMode === 'GROUP'
              ? 'Message your team...'
              : 'Type a direct message...'
          }
          className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-40 shrink-0"
        >
          {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
        </button>
      </form>
    </div>
  );
}
