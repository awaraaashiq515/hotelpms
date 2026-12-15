'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  RefreshCw,
  Key,
  Copy,
  Check,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  SkipForward,
  RotateCcw,
  Plus,
  Save,
  Server,
} from 'lucide-react';

interface TallySettingData {
  id: string;
  propertyId: string;
  companyName: string;
  hasApiKey: boolean;
  agentApiKeyPrefix: string | null;
  b2cMode: 'per_invoice' | 'day_summary';
  syncEnabled: boolean;
  syncStartDate: string | null;
  lastSeenAt: string | null;
  agentVersion: string | null;
  tallyReachable: boolean;
  activeCompany: string | null;
}

interface LedgerMapRow {
  id: string;
  guestflowKey: string;
  tallyLedgerName: string;
  tallyParentGroup: string;
  sacCode: string | null;
  taxType: string | null;
}

interface TallyPostingRow {
  id: string;
  sourceType: string;
  sourceId: string;
  voucherType: string;
  voucherNumber: string;
  voucherDate: string;
  status: string;
  attempts: number;
  tallyVchId: string | null;
  lastError: string | null;
  createdAt: string;
  postedAt: string | null;
}

const STATUS_BADGE: Record<string, string> = {
  pending: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  sending: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  posted: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  failed: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  skipped: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
};

