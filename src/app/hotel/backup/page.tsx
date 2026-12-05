'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ShieldCheck, Loader2, RefreshCw, Clock, CheckCircle2, XCircle, HardDrive,
  Send, AlertCircle, Download, Laptop, FolderOpen, Upload,
  RotateCcw, Trash2, Archive, ArchiveRestore, CheckSquare, Square, Search,
  ExternalLink,
} from 'lucide-react';
import { toast, Toaster } from 'sonner';

type StorageLocation = 'laptop' | 'custom_folder';
type ActiveTab = 'backup' | 'archive';
type ArchiveType = 'booking' | 'sale' | 'invoice' | 'folio';
type ArchiveScope = 'active' | 'archived';

interface ModuleOption {
  id: string;
  label: string;
  description: string;
}

interface BackupEntry {
  name: string;
  dateStr: string;
  timeStr: string;
  backupType: string;
  location?: string;
  modules?: string[];
  jsonSize: string;
  recordsCount?: number;
  tablesCount?: number;
  status?: string;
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
  canRestore?: boolean;
  canRequestRestore: boolean;
  canActionRestoreRequest: boolean;
  canArchiveRecords?: boolean;
}

interface ArchiveRow {
  id: string;
  label: string;
  status: string | null;
  amount: number | null;
  deletedAt: string | null;
  deletedBy: string | null;
  deleteReason: string | null;
  createdAt: string | null;
}

const STORAGE_OPTIONS: {
  id: StorageLocation;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  {
    id: 'laptop',
    label: 'Local Computer Download',
    subtitle: 'Downloads JSON backup directly to your laptop',
    icon: Laptop,
  },
  {
    id: 'custom_folder',
    label: 'Custom Laptop Folder',
    subtitle: 'Pick a specific folder on your laptop (Chrome/Edge)',
    icon: FolderOpen,
  },
];

const ARCHIVE_TYPES: { key: ArchiveType; label: string }[] = [
  { key: 'booking', label: 'Bookings' },
  { key: 'sale', label: 'POS Sales' },
  { key: 'invoice', label: 'Invoices' },
  { key: 'folio', label: 'Folios' },
];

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

const money = (n: number | null) =>
  n === null || n === undefined ? '—' : '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });

