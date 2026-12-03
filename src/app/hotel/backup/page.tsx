'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, Loader2, RefreshCw, Clock, CheckCircle2, XCircle, HardDrive, Send, AlertCircle } from 'lucide-react';
import { toast, Toaster } from 'sonner';

/**
 * Backups run automatically on the server every night (PostgreSQL → JSON).
 *
 * Owners/admins are sent to Admin → Backup, which has the full controls.
 * Reception staff stay here and get the read-only view their role allows:
 * they can see the backup history and ask an admin to restore one. Creating,
 * downloading and deleting backups stay with the owner/admin — the API
 * enforces that too, this page only reflects it.
 */

interface BackupEntry {
  name: string;
  dateStr: string;
  timeStr: string;
  backupType: string;
  jsonSize: string;
  recordsCount?: number;
  tablesCount?: number;
}

interface RestoreRequest {
  id: string;
  backupName: string | null;
  status: string;
  reason: string;
  requestedBy: string | null;
  approvedBy: string | null;
  rejectedBy: string | null;
  createdAt: string;
  actionedAt: string | null;
}

interface Permissions {
  role: string;
  canCreateBackup: boolean;
  canDownload: boolean;
  canDelete: boolean;
  canRequestRestore: boolean;
  canActionRestoreRequest: boolean;
}

const STATUS_STYLE: Record<string, string> = {
  PENDING: 'text-amber-300 bg-amber-500/10 border-amber-500/20',
  APPROVED: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20',
  REJECTED: 'text-rose-300 bg-rose-500/10 border-rose-500/20',
};

const STATUS_ICON: Record<string, React.ReactNode> = {
  PENDING: <Clock size={12} />,
  APPROVED: <CheckCircle2 size={12} />,
  REJECTED: <XCircle size={12} />,
};

