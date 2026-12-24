'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  Store, CheckCircle2, XCircle, Clock, Search, Phone, Mail,
  MapPin, ShieldCheck, Package, ShoppingBag, RefreshCw, AlertTriangle
} from 'lucide-react';
import { toast } from 'sonner';

interface VendorApprovalItem {
  id: string;
  name: string;
  ownerName: string;
  email: string;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  category: string;
  gstNumber?: string | null;
  upiId?: string | null;
  minOrderAmount: number;
  deliveryNote?: string | null;
  phoneVerified: boolean;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectionReason?: string | null;
  isActive: boolean;
  productCount: number;
  orderCount: number;
  createdAt: string;
}

export default function AdminVendorApprovalsPage() {
  const [vendors, setVendors] = useState<VendorApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');
  const [search, setSearch] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [rejectModal, setRejectModal] = useState<{ id: string; name: string } | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const fetchVendors = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/vendor-approvals?status=ALL');
      const json = await res.json();
      if (json.success) {
        setVendors(json.data || []);
      } else {
        toast.error(json.error || 'Failed to load vendors');
      }
    } catch {
      toast.error('Failed to load vendor approvals');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchVendors();
  }, [fetchVendors]);

  const handleAction = async (supplierId: string, action: 'APPROVE' | 'REJECT' | 'TOGGLE_ACTIVE', reason?: string) => {
    setProcessingId(supplierId);
    try {
      const res = await fetch('/api/admin/vendor-approvals', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ supplierId, action, rejectionReason: reason }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(
          action === 'APPROVE' ? 'Vendor shop approved & live!' :
          action === 'REJECT' ? 'Vendor shop rejected' : 'Vendor status updated'
        );
        setRejectModal(null);
        setRejectReason('');
        fetchVendors();
      } else {
        toast.error(json.error || 'Action failed');
      }
    } catch {
      toast.error('Network error');
    } finally {
      setProcessingId(null);
    }
  };

  const pendingCount = vendors.filter((v) => v.approvalStatus === 'PENDING').length;
  const approvedCount = vendors.filter((v) => v.approvalStatus === 'APPROVED').length;
  const rejectedCount = vendors.filter((v) => v.approvalStatus === 'REJECTED').length;

  const filtered = vendors.filter((v) => {
    if (statusFilter !== 'ALL' && v.approvalStatus !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        v.name.toLowerCase().includes(q) ||
        v.ownerName.toLowerCase().includes(q) ||
        (v.city || '').toLowerCase().includes(q) ||
        (v.category || '').toLowerCase().includes(q) ||
        (v.phone || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2.5">
            <Store className="text-amber-500" size={26} />
            B2B Vendor / Shop Approvals
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Approve self-registered shopkeepers before their shops & products appear to hotels.
          </p>
        </div>
        <button
          onClick={fetchVendors}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Stats & Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {([
            { id: 'PENDING', label: `Pending (${pendingCount})`, color: 'amber' },
            { id: 'APPROVED', label: `Approved (${approvedCount})`, color: 'emerald' },
            { id: 'REJECTED', label: `Rejected (${rejectedCount})`, color: 'rose' },
            { id: 'ALL', label: `All (${vendors.length})`, color: 'indigo' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                statusFilter === tab.id
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/20'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search shop, city, phone..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Vendor Cards */}
      {loading ? (
        <div className="py-16 text-center text-slate-400 text-sm font-bold">Loading vendor applications...</div>
      ) : filtered.length === 0 ? (
        <div className="py-16 text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">
          <Store size={36} className="mx-auto text-slate-400 mb-3" />
          <p className="text-sm font-bold text-slate-600 dark:text-slate-300">No vendors found in this filter</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((v) => (
            <div
              key={v.id}
              className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-black text-slate-900 dark:text-white">{v.name}</h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-indigo-500/10 text-indigo-500">
                      {v.category}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">Owner: {v.ownerName}</p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                    v.approvalStatus === 'APPROVED'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : v.approvalStatus === 'REJECTED'
                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {v.approvalStatus === 'APPROVED' && <CheckCircle2 size={12} />}
                  {v.approvalStatus === 'REJECTED' && <XCircle size={12} />}
                  {v.approvalStatus === 'PENDING' && <Clock size={12} />}
                  {v.approvalStatus}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex items-center gap-2">
                  <Phone size={13} className="text-slate-400 shrink-0" />
                  <span>{v.phone || 'No phone'}</span>
                  {v.phoneVerified && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 text-[10px] font-black">
                      <ShieldCheck size={10} /> OTP
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 truncate">
                  <Mail size={13} className="text-slate-400 shrink-0" />
                  <span className="truncate">{v.email}</span>
                </div>
                <div className="flex items-center gap-2 sm:col-span-2">
                  <MapPin size={13} className="text-slate-400 shrink-0" />
                  <span>{[v.address, v.city, v.state].filter(Boolean).join(', ') || 'Address not provided'}</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] font-bold text-slate-500">
                <span>GST: {v.gstNumber || 'N/A'}</span>
                <span>•</span>
                <span>UPI: {v.upiId || 'N/A'}</span>
                <span>•</span>
                <span>Min Order: ₹{v.minOrderAmount || 0}</span>
                <span>•</span>
                <span className="inline-flex items-center gap-1"><Package size={12} /> {v.productCount} Products</span>
                <span>•</span>
                <span className="inline-flex items-center gap-1"><ShoppingBag size={12} /> {v.orderCount} Orders</span>
              </div>

              {v.rejectionReason && v.approvalStatus === 'REJECTED' && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-500 flex items-start gap-2">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                  <span>{v.rejectionReason}</span>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                {v.approvalStatus !== 'APPROVED' && (
                  <button
                    disabled={processingId === v.id}
                    onClick={() => handleAction(v.id, 'APPROVE')}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider transition-all"
                  >
                    Approve Shop
                  </button>
                )}
                {v.approvalStatus !== 'REJECTED' && (
                  <button
                    disabled={processingId === v.id}
                    onClick={() => { setRejectModal({ id: v.id, name: v.name }); setRejectReason(''); }}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600/10 hover:bg-rose-600/20 text-rose-500 border border-rose-500/30 text-xs font-black uppercase tracking-wider transition-all"
                  >
                    Reject
                  </button>
                )}
                {v.approvalStatus === 'APPROVED' && (
                  <button
                    disabled={processingId === v.id}
                    onClick={() => handleAction(v.id, 'TOGGLE_ACTIVE')}
                    className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200"
                  >
                    {v.isActive ? 'Disable Shop' : 'Enable Shop'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="text-lg font-black text-slate-900 dark:text-white">Reject {rejectModal.name}</h3>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Reason for rejection (e.g. Invalid GST or incomplete address)..."
              className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setRejectModal(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500"
              >
                Cancel
              </button>
              <button
                disabled={processingId === rejectModal.id}
                onClick={() => handleAction(rejectModal.id, 'REJECT', rejectReason)}
                className="px-5 py-2 rounded-xl bg-rose-600 text-white text-xs font-black uppercase"
              >
                Confirm Reject
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