function triggerBrowserDownload(filename: string, content: string) {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

interface DirectoryHandleLike {
  name: string;
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<{
    createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
  }>;
}

export default function HotelBackupPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('backup');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [propertyName, setPropertyName] = useState('');
  const [propertyCode, setPropertyCode] = useState('');
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [requests, setRequests] = useState<RestoreRequest[]>([]);
  const [permissions, setPermissions] = useState<Permissions | null>(null);
  const [availableModules, setAvailableModules] = useState<ModuleOption[]>([]);

  // Backup creation options
  const [backupScope, setBackupScope] = useState<'all' | 'custom'>('all');
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  const [storageLocation, setStorageLocation] = useState<StorageLocation>('laptop');
  const [customDirHandle, setCustomDirHandle] = useState<DirectoryHandleLike | null>(null);
  const [customFolderName, setCustomFolderName] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Restore request / direct restore
  const [selectedBackup, setSelectedBackup] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [deletingName, setDeletingName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Confirmation modal state
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone?: 'emerald' | 'amber' | 'rose';
    onConfirm: () => Promise<void>;
  } | null>(null);

  // Temporary deletion & restoration (Archive) state
  const [archiveType, setArchiveType] = useState<ArchiveType>('booking');
  const [archiveScope, setArchiveScope] = useState<ArchiveScope>('active');
  const [archiveRows, setArchiveRows] = useState<ArchiveRow[]>([]);
  const [archiveCounts, setArchiveCounts] = useState<Record<string, number>>({});
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archiveSelected, setArchiveSelected] = useState<Set<string>>(new Set());
  const [archiveQuery, setArchiveQuery] = useState('');
  const [archiveReason, setArchiveReason] = useState('Temporary cleanup');
  const [archiveDenied, setArchiveDenied] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/backup');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(
          res.status === 403
            ? 'Backups are restricted for your role.'
            : data?.error || 'Could not open backups. Please try again.'
        );
        setLoading(false);
        return;
      }
      setPropertyName(data?.property?.name || '');
      setPropertyCode(data?.property?.code || '');
      setLastBackupAt(data?.status?.lastBackupAt || null);
      setBackups(Array.isArray(data?.backups) ? data.backups : []);
      setRequests(Array.isArray(data?.restoreRequests) ? data.restoreRequests : []);
      setPermissions(data?.permissions || null);
      setAvailableModules(Array.isArray(data?.availableModules) ? data.availableModules : []);
      setMessage(null);
    } catch {
      setMessage('Could not open backups. Please check your connection.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void (async () => { await load(); })();
  }, [load]);

  const loadArchive = useCallback(async (t: ArchiveType, s: ArchiveScope) => {
    setArchiveLoading(true);
    try {
      const res = await fetch(`/api/hotel/archive?type=${t}&scope=${s}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        if (res.status === 403) {
          setArchiveDenied(data?.error || 'Only a hotel owner, admin, or manager can manage temporary deletions.');
        } else {
          toast.error(data?.error || 'Could not load records');
        }
        setArchiveRows([]);
      } else {
        setArchiveDenied(null);
        setArchiveRows(Array.isArray(data.records) ? data.records : []);
        setArchiveCounts(data.counts || {});
      }
    } catch {
      toast.error('Could not load records');
    }
    setArchiveSelected(new Set());
    setArchiveLoading(false);
  }, []);

  useEffect(() => {
    if (activeTab === 'archive') {
      void (async () => { await loadArchive(archiveType, archiveScope); })();
    }
  }, [activeTab, archiveType, archiveScope, loadArchive]);

  const pickLaptopFolder = async () => {
    const picker = (window as unknown as { showDirectoryPicker?: (opts?: { mode?: string }) => Promise<DirectoryHandleLike> }).showDirectoryPicker;
    if (typeof picker !== 'function') {
      toast.info('Your browser does not support folder picking. Backup will download to your Downloads folder.');
      setStorageLocation('laptop');
      return;
    }
    try {
      const dirHandle = await picker({ mode: 'readwrite' });
      setCustomDirHandle(dirHandle);
      setCustomFolderName(dirHandle.name || 'Selected Folder');
      setStorageLocation('custom_folder');
      toast.success(`Selected folder: ${dirHandle.name}`);
    } catch (e: unknown) {
      if ((e as { name?: string })?.name !== 'AbortError') {
        toast.error('Could not access selected folder');
      }
    }
  };

  const toggleModule = (id: string) => {
    setSelectedModules((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
    );
  };

  const runCreateBackup = async () => {
    const modulesToSend = backupScope === 'all' ? ['all'] : selectedModules;
    if (backupScope === 'custom' && modulesToSend.length === 0) {
      toast.error('Select at least one module to back up');
      return;
    }

    setCreating(true);
    try {
      const res = await fetch('/api/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modules: modulesToSend,
          storageLocation,
          includeJson: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        toast.error(data?.error || 'Backup creation failed');
        setCreating(false);
        return;
      }

      const fileName = data.fileName || `${propertyCode || 'hotel'}-${data.backupName || 'backup'}.json`;
      if (data.jsonContent) {
        if (storageLocation === 'custom_folder' && customDirHandle) {
          try {
            const fileHandle = await customDirHandle.getFileHandle(fileName, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(data.jsonContent);
            await writable.close();
            toast.success(`Backup saved to folder "${customFolderName}" (${data.recordsCount ?? 0} records)`);
          } catch {
            triggerBrowserDownload(fileName, data.jsonContent);
            toast.success(`Saved via browser download (${data.recordsCount ?? 0} records)`);
          }
        } else {
          triggerBrowserDownload(fileName, data.jsonContent);
          toast.success(`Backup downloaded to your laptop (${data.recordsCount ?? 0} records)`);
        }
      } else {
        toast.success(`Backup ready (${data.recordsCount ?? 0} records)`);
      }

      await load();
    } catch {
      toast.error('Could not create backup. Please check your connection.');
    }
    setCreating(false);
  };

  const handleCreateClick = () => {
    if (backupScope === 'custom' && selectedModules.length === 0) {
      toast.error('Please select at least one module to back up');
      return;
    }
    const moduleSummary =
      backupScope === 'all'
        ? 'Complete Hotel Data (all modules)'
        : availableModules
            .filter((m) => selectedModules.includes(m.id))
            .map((m) => m.label)
            .join(', ');
    const storageSummary =
      storageLocation === 'custom_folder' && customFolderName
        ? `Custom Laptop Folder: ${customFolderName}`
        : STORAGE_OPTIONS.find((s) => s.id === storageLocation)?.label || storageLocation;

    setConfirmState({
      title: 'Confirm Backup Creation',
      description: `Create backup for "${moduleSummary}" and store via "${storageSummary}"?`,
      confirmLabel: 'Create Backup',
      tone: 'emerald',
      onConfirm: runCreateBackup,
    });
  };

  const handleDownloadFromHistory = async (backupName: string) => {
    try {
      const url = `/api/backup/download?name=${encodeURIComponent(backupName)}`;
      const res = await fetch(url);
      if (!res.ok) {
        toast.error('Could not download backup file');
        return;
      }
      const text = await res.text();
      if (storageLocation === 'custom_folder' && customDirHandle) {
        try {
          const fname = `${propertyCode || 'hotel'}-${backupName}.json`;
          const fh = await customDirHandle.getFileHandle(fname, { create: true });
          const w = await fh.createWritable();
          await w.write(text);
          await w.close();
          toast.success(`Saved to folder "${customFolderName}"`);
          return;
        } catch {
          // fall through to browser download
        }
      }
      triggerBrowserDownload(`${propertyCode || 'hotel'}-${backupName}.json`, text);
      toast.success('Backup downloaded to your laptop');
    } catch {
      toast.error('Download failed');
    }
  };

  const handleDirectRestore = async (opts: { backupName?: string; payload?: Record<string, unknown> }) => {
    setRestoring(true);
    try {
      const res = await fetch('/api/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore', ...opts }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        toast.success(`Restored ${data.restoredRecords ?? 0} records across ${data.restoredTables ?? 0} tables`);
        await load();
      } else {
        toast.error(data?.error || 'Restore failed');
      }
    } catch {
      toast.error('Restore failed. Please check your connection.');
    }
    setRestoring(false);
  };

  const handleUploadRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (parsed?.format !== 'ordermint-property-backup' || !parsed?.data) {
        toast.error('Selected file is not a valid OrderMint PMS backup JSON');
        return;
      }
      setConfirmState({
        title: 'Confirm Backup Restore from File',
        description: `Restore ${parsed.records ?? 'all'} records (${parsed.tables ?? '?'} tables) from "${file.name}" created on ${parsed.createdAt ? new Date(parsed.createdAt).toLocaleString() : 'unknown date'}?`,
        confirmLabel: 'Restore Backup',
        tone: 'amber',
        onConfirm: () => handleDirectRestore({ payload: parsed }),
      });
    } catch {
      toast.error('Could not read backup JSON file');
    }
  };

  const handleDeleteBackup = async (name: string) => {
    setDeletingName(name);
    try {
      const res = await fetch(`/api/backup?name=${encodeURIComponent(name)}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        toast.success('Backup deleted');
        await load();
      } else {
        toast.error(data?.error || 'Could not delete backup');
      }
    } catch {
      toast.error('Delete failed');
    }
    setDeletingName(null);
  };

  const submitRestoreRequest = async () => {
    if (!selectedBackup) { toast.error('Select the backup you need restored'); return; }
    if (!reason.trim()) { toast.error('Add a short reason for the request'); return; }
    setSubmitting(true);
    try {
      const res = await fetch('/api/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request-restore', backupName: selectedBackup, reason: reason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        toast.success(data.message || 'Restore request sent');
        setSelectedBackup('');
        setReason('');
        await load();
      } else {
        toast.error(data?.error || 'Could not send the request');
      }
    } catch {
      toast.error('Could not send the request. Please check your connection.');
    }
    setSubmitting(false);
  };

  const handleActionRequest = async (requestId: string, action: 'approve-restore' | 'reject-restore') => {
    try {
      const res = await fetch('/api/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, requestId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        toast.success(data.message || 'Updated');
        await load();
      } else {
        toast.error(data?.error || 'Action failed');
      }
    } catch {
      toast.error('Action failed');
    }
  };

  // Archive helpers
  const visibleArchiveRows = useMemo(() => {
    const q = archiveQuery.trim().toLowerCase();
    if (!q) return archiveRows;
    return archiveRows.filter(
      (r) =>
        r.label.toLowerCase().includes(q) ||
        (r.deleteReason || '').toLowerCase().includes(q) ||
        (r.deletedBy || '').toLowerCase().includes(q)
    );
  }, [archiveRows, archiveQuery]);

  const allArchiveSelected =
    visibleArchiveRows.length > 0 && visibleArchiveRows.every((r) => archiveSelected.has(r.id));

  const toggleArchiveOne = (id: string) =>
    setArchiveSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const runArchiveAction = async (action: 'archive' | 'restore', ids: string[]) => {
    setArchiveBusy(true);
    try {
      const finalReason = archiveReason.trim() || 'Temporary cleanup';
      const res = await fetch('/api/hotel/archive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          type: archiveType,
          ids,
          ...(action === 'archive' ? { reason: finalReason } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        toast.success(data.message || (action === 'archive' ? 'Moved to deleted records' : 'Restored'));
        await loadArchive(archiveType, archiveScope);
      } else {
        toast.error(data?.error || 'Operation failed');
      }
    } catch {
      toast.error('Operation failed');
    }
    setArchiveBusy(false);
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

  const activeStorageLabel =
    storageLocation === 'custom_folder' && customFolderName
      ? `Custom Folder: ${customFolderName}`
      : STORAGE_OPTIONS.find((s) => s.id === storageLocation)?.label || 'Local Computer Download';

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <Toaster position="top-right" theme="dark" />

      {/* Confirmation Dialog */}
      {confirmState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0f172a] border border-white/10 p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-black text-white">{confirmState.title}</h3>
            <p className="text-xs leading-relaxed text-slate-300">{confirmState.description}</p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmState(null)}
                className="h-9 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  const fn = confirmState.onConfirm;
                  setConfirmState(null);
                  await fn();
                }}
                className={`h-9 px-4 rounded-xl text-xs font-bold text-white ${
                  confirmState.tone === 'rose'
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : confirmState.tone === 'amber'
                      ? 'bg-amber-600 hover:bg-amber-500'
                      : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 shrink-0 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
            <ShieldCheck size={20} className="text-emerald-400" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-black text-white truncate">Backup &amp; Restore</h1>
              {permissions?.role && (
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300">
                  {permissions.role}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              {propertyName || 'This property'} · Download to laptop, choose modules &amp; manage recovery
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => (activeTab === 'backup' ? load() : loadArchive(archiveType, archiveScope))}
            className="flex items-center gap-1.5 h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-all"
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {/* Tabs: Backup Management vs Temporary Data Deletion */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
        <button
          onClick={() => setActiveTab('backup')}
          className={`flex items-center gap-2 h-9 px-4 rounded-xl text-xs font-bold transition-all ${
            activeTab === 'backup'
              ? 'bg-emerald-600 text-white'
              : 'bg-white/5 text-slate-400 hover:text-white'
          }`}
        >
          <HardDrive size={14} /> Backup &amp; Storage
        </button>
        <button
          onClick={() => setActiveTab('archive')}
          className={`flex items-center gap-2 h-9 px-4 rounded-xl text-xs font-bold transition-all ${
            activeTab === 'archive'
              ? 'bg-indigo-600 text-white'
              : 'bg-white/5 text-slate-400 hover:text-white'
          }`}
        >
          <Archive size={14} /> Temporary Deletion &amp; Recovery
        </button>
        <Link
          href="/hotel/deleted-records"
          className="ml-auto flex items-center gap-1.5 text-[11px] font-bold text-slate-400 hover:text-indigo-300"
        >
          Full Deleted Records Page <ExternalLink size={12} />
        </Link>
      </div>

      {activeTab === 'backup' ? (
        <div className="space-y-6">
          {/* Status Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-white/5 border border-white/5">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Selected Storage</p>
              <p className="mt-1 text-sm font-bold text-emerald-300 truncate">{activeStorageLabel}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-white/5 border border-white/5">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Last Backup</p>
              <p className="mt-1 text-sm font-bold text-white">
                {lastBackupAt ? new Date(lastBackupAt).toLocaleString('en-IN') : 'Never'}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-white/5 border border-white/5">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Snapshots Kept</p>
              <p className="mt-1 text-sm font-bold text-white">{backups.length}</p>
            </div>
          </div>

          {/* Step 1 & 2: Data Selection + Storage Location */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Module / Data Selection */}
            <div className="rounded-2xl bg-[#0b1120] border border-white/10 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black text-white">1. Select Data to Back Up</h2>
                  <p className="text-[11px] text-slate-400">Choose complete hotel data or specific modules</p>
                </div>
                <div className="flex items-center gap-1.5 bg-white/5 p-1 rounded-xl">
                  <button
                    onClick={() => setBackupScope('all')}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all ${
                      backupScope === 'all' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Complete Data
                  </button>
                  <button
                    onClick={() => setBackupScope('custom')}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all ${
                      backupScope === 'custom' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Select Modules
                  </button>
                </div>
              </div>

              {backupScope === 'all' ? (
                <div className="p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/20 text-xs text-slate-300">
                  All hotel modules (Bookings, Guests, Folios, Invoices, POS Sales, Rooms, Staff, Inventory &amp; Settings) will be included in the backup.
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">{selectedModules.length} module(s) selected</span>
                    <div className="flex gap-3">
                      <button
                        onClick={() => setSelectedModules(availableModules.map((m) => m.id))}
                        className="text-emerald-400 font-bold hover:underline"
                      >
                        Select All
                      </button>
                      <button
                        onClick={() => setSelectedModules([])}
                        className="text-slate-400 font-bold hover:underline"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {availableModules.map((mod) => {
                      const checked = selectedModules.includes(mod.id);
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => toggleModule(mod.id)}
                          className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-left transition-all ${
                            checked
                              ? 'bg-emerald-500/10 border-emerald-500/40 text-white'
                              : 'bg-white/[0.02] border-white/10 text-slate-400 hover:border-white/20'
                          }`}
                        >
                          {checked ? (
                            <CheckSquare size={15} className="text-emerald-400 shrink-0 mt-0.5" />
                          ) : (
                            <Square size={15} className="text-slate-500 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">{mod.label}</p>
                            <p className="text-[10px] text-slate-400 line-clamp-1">{mod.description}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Storage Location Selection */}
            <div className="rounded-2xl bg-[#0b1120] border border-white/10 p-5 space-y-4">
              <div>
                <h2 className="text-sm font-black text-white">2. Choose Laptop Storage Location</h2>
                <p className="text-[11px] text-slate-400">Backups save directly to your laptop — nothing is stored on cloud/server</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STORAGE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = storageLocation === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        if (opt.id === 'custom_folder') {
                          void pickLaptopFolder();
                        } else {
                          setStorageLocation(opt.id);
                        }
                      }}
                      className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-all ${
                        active
                          ? 'bg-indigo-500/15 border-indigo-500/50 text-white'
                          : 'bg-white/[0.02] border-white/10 text-slate-400 hover:border-white/20'
                      }`}
                    >
                      <Icon size={18} className={active ? 'text-indigo-400 shrink-0 mt-0.5' : 'text-slate-500 shrink-0 mt-0.5'} />
                      <div className="min-w-0">
                        <p className="text-xs font-bold">{opt.label}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          {opt.id === 'custom_folder' && customFolderName ? `Folder: ${customFolderName}` : opt.subtitle}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                <button
                  onClick={handleCreateClick}
                  disabled={creating}
                  className="flex items-center gap-2 h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black transition-all"
                >
                  {creating ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                  {creating ? 'Creating Backup…' : 'Create & Save Backup'}
                </button>

                {permissions?.canRestore && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={handleUploadRestoreFile}
                      className="hidden"
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      disabled={restoring}
                      className="flex items-center gap-2 h-10 px-4 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/30 text-amber-300 text-xs font-bold transition-all"
                    >
                      <Upload size={14} /> Restore from Laptop File
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Backup History */}
          <div className="rounded-2xl bg-[#0b1120] border border-white/10 overflow-hidden">
            <div className="px-4 py-3 border-b border-white/5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HardDrive size={15} className="text-slate-400" />
                <h2 className="text-sm font-black text-white">Backup History</h2>
              </div>
              <span className="text-[10px] text-slate-500 font-bold">{backups.length} available</span>
            </div>
            {backups.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-slate-500">No backups have been created yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="text-[10px] font-black uppercase tracking-wider text-slate-500 border-b border-white/5">
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Time</th>
                      <th className="px-4 py-2.5">Type / Scope</th>
                      <th className="px-4 py-2.5">Location</th>
                      <th className="px-4 py-2.5">Size</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {backups.map((b) => (
                      <tr key={b.name} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-2.5 text-xs font-bold text-white">{b.dateStr}</td>
                        <td className="px-4 py-2.5 text-xs text-slate-300">{b.timeStr}</td>
                        <td className="px-4 py-2.5 text-xs text-slate-300">
                          {b.backupType}
                          {b.modules && !b.modules.includes('all') ? ` (${b.modules.join(', ')})` : ' (All)'}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-400 capitalize">{b.location || 'server'}</td>
                        <td className="px-4 py-2.5 text-xs font-mono text-slate-300">{b.jsonSize}</td>
                        <td className="px-4 py-2.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                            <CheckCircle2 size={10} /> {b.status || 'COMPLETED'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => handleDownloadFromHistory(b.name)}
                              className="h-7 px-2.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 text-[11px] font-bold inline-flex items-center gap-1"
                              title="Download to laptop"
                            >
                              <Download size={12} /> Download
                            </button>
                            {permissions?.canRestore && (
                              <button
                                onClick={() =>
                                  setConfirmState({
                                    title: 'Confirm Backup Restore',
                                    description: `Restore data from snapshot "${b.name}" (${b.dateStr} ${b.timeStr})? Existing records will be updated safely.`,
                                    confirmLabel: 'Restore Snapshot',
                                    tone: 'amber',
                                    onConfirm: () => handleDirectRestore({ backupName: b.name }),
                                  })
                                }
                                className="h-7 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <RotateCcw size={12} /> Restore
                              </button>
                            )}
                            {permissions?.canDelete && (
                              <button
                                onClick={() =>
                                  setConfirmState({
                                    title: 'Delete Backup Snapshot',
                                    description: `Delete snapshot "${b.name}" from server storage?`,
                                    confirmLabel: 'Delete',
                                    tone: 'rose',
                                    onConfirm: () => handleDeleteBackup(b.name),
                                  })
                                }
                                disabled={deletingName === b.name}
                                className="h-7 px-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-[11px] font-bold inline-flex items-center"
                                title="Delete backup"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Restore Requests (Receptionist files requests; Admin approves/rejects) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {permissions?.canRequestRestore && !permissions?.canRestore && (
              <div className="p-4 rounded-2xl bg-[#0b1120] border border-white/10 space-y-3">
                <h2 className="text-sm font-black text-white">Request a Restore from Admin</h2>
                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <label htmlFor="backup-select" className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                      Backup Snapshot
                    </label>
                    <select
                      id="backup-select"
                      value={selectedBackup}
                      onChange={(e) => setSelectedBackup(e.target.value)}
                      disabled={backups.length === 0}
                      className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500/50"
                    >
                      <option value="">{backups.length ? 'Select a backup…' : 'No backups available yet'}</option>
                      {backups.map((b) => (
                        <option key={b.name} value={b.name}>
                          {b.dateStr} · {b.timeStr} ({b.jsonSize})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="restore-reason" className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                      Reason
                    </label>
                    <input
                      id="restore-reason"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="e.g. Guest folio deleted by mistake"
                      maxLength={400}
                      className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-white/10 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500/50"
                    />
                  </div>
                </div>
                <button
                  onClick={() =>
                    setConfirmState({
                      title: 'Confirm Restore Request',
                      description: `Send a restore request for "${selectedBackup}" to the hotel admin?`,
                      confirmLabel: 'Send Request',
                      tone: 'emerald',
                      onConfirm: submitRestoreRequest,
                    })
                  }
                  disabled={submitting || !selectedBackup || !reason.trim()}
                  className="flex items-center gap-2 h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold"
                >
                  {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  Send Restore Request
                </button>
              </div>
            )}

            {requests.length > 0 && (
              <div className={`rounded-2xl bg-[#0b1120] border border-white/10 overflow-hidden ${permissions?.canRestore ? 'lg:col-span-2' : ''}`}>
                <div className="px-4 py-3 border-b border-white/5">
                  <h2 className="text-sm font-black text-white">Restore Requests</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="text-[10px] font-black uppercase tracking-wider text-slate-500 border-b border-white/5">
                        <th className="px-4 py-2.5">Snapshot</th>
                        <th className="px-4 py-2.5">Reason</th>
                        <th className="px-4 py-2.5">Status</th>
                        {permissions?.canActionRestoreRequest && <th className="px-4 py-2.5 text-right">Review</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {requests.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-2.5 text-xs text-slate-300 font-mono">{r.backupName || '—'}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-400">{r.reason}</td>
                          <td className="px-4 py-2.5">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-black ${STATUS_STYLE[r.status] || 'text-slate-300 border-white/10'}`}>
                              {STATUS_ICON[r.status]} {r.status}
                            </span>
                          </td>
                          {permissions?.canActionRestoreRequest && (
                            <td className="px-4 py-2.5 text-right">
                              {r.status === 'PENDING' ? (
                                <div className="inline-flex gap-1.5">
                                  <button
                                    onClick={() => handleActionRequest(r.id, 'approve-restore')}
                                    className="h-7 px-2.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 text-[11px] font-bold"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    onClick={() => handleActionRequest(r.id, 'reject-restore')}
                                    className="h-7 px-2.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 text-[11px] font-bold"
                                  >
                                    Reject
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-500">Reviewed</span>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Temporary Data Deletion & Restoration Section */
        <div className="space-y-5">
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-indigo-500/5 border border-indigo-500/20">
            <AlertCircle size={15} className="text-indigo-400 mt-0.5 shrink-0" />
            <p className="text-[11px] leading-relaxed text-slate-300">
              Temporary deletion uses a secure soft-delete archive — records are never permanently destroyed and can be restored individually or in bulk at any time.
            </p>
          </div>

          {archiveDenied ? (
            <div className="p-6 rounded-2xl bg-[#0b1120] border border-white/10 text-center space-y-2">
              <ShieldCheck size={32} className="mx-auto text-amber-400" />
              <p className="text-xs text-slate-300">{archiveDenied}</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Category + Scope Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {ARCHIVE_TYPES.map((t) => (
                    <button
                      key={t.key}
                      onClick={() => setArchiveType(t.key)}
                      className={`h-9 px-3.5 rounded-xl text-xs font-bold transition-all ${
                        archiveType === t.key
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white/5 text-slate-400 hover:text-white'
                      }`}
                    >
                      {t.label}
                      {typeof archiveCounts[t.key] === 'number' && archiveCounts[t.key] > 0 && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-black/30 text-[10px]">
                          {archiveCounts[t.key]}
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 bg-white/5 p-1 rounded-xl">
                  <button
                    onClick={() => setArchiveScope('active')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      archiveScope === 'active' ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    1. Active (Delete)
                  </button>
                  <button
                    onClick={() => setArchiveScope('archived')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      archiveScope === 'archived' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    2. Deleted / Trash ({Object.values(archiveCounts).reduce((a, b) => a + b, 0)})
                  </button>
                </div>
              </div>

              {/* Search & Bulk Action Bar */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    value={archiveQuery}
                    onChange={(e) => setArchiveQuery(e.target.value)}
                    placeholder="Search records..."
                    className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-900 border border-white/10 text-xs text-white"
                  />
                </div>

                {archiveScope === 'active' && (
                  <input
                    value={archiveReason}
                    onChange={(e) => setArchiveReason(e.target.value)}
                    placeholder="Reason (e.g. Temporary cleanup)"
                    className="flex-1 min-w-[200px] h-9 px-3 rounded-xl bg-slate-900 border border-white/10 text-xs text-white"
                  />
                )}

                {archiveScope === 'archived' ? (
                  <>
                    <button
                      disabled={archiveBusy || archiveSelected.size === 0}
                      onClick={() =>
                        setConfirmState({
                          title: 'Restore Selected Records',
                          description: `Restore ${archiveSelected.size} selected ${archiveType} record(s) back to active data?`,
                          confirmLabel: 'Restore Selected',
                          tone: 'emerald',
                          onConfirm: () => runArchiveAction('restore', [...archiveSelected]),
                        })
                      }
                      className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold"
                    >
                      <ArchiveRestore size={14} /> Restore Selected ({archiveSelected.size})
                    </button>
                    {visibleArchiveRows.length > 0 && (
                      <button
                        disabled={archiveBusy}
                        onClick={() =>
                          setConfirmState({
                            title: 'Restore All Deleted Records',
                            description: `Restore all ${visibleArchiveRows.length} deleted ${archiveType} record(s) back to active data?`,
                            confirmLabel: 'Restore All',
                            tone: 'emerald',
                            onConfirm: () => runArchiveAction('restore', visibleArchiveRows.map((r) => r.id)),
                          })
                        }
                        className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-xs font-bold"
                      >
                        <ArchiveRestore size={14} /> Restore All ({visibleArchiveRows.length})
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      disabled={archiveBusy || archiveSelected.size === 0}
                      onClick={() =>
                        setConfirmState({
                          title: 'Temporarily Delete Selected Records',
                          description: `Move ${archiveSelected.size} selected ${archiveType} record(s) to Deleted Records? You can restore them anytime.`,
                          confirmLabel: 'Move to Deleted',
                          tone: 'rose',
                          onConfirm: () => runArchiveAction('archive', [...archiveSelected]),
                        })
                      }
                      className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white text-xs font-bold"
                    >
                      <Trash2 size={14} /> Delete Selected ({archiveSelected.size})
                    </button>
                    {visibleArchiveRows.length > 0 && (
                      <button
                        disabled={archiveBusy}
                        onClick={() =>
                          setConfirmState({
                            title: 'Temporarily Clear All Eligible Records',
                            description: `Move all ${visibleArchiveRows.length} ${archiveType} record(s) shown here to Deleted Records? Nothing is permanently destroyed and you can restore them anytime.`,
                            confirmLabel: 'Clear All Eligible',
                            tone: 'rose',
                            onConfirm: () => runArchiveAction('archive', visibleArchiveRows.map((r) => r.id)),
                          })
                        }
                        className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/30 text-rose-300 text-xs font-bold"
                      >
                        <Trash2 size={14} /> Clear All ({visibleArchiveRows.length})
                      </button>
                    )}
                  </>
                )}
              </div>

              {/* Records Table */}
              <div className="rounded-2xl bg-[#0b1120] border border-white/10 overflow-hidden">
                {archiveLoading ? (
                  <div className="p-8 text-center text-xs text-slate-400">Loading records…</div>
                ) : visibleArchiveRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    No {archiveScope === 'archived' ? 'deleted' : 'active'} {archiveType} records found.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="text-[10px] font-black uppercase tracking-wider text-slate-500 border-b border-white/5">
                          <th className="px-4 py-2.5 w-10">
                            <input
                              type="checkbox"
                              checked={allArchiveSelected}
                              onChange={() =>
                                setArchiveSelected(
                                  allArchiveSelected ? new Set() : new Set(visibleArchiveRows.map((r) => r.id))
                                )
                              }
                            />
                          </th>
                          <th className="px-4 py-2.5">Record</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5">Amount</th>
                          {archiveScope === 'archived' && <th className="px-4 py-2.5">Reason</th>}
                          <th className="px-4 py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {visibleArchiveRows.map((r) => (
                          <tr key={r.id} className="hover:bg-white/[0.02]">
                            <td className="px-4 py-2.5">
                              <input
                                type="checkbox"
                                checked={archiveSelected.has(r.id)}
                                onChange={() => toggleArchiveOne(r.id)}
                              />
                            </td>
                            <td className="px-4 py-2.5 text-xs font-bold text-white">{r.label}</td>
                            <td className="px-4 py-2.5 text-xs text-slate-400">{r.status || '—'}</td>
                            <td className="px-4 py-2.5 text-xs font-mono text-slate-300">{money(r.amount)}</td>
                            {archiveScope === 'archived' && (
                              <td className="px-4 py-2.5 text-xs text-slate-400">{r.deleteReason || '—'}</td>
                            )}
                            <td className="px-4 py-2.5 text-right">
                              {archiveScope === 'archived' ? (
                                <button
                                  onClick={() =>
                                    setConfirmState({
                                      title: 'Restore Record',
                                      description: `Restore "${r.label}" back to active records?`,
                                      confirmLabel: 'Restore',
                                      tone: 'emerald',
                                      onConfirm: () => runArchiveAction('restore', [r.id]),
                                    })
                                  }
                                  className="h-7 px-2.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 text-[11px] font-bold"
                                >
                                  Restore
                                </button>
                              ) : (
                                <button
                                  disabled={archiveBusy}
                                  onClick={() =>
                                    setConfirmState({
                                      title: 'Temporarily Delete Record',
                                      description: `Move "${r.label}" to Deleted Records?`,
                                      confirmLabel: 'Move to Deleted',
                                      tone: 'rose',
                                      onConfirm: () => runArchiveAction('archive', [r.id]),
                                    })
                                  }
                                  className="h-7 px-2.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 disabled:opacity-40 text-rose-300 text-[11px] font-bold"
                                >
                                  Delete
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
