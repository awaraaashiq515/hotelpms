'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive, ArchiveRestore, Loader2, RefreshCw, Trash2, ShieldCheck, AlertCircle, Search,
} from 'lucide-react';
import { toast, Toaster } from 'sonner';

/**
 * Deleted Records — temporary deletion with recovery.
 *
 * Nothing on this screen deletes anything permanently. "Archive" stamps a record
 * as deleted so it drops out of every active list and report, and "Restore" puts
 * it back. Both tabs support selecting one record, several, or all of them.
 *
 * Active and archived records are both shown here so a record can be archived
 * and recovered from one place, without the booking/invoice screens having to
 * grow their own archive controls.
 */

type ArchiveType = 'booking' | 'sale' | 'invoice' | 'folio';
type Scope = 'active' | 'archived';

const TYPES: { key: ArchiveType; label: string }[] = [
  { key: 'booking', label: 'Bookings' },
  { key: 'sale', label: 'POS Sales' },
  { key: 'invoice', label: 'Invoices' },
  { key: 'folio', label: 'Folios' },
];

interface Row {
  id: string;
  label: string;
  status: string | null;
  amount: number | null;
  deletedAt: string | null;
  deletedBy: string | null;
  deleteReason: string | null;
  createdAt: string | null;
}

const money = (n: number | null) =>
  n === null || n === undefined ? '—' : '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });

const when = (d: string | null) => (d ? new Date(d).toLocaleString('en-IN') : '—');

