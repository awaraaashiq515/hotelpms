'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  MessageSquare,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  XCircle,
  QrCode,
  Landmark,
  Copy,
  Check,
  Send,
  Loader2,
  Sparkles,
  RefreshCw,
  CreditCard,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { loadRazorpayScript } from '@/lib/load-razorpay';

interface QuotaSummary {
  quotaEnabled: boolean;
  freeLimit: number;
  freeUsed: number;
  freeRemaining: number;
  paidBalance: number;
  totalRemaining: number;
  totalSent: number;
  isExhausted: boolean;
  isLowBalance: boolean;
  pricePerUnit: number;
}

type MessageCategory = 'ALL' | 'UTILITY' | 'MARKETING';

interface CategoryRates {
  utility: number;
  marketing: number;
}

interface MessagePack {
  id: string;
  name: string;
  messages: number;
  price: number;
  category?: MessageCategory;
  badge?: string;
}

interface RechargeRecord {
  id: string;
  messageCount: number;
  amount: number;
  packName: string | null;
  paymentReference: string | null;
  paymentMode: string;
  status: string;
  adminNotes: string | null;
  createdAt: string;
}

interface MessageLogRecord {
  id: string;
  channel: string;
  recipient: string;
  status: string;
  creditType: string | null;
  errorMessage: string | null;
  createdAt: string;
}

interface TriggerDefinition {
  key: string;
  label: string;
  description: string;
  category: 'UTILITY' | 'MARKETING';
}

