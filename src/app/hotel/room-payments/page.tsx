'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  CreditCard,
  Search,
  RefreshCw,
  Image as ImageIcon,
  X,
  CheckCircle2,
  Clock,
  BedDouble,
  IndianRupee,
  ExternalLink,
} from 'lucide-react';
import { toast, Toaster } from 'sonner';

interface RoomPaymentRecord {
  id: string;
  orderNo: string;
  roomNumber: string;
  guestName: string;
  guestMobile?: string | null;
  propertyName: string;
  status: string;
  subtotal: number;
  taxAmount: number;
  grandTotal: number;
  paymentMethod: string;
  paymentReference: string;
  paymentScreenshot: string | null;
  items: Array<{
    id: string;
    name: string;
    qty: number;
    unitPrice: number;
    totalAmount: number;
  }>;
  createdAt: string;
}

export default function RoomOrderPaymentsPage() {
  const [payments, setPayments] = useState<RoomPaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [previewScreenshot, setPreviewScreenshot] = useState<{
    url: string;
    orderNo: string;
    roomNumber: string;
    amount: number;
    ref: string;
  } | null>(null);

  const fetchPayments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/hotel/room-payments', { cache: 'no-store' });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setPayments(data.data);
      } else {
        toast.error(data.message || 'Failed to load room order payments');
      }
    } catch {
      toast.error('Network error loading payments');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPayments();
  }, [fetchPayments]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter(
      (p) =>
        p.orderNo.toLowerCase().includes(q) ||
        p.roomNumber.toLowerCase().includes(q) ||
        p.guestName.toLowerCase().includes(q) ||
        p.paymentReference.toLowerCase().includes(q) ||
        p.paymentMethod.toLowerCase().includes(q)
    );
  }, [payments, searchQuery]);

  const totalCollected = useMemo(
    () => filtered.reduce((sum, p) => sum + Number(p.grandTotal || 0), 0),
    [filtered]
  );

  const withScreenshots = useMemo(
    () => filtered.filter((p) => Boolean(p.paymentScreenshot)).length,
    [filtered]
  );

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 p-4 sm:p-6 space-y-5">
      <Toaster richColors position="top-right" theme="dark" />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-900/70 border border-slate-800 rounded-2xl p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300">
            <CreditCard size={22} />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
              <span>Room Order Payments</span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                PREPAID / GROUP ROOMS
              </span>
            </h1>
            <p className="text-xs text-slate-400">
              View all advance UPI/Online payments &amp; payment screenshots submitted for Room Service orders
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchPayments}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Prepaid Orders</div>
            <div className="text-2xl font-black text-white mt-1">{filtered.length}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-300">
            <BedDouble size={18} />
          </div>
        </div>

        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Amount Collected</div>
            <div className="text-2xl font-black text-emerald-400 mt-1">₹{totalCollected.toLocaleString('en-IN')}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-300">
            <IndianRupee size={18} />
          </div>
        </div>

        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Screenshots Attached</div>
            <div className="text-2xl font-black text-cyan-300 mt-1">{withScreenshots}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300">
            <ImageIcon size={18} />
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search size={15} className="absolute left-3.5 top-3 text-slate-400" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by Room #, Order #, Guest, or UTR..."
          className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 outline-none"
        />
      </div>

      {/* Payments Table */}
      <div className="bg-slate-900/60 border border-slate-800 rounded-2xl overflow-hidden">
        {loading && payments.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-400">Loading prepaid room order payments...</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <CreditCard size={28} className="mx-auto text-slate-600" />
            <div className="text-sm font-bold text-slate-300">No Prepaid Room Order Payments Found</div>
            <div className="text-xs text-slate-500">
              When Group Booking guests pay via UPI / GPay / PhonePe / Paytm / Navi in the Room Portal, their payment &amp; screenshot will appear here.
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-[10px] font-black uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4">Order &amp; Time</th>
                  <th className="py-3 px-4">Room &amp; Guest</th>
                  <th className="py-3 px-4">Ordered Items</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Method &amp; UTR / Ref</th>
                  <th className="py-3 px-4">Payment Screenshot</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3.5 px-4 align-top">
                      <div className="font-black text-white">#{p.orderNo}</div>
                      <div className="text-[10.5px] text-slate-400 flex items-center gap-1 mt-0.5">
                        <Clock size={10} />
                        {new Date(p.createdAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <span className="inline-block px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 font-black text-[11px]">
                        Room {p.roomNumber}
                      </span>
                      <div className="font-bold text-slate-200 mt-1">{p.guestName}</div>
                      {p.guestMobile && <div className="text-[10.5px] text-slate-400">{p.guestMobile}</div>}
                    </td>
                    <td className="py-3.5 px-4 align-top max-w-xs">
                      <div className="space-y-0.5 text-[11px] text-slate-300">
                        {p.items.map((it) => (
                          <div key={it.id}>
                            <span className="font-bold text-white">{it.qty}x</span> {it.name}
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <div className="text-sm font-black text-emerald-400">₹{p.grandTotal.toLocaleString('en-IN')}</div>
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <span className="inline-block px-2 py-0.5 rounded-md bg-violet-500/15 border border-violet-500/30 text-violet-300 font-bold text-[10.5px]">
                        {p.paymentMethod}
                      </span>
                      <div className="text-[11px] font-mono text-slate-300 mt-1">
                        {p.paymentReference || '—'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      {p.paymentScreenshot ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewScreenshot({
                              url: p.paymentScreenshot!,
                              orderNo: p.orderNo,
                              roomNumber: p.roomNumber,
                              amount: p.grandTotal,
                              ref: p.paymentReference,
                            })
                          }
                          className="group flex items-center gap-2 p-1.5 rounded-xl bg-slate-950 border border-emerald-500/30 hover:border-emerald-400 transition-all cursor-pointer"
                        >
                          <img
                            src={p.paymentScreenshot}
                            alt={`Payment #${p.orderNo}`}
                            className="w-11 h-11 rounded-lg object-cover"
                          />
                          <span className="text-[10.5px] font-bold text-emerald-300 group-hover:underline flex items-center gap-1 pr-1">
                            View <ExternalLink size={10} />
                          </span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-500 italic">No screenshot</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold text-[10.5px]">
                        <CheckCircle2 size={11} />
                        {p.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Screenshot Lightbox Modal */}
      {previewScreenshot && (
        <div
          className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewScreenshot(null)}
        >
          <div
            className="bg-[#0b101d] border border-slate-700 rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-sm font-black text-white">
                  Room {previewScreenshot.roomNumber} · #{previewScreenshot.orderNo}
                </div>
                <div className="text-xs text-emerald-400 font-bold">
                  ₹{previewScreenshot.amount.toLocaleString('en-IN')}
                  {previewScreenshot.ref ? ` · Ref: ${previewScreenshot.ref}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewScreenshot(null)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-4 flex justify-center bg-black/50">
              <img
                src={previewScreenshot.url}
                alt="Payment Proof"
                className="max-h-[70vh] w-auto rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