export default function TallySettingsPage() {
  const [tab, setTab] = useState<'settings' | 'logs'>('settings');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [setting, setSetting] = useState<TallySettingData | null>(null);
  const [ledgerMaps, setLedgerMaps] = useState<LedgerMapRow[]>([]);
  const [newApiKey, setNewApiKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [postings, setPostings] = useState<TallyPostingRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({
    pending: 0,
    sending: 0,
    posted: 0,
    failed: 0,
    skipped: 0,
  });
  const [health, setHealth] = useState<any>(null);

  const loadSettings = useCallback(async () => {
    const res = await fetch('/api/hotel/tally/settings');
    const data = await res.json();
    if (data.success && data.data) {
      setSetting(data.data.setting);
      setLedgerMaps(data.data.ledgerMaps || []);
    }
  }, []);

  const loadPostings = useCallback(async () => {
    const res = await fetch(`/api/hotel/tally/postings?status=${encodeURIComponent(statusFilter)}`);
    const data = await res.json();
    if (data.success && data.data) {
      setPostings(data.data.postings || []);
      setCounts(data.data.counts || {});
      setHealth(data.data.health || null);
    }
  }, [statusFilter]);

  useEffect(() => {
    Promise.all([loadSettings(), loadPostings()]).finally(() => setLoading(false));
  }, [loadSettings, loadPostings]);

  const handleSave = async () => {
    if (!setting) return;
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch('/api/hotel/tally/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyName: setting.companyName,
          b2cMode: setting.b2cMode,
          syncEnabled: setting.syncEnabled,
          syncStartDate: setting.syncStartDate || null,
          ledgerMaps,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || 'Failed to save');
      setMessage({ type: 'ok', text: 'Tally settings & ledger mapping saved.' });
      await loadPostings();
    } catch (err: any) {
      setMessage({ type: 'err', text: err?.message || 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateKey = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch('/api/hotel/tally/settings', { method: 'POST', body: '{}' });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || 'Failed to generate key');
      setNewApiKey(data.data.apiKey);
      await loadSettings();
      setMessage({ type: 'ok', text: 'New agent API key generated. Copy it now — it is shown only once.' });
    } catch (err: any) {
      setMessage({ type: 'err', text: err?.message || 'Key generation failed' });
    } finally {
      setSaving(false);
    }
  };

  const handlePostingAction = async (action: string, postingId?: string) => {
    setMessage(null);
    const res = await fetch('/api/hotel/tally/postings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, postingId }),
    });
    const data = await res.json();
    if (data.success) {
      setMessage({ type: 'ok', text: data.message || 'Updated' });
      await loadPostings();
    } else {
      setMessage({ type: 'err', text: data.message || 'Action failed' });
    }
  };

  const copyKey = () => {
    if (!newApiKey) return;
    navigator.clipboard.writeText(newApiKey);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  if (loading) {
    return (
      <div className="p-8 text-slate-400 flex items-center gap-2">
        <RefreshCw className="w-4 h-4 animate-spin" /> Loading TallyPrime Integration...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Server className="w-6 h-6 text-emerald-400" />
            TallyPrime Integration
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Auto-sync hotel invoices, receipts, refunds and credit notes to TallyPrime via the local Windows agent (port 9000).
          </p>
        </div>
        <div className="flex items-center gap-2 bg-slate-900/80 border border-slate-800 rounded-xl p-1">
          <button
            onClick={() => setTab('settings')}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition ${
              tab === 'settings' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Settings & Ledgers
          </button>
          <button
            onClick={() => setTab('logs')}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition flex items-center gap-1.5 ${
              tab === 'logs' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Sync Log
            {counts.failed > 0 && (
              <span className="px-1.5 py-0.5 text-[11px] rounded-full bg-rose-500/20 text-rose-300">
                {counts.failed}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Health / Alert Banner */}
      {(health?.agentOffline || health?.hasFailures) && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-4 flex items-start gap-3 text-rose-200 text-sm">
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-rose-100">Tally Sync Attention Needed</p>
            {health?.agentOffline && (
              <p className="text-rose-200/90 mt-0.5">
                Sync agent has not checked in for over 2 hours. Ensure TallyPrime and the Windows Sync Agent are running.
              </p>
            )}
            {health?.hasFailures && (
              <p className="text-rose-200/90 mt-0.5">
                {counts.failed} posting(s) failed to sync to Tally. Open the Sync Log tab to inspect errors and retry.
              </p>
            )}
          </div>
        </div>
      )}

      {message && (
        <div
          className={`rounded-xl p-3 text-sm border ${
            message.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          {message.text}
        </div>
      )}

      {tab === 'settings' && setting && (
        <div className="space-y-6">
          {/* Status Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400">Agent Status</div>
              <div className="mt-1 flex items-center gap-2 text-sm font-medium text-white">
                {setting.lastSeenAt ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    Last seen {new Date(setting.lastSeenAt).toLocaleString()}
                  </>
                ) : (
                  <>
                    <Clock className="w-4 h-4 text-amber-400" />
                    Never connected
                  </>
                )}
              </div>
            </div>
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400">TallyPrime (localhost:9000)</div>
              <div className="mt-1 flex items-center gap-2 text-sm font-medium text-white">
                {setting.tallyReachable ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    Reachable {setting.activeCompany ? `(${setting.activeCompany})` : ''}
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4 text-slate-500" />
                    Offline / Not detected
                  </>
                )}
              </div>
            </div>
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400">Agent API Key</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-sm font-mono text-slate-200">
                  {setting.hasApiKey ? `${setting.agentApiKeyPrefix}...` : 'Not generated'}
                </span>
                <button
                  onClick={handleGenerateKey}
                  disabled={saving}
                  className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white flex items-center gap-1"
                >
                  <Key className="w-3.5 h-3.5" />
                  {setting.hasApiKey ? 'Rotate Key' : 'Generate Key'}
                </button>
              </div>
            </div>
          </div>

          {/* Newly Generated Key Box */}
          {newApiKey && (
            <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-emerald-200">
                  Copy your Agent API Key (shown once)
                </span>
                <button
                  onClick={copyKey}
                  className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white flex items-center gap-1"
                >
                  {copiedKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey ? 'Copied' : 'Copy'}
                </button>
              </div>
              <code className="block bg-black/50 p-2.5 rounded-lg text-xs text-emerald-300 font-mono break-all">
                {newApiKey}
              </code>
              <p className="text-xs text-slate-300">
                Run the Windows sync agent with:{' '}
                <code className="text-emerald-300">
                  node scripts/tally-agent/index.mjs --api-url=https://YOUR_PMS_URL --api-key={newApiKey}
                </code>
              </p>
            </div>
          )}

          {/* Core Settings */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-white">Company & Sync Configuration</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Exact Tally Company Name</label>
                <input
                  type="text"
                  value={setting.companyName}
                  onChange={(e) => setSetting({ ...setting, companyName: e.target.value })}
                  placeholder="Company name exactly as in TallyPrime"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">B2C Invoice Mode</label>
                <select
                  value={setting.b2cMode}
                  onChange={(e) => setSetting({ ...setting, b2cMode: e.target.value as any })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                >
                  <option value="per_invoice">Per Checkout Invoice</option>
                  <option value="day_summary">Day-End Summary</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Sync Start Date (optional)</label>
                <input
                  type="date"
                  value={setting.syncStartDate ? setting.syncStartDate.slice(0, 10) : ''}
                  onChange={(e) => setSetting({ ...setting, syncStartDate: e.target.value || null })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="flex items-center gap-3 pt-5">
                <input
                  id="tally-sync-enabled"
                  type="checkbox"
                  checked={setting.syncEnabled}
                  onChange={(e) => setSetting({ ...setting, syncEnabled: e.target.checked })}
                  className="w-4 h-4 accent-indigo-600"
                />
                <label htmlFor="tally-sync-enabled" className="text-sm text-white font-medium">
                  Enable Automatic Tally Sync on Checkout
                </label>
              </div>
            </div>
          </div>

          {/* Ledger Mapping */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-white">Ledger Mapping</h2>
                <p className="text-xs text-slate-400">
                  Names must match TallyPrime ledgers exactly (case and spaces). Missing ledgers are auto-created by the agent.
                </p>
              </div>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white flex items-center gap-2 disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2 pr-4">OrderMint Key</th>
                    <th className="py-2 pr-4">Tally Ledger Name</th>
                    <th className="py-2 pr-4">Tally Parent Group</th>
                    <th className="py-2">SAC / Tax</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {ledgerMaps.map((row, idx) => (
                    <tr key={row.id}>
                      <td className="py-2.5 pr-4 font-mono text-xs text-slate-300">{row.guestflowKey}</td>
                      <td className="py-2.5 pr-4">
                        <input
                          type="text"
                          value={row.tallyLedgerName}
                          onChange={(e) => {
                            const next = [...ledgerMaps];
                            next[idx] = { ...row, tallyLedgerName: e.target.value };
                            setLedgerMaps(next);
                          }}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-sm text-white"
                        />
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-300">{row.tallyParentGroup}</td>
                      <td className="py-2.5 text-xs text-slate-400">{row.sacCode || row.taxType || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'logs' && (
        <div className="space-y-4">
          {/* Summary + Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {['all', 'pending', 'sending', 'posted', 'failed', 'skipped'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize border transition ${
                    statusFilter === st
                      ? 'bg-indigo-600 text-white border-indigo-500'
                      : 'bg-slate-900/60 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {st} {st !== 'all' ? `(${counts[st] || 0})` : ''}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => handlePostingAction('create_test_posting')}
                className="px-3 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/30 hover:bg-emerald-600/30 text-xs font-medium text-emerald-300 flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Queue Sandbox Test (1 Apr 2026)
              </button>
              {counts.failed > 0 && (
                <button
                  onClick={() => handlePostingAction('retry_all_failed')}
                  className="px-3 py-1.5 rounded-lg bg-amber-600/20 border border-amber-500/30 hover:bg-amber-600/30 text-xs font-medium text-amber-300 flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retry All Failed
                </button>
              )}
              <button
                onClick={loadPostings}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh
              </button>
            </div>
          </div>

          {/* Postings Table */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-400 bg-slate-950/60 border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4">Voucher No</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Voucher Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Tally Vch ID</th>
                    <th className="py-3 px-4">Error / Attempts</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {postings.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400 text-sm">
                        No Tally postings in this filter yet.
                      </td>
                    </tr>
                  ) : (
                    postings.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-800/30">
                        <td className="py-3 px-4 font-mono text-xs text-white">{p.voucherNumber}</td>
                        <td className="py-3 px-4 text-xs text-slate-300">{p.voucherType}</td>
                        <td className="py-3 px-4 text-xs text-slate-300">
                          {new Date(p.voucherDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-medium border capitalize ${
                              STATUS_BADGE[p.status] || STATUS_BADGE.pending
                            }`}
                          >
                            {p.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-emerald-300">{p.tallyVchId || '—'}</td>
                        <td className="py-3 px-4 text-xs text-rose-300 max-w-xs truncate" title={p.lastError || ''}>
                          {p.lastError ? `${p.lastError} (${p.attempts}/5)` : `${p.attempts} attempt(s)`}
                        </td>
                        <td className="py-3 px-4 text-right space-x-2">
                          {(p.status === 'failed' || p.status === 'skipped') && (
                            <button
                              onClick={() => handlePostingAction('retry', p.id)}
                              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-white inline-flex items-center gap-1"
                            >
                              <RotateCcw className="w-3 h-3" /> Retry
                            </button>
                          )}
                          {(p.status === 'pending' || p.status === 'failed') && (
                            <button
                              onClick={() => handlePostingAction('skip', p.id)}
                              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 inline-flex items-center gap-1"
                            >
                              <SkipForward className="w-3 h-3" /> Skip
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
