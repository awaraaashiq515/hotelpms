'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Send, Users, User, Loader2, MessageSquare } from 'lucide-react';
import { toast } from 'sonner';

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

interface StaffCaptainChatPanelProps {
  userId: string;
  userName: string;
  propertyId: string | null;
  propertyCode: string;
  wtToken?: string;
}

export default function StaffCaptainChatPanel({
  userId,
  userName,
  propertyId,
  propertyCode,
  wtToken,
}: StaffCaptainChatPanelProps) {
  const [channelMode, setChannelMode] = useState<'GROUP' | 'DIRECT'>('GROUP');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const authHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (wtToken) headers['Authorization'] = `Bearer ${wtToken}`;
    return headers;
  }, [wtToken]);

  const fetchMessages = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const params = new URLSearchParams({
          propertyCode,
          channelType: channelMode,
        });
        if (channelMode === 'DIRECT') {
          params.set('staffId', userId);
        }
        const res = await fetch(`/api/staff-chat?${params.toString()}`, {
          headers: authHeaders(),
          cache: 'no-store',
        });
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setMessages(json.data);
        }
      } catch {
        // silent poll
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [propertyCode, channelMode, userId, authHeaders]
  );

  useEffect(() => {
    fetchMessages(false);
    const id = setInterval(() => fetchMessages(true), 4000);
    return () => clearInterval(id);
  }, [fetchMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (customText?: string) => {
    const msg = (customText ?? text).trim();
    if (!msg || sending) return;

    setSending(true);
    try {
      const res = await fetch('/api/staff-chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({
          propertyCode,
          propertyId,
          channelType: channelMode,
          message: msg,
          senderName: userName,
          senderRole: 'STAFF',
          staffId: userId,
        }),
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

  const quickReplies = [
    'On the way!',
    'Order served',
    'Need help at table',
    'Room order delivered',
  ];

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 360,
        background: 'rgba(255,255,255,0.02)',
        borderRadius: 14,
        border: '1px solid rgba(255,255,255,0.08)',
        overflow: 'hidden',
      }}
    >
      {/* Channel Mode Switcher */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 6,
          padding: 8,
          background: 'rgba(15,23,42,0.7)',
          borderBottom: '1px solid rgba(255,255,255,0.07)',
        }}
      >
        <button
          type="button"
          onClick={() => setChannelMode('GROUP')}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            padding: '8px 10px',
            borderRadius: 10,
            border: 'none',
            cursor: 'pointer',
            fontSize: 11,
            fontWeight: 800,
            background: channelMode === 'GROUP' ? '#4f46e5' : 'rgba(255,255,255,0.04)',
            color: channelMode === 'GROUP' ? '#fff' : '#94a3b8',
          }}
        >
          <Users size={13} /> Team Group
        </button>
        <button
          type="button"
          onClick={() => setChannelMode('DIRECT')}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            padding: '8px 10px',
            borderRadius: 10,
            border: 'none',
            cursor: 'pointer',
            fontSize: 11,
            fontWeight: 800,
            background: channelMode === 'DIRECT' ? '#4f46e5' : 'rgba(255,255,255,0.04)',
            color: channelMode === 'DIRECT' ? '#fff' : '#94a3b8',
          }}
        >
          <User size={13} /> Captain / Desk DM
        </button>
      </div>

      {/* Messages List */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        {loading ? (
          <div style={{ margin: 'auto', textAlign: 'center', color: '#818cf8' }}>
            <Loader2 size={22} className="animate-spin" />
          </div>
        ) : messages.length === 0 ? (
          <div
            style={{
              margin: 'auto',
              textAlign: 'center',
              color: '#64748b',
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            <MessageSquare size={28} style={{ margin: '0 auto 6px', opacity: 0.35 }} />
            No messages yet. Messages from Captain will appear here.
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.senderName === userName || m.staffId === userId;
            const timeStr = new Date(m.createdAt).toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: true,
            });
            return (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: isMine ? 'flex-end' : 'flex-start',
                }}
              >
                <div
                  style={{
                    maxWidth: '82%',
                    padding: '8px 12px',
                    borderRadius: 14,
                    background: isMine ? '#4f46e5' : 'rgba(30,41,59,0.9)',
                    border: isMine ? 'none' : '1px solid rgba(255,255,255,0.08)',
                    color: '#f8fafc',
                    fontSize: 12,
                  }}
                >
                  {!isMine && (
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        color: '#a5b4fc',
                        marginBottom: 2,
                      }}
                    >
                      {m.senderName || m.staffName}
                    </div>
                  )}
                  <div style={{ lineHeight: 1.4, whiteSpace: 'pre-wrap' }}>{m.message}</div>
                  <div
                    style={{
                      fontSize: 9,
                      color: isMine ? '#c7d2fe' : '#94a3b8',
                      textAlign: 'right',
                      marginTop: 3,
                    }}
                  >
                    {timeStr}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Quick Replies */}
      <div
        style={{
          display: 'flex',
          gap: 6,
          padding: '6px 10px',
          overflowX: 'auto',
          borderTop: '1px solid rgba(255,255,255,0.06)',
          background: 'rgba(15,23,42,0.5)',
        }}
      >
        {quickReplies.map((qr) => (
          <button
            key={qr}
            type="button"
            disabled={sending}
            onClick={() => handleSend(qr)}
            style={{
              padding: '5px 9px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.1)',
              background: 'rgba(255,255,255,0.04)',
              color: '#cbd5e1',
              fontSize: 10,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {qr}
          </button>
        ))}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        style={{
          display: 'flex',
          gap: 8,
          padding: 8,
          background: 'rgba(15,23,42,0.8)',
          borderTop: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Reply to Captain / Team..."
          style={{
            flex: 1,
            padding: '9px 12px',
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.1)',
            background: '#050814',
            color: '#fff',
            fontSize: 12,
            outline: 'none',
          }}
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          style={{
            padding: '9px 12px',
            borderRadius: 10,
            border: 'none',
            background: '#4f46e5',
            color: '#fff',
            cursor: 'pointer',
            opacity: sending || !text.trim() ? 0.5 : 1,
          }}
        >
          {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
        </button>
      </form>
    </div>
  );
}
