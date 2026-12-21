'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Printer, Download, Building2, Phone, MapPin, Calendar, Package, AlertCircle, FileText } from 'lucide-react';

interface PublicPOItem {
  id: string;
  name: string;
  category?: string | null;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
}

interface PublicPOData {
  id: string;
  orderNo: string;
  status: string;
  totalAmount: number;
  deliveryDate: string | null;
  comments: string | null;
  createdAt: string;
  property: {
    name: string;
    code?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    phone?: string | null;
    email?: string | null;
    gstNumber?: string | null;
  } | null;
  supplier: {
    name: string;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    gstNumber?: string | null;
  } | null;
  items: PublicPOItem[];
}

export default function PublicPurchaseOrderPage() {
  const params = useParams();
  const id = params?.id as string | undefined;
  const [order, setOrder] = useState<PublicPOData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetch(`/api/public/po/${encodeURIComponent(id)}`)
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && data.data) {
          setOrder(data.data);
          setError(null);
        } else {
          setError(data?.error || 'Purchase Order not found');
        }
      })
      .catch(() => setError('Failed to load Purchase Order'))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center gap-3 text-slate-600">
        <div className="w-9 h-9 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-bold uppercase tracking-widest">Loading Purchase Order...</p>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-8 text-center shadow-sm space-y-3">
          <AlertCircle size={40} className="text-rose-500 mx-auto" />
          <h1 className="text-lg font-black text-slate-900">Purchase Order Not Found</h1>
          <p className="text-sm text-slate-500">{error || 'This link may be invalid or expired.'}</p>
        </div>
      </div>
    );
  }

  const hotelAddress = [order.property?.address, order.property?.city, order.property?.state]
    .filter(Boolean)
    .join(', ');
  const vendorAddress = [order.supplier?.address, order.supplier?.city, order.supplier?.state]
    .filter(Boolean)
    .join(', ');
  const hasRates = order.items.some((i) => Number(i.unitPrice) > 0 || Number(i.totalPrice) > 0);

  return (
    <div className="min-h-screen bg-slate-100 py-6 px-3 sm:px-6 print:bg-white print:p-0">
      {/* Top Action Bar (Hidden when printing/saving as PDF) */}
      <div className="max-w-3xl mx-auto mb-4 flex items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2 text-slate-700">
          <FileText size={18} className="text-indigo-600" />
          <span className="text-sm font-bold">Official Purchase Order</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-md cursor-pointer transition-colors"
          >
            <Download size={15} />
            <span>Download PDF / Print</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-10 px-3.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Printer size={15} />
            <span className="hidden sm:inline">Print</span>
          </button>
        </div>
      </div>

      {/* Printable PO Document */}
      <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden print:shadow-none print:border-none print:rounded-none">
        {/* Document Header */}
        <div className="bg-slate-900 text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-start justify-between gap-4 print:bg-slate-900 print:text-white">
          <div className="space-y-1.5">
            <span className="inline-block px-2.5 py-0.5 rounded-md bg-indigo-500/25 border border-indigo-400/40 text-[10px] font-black uppercase tracking-widest text-indigo-200">
              Purchase Order
            </span>
            <h1 className="text-2xl font-black tracking-tight">
              {order.property?.name || 'Hotel / Restaurant'}
            </h1>
            {hotelAddress && (
              <p className="text-xs text-slate-300 flex items-start gap-1.5">
                <MapPin size={13} className="shrink-0 mt-0.5 text-slate-400" />
                <span>{hotelAddress}</span>
              </p>
            )}
            {order.property?.phone && (
              <p className="text-xs text-slate-300 flex items-center gap-1.5">
                <Phone size={12} className="text-slate-400" />
                <span>{order.property.phone}</span>
              </p>
            )}
            {order.property?.gstNumber && (
              <p className="text-[11px] font-mono text-slate-400">
                GSTIN: {order.property.gstNumber}
              </p>
            )}
          </div>

          <div className="sm:text-right space-y-1.5">
            <div>
              <p className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">PO Number</p>
              <p className="text-lg font-black font-mono text-white">#{order.orderNo}</p>
            </div>
            <div className="text-xs text-slate-300 space-y-0.5">
              <p>
                <span className="text-slate-400">Order Date:</span>{' '}
                <span className="font-semibold text-white">
                  {new Date(order.createdAt).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
              </p>
              <p>
                <span className="text-slate-400">Expected Delivery:</span>{' '}
                <span className="font-semibold text-amber-300">
                  {order.deliveryDate
                    ? new Date(order.deliveryDate).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })
                    : 'As soon as possible'}
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* Vendor & Summary Info */}
        <div className="p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="space-y-1">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Vendor / Supplier
              </p>
              <p className="text-base font-black text-slate-900 flex items-center gap-1.5">
                <Building2 size={15} className="text-indigo-600 shrink-0" />
                <span>{order.supplier?.name || 'Vendor'}</span>
              </p>
              {order.supplier?.phone && (
                <p className="text-xs text-slate-600 font-mono">{order.supplier.phone}</p>
              )}
              {vendorAddress && (
                <p className="text-xs text-slate-500">{vendorAddress}</p>
              )}
              {order.supplier?.gstNumber && (
                <p className="text-[11px] font-mono text-slate-500">GSTIN: {order.supplier.gstNumber}</p>
              )}
            </div>

            <div className="sm:text-right space-y-1">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Order Summary
              </p>
              <p className="text-sm font-bold text-slate-800 flex sm:justify-end items-center gap-1.5">
                <Package size={14} className="text-indigo-600" />
                <span>{order.items.length} Item{order.items.length !== 1 ? 's' : ''} Required</span>
              </p>
              <p className="text-xs text-slate-500 flex sm:justify-end items-center gap-1.5">
                <Calendar size={13} className="text-slate-400" />
                <span>Status: <strong className="text-slate-800">{order.status}</strong></span>
              </p>
            </div>
          </div>

          {/* Items Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-600">
                  <th className="py-3 px-4 w-12">#</th>
                  <th className="py-3 px-4">Item Description</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4">Unit</th>
                  {hasRates && <th className="py-3 px-4 text-right">Rate</th>}
                  {hasRates && <th className="py-3 px-4 text-right">Amount</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {order.items.map((item, idx) => (
                  <tr key={item.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4 font-mono text-xs text-slate-400">{idx + 1}</td>
                    <td className="py-3 px-4">
                      <p className="font-bold text-slate-900">{item.name}</p>
                      {item.category && (
                        <p className="text-[11px] text-slate-500">{item.category}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-black text-slate-900 tabular-nums">
                      {item.quantity}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-600">
                      {item.unit}
                    </td>
                    {hasRates && (
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {item.unitPrice > 0 ? `₹${item.unitPrice.toLocaleString('en-IN')}` : '—'}
                      </td>
                    )}
                    {hasRates && (
                      <td className="py-3 px-4 text-right font-bold text-slate-900 tabular-nums">
                        {item.totalPrice > 0 ? `₹${item.totalPrice.toLocaleString('en-IN')}` : '—'}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              {hasRates && order.totalAmount > 0 && (
                <tfoot>
                  <tr className="bg-slate-50 border-t-2 border-slate-300">
                    <td colSpan={5} className="py-3 px-4 text-right text-xs font-black uppercase tracking-wider text-slate-600">
                      Estimated Total
                    </td>
                    <td className="py-3 px-4 text-right text-base font-black text-slate-900 tabular-nums">
                      ₹{order.totalAmount.toLocaleString('en-IN')}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {order.comments && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <p className="font-black uppercase tracking-wider text-[10px] text-amber-700 mb-1">
                Notes / Instructions
              </p>
              <p>{order.comments}</p>
            </div>
          )}

          {/* Footer Note */}
          <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
            <p>Please share the rate/bill and confirm dispatch time. Thank you!</p>
            <p className="font-mono text-[11px] text-slate-400">Generated by OrderMint PMS</p>
          </div>
        </div>
      </div>
    </div>
  );
}
