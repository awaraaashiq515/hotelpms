'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  MessageSquare,
  Save,
  CheckCircle2,
  XCircle,
  Loader2,
  Plus,
  Trash2,
  Building2,
  CreditCard,
  Sliders,
  AlertTriangle,
  Search,
  Edit3,
  Gift,
  RefreshCw,
  FileText,
  Printer,
  QrCode,
  Landmark,
  Eye,
} from 'lucide-react';
import { toast, Toaster } from 'sonner';

type MessageCategory = 'ALL' | 'UTILITY' | 'MARKETING';

interface MessagePack {
  id: string;
  name: string;
  messages: number;
  price: number;
  category?: MessageCategory;
  badge?: string;
}

interface Config {
  quotaEnabled: boolean;
  freeLimit: number;
  pricePerUnit: number;
  categoryRates: {
    utility: number;
    marketing: number;
  };
  minRechargeCount: number;
  lowBalanceThreshold: number;
  packs: MessagePack[];
}

interface OrgRow {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  subscriptionStatus: string;
  freeMessageLimit: number | null;
  freeMessagesUsed: number;
  paidMessageBalance: number;
  totalMessagesSent: number;
  properties?: Array<{
    id: string;
    name: string;
    code: string;
    whatsAppEnabled: boolean;
    whatsAppProvider: string;
  }>;
  categorySummary?: {
    utilityPurchased: number;
    marketingPurchased: number;
    allPurposePurchased: number;
    totalSpent: number;
    rechargeCount: number;
  };
  logSummary?: {
    whatsappSent: number;
    smsSent: number;
    blocked: number;
    failed: number;
  };
  triggers?: Record<string, boolean>;
  recentLogs?: Array<{
    id: string;
    propertyId: string | null;
    channel: string;
    recipient: string;
    status: string;
    creditType: string | null;
    errorMessage: string | null;
    createdAt: string;
  }>;
  quota: {
    freeLimit: number;
    isCustomLimit: boolean;
    freeUsed: number;
    freeRemaining: number;
    paidBalance: number;
    totalRemaining: number;
    totalSent: number;
    isExhausted: boolean;
    isLowBalance: boolean;
  };
}

interface RechargeRow {
  id: string;
  invoiceNo?: string;
  organizationId: string;
  messageCount: number;
  amount: number;
  packName: string | null;
  paymentReference: string | null;
  paymentMode: string;
  status: string;
  adminNotes: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
  organization: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    gstNumber?: string | null;
    address?: string | null;
  };
  requestedByUser?: {
    id: string;
    fullName: string;
    email: string;
  } | null;
  property?: {
    id: string;
    name: string;
    code: string;
  } | null;
}