export default function DeletedRecordsPage() {
  const [type, setType] = useState<ArchiveType>('booking');
  const [scope, setScope] = useState<Scope>('archived');
  const [rows, setRows] = useState<Row[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [reason, setReason] = useState('');

  const load = useCallback(async (t: ArchiveType, s: Scope) => {
    try {
      const res = await fetch(`/api/hotel/archive?type=${t}&scope=${s}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        if (res.status === 403) {
          setDenied(data?.error || 'You do not have permission to view deleted records.');
        } else {
          toast.error(data?.error || 'Could not load records');
        }
        setRows([]);
      } else {
        setDenied(null);
        setRows(Array.isArray(data.records) ? data.records : []);
        setCounts(data.counts || {});
      }
    } catch {
      toast.error('Could not load records. Please check your connection.');
    }
    setSelected(new Set());
    setLoading(false);
  }, []);

  useEffect(() => { void (async () => { await load(type, scope); })(); }, [load, type, scope]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      r.label.toLowerCase().includes(q) ||
      (r.deleteReason || '').toLowerCase().includes(q) ||
      (r.deletedBy || '').toLowerCase().includes(q));
  }, [rows, query]);

  const allShownSelected = visible.length > 0 && visible.every((r) => selected.has(r.id));

  const toggleOne = (id: string) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const toggleAllShown = () => setSelected((prev) => {
    if (allShownSelected) {
      const next = new Set(prev);
      visible.forEach((r) => next.delete(r.id));
      return next;
    }
    return new Set([...prev, ...visible.map((r) => r.id)]);
  });

  const act = async (action: 'archive' | 'restore', ids: string[]) => {
    if (!ids.length) { toast.error('Select at least one record'); return; }
    if (action === 'archive' && !reason.trim()) {
      toast.error('Add a reason — it is recorded in the audit log');
      return;
    }
    if (action === 'archive' && !confirm(
      `Archive ${ids.length} record(s)? They leave the active lists and reports but are not deleted — you can restore them from this screen.`
    )) return;

    setBusy(true);
    try {
      const res = await fetch('/api/hotel/archive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, type, ids, reason: reason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        toast.success(data.message || 'Done');
        setReason('');
        await load(type, scope);
      } else {
        toast.error(data?.error || 'Could not complete that');
      }
    } catch {
      toast.error('Request failed. Please check your connection.');
    }
    setBusy(false);
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <p className="flex items-center gap-2 text-sm text-slate-400">
          <Loader2 size={18} className="animate-spin" /> Loading records…
        </p>
      </div>
    );
  }

  if (denied) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="text-center max-w-md">
          <ShieldCheck size={40} className="mx-auto mb-3 text-amber-400" />
          <p className="text-sm text-slate-300">{denied}</p>
        </div>
      </div>
    );
  }

  const archivedTotal = TYPES.reduce((n, t) => n + (counts[t.key] || 0), 0);

  return (
    <div className="p-4 sm:p-6 space-y-5">
      <Toaster position="top-right" theme="dark" />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 shrink-0 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
            <Trash2 size={20} className="text-amber-400" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-black text-white truncate">Deleted Records</h1>
            <p className="text-[11px] text-slate-400">
              {archivedTotal} archived record{archivedTotal === 1 ? '' : 's'} · recoverable at any time
            </p>
          </div>
        </div>
        <button
          onClick={() => load(type, scope)}
          className="flex items-center gap-1.5 h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-all">
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      <div className="flex items-start gap-2.5 p-3 rounded-xl bg-sky-500/5 border border-sky-500/20">
        <AlertCircle size={15} className="text-sky-400 mt-0.5 shrink-0" />
        <p className="text-[11px] leading-relaxed text-slate-300">
          Archiving is a temporary delete: the record leaves every active list and report but stays in
          the database and in your backups, and can be restored here. Nothing on this screen deletes
          anything permanently. Archiving a booking also archives its folio, invoices and POS orders,
          and restoring it brings them back together.
        </p>
      </div>

      {/* Record type */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {TYPES.map((t) => (
          <button
            key={t.key}
            onClick={() => { setType(t.key); setLoading(true); }}
            className={`shrink-0 px-3 h-9 rounded-xl text-[10px] font-black uppercase tracking-wider transition-colors ${
              type === t.key ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
            }`}>
            {t.label}
            {counts[t.key] ? <span className="ml-1.5 opacity-80">({counts[t.key]})</span> : null}
          </button>
        ))}
      </div>

      {/* Scope + search */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
        <div className="flex gap-2">
          {(['archived', 'active'] as Scope[]).map((s) => (
            <button
              key={s}
              onClick={() => { setScope(s); setLoading(true); }}
              className={`px-3 h-9 rounded-xl text-[10px] font-black uppercase tracking-wider transition-colors ${
                scope === s ? 'bg-slate-700 text-white' : 'bg-slate-800/60 text-slate-400 hover:bg-slate-700'
              }`}>
              {s === 'archived' ? 'Deleted' : 'Active'}
            </button>
          ))}
        </div>
        <div className="relative flex-1 min-w-0">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by number, reason or who archived it"
            className="w-full h-9 pl-9 pr-3 bg-slate-800/60 border border-slate-700 rounded-xl text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500" />
        </div>
      </div>

      {/* Bulk action bar */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center p-3 rounded-xl bg-white/5 border border-white/5">
        <span className="text-[11px] font-bold text-slate-300 shrink-0">
          {selected.size} selected
        </span>
        {scope === 'active' && (
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            placeholder="Reason (recorded in the audit log)"
            className="flex-1 min-w-0 h-9 px-3 bg-slate-800/80 border border-slate-700 rounded-xl text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500" />
        )}
        <button
          onClick={() => act(scope === 'active' ? 'archive' : 'restore', Array.from(selected))}
          disabled={busy || selected.size === 0}
          className={`flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl text-white text-xs font-black uppercase tracking-wider transition-all disabled:opacity-50 disabled:cursor-not-allowed shrink-0 ${
            scope === 'active' ? 'bg-amber-600 hover:bg-amber-500' : 'bg-emerald-600 hover:bg-emerald-500'
          }`}>
          {busy ? <Loader2 size={14} className="animate-spin" />
            : scope === 'active' ? <Archive size={14} /> : <ArchiveRestore size={14} />}
          {scope === 'active' ? 'Archive selected' : 'Restore selected'}
        </button>
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-white/5 border border-white/5 overflow-hidden">
        {visible.length === 0 ? (
          <p className="px-4 py-10 text-center text-xs text-slate-500">
            {scope === 'archived'
              ? 'Nothing has been archived here.'
              : 'No active records of this type.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left">
              <thead>
                <tr className="bg-white/5 border-b border-white/5">
                  <th className="px-3 py-2 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all shown"
                      checked={allShownSelected}
                      onChange={toggleAllShown}
                      className="h-3.5 w-3.5 accent-amber-500 cursor-pointer" />
                  </th>
                  <th className="px-3 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500">Record</th>
                  <th className="px-3 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500">Status</th>
                  <th className="px-3 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500">Amount</th>
                  {scope === 'archived' ? (
                    <>
                      <th className="px-3 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500">Archived</th>
                      <th className="px-3 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500">By</th>
                      <th className="px-3 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500">Reason</th>
                    </>
                  ) : (
                    <th className="px-3 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500">Created</th>
                  )}
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.id} className="border-b border-white/5 last:border-0 hover:bg-white/5 transition-colors">
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label={`Select ${r.label}`}
                        checked={selected.has(r.id)}
                        onChange={() => toggleOne(r.id)}
                        className="h-3.5 w-3.5 accent-amber-500 cursor-pointer" />
                    </td>
                    <td className="px-3 py-2.5 text-xs font-bold text-white font-mono whitespace-nowrap">{r.label}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-400">{r.status || '—'}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-300 whitespace-nowrap">{money(r.amount)}</td>
                    {scope === 'archived' ? (
                      <>
                        <td className="px-3 py-2.5 text-xs text-slate-400 whitespace-nowrap">{when(r.deletedAt)}</td>
                        <td className="px-3 py-2.5 text-xs text-slate-400">{r.deletedBy || '—'}</td>
                        <td className="px-3 py-2.5 text-xs text-slate-400 max-w-[200px] truncate" title={r.deleteReason || ''}>
                          {r.deleteReason || '—'}
                        </td>
                      </>
                    ) : (
                      <td className="px-3 py-2.5 text-xs text-slate-400 whitespace-nowrap">{when(r.createdAt)}</td>
                    )}
                    <td className="px-3 py-2.5 text-right">
                      <button
                        onClick={() => act(scope === 'active' ? 'archive' : 'restore', [r.id])}
                        disabled={busy}
                        title={scope === 'active' ? 'Archive this record' : 'Restore this record'}
                        className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:text-white hover:bg-white/10 transition-all disabled:opacity-50">
                        {scope === 'active' ? <Archive size={14} /> : <ArchiveRestore size={14} />}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
