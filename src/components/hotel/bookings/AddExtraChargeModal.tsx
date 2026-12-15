'use client';

import React, { useState, useEffect } from 'react';
import { X, Plus, Trash2, Loader2, Sparkles, IndianRupee } from 'lucide-react';
import { toast } from 'sonner';

interface ExtraItemRow {
  name: string;
  qty: number;
  unitPrice: number;
}

interface AddExtraChargeModalProps {
  booking: any | null;
  onClose: () => void;
  onSaved: () => void;
}

const PRESET_EXTRAS: Array<{ name: string; unitPrice: number }> = [
  { name: 'Extra Bed / Mattress', unitPrice: 800 },
  { name: 'Extra Adult', unitPrice: 1000 },
  { name: 'Extra Child', unitPrice: 500 },
  { name: 'Early Check-In', unitPrice: 500 },
  { name: 'Late Check-Out', unitPrice: 700 },
  { name: 'Airport / Station Pickup', unitPrice: 1200 },
  { name: 'Room Decoration / Cake', unitPrice: 1500 },
  { name: 'Room Heater / Bonfire', unitPrice: 600 },
];

export function AddExtraChargeModal({ booking, onClose, onSaved }: AddExtraChargeModalProps) {
  const [items, setItems] = useState<ExtraItemRow[]>([{ name: '', qty: 1, unitPrice: 0 }]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (booking) {
      setItems([{ name: '', qty: 1, unitPrice: 0 }]);
    }
  }, [booking]);

  if (!booking) return null;

  const addPreset = (preset: { name: string; unitPrice: number }) => {
    setItems((prev) => {
      // If first row is empty, replace it
      if (prev.length === 1 && !prev[0].name.trim() && prev[0].unitPrice === 0) {
        return [{ name: preset.name, qty: 1, unitPrice: preset.unitPrice }];
      }
      const existingIdx = prev.findIndex(
        (r) => r.name.trim().toLowerCase() === preset.name.toLowerCase(),
      );
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = { ...next[existingIdx], qty: next[existingIdx].qty + 1 };
        return next;
      }
      return [...prev, { name: preset.name, qty: 1, unitPrice: preset.unitPrice }];
    });
  };

  const addEmptyRow = () => {
    setItems((prev) => [...prev, { name: '', qty: 1, unitPrice: 0 }]);
  };

  const removeRow = (idx: number) => {
    setItems((prev) => (prev.length <= 1 ? [{ name: '', qty: 1, unitPrice: 0 }] : prev.filter((_, i) => i !== idx)));
  };

  const updateRow = (idx: number, patch: Partial<ExtraItemRow>) => {
    setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const validItems = items.filter((i) => i.name.trim().length > 0 && i.qty > 0 && i.unitPrice > 0);
  const addedTotal = validItems.reduce((sum, i) => sum + i.qty * i.unitPrice, 0);
  const currentTotal = Number(booking.totalAmount || 0);
  const newTotal = currentTotal + addedTotal;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (validItems.length === 0) {
      toast.error('Please add at least one extra item with a name and price > 0.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/hotel/bookings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: booking.id,
          extraItems: validItems,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to add extra items');
      }
      toast.success(
        `Added ${validItems.length} extra item(s) (₹${addedTotal.toLocaleString('en-IN')}) to ${booking.bookingNo}!`,
      );
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Error adding extra charges');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-xl bg-[#0f172a] border border-slate-800 rounded-3xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-900/60">
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-emerald-400 flex items-center gap-1">
              <Sparkles size={11} /> Add Extra Charges / Services
            </p>
            <h2 className="text-base font-black text-white mt-0.5">
              {booking.bookingNo} — {booking.guest?.firstName} {booking.guest?.lastName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Quick Presets */}
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2">
              Quick Add Presets
            </p>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_EXTRAS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => addPreset(preset)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-500/15 border border-slate-800 hover:border-emerald-500/40 text-xs font-semibold text-slate-200 hover:text-emerald-300 transition flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={11} /> {preset.name} (₹{preset.unitPrice})
                </button>
              ))}
            </div>
          </div>

          {/* Item Rows */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Extra Items to Add
              </p>
              <button
                type="button"
                onClick={addEmptyRow}
                className="text-xs font-bold text-indigo-400 hover:text-indigo-300 flex items-center gap-1 cursor-pointer"
              >
                <Plus size={13} /> Add Custom Row
              </button>
            </div>

            {items.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-900/60 p-2.5 rounded-xl border border-slate-800">
                <div className="col-span-6">
                  <input
                    type="text"
                    placeholder="Item / Service name (e.g. Extra Bed)"
                    value={row.name}
                    onChange={(e) => updateRow(idx, { name: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div className="col-span-2">
                  <input
                    type="number"
                    min={1}
                    placeholder="Qty"
                    value={row.qty}
                    onChange={(e) => updateRow(idx, { qty: Math.max(1, Number(e.target.value) || 1) })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5 text-xs text-white text-center"
                  />
                </div>
                <div className="col-span-3">
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="Price ₹"
                    value={row.unitPrice || ''}
                    onChange={(e) => updateRow(idx, { unitPrice: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-emerald-300 font-bold"
                  />
                </div>
                <div className="col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeRow(idx)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                    title="Remove row"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Summary */}
          <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-slate-800 flex items-center justify-between text-xs">
            <div className="space-y-0.5">
              <p className="text-slate-400">
                {/* E2E-05: booking values are before GST; GST is added on the bill */}
                Current Total (before GST): <span className="font-bold text-slate-200">₹{currentTotal.toLocaleString('en-IN')}</span>
              </p>
              <p className="text-emerald-400 font-bold">
                Extra Being Added: +₹{addedTotal.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] uppercase text-slate-400 font-bold">New Booking Total (before GST)</p>
              <p className="text-lg font-black text-white flex items-center justify-end gap-0.5">
                <IndianRupee size={15} />
                {newTotal.toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || validItems.length === 0}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-black text-white flex items-center gap-1.5 disabled:opacity-50"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
              {saving ? 'Adding...' : 'Add Extra to Booking'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