export function MessageCreditsPanel({
  onStatusLoaded,
}: {
  onStatusLoaded?: (quota: QuotaSummary | null) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [quota, setQuota] = useState<QuotaSummary | null>(null);
  const [packs, setPacks] = useState<MessagePack[]>([]);
  const [categoryRates, setCategoryRates] = useState<CategoryRates>({
    utility: 0.2,
    marketing: 1.0,
  });
  const [selectedCategory, setSelectedCategory] = useState<MessageCategory>('ALL');
  const [minRechargeCount, setMinRechargeCount] = useState(100);
  const [paymentSettings, setPaymentSettings] = useState<any>(null);
  const [recharges, setRecharges] = useState<RechargeRecord[]>([]);
  const [logs, setLogs] = useState<MessageLogRecord[]>([]);
  const [triggers, setTriggers] = useState<Record<string, boolean>>({});
  const [triggerDefs, setTriggerDefs] = useState<TriggerDefinition[]>([]);
  const [savingTriggerKey, setSavingTriggerKey] = useState<string | null>(null);
  const [showTriggersModal, setShowTriggersModal] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; type: 'ok' | 'err' } | null>(null);

  const [selectedPackId, setSelectedPackId] = useState<string | 'CUSTOM'>('');
  const [customMessages, setCustomMessages] = useState<number>(500);
  const [paymentMode, setPaymentMode] = useState<'RAZORPAY' | 'UPI' | 'BANK'>('RAZORPAY');
  const [razorpayConfig, setRazorpayConfig] = useState<{ enabled: boolean; keyId: string }>({
    enabled: false,
    keyId: '',
  });
  const [payingRazorpay, setPayingRazorpay] = useState(false);
  const [paymentReference, setPaymentReference] = useState('');
  const [copiedText, setCopiedText] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/hotel/message-credits');
      const json = await res.json();
      if (json.success && json.data) {
        setQuota(json.data.quota);
        onStatusLoaded?.(json.data.quota || null);
        const loadedPacks: MessagePack[] = json.data.config?.packs || [];
        setPacks(loadedPacks);
        if (json.data.config?.categoryRates) {
          setCategoryRates(json.data.config.categoryRates);
        }
        const minCount = json.data.config?.minRechargeCount || 100;
        setMinRechargeCount(minCount);
        setCustomMessages((prev) => Math.max(minCount, prev || 500));
        setPaymentSettings(json.data.paymentSettings);
        const rzp = json.data.razorpay || { enabled: false, keyId: '' };
        setRazorpayConfig(rzp);
        if (!rzp.enabled) {
          setPaymentMode((prev) => (prev === 'RAZORPAY' ? 'UPI' : prev));
        }
        setRecharges(json.data.recharges || []);
        setLogs(json.data.logs || []);
        if (json.data.triggers) {
          setTriggers(json.data.triggers);
        }
        if (Array.isArray(json.data.triggerDefinitions)) {
          setTriggerDefs(json.data.triggerDefinitions);
        }
        if (loadedPacks.length > 0 && !selectedPackId) {
          setSelectedPackId(loadedPacks[0].id);
        }
      } else {
        setFeedback({ text: json.error || 'Failed to load message credits', type: 'err' });
      }
    } catch {
      setFeedback({ text: 'Network error while loading message credits', type: 'err' });
    } finally {
      setLoading(false);
    }
  }, [onStatusLoaded, selectedPackId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeCategoryRate =
    selectedCategory === 'UTILITY'
      ? categoryRates.utility
      : selectedCategory === 'MARKETING'
      ? categoryRates.marketing
      : quota?.pricePerUnit || 0.5;

  const visiblePacks =
    selectedCategory === 'ALL'
      ? packs
      : packs.filter((p) => (p.category || 'ALL') === selectedCategory || (p.category || 'ALL') === 'ALL');

  const selectedPack = packs.find((p) => p.id === selectedPackId);
  const checkoutMessages = selectedPack
    ? selectedPack.messages
    : Math.max(minRechargeCount, customMessages || 0);
  const checkoutAmount = selectedPack
    ? selectedPack.price
    : Math.round(checkoutMessages * activeCategoryRate * 100) / 100;

  const upiId = paymentSettings?.upiId || '';
  const upiName = paymentSettings?.upiName || 'OrderMint';
  const upiUrl = `upi://pay?pa=${upiId}&pn=${encodeURIComponent(upiName)}&am=${checkoutAmount}&cu=INR&tn=${encodeURIComponent(`Msg-${checkoutMessages}`)}`;
  const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(upiUrl)}`;

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(text);
    setTimeout(() => setCopiedText(null), 2000);
  };

  const handleToggleTrigger = async (key: string, nextValue: boolean) => {
    const prevValue = triggers[key] !== false;
    setTriggers((prev) => ({ ...prev, [key]: nextValue }));
    setSavingTriggerKey(key);
    try {
      const res = await fetch('/api/hotel/message-credits', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ triggers: { [key]: nextValue } }),
      });
      const json = await res.json();
      if (json.success) {
        if (json.data) setTriggers(json.data);
        toast.success(nextValue ? 'Message enabled!' : 'Message turned OFF!');
      } else {
        setTriggers((prev) => ({ ...prev, [key]: prevValue }));
        toast.error(json.error || 'Failed to update setting');
      }
    } catch {
      setTriggers((prev) => ({ ...prev, [key]: prevValue }));
      toast.error('Network error while updating setting');
    } finally {
      setSavingTriggerKey(null);
    }
  };

  const handleRazorpayPay = async () => {
    setPayingRazorpay(true);
    setFeedback(null);
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded || !(window as any).Razorpay) {
        const msg = 'Failed to load Razorpay Checkout SDK. Please check your internet connection.';
        setFeedback({ text: msg, type: 'err' });
        toast.error(msg);
        setPayingRazorpay(false);
        return;
      }

      const orderRes = await fetch('/api/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packId: selectedPack ? selectedPack.id : undefined,
          customMessages: selectedPack ? undefined : checkoutMessages,
          category: selectedCategory,
        }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok || !orderData.success || !orderData.order_id) {
        const msg = orderData.error || 'Failed to create Razorpay order.';
        setFeedback({ text: msg, type: 'err' });
        toast.error(msg);
        setPayingRazorpay(false);
        return;
      }

      const options = {
        key: orderData.key_id || razorpayConfig.keyId || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        name: 'OrderMint PMS',
        description: orderData.packName || `${checkoutMessages} Message Credits`,
        order_id: orderData.order_id,
        handler: async (response: any) => {
          try {
            const verifyRes = await fetch('/api/verify-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_signature: response.razorpay_signature,
                packId: selectedPack ? selectedPack.id : undefined,
                customMessages: selectedPack ? undefined : checkoutMessages,
                category: selectedCategory,
              }),
            });
            const verifyData = await verifyRes.json();
            if (verifyRes.ok && verifyData.success) {
              const msg = verifyData.message || 'Payment verified and credits added!';
              setFeedback({ text: msg, type: 'ok' });
              toast.success(msg);
              await loadData();
            } else {
              const msg = verifyData.error || 'Payment verification failed.';
              setFeedback({ text: msg, type: 'err' });
              toast.error(msg);
            }
          } catch {
            const msg = 'Network error while verifying payment.';
            setFeedback({ text: msg, type: 'err' });
            toast.error(msg);
          } finally {
            setPayingRazorpay(false);
          }
        },
        modal: {
          ondismiss: () => {
            setPayingRazorpay(false);
            toast.info('Payment cancelled.');
          },
        },
        theme: { color: '#06b6d4' },
      };

      const rzp = new (window as any).Razorpay(options);
      rzp.on('payment.failed', (resp: any) => {
        setPayingRazorpay(false);
        const msg = resp?.error?.description || 'Payment failed. Please try again.';
        setFeedback({ text: msg, type: 'err' });
        toast.error(msg);
      });
      rzp.open();
    } catch {
      setPayingRazorpay(false);
      const msg = 'Unexpected error initiating Razorpay payment.';
      setFeedback({ text: msg, type: 'err' });
      toast.error(msg);
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentReference.trim() || paymentReference.trim().length < 6) {
      const msg = 'Please enter a valid UTR / Payment Reference (min 6 characters).';
      setFeedback({ text: msg, type: 'err' });
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/hotel/message-credits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packId: selectedPack ? selectedPack.id : null,
          customMessages: selectedPack ? undefined : checkoutMessages,
          category: selectedCategory,
          paymentReference: paymentReference.trim(),
          paymentMode,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setFeedback({ text: json.message, type: 'ok' });
        toast.success(json.message);
        setPaymentReference('');
        await loadData();
      } else {
        setFeedback({ text: json.error || 'Failed to submit payment', type: 'err' });
        toast.error(json.error || 'Failed to submit payment');
      }
    } catch {
      setFeedback({ text: 'Network error while submitting payment', type: 'err' });
      toast.error('Network error while submitting payment');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 size={28} className="animate-spin text-cyan-400" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold ${
            feedback.type === 'ok'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-950/60 border-rose-500/40 text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Exhausted / Low Balance Alert */}
      {quota?.isExhausted && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-rose-950/90 to-red-900/70 border border-red-500/50 flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-red-500/20 text-red-400 flex items-center justify-center shrink-0">
            <AlertOctagon size={20} />
          </div>
          <div>
            <h3 className="text-sm font-black text-white">
              Message Limit Exhausted! WhatsApp &amp; SMS Sending is Paused
            </h3>
            <p className="text-xs text-red-200 mt-1">
              You have used all {quota.freeLimit} free messages and have 0 paid credits left. Select a pack below, pay via UPI/Bank, and submit your UTR reference to unlock messaging.
            </p>
          </div>
        </div>
      )}

      {quota && !quota.isExhausted && quota.isLowBalance && (
        <div className="p-4 rounded-2xl bg-amber-950/60 border border-amber-500/40 flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
            <AlertTriangle size={20} />
          </div>
          <div>
            <h3 className="text-sm font-black text-white">Low Message Balance</h3>
            <p className="text-xs text-amber-200 mt-1">
              Only {quota.totalRemaining} messages remaining. Top up now so guest booking &amp; bill messages are never interrupted.
            </p>
          </div>
        </div>
      )}

      {/* Quota KPIs */}
      {quota && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-slate-950/70 border border-slate-800 p-4 rounded-2xl flex flex-col justify-between min-w-0">
            <div className="text-[11px] font-bold text-slate-400 uppercase truncate">Free Used</div>
            <div className="text-xl font-black text-white mt-1.5">
              {quota.freeUsed.toLocaleString()}{' '}
              <span className="text-xs text-slate-500">/ {quota.freeLimit.toLocaleString()}</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-800 mt-2.5 overflow-hidden">
              <div
                className={`h-full rounded-full ${quota.freeRemaining === 0 ? 'bg-rose-500' : 'bg-cyan-500'}`}
                style={{
                  width: `${quota.freeLimit > 0 ? Math.min(100, (quota.freeUsed / quota.freeLimit) * 100) : 100}%`,
                }}
              />
            </div>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 p-4 rounded-2xl flex flex-col justify-between min-w-0">
            <div className="text-[11px] font-bold text-slate-400 uppercase truncate">Paid Credits</div>
            <div className="text-xl font-black text-emerald-400 mt-1.5">{quota.paidBalance.toLocaleString()}</div>
            <div className="text-[11px] text-slate-500 mt-2 truncate">Never expires</div>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 p-4 rounded-2xl flex flex-col justify-between min-w-0">
            <div className="text-[11px] font-bold text-slate-400 uppercase truncate">Available Now</div>
            <div className={`text-xl font-black mt-1.5 ${quota.isExhausted ? 'text-rose-400' : 'text-white'}`}>
              {quota.totalRemaining.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 mt-2 truncate">
              {quota.quotaEnabled ? 'Free + Paid' : 'Unlimited active'}
            </div>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 p-4 rounded-2xl flex flex-col justify-between min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold text-slate-400 uppercase truncate">Total Sent</span>
              <button
                type="button"
                onClick={loadData}
                className="text-slate-400 hover:text-white shrink-0"
                title="Refresh quota"
              >
                <RefreshCw size={13} />
              </button>
            </div>
            <div className="text-xl font-black text-indigo-400 mt-1.5">{quota.totalSent.toLocaleString()}</div>
            <div className="text-[11px] text-slate-500 mt-2 truncate">WhatsApp + SMS</div>
          </div>
        </div>
      )}

      {/* Messages ON / OFF Button Bar */}
      {triggerDefs.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950/60 border border-slate-800 px-4 py-3 rounded-2xl">
          <div className="text-xs text-slate-400">
            Control which automated WhatsApp / SMS messages are sent to guests &amp; agents.
          </div>
          <button
            type="button"
            onClick={() => setShowTriggersModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-xs font-black transition-all"
          >
            <SlidersHorizontal size={14} />
            Messages ON / OFF
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-black">
              {triggerDefs.filter((d) => triggers[d.key] !== false).length}/{triggerDefs.length} ON
            </span>
          </button>
        </div>
      )}

      {/* Auto-Send Message Controls Modal */}
      {showTriggersModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => setShowTriggersModal(false)}
        >
          <div
            className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-3xl p-6 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <MessageSquare size={16} className="text-cyan-400" /> Messages ON / OFF Controls
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Decide which WhatsApp / SMS messages should be sent automatically. Turned-off messages will not be sent or charged.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTriggersModal(false)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {triggerDefs.map((def) => {
                const isOn = triggers[def.key] !== false;
                const isSaving = savingTriggerKey === def.key;
                return (
                  <div
                    key={def.key}
                    className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition-all ${
                      isOn
                        ? 'bg-slate-950/80 border-slate-800'
                        : 'bg-slate-950/40 border-slate-800/60 opacity-75'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-black text-white">{def.label}</span>
                        <span
                          className={`text-[9px] px-2 py-0.5 rounded-full font-black uppercase ${
                            def.category === 'MARKETING'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-cyan-500/20 text-cyan-300'
                          }`}
                        >
                          {def.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 leading-snug">{def.description}</p>
                    </div>

                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleToggleTrigger(def.key, !isOn)}
                      aria-label={`Toggle ${def.label}`}
                      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-50 ${
                        isOn ? 'bg-emerald-500' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                          isOn ? 'translate-x-5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowTriggersModal(false)}
                className="px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Recharge Section */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 bg-slate-950/60 border border-slate-800 p-5 rounded-2xl space-y-4 min-w-0">
          <div>
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Sparkles size={15} className="text-cyan-400" /> 1. Choose Message Type &amp; Pack
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Select which type of WhatsApp/SMS messages you want to buy, then pick a pack or custom quantity.
            </p>
          </div>

          {/* Message Type / Category Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                {
                  id: 'ALL' as MessageCategory,
                  title: 'All-Purpose',
                  sub: 'Any message',
                  rate: quota?.pricePerUnit || 0.5,
                },
                {
                  id: 'UTILITY' as MessageCategory,
                  title: 'Utility',
                  sub: 'Booking & Bills',
                  rate: categoryRates.utility,
                },
                {
                  id: 'MARKETING' as MessageCategory,
                  title: 'Marketing',
                  sub: 'Offers & Promos',
                  rate: categoryRates.marketing,
                },
              ] as const
            ).map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat.id);
                    const matching = packs.find((p) => (p.category || 'ALL') === cat.id);
                    if (matching) {
                      setSelectedPackId(matching.id);
                    } else if (cat.id !== 'ALL') {
                      setSelectedPackId('CUSTOM');
                    }
                  }}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    active
                      ? 'border-cyan-400 bg-cyan-950/50 ring-1 ring-cyan-400/40'
                      : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                  }`}
                >
                  <div className="text-[11px] font-black text-white truncate">{cat.title}</div>
                  <div className="text-[10px] text-slate-400 truncate">{cat.sub}</div>
                  <div className="text-[11px] font-black text-emerald-400 mt-1">₹{cat.rate.toFixed(2)}/msg</div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {visiblePacks.map((pack) => {
              const active = selectedPackId === pack.id;
              const packCat = pack.category || 'ALL';
              return (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => setSelectedPackId(pack.id)}
                  className={`p-3.5 rounded-2xl border text-left transition-all ${
                    active
                      ? 'border-cyan-400 bg-cyan-950/40 ring-2 ring-cyan-500/30'
                      : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase text-cyan-400 truncate">{pack.name}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {packCat !== 'ALL' && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold uppercase">
                          {packCat}
                        </span>
                      )}
                      {pack.badge && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-bold whitespace-nowrap">
                          {pack.badge}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-lg font-black text-white mt-1">
                    {pack.messages.toLocaleString()} <span className="text-xs font-bold text-slate-400">msgs</span>
                  </div>
                  <div className="text-sm font-black text-emerald-400 mt-0.5">₹{pack.price}</div>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setSelectedPackId('CUSTOM')}
              className={`p-3.5 rounded-2xl border text-left transition-all sm:col-span-2 ${
                selectedPackId === 'CUSTOM'
                  ? 'border-cyan-400 bg-cyan-950/40 ring-2 ring-cyan-500/30'
                  : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase text-violet-400">
                  Custom Quantity ({selectedCategory === 'ALL' ? 'All-Purpose' : selectedCategory})
                </span>
                <span className="text-xs text-slate-400">₹{activeCategoryRate.toFixed(2)} / message</span>
              </div>
              <div className="mt-2 flex items-center gap-3 flex-wrap">
                <input
                  type="number"
                  min={minRechargeCount}
                  value={customMessages}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    setSelectedPackId('CUSTOM');
                    setCustomMessages(Number(e.target.value));
                  }}
                  className="w-36 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-sm"
                />
                <span className="text-xs font-bold text-slate-300">
                  messages ={' '}
                  <span className="text-emerald-400 font-black">
                    ₹{Math.round(Math.max(minRechargeCount, customMessages || 0) * activeCategoryRate * 100) / 100}
                  </span>
                </span>
              </div>
            </button>
          </div>
        </div>

        <div className="xl:col-span-5 bg-slate-950/60 border border-slate-800 p-5 rounded-2xl space-y-4 min-w-0">
          <div>
            <h3 className="text-sm font-black text-white">2. Pay ₹{checkoutAmount} &amp; Submit</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              For <span className="text-cyan-400 font-bold">{checkoutMessages.toLocaleString()} messages</span>
            </p>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {razorpayConfig.enabled && (
              <button
                type="button"
                onClick={() => setPaymentMode('RAZORPAY')}
                className={`py-2 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap ${
                  paymentMode === 'RAZORPAY' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <CreditCard size={13} className="shrink-0" /> Razorpay
              </button>
            )}
            <button
              type="button"
              onClick={() => setPaymentMode('UPI')}
              className={`py-2 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap ${
                paymentMode === 'UPI' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              <QrCode size={13} className="shrink-0" /> UPI QR
            </button>
            <button
              type="button"
              onClick={() => setPaymentMode('BANK')}
              className={`py-2 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap ${
                paymentMode === 'BANK' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              <Landmark size={13} className="shrink-0" /> Bank
            </button>
          </div>

          {paymentMode === 'RAZORPAY' && razorpayConfig.enabled ? (
            <div className="p-4 rounded-2xl bg-slate-900 border border-indigo-500/30 space-y-3">
              <div className="text-xs text-slate-300">
                Pay securely with <span className="font-bold text-white">UPI, Cards, Netbanking or Wallets</span> via Razorpay. Messages are credited <span className="text-emerald-400 font-bold">instantly</span>!
              </div>
              <button
                type="button"
                onClick={handleRazorpayPay}
                disabled={payingRazorpay}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 hover:opacity-95 text-white font-black text-xs flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {payingRazorpay ? <Loader2 size={15} className="animate-spin" /> : <CreditCard size={15} />}
                {payingRazorpay ? 'Opening Razorpay...' : `Pay ₹${checkoutAmount} Now (Instant)`}
              </button>
            </div>
          ) : (
            <>
              {paymentMode === 'UPI' ? (
                <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col items-center gap-2.5">
                  <div className="bg-white p-2 rounded-xl">
                    {upiId ? (
                    <img src={qrCodeUrl} alt="UPI QR Code" className="w-36 h-36" />
                    ) : (
                      <p className="text-xs text-amber-300 p-3 max-w-[200px]">UPI payment details are not set up yet. Please contact support@ordermint.in to pay.</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-300">
                    <span className="font-mono font-bold">{upiId}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(upiId)}
                      className="p-1 rounded bg-slate-800 hover:bg-slate-700"
                    >
                      {copiedText === upiId ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Bank:</span>
                    <span className="font-bold text-white">{paymentSettings?.bankName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Account No:</span>
                    <span className="font-mono font-bold text-white">{paymentSettings?.bankAccount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">IFSC:</span>
                    <span className="font-mono font-bold text-white">{paymentSettings?.bankIfsc}</span>
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmitPayment} className="space-y-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-400 mb-1">
                    UTR / Transaction Reference Number *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 412398471234"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm font-mono outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:opacity-95 text-white font-black text-xs flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {submitting ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                  {submitting ? 'Submitting...' : `Submit Payment (₹${checkoutAmount})`}
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      {/* Recharge History & Recent Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-slate-950/60 border border-slate-800 p-4 rounded-2xl space-y-3">
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <MessageSquare size={14} className="text-cyan-400" /> Recharge Requests
          </h3>
          {recharges.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No recharge requests yet.</p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {recharges.map((r) => (
                <div
                  key={r.id}
                  className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-xs font-black text-white">
                      +{r.messageCount.toLocaleString()} msgs <span className="text-emerald-400">· ₹{r.amount}</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {r.packName} · Ref: <span className="font-mono">{r.paymentReference || '—'}</span>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black flex items-center gap-1 shrink-0 ${
                      r.status === 'APPROVED'
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : r.status === 'REJECTED'
                        ? 'bg-rose-500/20 text-rose-400'
                        : 'bg-amber-500/20 text-amber-400'
                    }`}
                  >
                    {r.status === 'APPROVED' ? (
                      <CheckCircle2 size={11} />
                    ) : r.status === 'REJECTED' ? (
                      <XCircle size={11} />
                    ) : (
                      <Clock size={11} />
                    )}
                    {r.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-slate-950/60 border border-slate-800 p-4 rounded-2xl space-y-3">
          <h3 className="text-sm font-black text-white">Recent Message Activity</h3>
          {logs.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No messages dispatched yet.</p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-white">
                      {log.channel} → <span className="font-mono text-slate-300">{log.recipient}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {new Date(log.createdAt).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {log.creditType ? ` · ${log.creditType}` : ''}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                      log.status === 'SENT'
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-rose-500/20 text-rose-400'
                    }`}
                  >
                    {log.status === 'BLOCKED_QUOTA' ? 'LIMIT REACHED' : log.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