export default function HotelBackupPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [propertyName, setPropertyName] = useState('');
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [requests, setRequests] = useState<RestoreRequest[]>([]);
  const [permissions, setPermissions] = useState<Permissions | null>(null);

  const [selected, setSelected] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/backup');
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setMessage(res.status === 403
          ? 'Backups are managed by the hotel owner or admin. They run automatically every night.'
          : (data?.error || 'Could not open backups. Please try again.'));
        setLoading(false);
        return;
      }

      // Owners/admins get the full admin screen instead of this read-only one.
      if (data?.permissions?.canCreateBackup && data?.property?.code) {
        router.replace(`/${encodeURIComponent(String(data.property.code))}/hoteladmin/backup`);
        return;
      }

      setPropertyName(data?.property?.name || '');
      setLastBackupAt(data?.status?.lastBackupAt || null);
      setBackups(Array.isArray(data?.backups) ? data.backups : []);
      setRequests(Array.isArray(data?.restoreRequests) ? data.restoreRequests : []);
      setPermissions(data?.permissions || null);
      setMessage(null);
    } catch {
      setMessage('Could not open backups. Please check your connection.');
    }
    setLoading(false);
  }, [router]);

  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const submitRequest = async () => {
    if (!selected) { toast.error('Select the backup you need restored'); return; }
    if (!reason.trim()) { toast.error('Add a short reason for the request'); return; }
    setSubmitting(true);
    try {
      const res = await fetch('/api/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request-restore', backupName: selected, reason: reason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        toast.success(data.message || 'Restore request sent');
        setSelected('');
        setReason('');
        load();
      } else {
        toast.error(data?.error || 'Could not send the request');
      }
    } catch {
      toast.error('Could not send the request. Please check your connection.');
    }
    setSubmitting(false);
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <p className="flex items-center gap-2 text-sm text-slate-400">
          <Loader2 size={18} className="animate-spin" /> Opening backups…
        </p>
      </div>
    );
  }

  if (message) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="text-center max-w-md">
          <ShieldCheck size={40} className="mx-auto mb-3 text-emerald-400" />
          <p className="text-sm text-slate-300">{message}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-5">
      <Toaster position="top-right" theme="dark" />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 shrink-0 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
            <ShieldCheck size={20} className="text-emerald-400" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-black text-white truncate">Backup &amp; Restore</h1>
            <p className="text-[11px] text-slate-400 truncate">
              {propertyName || 'This property'} · automatic nightly backup
            </p>
          </div>
        </div>
        <button
          onClick={() => load()}
          className="flex items-center gap-1.5 h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-all">
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {/* Read-only notice: states plainly what this role can and cannot do */}
      <div className="flex items-start gap-2.5 p-3 rounded-xl bg-sky-500/5 border border-sky-500/20">
        <AlertCircle size={15} className="text-sky-400 mt-0.5 shrink-0" />
        <p className="text-[11px] leading-relaxed text-slate-300">
          You can view the backup history and ask the owner or admin to restore a backup.
          Creating, downloading and deleting backups is limited to the hotel owner or admin.
        </p>
      </div>

      {/* Status strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="p-3 rounded-xl bg-white/5 border border-white/5">
          <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Last backup</p>
          <p className="mt-1 text-sm font-bold text-white">
            {lastBackupAt ? new Date(lastBackupAt).toLocaleString() : 'Never'}
          </p>
        </div>
        <div className="p-3 rounded-xl bg-white/5 border border-white/5">
          <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Snapshots kept</p>
          <p className="mt-1 text-sm font-bold text-white">{backups.length}</p>
        </div>
        <div className="col-span-2 sm:col-span-1 p-3 rounded-xl bg-white/5 border border-white/5">
          <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Your requests</p>
          <p className="mt-1 text-sm font-bold text-white">
            {requests.filter((r) => r.status === 'PENDING').length} pending
          </p>
        </div>
      </div>

      {/* Request a restore */}
      {permissions?.canRequestRestore && (
        <div className="p-4 rounded-2xl bg-white/5 border border-white/5 space-y-3">
          <h2 className="text-sm font-black text-white">Request a restore</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="backup-select" className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">Backup</label>
              <select
                id="backup-select"
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
                disabled={backups.length === 0}
                className="w-full h-9 px-3 bg-slate-800/80 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500 disabled:opacity-50">
                <option value="">{backups.length ? 'Select a backup…' : 'No backups available yet'}</option>
                {backups.map((b) => (
                  <option key={b.name} value={b.name}>{b.dateStr} at {b.timeStr} · {b.jsonSize}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="restore-reason" className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">Reason</label>
              <input
                id="restore-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
                placeholder="e.g. bookings deleted by mistake this morning"
                className="w-full h-9 px-3 bg-slate-800/80 border border-slate-700 rounded-xl text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500" />
            </div>
          </div>
          <button
            onClick={submitRequest}
            disabled={submitting || !selected || !reason.trim()}
            className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider transition-all disabled:opacity-50 disabled:cursor-not-allowed">
            {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            {submitting ? 'Sending…' : 'Send request'}
          </button>
        </div>
      )}

      {/* My requests */}
      <div className="rounded-2xl bg-white/5 border border-white/5 overflow-hidden">
        <div className="px-4 py-3 border-b border-white/5">
          <h2 className="text-sm font-black text-white">My restore requests</h2>
        </div>
        {requests.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-slate-500">You have not requested any restores.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left">
              <thead>
                <tr className="bg-white/5 border-b border-white/5">
                  <th className="px-4 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500">Backup</th>
                  <th className="px-4 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500">Reason</th>
                  <th className="px-4 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500">Requested</th>
                  <th className="px-4 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500">Status</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id} className="border-b border-white/5 last:border-0 hover:bg-white/5 transition-colors">
                    <td className="px-4 py-2.5 text-xs text-slate-300 font-mono">{r.backupName || '—'}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-400 max-w-[220px] truncate" title={r.reason}>{r.reason}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-400 whitespace-nowrap">{new Date(r.createdAt).toLocaleDateString()}</td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-black uppercase tracking-wider ${STATUS_STYLE[r.status] || STATUS_STYLE.PENDING}`}>
                        {STATUS_ICON[r.status]} {r.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Backup history */}
      <div className="rounded-2xl bg-white/5 border border-white/5 overflow-hidden">
        <div className="px-4 py-3 border-b border-white/5 flex items-center gap-2">
          <HardDrive size={14} className="text-slate-400" />
          <h2 className="text-sm font-black text-white">Backup history</h2>
        </div>
        {backups.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-slate-500">No backups have been taken yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left">
              <thead>
                <tr className="bg-white/5 border-b border-white/5">
                  <th className="px-4 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500">Date</th>
                  <th className="px-4 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500">Time</th>
                  <th className="px-4 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500">Type</th>
                  <th className="px-4 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500">Size</th>
                  <th className="px-4 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500">Records</th>
                </tr>
              </thead>
              <tbody>
                {backups.map((b) => (
                  <tr key={b.name} className="border-b border-white/5 last:border-0 hover:bg-white/5 transition-colors">
                    <td className="px-4 py-2.5 text-xs text-white font-bold whitespace-nowrap">{b.dateStr}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-400 whitespace-nowrap">{b.timeStr}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-400">{b.backupType}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-400 whitespace-nowrap">{b.jsonSize}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-400">{b.recordsCount ?? '—'}</td>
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