export default function AdminMessageCreditsPage() {
  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'settings' | 'gateway' | 'approvals' | 'invoices' | 'organizations'>('settings');

  const [config, setConfig] = useState<Config>({
    quotaEnabled: true,
    freeLimit: 100,
    pricePerUnit: 0.5,
    categoryRates: {
      utility: 0.2,
      marketing: 1.0,
    },
    minRechargeCount: 100,
    lowBalanceThreshold: 10,
    packs: [],
  });
  const [razorpayEnabled, setRazorpayEnabled] = useState(true);
  const [razorpayKeyId, setRazorpayKeyId] = useState('');
  const [razorpayKeySecret, setRazorpayKeySecret] = useState('');
  const [razorpaySecretMasked, setRazorpaySecretMasked] = useState('');

  // UPI / Bank Billing Settings
  const [billingForm, setBillingForm] = useState({
    upiId: '',
    upiName: '',
    bankName: '',
    bankAccount: '',
    bankIfsc: '',
    bankSwift: '',
  });
  const [savingBilling, setSavingBilling] = useState(false);

  const [organizations, setOrganizations] = useState<OrgRow[]>([]);
  const [triggerDefs, setTriggerDefs] = useState<Array<{ key: string; label: string; category: string }>>([]);
  const [detailOrg, setDetailOrg] = useState<OrgRow | null>(null);
  const [recharges, setRecharges] = useState<RechargeRow[]>([]);
  const [search, setSearch] = useState('');
  const [rechargeFilter, setRechargeFilter] = useState<'PENDING_APPROVAL' | 'ALL'>('PENDING_APPROVAL');
  const [invoiceModeFilter, setInvoiceModeFilter] = useState<'ALL' | 'RAZORPAY' | 'UPI' | 'BANK' | 'ADMIN_GRANT'>('ALL');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState<RechargeRow | null>(null);

  // Edit Org Modal
  const [editingOrg, setEditingOrg] = useState<OrgRow | null>(null);
  const [orgFreeLimitInput, setOrgFreeLimitInput] = useState<string>('');
  const [orgPaidMode, setOrgPaidMode] = useState<'delta' | 'exact'>('delta');
  const [orgAddCreditsInput, setOrgAddCreditsInput] = useState<string>('0');
  const [orgExactPaidInput, setOrgExactPaidInput] = useState<string>('0');
  const [orgResetFreeUsed, setOrgResetFreeUsed] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [res, billingRes] = await Promise.all([
        fetch('/api/super-admin/message-credits'),
        fetch('/api/super-admin/billing-settings').catch(() => null),
      ]);
      const json = await res.json();
      if (billingRes) {
        const bJson = await billingRes.json().catch(() => null);
        if (bJson?.success && bJson.data) {
          setBillingForm({
            upiId: bJson.data.upiId || '',
            upiName: bJson.data.upiName || '',
            bankName: bJson.data.bankName || '',
            bankAccount: bJson.data.bankAccount || '',
            bankIfsc: bJson.data.bankIfsc || '',
            bankSwift: bJson.data.bankSwift || '',
          });
        }
      }
      if (json.success && json.data) {
        setConfig(json.data.config);
        if (json.data.razorpay) {
          setRazorpayEnabled(Boolean(json.data.razorpay.enabled));
          setRazorpayKeyId(json.data.razorpay.keyId || '');
          setRazorpaySecretMasked(json.data.razorpay.keySecretMasked || '');
          setRazorpayKeySecret('');
        }
        setOrganizations(json.data.organizations || []);
        if (Array.isArray(json.data.triggerDefinitions)) {
          setTriggerDefs(json.data.triggerDefinitions);
        }
        setRecharges(json.data.recharges || []);
      } else {
        toast.error(json.error || 'Failed to load message credit settings');
      }
    } catch {
      toast.error('Network error while loading data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      const res = await fetch('/api/super-admin/message-credits', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...config,
          razorpay: {
            enabled: razorpayEnabled,
            keyId: razorpayKeyId,
            ...(razorpayKeySecret.trim() ? { keySecret: razorpayKeySecret.trim() } : {}),
          },
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success('Free message limits, pricing & Razorpay gateway saved!');
        setConfig(json.data);
        if (json.razorpay) {
          setRazorpayEnabled(Boolean(json.razorpay.enabled));
          setRazorpayKeyId(json.razorpay.keyId || '');
          setRazorpaySecretMasked(json.razorpay.keySecretMasked || '');
          setRazorpayKeySecret('');
        }
      } else {
        toast.error(json.error || 'Failed to save configuration');
      }
    } catch {
      toast.error('Network error while saving');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveBilling = async () => {
    setSavingBilling(true);
    try {
      const res = await fetch('/api/super-admin/billing-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(billingForm),
      });
      const json = await res.json();
      if (json.success) {
        toast.success('UPI & Bank transfer details saved!');
      } else {
        toast.error(json.error || 'Failed to save UPI/Bank settings');
      }
    } catch {
      toast.error('Network error while saving UPI/Bank settings');
    } finally {
      setSavingBilling(false);
    }
  };

  const handleRechargeAction = async (rechargeId: string, action: 'APPROVE_RECHARGE' | 'REJECT_RECHARGE') => {
    let adminNotes: string | undefined;
    if (action === 'REJECT_RECHARGE') {
      const reason = window.prompt('Optional rejection reason:', 'Payment reference not found / invalid');
      if (reason === null) return;
      adminNotes = reason;
    }
    setProcessingId(rechargeId);
    try {
      const res = await fetch('/api/super-admin/message-credits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, rechargeId, adminNotes }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message);
        await loadData();
      } else {
        toast.error(json.error || 'Action failed');
      }
    } catch {
      toast.error('Network error');
    } finally {
      setProcessingId(null);
    }
  };

  const openEditOrg = (org: OrgRow) => {
    setEditingOrg(org);
    setOrgFreeLimitInput(org.freeMessageLimit !== null && org.freeMessageLimit !== undefined ? String(org.freeMessageLimit) : '');
    setOrgPaidMode('delta');
    setOrgAddCreditsInput('0');
    setOrgExactPaidInput(String(org.paidMessageBalance || 0));
    setOrgResetFreeUsed(false);
  };

  const adjustFreeLimit = (delta: number) => {
    if (!editingOrg) return;
    const base = orgFreeLimitInput === '' ? config.freeLimit : Number(orgFreeLimitInput) || 0;
    setOrgFreeLimitInput(String(Math.max(0, base + delta)));
  };

  const adjustPaidCredits = (delta: number) => {
    if (orgPaidMode === 'exact') {
      const cur = Number(orgExactPaidInput) || 0;
      setOrgExactPaidInput(String(Math.max(0, cur + delta)));
    } else {
      const cur = Number(orgAddCreditsInput) || 0;
      setOrgAddCreditsInput(String(cur + delta));
    }
  };

  const handleSaveOrgQuota = async () => {
    if (!editingOrg) return;
    setProcessingId(editingOrg.id);
    try {
      const res = await fetch('/api/super-admin/message-credits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UPDATE_ORG_QUOTA',
          organizationId: editingOrg.id,
          freeMessageLimit: orgFreeLimitInput === '' ? null : Number(orgFreeLimitInput),
          ...(orgPaidMode === 'exact'
            ? { exactPaidBalance: Math.max(0, Math.floor(Number(orgExactPaidInput) || 0)) }
            : { addPaidCredits: Number(orgAddCreditsInput) || 0 }),
          resetFreeUsed: orgResetFreeUsed,
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success('Organization quota updated!');
        setEditingOrg(null);
        await loadData();
      } else {
        toast.error(json.error || 'Update failed');
      }
    } catch {
      toast.error('Network error');
    } finally {
      setProcessingId(null);
    }
  };

  const addPack = () => {
    setConfig((prev) => ({
      ...prev,
      packs: [
        ...prev.packs,
        {
          id: `pack-${Date.now()}`,
          name: 'New Pack',
          messages: 1000,
          price: 399,
          category: 'ALL',
          badge: '',
        },
      ],
    }));
  };

  const updatePack = (index: number, field: keyof MessagePack, value: any) => {
    setConfig((prev) => {
      const updated = [...prev.packs];
      updated[index] = { ...updated[index], [field]: value };
      return { ...prev, packs: updated };
    });
  };

  const removePack = (index: number) => {
    setConfig((prev) => ({
      ...prev,
      packs: prev.packs.filter((_, i) => i !== index),
    }));
  };

  const pendingCount = recharges.filter((r) => r.status === 'PENDING_APPROVAL').length;
  const exhaustedOrgsCount = organizations.filter((o) => o.quota.isExhausted).length;

  const filteredOrgs = organizations.filter(
    (o) =>
      o.name.toLowerCase().includes(search.toLowerCase()) ||
      (o.email || '').toLowerCase().includes(search.toLowerCase())
  );

  const filteredRecharges = recharges.filter((r) =>
    rechargeFilter === 'PENDING_APPROVAL' ? r.status === 'PENDING_APPROVAL' : true
  );

  const approvedRecharges = recharges.filter((r) => r.status === 'APPROVED');
  const razorpayStats = approvedRecharges.filter((r) => r.paymentMode === 'RAZORPAY');
  const upiStats = approvedRecharges.filter((r) => r.paymentMode === 'UPI');
  const bankStats = approvedRecharges.filter((r) => r.paymentMode === 'BANK');
  const totalRevenue = approvedRecharges.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

  const filteredInvoices = recharges.filter((r) => {
    if (invoiceModeFilter !== 'ALL' && r.paymentMode !== invoiceModeFilter) return false;
    if (!invoiceSearch.trim()) return true;
    const q = invoiceSearch.toLowerCase();
    return (
      (r.invoiceNo || '').toLowerCase().includes(q) ||
      r.organization.name.toLowerCase().includes(q) ||
      (r.requestedByUser?.fullName || '').toLowerCase().includes(q) ||
      (r.property?.name || '').toLowerCase().includes(q) ||
      (r.paymentReference || '').toLowerCase().includes(q)
    );
  });

  const renderModeBadge = (mode: string) => {
    if (mode === 'RAZORPAY') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
          <CreditCard size={11} /> Online (Razorpay)
        </span>
      );
    }
    if (mode === 'UPI') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-cyan-100 text-cyan-700 dark:bg-cyan-950/70 dark:text-cyan-300">
          <QrCode size={11} /> UPI QR
        </span>
      );
    }
    if (mode === 'BANK') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
          <Landmark size={11} /> Bank Transfer
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
        <Gift size={11} /> Admin Grant
      </span>
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 size={32} className="animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-20">
      <Toaster richColors position="top-right" />

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 animate-pulse" />
            <span className="text-xs font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest">
              Super Admin · Messaging Billing & Quotas
            </span>
          </div>
          <h1 className="text-2xl md:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            Message Limits & Paid Credits
          </h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">
            Set free message quotas per hotel, configure recharge packs & per-message pricing, and approve top-up payments.
          </p>
        </div>

        <button
          onClick={loadData}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs hover:bg-slate-200 dark:hover:bg-slate-700 transition-all self-start"
        >
          <RefreshCw size={15} />
          Refresh
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-bold text-slate-500 uppercase">Default Free Quota</div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {config.freeLimit.toLocaleString()} msgs
          </div>
          <div className="text-xs text-emerald-600 font-semibold mt-1">
            {config.quotaEnabled ? 'Enforcement Active' : 'Unlimited (Disabled)'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-bold text-slate-500 uppercase">Custom Rate</div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            ₹{config.pricePerUnit.toFixed(2)} / msg
          </div>
          <div className="text-xs text-slate-500 mt-1">Min recharge: {config.minRechargeCount} msgs</div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-bold text-slate-500 uppercase">Pending Approvals</div>
          <div className="text-2xl font-black text-amber-600 mt-1">{pendingCount}</div>
          <div className="text-xs text-slate-500 mt-1">Top-up payments waiting verification</div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-bold text-slate-500 uppercase">Exhausted Hotels</div>
          <div className="text-2xl font-black text-rose-600 mt-1">{exhaustedOrgsCount}</div>
          <div className="text-xs text-slate-500 mt-1">Organizations out of message credits</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setActiveTab('settings')}
          className={`px-5 py-2.5 rounded-2xl text-sm font-bold flex items-center gap-2 transition-all ${activeTab === 'settings'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
        >
          <Sliders size={16} />
          Free Limit & Pricing
        </button>

        <button
          onClick={() => setActiveTab('gateway')}
          className={`px-5 py-2.5 rounded-2xl text-sm font-bold flex items-center gap-2 transition-all ${activeTab === 'gateway'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
        >
          <CreditCard size={16} />
          Payment Gateway
          <span
            className={`px-2 py-0.5 text-[10px] rounded-full font-black ${razorpayEnabled ? 'bg-emerald-500/20 text-emerald-500' : 'bg-slate-500/20 text-slate-400'
              }`}
          >
            {razorpayEnabled ? 'ON' : 'OFF'}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('approvals')}
          className={`px-5 py-2.5 rounded-2xl text-sm font-bold flex items-center gap-2 transition-all ${activeTab === 'approvals'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
        >
          <CreditCard size={16} />
          Recharge Approvals
          {pendingCount > 0 && (
            <span className="px-2 py-0.5 text-[11px] rounded-full bg-amber-500 text-white font-black">
              {pendingCount}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('invoices')}
          className={`px-5 py-2.5 rounded-2xl text-sm font-bold flex items-center gap-2 transition-all ${activeTab === 'invoices'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
        >
          <FileText size={16} />
          Invoices &amp; Payments ({recharges.length})
        </button>

        <button
          onClick={() => setActiveTab('organizations')}
          className={`px-5 py-2.5 rounded-2xl text-sm font-bold flex items-center gap-2 transition-all ${activeTab === 'organizations'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
        >
          <Building2 size={16} />
          Hotel Usage & Custom Limits ({organizations.length})
        </button>
      </div>

      {/* Tab 1: Global Settings & Packs */}
      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Quota Rules */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">Free & Paid Limit Rules</h2>
                <p className="text-xs text-slate-500">Controls how many free messages each organization gets before payment is required.</p>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.quotaEnabled}
                  onChange={(e) => setConfig({ ...config, quotaEnabled: e.target.checked })}
                  className="w-5 h-5 accent-indigo-600 rounded"
                />
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Enforce Quota</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                  Free Messages Limit (Default)
                </label>
                <input
                  type="number"
                  min={0}
                  value={config.freeLimit}
                  onChange={(e) => setConfig({ ...config, freeLimit: Math.max(0, Number(e.target.value)) })}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                  Price Per Message (₹)
                </label>
                <input
                  type="number"
                  step="0.05"
                  min={0.05}
                  value={config.pricePerUnit}
                  onChange={(e) => setConfig({ ...config, pricePerUnit: Math.max(0.05, Number(e.target.value)) })}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                  Min Custom Recharge (Messages)
                </label>
                <input
                  type="number"
                  min={1}
                  value={config.minRechargeCount}
                  onChange={(e) => setConfig({ ...config, minRechargeCount: Math.max(1, Number(e.target.value)) })}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                  Low Balance Alert Threshold
                </label>
                <input
                  type="number"
                  min={0}
                  value={config.lowBalanceThreshold}
                  onChange={(e) => setConfig({ ...config, lowBalanceThreshold: Math.max(0, Number(e.target.value)) })}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {/* Category-wise Per Message Rates */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  Category-Wise Per Message Rates (₹)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Set separate rates for Utility &amp; Marketing messages. Hotels see these rates when buying messages.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Utility (₹/msg)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0.05}
                    value={config.categoryRates?.utility ?? 0.2}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        categoryRates: {
                          ...(config.categoryRates || { utility: 0.2, marketing: 1.0 }),
                          utility: Math.max(0.05, Number(e.target.value)),
                        },
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <span className="text-[10px] text-slate-400">Meta base: ₹0.115</span>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Marketing (₹/msg)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0.05}
                    value={config.categoryRates?.marketing ?? 1.0}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        categoryRates: {
                          ...(config.categoryRates || { utility: 0.2, marketing: 1.0 }),
                          marketing: Math.max(0.05, Number(e.target.value)),
                        },
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <span className="text-[10px] text-slate-400">Meta base: ₹0.8631</span>
                </div>
              </div>
            </div>

            <button
              onClick={handleSaveConfig}
              disabled={savingConfig}
              className="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60"
            >
              {savingConfig ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
              {savingConfig ? 'Saving...' : 'Save Quota & Pricing Settings'}
            </button>
          </div>

          {/* Recharge Packs */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">Paid Message Recharge Packs</h2>
                <p className="text-xs text-slate-500">Hotels can pick any pack to buy messages after their free limit ends.</p>
              </div>
              <button
                onClick={addPack}
                className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center gap-1 hover:bg-emerald-100"
              >
                <Plus size={14} /> Add Pack
              </button>
            </div>

            <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
              {config.packs.map((pack, idx) => (
                <div
                  key={pack.id}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 grid grid-cols-12 gap-2 items-center"
                >
                  <div className="col-span-3">
                    <label className="text-[10px] font-bold text-slate-500 uppercase">Pack Name</label>
                    <input
                      type="text"
                      value={pack.name}
                      onChange={(e) => updatePack(idx, 'name', e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold"
                    />
                  </div>
                  <div className="col-span-3">
                    <label className="text-[10px] font-bold text-slate-500 uppercase">Type</label>
                    <select
                      value={pack.category || 'ALL'}
                      onChange={(e) => updatePack(idx, 'category', e.target.value)}
                      className="w-full px-2 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold"
                    >
                      <option value="ALL">All-Purpose</option>
                      <option value="UTILITY">Utility</option>
                      <option value="MARKETING">Marketing</option>
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className="text-[10px] font-bold text-slate-500 uppercase">Messages</label>
                    <input
                      type="number"
                      min={1}
                      value={pack.messages}
                      onChange={(e) => updatePack(idx, 'messages', Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="text-[10px] font-bold text-slate-500 uppercase">Price (₹)</label>
                    <input
                      type="number"
                      min={1}
                      value={pack.price}
                      onChange={(e) => updatePack(idx, 'price', Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold"
                    />
                  </div>
                  <div className="col-span-2 flex justify-end pt-4">
                    <button
                      onClick={() => removePack(idx)}
                      className="p-2 rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      title="Remove pack"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Payment Gateway (Razorpay + UPI/Bank) */}
      {activeTab === 'gateway' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Razorpay Payment Gateway */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <CreditCard size={18} className="text-indigo-500" /> Razorpay Online Checkout
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Hotels pay online via Cards/UPI/Netbanking and get message credits added automatically.
                </p>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={razorpayEnabled}
                  onChange={(e) => setRazorpayEnabled(e.target.checked)}
                  className="w-5 h-5 accent-indigo-600 rounded"
                />
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {razorpayEnabled ? 'Enabled' : 'Disabled'}
                </span>
              </label>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                  Razorpay Key ID (Public)
                </label>
                <input
                  type="text"
                  placeholder="rzp_test_..."
                  value={razorpayKeyId}
                  onChange={(e) => setRazorpayKeyId(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                  Razorpay Key Secret {razorpaySecretMasked ? `(Saved: ${razorpaySecretMasked})` : ''}
                </label>
                <input
                  type="password"
                  placeholder={razorpaySecretMasked ? 'Leave blank to keep existing secret' : 'Enter Razorpay Key Secret'}
                  value={razorpayKeySecret}
                  onChange={(e) => setRazorpayKeySecret(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <button
              onClick={handleSaveConfig}
              disabled={savingConfig}
              className="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-sm flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {savingConfig ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
              {savingConfig ? 'Saving...' : 'Save Razorpay Gateway'}
            </button>
          </div>

          {/* UPI & Bank Transfer Settings */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-5">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-4">
              <h2 className="text-lg font-black text-slate-900 dark:text-white">UPI QR &amp; Bank Transfer (Manual)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Used when hotels pay via UPI QR or Bank Transfer and submit UTR for your approval.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">UPI ID</label>
                <input
                  type="text"
                  value={billingForm.upiId}
                  onChange={(e) => setBillingForm({ ...billingForm, upiId: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">UPI Display Name</label>
                <input
                  type="text"
                  value={billingForm.upiName}
                  onChange={(e) => setBillingForm({ ...billingForm, upiName: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Bank Name</label>
                <input
                  type="text"
                  value={billingForm.bankName}
                  onChange={(e) => setBillingForm({ ...billingForm, bankName: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Account Number</label>
                <input
                  type="text"
                  value={billingForm.bankAccount}
                  onChange={(e) => setBillingForm({ ...billingForm, bankAccount: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">IFSC Code</label>
                <input
                  type="text"
                  value={billingForm.bankIfsc}
                  onChange={(e) => setBillingForm({ ...billingForm, bankIfsc: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">SWIFT Code</label>
                <input
                  type="text"
                  value={billingForm.bankSwift}
                  onChange={(e) => setBillingForm({ ...billingForm, bankSwift: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono"
                />
              </div>
            </div>

            <button
              onClick={handleSaveBilling}
              disabled={savingBilling}
              className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {savingBilling ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
              {savingBilling ? 'Saving...' : 'Save UPI & Bank Details'}
            </button>
          </div>
        </div>
      )}

      {/* Tab 3: Recharge Approvals */}
      {activeTab === 'approvals' && (
        <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-black text-slate-900 dark:text-white">Message Recharge Payments</h2>
            <div className="flex gap-2">
              <button
                onClick={() => setRechargeFilter('PENDING_APPROVAL')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold ${rechargeFilter === 'PENDING_APPROVAL'
                    ? 'bg-amber-500 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
              >
                Pending ({pendingCount})
              </button>
              <button
                onClick={() => setRechargeFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold ${rechargeFilter === 'ALL'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
              >
                All History ({recharges.length})
              </button>
            </div>
          </div>

          {filteredRecharges.length === 0 ? (
            <div className="py-12 text-center text-slate-500 text-sm">
              No {rechargeFilter === 'PENDING_APPROVAL' ? 'pending' : ''} recharge requests found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500">
                    <th className="py-3 px-3">Organization</th>
                    <th className="py-3 px-3">Pack / Messages</th>
                    <th className="py-3 px-3">Amount</th>
                    <th className="py-3 px-3">UTR / Reference</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRecharges.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900 dark:text-white">{r.organization.name}</div>
                        <div className="text-xs text-slate-500">{r.organization.phone || r.organization.email}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-indigo-600 dark:text-indigo-400">
                          +{r.messageCount.toLocaleString()} msgs
                        </div>
                        <div className="text-xs text-slate-500">{r.packName}</div>
                      </td>
                      <td className="py-3 px-3 font-black text-slate-900 dark:text-white">₹{r.amount}</td>
                      <td className="py-3 px-3">
                        <span className="font-mono text-xs px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                          {r.paymentReference || '—'}
                        </span>
                        <span className="ml-1.5 text-[10px] font-bold text-slate-500">{r.paymentMode}</span>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-black ${r.status === 'APPROVED'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                              : r.status === 'REJECTED'
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400'
                                : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
                            }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-500">
                        {new Date(r.createdAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {r.status === 'PENDING_APPROVAL' ? (
                          <div className="inline-flex gap-2">
                            <button
                              disabled={processingId === r.id}
                              onClick={() => handleRechargeAction(r.id, 'APPROVE_RECHARGE')}
                              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 disabled:opacity-50"
                            >
                              <CheckCircle2 size={14} /> Approve
                            </button>
                            <button
                              disabled={processingId === r.id}
                              onClick={() => handleRechargeAction(r.id, 'REJECT_RECHARGE')}
                              className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1 disabled:opacity-50"
                            >
                              <XCircle size={14} /> Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Invoices & Payment Mode Ledger */}
      {activeTab === 'invoices' && (
        <div className="space-y-6">
          {/* Payment Mode Breakdown */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs font-bold text-indigo-500 uppercase flex items-center gap-1.5">
                <CreditCard size={14} /> Online (Razorpay)
              </div>
              <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                ₹{razorpayStats.reduce((s, r) => s + (Number(r.amount) || 0), 0).toLocaleString('en-IN')}
              </div>
              <div className="text-xs text-slate-500 mt-1">{razorpayStats.length} paid invoices</div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs font-bold text-cyan-500 uppercase flex items-center gap-1.5">
                <QrCode size={14} /> UPI QR Payments
              </div>
              <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                ₹{upiStats.reduce((s, r) => s + (Number(r.amount) || 0), 0).toLocaleString('en-IN')}
              </div>
              <div className="text-xs text-slate-500 mt-1">{upiStats.length} approved invoices</div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs font-bold text-amber-500 uppercase flex items-center gap-1.5">
                <Landmark size={14} /> Bank Transfers
              </div>
              <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                ₹{bankStats.reduce((s, r) => s + (Number(r.amount) || 0), 0).toLocaleString('en-IN')}
              </div>
              <div className="text-xs text-slate-500 mt-1">{bankStats.length} approved invoices</div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs font-bold text-emerald-500 uppercase">Total Message Revenue</div>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                ₹{totalRevenue.toLocaleString('en-IN')}
              </div>
              <div className="text-xs text-slate-500 mt-1">{approvedRecharges.length} total paid invoices</div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { key: 'ALL', label: 'All Modes' },
                    { key: 'RAZORPAY', label: 'Online (Razorpay)' },
                    { key: 'UPI', label: 'UPI QR' },
                    { key: 'BANK', label: 'Bank Transfer' },
                    { key: 'ADMIN_GRANT', label: 'Admin Grant' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.key}
                    onClick={() => setInvoiceModeFilter(m.key)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${invoiceModeFilter === m.key
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-72">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search invoice, hotel, user, UTR..."
                  value={invoiceSearch}
                  onChange={(e) => setInvoiceSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs outline-none"
                />
              </div>
            </div>

            {filteredInvoices.length === 0 ? (
              <div className="py-12 text-center text-slate-500 text-sm">
                No payment invoices match your filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500">
                      <th className="py-3 px-3">Invoice No</th>
                      <th className="py-3 px-3">Hotel / User Name</th>
                      <th className="py-3 px-3">Payment Mode</th>
                      <th className="py-3 px-3">Pack / Credits</th>
                      <th className="py-3 px-3">Amount</th>
                      <th className="py-3 px-3">Ref / Payment ID</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3">Date</th>
                      <th className="py-3 px-3 text-right">Invoice</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-3 font-mono text-xs font-bold text-slate-800 dark:text-slate-200">
                          {inv.invoiceNo || inv.id.slice(-8).toUpperCase()}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-slate-900 dark:text-white">{inv.organization.name}</div>
                          <div className="text-xs text-slate-500">
                            {inv.requestedByUser?.fullName
                              ? `${inv.requestedByUser.fullName}${inv.property?.name ? ` · ${inv.property.name}` : ''}`
                              : inv.property?.name || inv.organization.phone || inv.organization.email || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-3">{renderModeBadge(inv.paymentMode)}</td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-indigo-600 dark:text-indigo-400">
                            +{inv.messageCount.toLocaleString()} msgs
                          </div>
                          <div className="text-xs text-slate-500">{inv.packName || 'Message Credits'}</div>
                        </td>
                        <td className="py-3 px-3 font-black text-slate-900 dark:text-white">₹{inv.amount}</td>
                        <td className="py-3 px-3">
                          <span className="font-mono text-xs px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                            {inv.paymentReference || '—'}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-black ${inv.status === 'APPROVED'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                                : inv.status === 'REJECTED'
                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400'
                                  : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
                              }`}
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap">
                          {new Date(inv.createdAt).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <button
                            onClick={() => setSelectedInvoice(inv)}
                            className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-indigo-600 hover:text-white text-xs font-bold inline-flex items-center gap-1 transition-colors"
                          >
                            <FileText size={13} /> View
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
      )}

      {/* Tab 5: Organizations Usage & Custom Limits */}
      {activeTab === 'organizations' && (
        <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-black text-slate-900 dark:text-white">Organization Message Quotas</h2>
            <div className="relative w-full sm:w-72">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search hotel / organization..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500">
                  <th className="py-3 px-3">Organization &amp; Properties</th>
                  <th className="py-3 px-3">Free Used / Limit</th>
                  <th className="py-3 px-3">Paid &amp; Category Purchased</th>
                  <th className="py-3 px-3">Remaining</th>
                  <th className="py-3 px-3">Sent &amp; Controls</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredOrgs.map((org) => {
                  const catSum = org.categorySummary;
                  const logSum = org.logSummary;
                  const onCount = triggerDefs.length
                    ? triggerDefs.filter((d) => (org.triggers ? org.triggers[d.key] !== false : true)).length
                    : 6;
                  const totalTriggers = triggerDefs.length || 6;
                  return (
                    <tr key={org.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900 dark:text-white">{org.name}</div>
                        <div className="text-xs text-slate-500">{org.email || org.phone || '—'}</div>
                        {org.properties && org.properties.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {org.properties.map((p) => (
                              <span
                                key={p.id}
                                className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold"
                              >
                                {p.name} ({p.code})
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-bold">{org.quota.freeUsed}</span> /{' '}
                        <span className="font-bold text-indigo-600 dark:text-indigo-400">{org.quota.freeLimit}</span>
                        {org.quota.isCustomLimit && (
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-600 font-bold">
                            Custom
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-emerald-600 dark:text-emerald-400">
                          {org.quota.paidBalance.toLocaleString()} bal
                        </div>
                        {catSum && (
                          <div className="flex flex-wrap gap-1 mt-1 text-[10px]">
                            {catSum.utilityPurchased > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-cyan-100 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 font-bold">
                                Utility: {catSum.utilityPurchased.toLocaleString()}
                              </span>
                            )}
                            {catSum.marketingPurchased > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-bold">
                                Mktg: {catSum.marketingPurchased.toLocaleString()}
                              </span>
                            )}
                            {catSum.allPurposePurchased > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold">
                                All: {catSum.allPurposePurchased.toLocaleString()}
                              </span>
                            )}
                            {catSum.totalSpent > 0 && (
                              <span className="text-slate-500 font-semibold">· ₹{catSum.totalSpent.toLocaleString()}</span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 font-black text-slate-900 dark:text-white">
                        {org.quota.totalRemaining.toLocaleString()}
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-slate-700 dark:text-slate-200 font-bold">
                          {org.quota.totalSent.toLocaleString()} sent
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          WA: {logSum?.whatsappSent ?? 0} · SMS: {logSum?.smsSent ?? 0} ·{' '}
                          <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                            {onCount}/{totalTriggers} ON
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        {org.quota.isExhausted ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400">
                            <AlertTriangle size={12} /> Exhausted
                          </span>
                        ) : org.quota.isLowBalance ? (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
                            Low Balance
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                            Active
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => setDetailOrg(org)}
                            className="px-2.5 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-600 hover:text-white text-xs font-bold inline-flex items-center gap-1 transition-colors"
                          >
                            <Eye size={13} /> Details
                          </button>
                          <button
                            onClick={() => openEditOrg(org)}
                            className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-indigo-600 hover:text-white text-xs font-bold inline-flex items-center gap-1 transition-colors"
                          >
                            <Edit3 size={13} /> Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Property & Message Full Details Modal */}
      {detailOrg && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDetailOrg(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-4xl w-full p-6 space-y-5 shadow-2xl max-h-[88vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <div className="text-[11px] font-black uppercase tracking-widest text-indigo-500">
                  Property &amp; Message Full Details
                </div>
                <h3 className="text-xl font-black text-slate-900 dark:text-white mt-0.5">
                  {detailOrg.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {detailOrg.email || '—'} · {detailOrg.phone || '—'} · Plan: {detailOrg.subscriptionStatus}
                </p>
              </div>
              <button
                onClick={() => setDetailOrg(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <XCircle size={22} />
              </button>
            </div>

            {/* Quota & Category Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60">
                <div className="text-[10px] font-bold uppercase text-slate-400">Free Used / Limit</div>
                <div className="text-lg font-black text-slate-900 dark:text-white mt-1">
                  {detailOrg.quota.freeUsed} / {detailOrg.quota.freeLimit}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60">
                <div className="text-[10px] font-bold uppercase text-slate-400">Paid Balance</div>
                <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1">
                  {detailOrg.quota.paidBalance.toLocaleString()} msgs
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60">
                <div className="text-[10px] font-bold uppercase text-slate-400">Total Sent</div>
                <div className="text-lg font-black text-indigo-600 dark:text-indigo-400 mt-1">
                  {detailOrg.quota.totalSent.toLocaleString()}
                </div>
                <div className="text-[10px] text-slate-500">
                  WA: {detailOrg.logSummary?.whatsappSent ?? 0} · SMS: {detailOrg.logSummary?.smsSent ?? 0}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60">
                <div className="text-[10px] font-bold uppercase text-slate-400">Total Spent</div>
                <div className="text-lg font-black text-slate-900 dark:text-white mt-1">
                  ₹{(detailOrg.categorySummary?.totalSpent ?? 0).toLocaleString()}
                </div>
                <div className="text-[10px] text-slate-500">
                  {detailOrg.categorySummary?.rechargeCount ?? 0} recharges
                </div>
              </div>
            </div>

            {/* Category-Wise Purchased Breakdown */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-xs font-black uppercase text-slate-500">Category-Wise Purchased Messages</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <span className="font-bold text-cyan-600 dark:text-cyan-400">Utility Messages</span>
                  <span className="font-black text-slate-900 dark:text-white">
                    {(detailOrg.categorySummary?.utilityPurchased ?? 0).toLocaleString()}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <span className="font-bold text-amber-600 dark:text-amber-400">Marketing Messages</span>
                  <span className="font-black text-slate-900 dark:text-white">
                    {(detailOrg.categorySummary?.marketingPurchased ?? 0).toLocaleString()}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <span className="font-bold text-indigo-600 dark:text-indigo-400">All-Purpose / Grants</span>
                  <span className="font-black text-slate-900 dark:text-white">
                    {(detailOrg.categorySummary?.allPurposePurchased ?? 0).toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {/* Properties & Auto-Send ON/OFF Controls */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="text-xs font-black uppercase text-slate-500">
                  Properties ({detailOrg.properties?.length || 0})
                </div>
                {!detailOrg.properties || detailOrg.properties.length === 0 ? (
                  <div className="text-xs text-slate-400">No properties linked.</div>
                ) : (
                  <div className="space-y-2">
                    {detailOrg.properties.map((p) => (
                      <div
                        key={p.id}
                        className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="font-bold text-slate-900 dark:text-white">{p.name}</div>
                          <div className="text-[11px] text-slate-500">
                            Code: <span className="font-mono">{p.code}</span> · Provider: {p.whatsAppProvider}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${p.whatsAppEnabled
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                              : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                            }`}
                        >
                          {p.whatsAppEnabled ? 'WA ON' : 'WA OFF'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="text-xs font-black uppercase text-slate-500">
                  Hotel Auto-Send Message Controls (ON / OFF)
                </div>
                <div className="space-y-1.5">
                  {triggerDefs.map((def) => {
                    const isOn = detailOrg.triggers ? detailOrg.triggers[def.key] !== false : true;
                    return (
                      <div
                        key={def.key}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-800 dark:text-slate-200">{def.label}</span>
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 font-bold">
                            {def.category}
                          </span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${isOn
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400'
                            }`}
                        >
                          {isOn ? 'ON' : 'OFF'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Recent Message Logs */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="text-xs font-black uppercase text-slate-500">
                  Recent Message Logs (Last 15)
                </div>
                <div className="text-[11px] text-slate-500">
                  Blocked: {detailOrg.logSummary?.blocked ?? 0} · Failed: {detailOrg.logSummary?.failed ?? 0}
                </div>
              </div>
              {!detailOrg.recentLogs || detailOrg.recentLogs.length === 0 ? (
                <div className="text-xs text-slate-400 py-2">No message logs recorded yet.</div>
              ) : (
                <div className="overflow-x-auto max-h-52 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-700 text-[10px] uppercase text-slate-500">
                        <th className="py-2 px-2">Channel</th>
                        <th className="py-2 px-2">Recipient</th>
                        <th className="py-2 px-2">Credit</th>
                        <th className="py-2 px-2">Status</th>
                        <th className="py-2 px-2">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800">
                      {detailOrg.recentLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="py-1.5 px-2 font-bold">{log.channel}</td>
                          <td className="py-1.5 px-2 font-mono">{log.recipient}</td>
                          <td className="py-1.5 px-2">{log.creditType || '—'}</td>
                          <td className="py-1.5 px-2">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black ${log.status === 'SENT'
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                                  : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400'
                                }`}
                            >
                              {log.status}
                            </span>
                          </td>
                          <td className="py-1.5 px-2 text-slate-500">
                            {new Date(log.createdAt).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Invoice View / Print Modal */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <div className="text-[11px] font-black uppercase tracking-widest text-indigo-500">
                  Message Credit Invoice
                </div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white mt-0.5 font-mono">
                  {selectedInvoice.invoiceNo || selectedInvoice.id}
                </h3>
                <p className="text-xs text-slate-500">
                  Issued: {new Date(selectedInvoice.createdAt).toLocaleString('en-IN')}
                </p>
              </div>
              <button
                onClick={() => setSelectedInvoice(null)}
                className="text-slate-400 hover:text-slate-600 print:hidden"
              >
                <XCircle size={20} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 space-y-1">
                <div className="text-[10px] font-bold uppercase text-slate-400">Billed To</div>
                <div className="font-black text-slate-900 dark:text-white text-sm">
                  {selectedInvoice.organization.name}
                </div>
                {selectedInvoice.requestedByUser && (
                  <div className="text-slate-600 dark:text-slate-300">
                    Buyer: <span className="font-bold">{selectedInvoice.requestedByUser.fullName}</span>
                  </div>
                )}
                {selectedInvoice.property && (
                  <div className="text-slate-500">Property: {selectedInvoice.property.name}</div>
                )}
                {selectedInvoice.organization.phone && (
                  <div className="text-slate-500">{selectedInvoice.organization.phone}</div>
                )}
                {selectedInvoice.organization.email && (
                  <div className="text-slate-500">{selectedInvoice.organization.email}</div>
                )}
                {selectedInvoice.organization.gstNumber && (
                  <div className="text-slate-500 font-mono">GSTIN: {selectedInvoice.organization.gstNumber}</div>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 space-y-1.5">
                <div className="text-[10px] font-bold uppercase text-slate-400">Payment Details</div>
                <div>{renderModeBadge(selectedInvoice.paymentMode)}</div>
                <div className="text-slate-500">
                  Ref / ID:{' '}
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200 break-all">
                    {selectedInvoice.paymentReference || '—'}
                  </span>
                </div>
                <div className="text-slate-500">
                  Status: <span className="font-black text-emerald-600 dark:text-emerald-400">{selectedInvoice.status}</span>
                </div>
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden text-xs">
              <div className="bg-slate-50 dark:bg-slate-800 px-4 py-2.5 font-bold text-slate-500 flex justify-between">
                <span>Description</span>
                <span>Amount</span>
              </div>
              <div className="px-4 py-3 flex justify-between items-center">
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {selectedInvoice.packName || 'Message Credits'}
                  </div>
                  <div className="text-slate-500">
                    +{selectedInvoice.messageCount.toLocaleString()} WhatsApp / SMS Credits
                  </div>
                </div>
                <div className="text-base font-black text-slate-900 dark:text-white">
                  ₹{selectedInvoice.amount}
                </div>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/60 px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center">
                <span className="font-black text-slate-700 dark:text-slate-200">Total Paid</span>
                <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                  ₹{selectedInvoice.amount}
                </span>
              </div>
            </div>

            <div className="flex gap-3 pt-1 print:hidden">
              <button
                onClick={() => setSelectedInvoice(null)}
                className="flex-1 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-sm"
              >
                Close
              </button>
              <button
                onClick={() => window.print()}
                className="flex-1 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm flex items-center justify-center gap-2"
              >
                <Printer size={16} /> Print Invoice
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Org Modal */}
      {editingOrg && (() => {
        const nextFreeLimit = orgFreeLimitInput === '' ? config.freeLimit : Math.max(0, Math.floor(Number(orgFreeLimitInput) || 0));
        const nextFreeUsed = orgResetFreeUsed ? 0 : editingOrg.quota.freeUsed;
        const nextFreeRem = Math.max(0, nextFreeLimit - nextFreeUsed);
        const nextPaid = orgPaidMode === 'exact'
          ? Math.max(0, Math.floor(Number(orgExactPaidInput) || 0))
          : Math.max(0, editingOrg.quota.paidBalance + Math.floor(Number(orgAddCreditsInput) || 0));
        const nextTotal = nextFreeRem + nextPaid;

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-5 shadow-2xl max-h-[92vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white">Edit Limits: {editingOrg.name}</h3>
                  <p className="text-xs text-slate-500">
                    Current: {editingOrg.quota.freeUsed}/{editingOrg.quota.freeLimit} Free · {editingOrg.quota.paidBalance} Paid
                  </p>
                </div>
                <button onClick={() => setEditingOrg(null)} className="text-slate-400 hover:text-slate-600">
                  <XCircle size={20} />
                </button>
              </div>

              <div className="space-y-4">
                {/* Free Limit Control */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-black text-slate-700 dark:text-slate-200">
                      Free Messages Limit (Global: {config.freeLimit})
                    </label>
                    <button
                      type="button"
                      onClick={() => setOrgFreeLimitInput('')}
                      className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      Use Global Default
                    </button>
                  </div>

                  <input
                    type="number"
                    min={0}
                    placeholder={`Global default (${config.freeLimit})`}
                    value={orgFreeLimitInput}
                    onChange={(e) => setOrgFreeLimitInput(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold"
                  />

                  <div className="flex flex-wrap gap-1.5">
                    {[-50, -10, +10, +50, +100, +500].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => adjustFreeLimit(d)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${d < 0
                            ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800'
                            : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                          }`}
                      >
                        {d > 0 ? `+${d}` : d}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Paid Credits Control */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-xs font-black text-slate-700 dark:text-slate-200 flex items-center gap-1">
                      <Gift size={13} className="text-emerald-500" /> Paid Message Credits
                    </label>
                    <div className="flex gap-1 bg-slate-200/70 dark:bg-slate-900 p-0.5 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setOrgPaidMode('delta')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${orgPaidMode === 'delta'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 dark:text-slate-400'
                          }`}
                      >
                        Add / Reduce (+/-)
                      </button>
                      <button
                        type="button"
                        onClick={() => setOrgPaidMode('exact')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${orgPaidMode === 'exact'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 dark:text-slate-400'
                          }`}
                      >
                        Set Exact
                      </button>
                    </div>
                  </div>

                  {orgPaidMode === 'delta' ? (
                    <input
                      type="number"
                      value={orgAddCreditsInput}
                      onChange={(e) => setOrgAddCreditsInput(e.target.value)}
                      placeholder="e.g. 500 or -100"
                      className="w-full px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold"
                    />
                  ) : (
                    <input
                      type="number"
                      min={0}
                      value={orgExactPaidInput}
                      onChange={(e) => setOrgExactPaidInput(e.target.value)}
                      placeholder="Exact paid balance"
                      className="w-full px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold"
                    />
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {[-100, -50, +50, +100, +500, +1000].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => adjustPaidCredits(d)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${d < 0
                            ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800'
                            : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                          }`}
                      >
                        {d > 0 ? `+${d}` : d}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={orgResetFreeUsed}
                    onChange={(e) => setOrgResetFreeUsed(e.target.checked)}
                    className="w-4 h-4 accent-indigo-600"
                  />
                  Reset Free Messages Used counter to 0
                </label>

                {/* Before -> After Live Preview */}
                <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/60 grid grid-cols-3 gap-2 text-center text-xs">
                  <div>
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Free Rem</div>
                    <div className="font-black text-slate-900 dark:text-white mt-0.5">
                      {editingOrg.quota.freeRemaining} → <span className="text-indigo-600 dark:text-indigo-400">{nextFreeRem}</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Paid Bal</div>
                    <div className="font-black text-slate-900 dark:text-white mt-0.5">
                      {editingOrg.quota.paidBalance} → <span className="text-emerald-600 dark:text-emerald-400">{nextPaid}</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Total Avail</div>
                    <div className="font-black text-slate-900 dark:text-white mt-0.5">
                      {editingOrg.quota.totalRemaining} → <span className="text-cyan-600 dark:text-cyan-400">{nextTotal}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  onClick={() => setEditingOrg(null)}
                  className="flex-1 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-sm"
                >
                  Cancel
                </button>
                <button
                  disabled={processingId === editingOrg.id}
                  onClick={handleSaveOrgQuota}
                  className="flex-1 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm disabled:opacity-50"
                >
                  {processingId === editingOrg.id ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
