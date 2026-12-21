'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Handshake,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  Calendar,
  Percent,
  IndianRupee,
  Phone,
  MapPin,
  Building2,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';

interface AgentRequestItem {
  id: string;
  agentId: string;
  propertyId: string;
  commissionRate: number;
  allowedDaysAhead: number;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'BLOCKED';
  offeredPrice?: number | null;
  note?: string;
  requestedAt: string;
  agent?: {
    id: string;
    name: string;
    companyName?: string | null;
    agentCode: string;
    phone: string;
    email?: string | null;
    city?: string | null;
    commissionRate: number;
  } | null;
}

export default function HotelAgentRequestsPage() {
  const [requests, setRequests] = useState<AgentRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING');
  const [settingsMap, setSettingsMap] = useState<Record<string, { commissionRate: string; allowedDaysAhead: string }>>({});
  const [actionId, setActionId] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/hotel/agent-requests?status=${statusFilter}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setRequests(json.data);
      }
    } catch {
      toast.error('Failed to load agent requests.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleDecision = async (req: AgentRequestItem, action: 'APPROVE' | 'REJECT') => {
    const cfg = settingsMap[req.agentId] || {
      commissionRate: String(req.commissionRate ?? req.agent?.commissionRate ?? 10),
      allowedDaysAhead: String(req.allowedDaysAhead ?? 30),
    };
    setActionId(req.agentId);
    try {
      const res = await fetch('/api/hotel/agent-requests', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId: req.agentId,
          propertyId: req.propertyId,
          action,
          commissionRate: Number(cfg.commissionRate) || 10,
          allowedDaysAhead: parseInt(cfg.allowedDaysAhead, 10) || 30,
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(
          action === 'APPROVE'
            ? `Approved ${req.agent?.name || 'Agent'} (${cfg.commissionRate}% commission, ${cfg.allowedDaysAhead} days calendar)!`
            : 'Request declined.'
        );
        loadRequests();
      } else {
        toast.error(json.message || 'Action failed.');
      }
    } catch {
      toast.error('Network error.');
    } finally {
      setActionId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 p-4 sm:p-6 md:p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <Link
            href="/hotel/agent-bookings"
            className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 flex items-center justify-center text-slate-300 hover:text-white transition shrink-0"
            title="Back to Agent Bookings"
          >
            <ArrowLeft size={17} />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
                <Handshake size={17} />
              </div>
              <h1 className="text-xl font-black text-white tracking-tight">
                Agent Approval Requests
              </h1>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Review agent partnership, commission rate, offered price &amp; calendar visibility requests.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={loadRequests}
            disabled={loading}
            className="h-9 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
          <Link
            href="/hotel/agents"
            className="h-9 px-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center gap-2"
          >
            <Users size={13} />
            <span>Agent Directory</span>
          </Link>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex items-center gap-2 flex-wrap">
        {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusFilter(tab)}
            className={`h-8 px-3.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
              statusFilter === tab
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {tab === 'PENDING' ? 'Pending' : tab === 'APPROVED' ? 'Approved' : tab === 'REJECTED' ? 'Declined' : 'All'}
          </button>
        ))}
      </div>

      {/* Requests List */}
      {loading ? (
        <div className="min-h-[280px] flex flex-col items-center justify-center gap-3 text-slate-400">
          <div className="w-9 h-9 border-4 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold uppercase tracking-widest">Loading Agent Requests...</p>
        </div>
      ) : requests.length === 0 ? (
        <div className="min-h-[280px] flex flex-col items-center justify-center p-8 border border-dashed border-white/10 rounded-3xl text-center bg-[#090e1a]/50">
          <Handshake size={40} className="text-slate-600 mb-2" />
          <h3 className="text-sm font-bold text-white">No {statusFilter.toLowerCase()} agent requests</h3>
          <p className="text-xs text-slate-400 mt-1">
            When travel agents apply for commission &amp; calendar access from /agent-portal, they will appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {requests.map((req) => {
            const cfg = settingsMap[req.agentId] || {
              commissionRate: String(req.commissionRate ?? req.agent?.commissionRate ?? 10),
              allowedDaysAhead: String(req.allowedDaysAhead ?? 30),
            };
            return (
              <div
                key={req.id}
                className="p-5 rounded-2xl bg-[#0c1424] border border-slate-800 space-y-4 shadow-xl"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-black text-white truncate">
                        {req.agent?.name || 'Travel Agent'}
                      </h3>
                      <span className="px-2 py-0.5 rounded-md bg-violet-500/20 border border-violet-500/30 text-[10px] font-mono text-violet-300">
                        {req.agent?.agentCode}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap text-xs text-slate-400 mt-1">
                      {req.agent?.companyName && (
                        <span className="flex items-center gap-1">
                          <Building2 size={12} className="text-slate-500" />
                          {req.agent.companyName}
                        </span>
                      )}
                      {req.agent?.city && (
                        <span className="flex items-center gap-1">
                          <MapPin size={12} className="text-slate-500" />
                          {req.agent.city}
                        </span>
                      )}
                      {req.agent?.phone && (
                        <span className="flex items-center gap-1">
                          <Phone size={12} className="text-slate-500" />
                          {req.agent.phone}
                        </span>
                      )}
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border shrink-0 ${
                      req.approvalStatus === 'APPROVED'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : req.approvalStatus === 'REJECTED'
                          ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {req.approvalStatus}
                  </span>
                </div>

                {/* Offered Price & Agent Note */}
                {(req.offeredPrice || req.note) && (
                  <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 space-y-1.5 text-xs">
                    {req.offeredPrice && (
                      <div className="flex items-center gap-2 text-emerald-300 font-bold">
                        <IndianRupee size={13} />
                        <span>Agent Offered Price: ₹{Number(req.offeredPrice).toLocaleString('en-IN')}</span>
                      </div>
                    )}
                    {req.note && (
                      <p className="text-slate-300">
                        <span className="text-slate-500 font-semibold">Note:</span> {req.note}
                      </p>
                    )}
                  </div>
                )}

                {/* Commission & Calendar Visibility Controls */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1 mb-1">
                      <Percent size={11} /> Commission (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="50"
                      step="0.5"
                      value={cfg.commissionRate}
                      onChange={(e) =>
                        setSettingsMap((prev) => ({
                          ...prev,
                          [req.agentId]: { ...cfg, commissionRate: e.target.value },
                        }))
                      }
                      className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1 mb-1">
                      <Calendar size={11} /> Calendar Visibility
                    </label>
                    <select
                      value={cfg.allowedDaysAhead}
                      onChange={(e) =>
                        setSettingsMap((prev) => ({
                          ...prev,
                          [req.agentId]: { ...cfg, allowedDaysAhead: e.target.value },
                        }))
                      }
                      className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white focus:border-amber-500 focus:outline-none cursor-pointer"
                    >
                      <option value="7">7 Days</option>
                      <option value="15">15 Days</option>
                      <option value="30">30 Days (1 Month)</option>
                      <option value="60">60 Days (2 Months)</option>
                      <option value="90">90 Days (3 Months)</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/5">
                  <span className="text-[10px] text-slate-500 flex items-center gap-1">
                    <Clock size={11} />
                    {new Date(req.requestedAt).toLocaleString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={actionId === req.agentId}
                      onClick={() => handleDecision(req, 'APPROVE')}
                      className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 size={14} />
                      <span>{req.approvalStatus === 'APPROVED' ? 'Update Settings' : 'Approve & Unlock'}</span>
                    </button>
                    {req.approvalStatus !== 'REJECTED' && (
                      <button
                        type="button"
                        disabled={actionId === req.agentId}
                        onClick={() => handleDecision(req, 'REJECT')}
                        className="h-9 px-3.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 text-rose-300 border border-rose-500/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle size={14} />
                        <span>Decline</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
