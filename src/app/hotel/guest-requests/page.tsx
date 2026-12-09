'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  RefreshCw,
  Search,
  CheckCircle2,
  Clock,
  Play,
  BedDouble,
  AlertTriangle,
  IndianRupee,
  Trash2,
  ExternalLink,
} from 'lucide-react';
import { toast, Toaster } from 'sonner';

interface GuestRequestItem {
  id: string;
  roomId: string;
  taskType: string;
  priority: string;
  notes: string | null;
  status: string;
  source?: string | null;
  requestedAt: string | null;
  scheduledAt: string | null;
  completedAt: string | null;
  room?: {
    id: string;
    roomNumber: string;
    roomType?: { name: string } | null;
  } | null;
  activeCheckInId?: string | null;
  activeFolioId?: string | null;
  billedTxn?: {
    id: string;
    folioId: string;
    description: string;
    debitAmount: number;
  } | null;
}

export default function GuestRequestsPage() {
  const [requests, setRequests] = useState<GuestRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'IN_PROGRESS' | 'COMPLETED'>('ALL');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [chargeAmounts, setChargeAmounts] = useState<Record<string, string>>({});
  const [billingId, setBillingId] = useState<string | null>(null);

  const fetchRequests = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch('/api/hotel/housekeeping', { cache: 'no-store' });
      const data = await res.json();
      if (data.success && Array.isArray(data.data?.tasks)) {
        const guestOnly = data.data.tasks
          .filter((t: any) => t.source === 'ROOM_PORTAL' && t.taskType !== 'ROOM_SERVICE')
          .sort(
            (a: any, b: any) =>
              new Date(b.requestedAt || b.scheduledAt || 0).getTime() -
              new Date(a.requestedAt || a.scheduledAt || 0).getTime()
          );
        setRequests(guestOnly);
      }
    } catch {
      if (!silent) toast.error('Failed to load guest requests');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRequests();
    const iv = setInterval(() => fetchRequests(true), 10000);
    return () => clearInterval(iv);
  }, [fetchRequests]);

  const handleUpdateStatus = async (id: string, nextStatus: 'IN_PROGRESS' | 'COMPLETED') => {
    setUpdatingId(id);
    try {
      const res = await fetch('/api/hotel/housekeeping', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status: nextStatus }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(
          nextStatus === 'COMPLETED' ? 'Request marked as Completed!' : 'Request marked In Progress'
        );
        setRequests((prev) => prev.map((r) => (r.id === id ? { ...r, status: nextStatus } : r)));
      } else {
        toast.error(data.message || 'Failed to update status');
      }
    } catch {
      toast.error('Network error updating status');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleAddToBill = async (req: GuestRequestItem) => {
    const rawAmt = Number(chargeAmounts[req.id] || 0);
    if (!Number.isFinite(rawAmt) || rawAmt <= 0) {
      toast.error('Please enter a valid charge amount (₹)');
      return;
    }
    setBillingId(req.id);
    try {
      const desc = req.notes
        ? `Guest Request (${req.taskType}): ${req.notes.slice(0, 80)}`
        : `Guest Request: ${req.taskType}`;
      const res = await fetch('/api/hotel/guest-requests/bill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: req.id,
          roomId: req.roomId,
          amount: rawAmt,
          description: desc,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`₹${rawAmt} added to Room ${req.room?.roomNumber || ''} checkout bill!`);
        setChargeAmounts((prev) => ({ ...prev, [req.id]: '' }));
        fetchRequests(true);
      } else {
        toast.error(data.message || 'Failed to add charge to bill');
      }
    } catch {
      toast.error('Network error adding charge');
    } finally {
      setBillingId(null);
    }
  };

  const handleRemoveFromBill = async (req: GuestRequestItem) => {
    if (!req.billedTxn) return;
    setBillingId(req.id);
    try {
      const res = await fetch(
        `/api/hotel/guest-requests/bill?transactionId=${encodeURIComponent(req.billedTxn.id)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (data.success) {
        toast.success(`Charge removed from Room ${req.room?.roomNumber || ''} checkout bill!`);
        fetchRequests(true);
      } else {
        toast.error(data.message || 'Failed to remove charge');
      }
    } catch {
      toast.error('Network error removing charge');
    } finally {
      setBillingId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      const matchStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'COMPLETED'
          ? r.status === 'COMPLETED' || r.status === 'DONE'
          : r.status === statusFilter);
      const matchSearch =
        !q ||
        (r.room?.roomNumber || '').toLowerCase().includes(q) ||
        (r.taskType || '').toLowerCase().includes(q) ||
        (r.notes || '').toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [requests, statusFilter, searchQuery]);

  const pendingCount = requests.filter((r) => r.status === 'PENDING').length;
  const inProgressCount = requests.filter((r) => r.status === 'IN_PROGRESS').length;
  const completedCount = requests.filter((r) => r.status === 'COMPLETED' || r.status === 'DONE').length;

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 p-4 sm:p-6 space-y-5">
      <Toaster richColors position="top-right" theme="dark" />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-900/70 border border-slate-800 rounded-2xl p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300">
            <Sparkles size={22} />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
              <span>Guest Room Requests</span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                LIVE ROOM PORTAL
              </span>
            </h1>
            <p className="text-xs text-slate-400">
              All housekeeping, blower/heater, towel, toiletry &amp; custom item requests from guest rooms
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => fetchRequests()}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-slate-900/60 border border-amber-500/25 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Pending Requests</div>
            <div className="text-2xl font-black text-amber-400 mt-1">{pendingCount}</div>
          </div>
          <Clock size={20} className="text-amber-400" />
        </div>
        <div className="bg-slate-900/60 border border-cyan-500/25 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">In Progress</div>
            <div className="text-2xl font-black text-cyan-400 mt-1">{inProgressCount}</div>
          </div>
          <Play size={20} className="text-cyan-400" />
        </div>
        <div className="bg-slate-900/60 border border-emerald-500/25 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Completed</div>
            <div className="text-2xl font-black text-emerald-400 mt-1">{completedCount}</div>
          </div>
          <CheckCircle2 size={20} className="text-emerald-400" />
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2 flex-wrap">
          {(['ALL', 'PENDING', 'IN_PROGRESS', 'COMPLETED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                statusFilter === st
                  ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search room #, item, notes..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      {/* Requests List */}
      {loading && requests.length === 0 ? (
        <div className="p-12 text-center text-xs text-slate-400">Loading guest requests...</div>
      ) : filtered.length === 0 ? (
        <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-12 text-center space-y-2">
          <BedDouble size={28} className="mx-auto text-slate-600" />
          <div className="text-sm font-bold text-slate-300">No Guest Requests Found</div>
          <div className="text-xs text-slate-500">
            Requests sent by guests from Room Portal Housekeeping &amp; Laundry will appear here in real time.
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((req) => {
            const isDone = req.status === 'COMPLETED' || req.status === 'DONE';
            const isWorking = req.status === 'IN_PROGRESS';
            return (
              <div
                key={req.id}
                className={`p-4 rounded-2xl border bg-slate-900/70 flex flex-col justify-between gap-3 ${
                  req.priority === 'URGENT' && !isDone
                    ? 'border-rose-500/40'
                    : isDone
                    ? 'border-slate-800 opacity-75'
                    : 'border-emerald-500/30'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 font-black text-xs">
                      Room {req.room?.roomNumber || 'N/A'}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 font-bold text-xs">
                      {req.taskType}
                    </span>
                    {req.priority === 'URGENT' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-black">
                        <AlertTriangle size={10} /> URGENT
                      </span>
                    )}
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                      isDone
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                        : isWorking
                        ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300'
                        : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                    }`}
                  >
                    {req.status}
                  </span>
                </div>

                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-xs text-slate-200 leading-relaxed">
                  {req.notes || `${req.taskType} requested from room portal`}
                </div>

                {/* Add Charge to Checkout Bill / Remove Charge */}
                {req.billedTxn ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3 py-2">
                    <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                      <IndianRupee size={13} />
                      <span>Added to Checkout Bill: ₹{Number(req.billedTxn.debitAmount || 0).toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {req.activeCheckInId && req.activeFolioId && (
                        <Link
                          href={`/hotel/checkout/${req.activeCheckInId}?folioId=${req.activeFolioId}`}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 text-[11px] font-bold flex items-center gap-1"
                        >
                          <span>Checkout Bill</span>
                          <ExternalLink size={10} />
                        </Link>
                      )}
                      <button
                        type="button"
                        disabled={billingId === req.id}
                        onClick={() => handleRemoveFromBill(req)}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        title="Delete this charge from guest bill"
                      >
                        <Trash2 size={11} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ) : req.activeCheckInId && req.activeFolioId ? (
                  <div className="flex items-center gap-2 bg-slate-950/60 border border-slate-800 rounded-xl p-2">
                    <div className="relative flex-1">
                      <IndianRupee size={12} className="absolute left-2.5 top-2.5 text-slate-400" />
                      <input
                        type="number"
                        min={1}
                        placeholder="Charge amount ₹ (e.g. 300)"
                        value={chargeAmounts[req.id] || ''}
                        onChange={(e) =>
                          setChargeAmounts((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        className="w-full pl-7 pr-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none focus:border-amber-500"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={billingId === req.id}
                      onClick={() => handleAddToBill(req)}
                      className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      {billingId === req.id ? 'Adding...' : '+ Add to Bill'}
                    </button>
                    <Link
                      href={`/hotel/checkout/${req.activeCheckInId}?folioId=${req.activeFolioId}`}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
                      title="Open Checkout Bill"
                    >
                      <span>Bill</span>
                      <ExternalLink size={10} />
                    </Link>
                  </div>
                ) : null}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-400">
                    {req.requestedAt
                      ? new Date(req.requestedAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Just now'}
                  </span>

                  {!isDone && (
                    <div className="flex items-center gap-2">
                      {!isWorking && (
                        <button
                          type="button"
                          disabled={updatingId === req.id}
                          onClick={() => handleUpdateStatus(req.id, 'IN_PROGRESS')}
                          className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300 text-xs font-bold cursor-pointer"
                        >
                          Start
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={updatingId === req.id}
                        onClick={() => handleUpdateStatus(req.id, 'COMPLETED')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 size={12} /> Mark Done
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
