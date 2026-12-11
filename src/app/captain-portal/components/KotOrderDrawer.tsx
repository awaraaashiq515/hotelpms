'use client';

import React, { useMemo, useState } from 'react';
import { Loader2, Minus, Plus, Search, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  CartLine,
  MenuCategory,
  MenuItemProduct,
  MenuVariant,
  OrderTarget,
} from '../types';

interface KotOrderDrawerProps {
  target: OrderTarget;
  propertyId: string;
  categories: MenuCategory[];
  showRoomBillAmount: boolean;
  onClose: () => void;
  onOrderSuccess: () => Promise<void>;
}

export default function KotOrderDrawer({
  target,
  propertyId,
  categories,
  showRoomBillAmount,
  onClose,
  onOrderSuccess,
}: KotOrderDrawerProps) {
  const [guestCount, setGuestCount] = useState(target.table?.activeOrder?.guestCount || 2);
  const [menuCategoryId, setMenuCategoryId] = useState<string>('ALL');
  const [menuSearch, setMenuSearch] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [orderNotes, setOrderNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const filteredProducts = useMemo(() => {
    const list: MenuItemProduct[] = [];
    for (const c of categories) {
      if (menuCategoryId !== 'ALL' && c.id !== menuCategoryId) continue;
      for (const p of c.products) {
        if (vegOnly && !p.isVeg) continue;
        if (menuSearch.trim() && !p.name.toLowerCase().includes(menuSearch.trim().toLowerCase())) {
          continue;
        }
        list.push(p);
      }
    }
    return list;
  }, [categories, menuCategoryId, vegOnly, menuSearch]);

  const addToCart = (p: MenuItemProduct, variant?: MenuVariant) => {
    const unitPrice = variant ? variant.price : p.sellingPrice;
    const keyMatch = (line: CartLine) =>
      line.productId === p.id && (line.variantId || null) === (variant?.id || null);

    setCart((prev) => {
      const existing = prev.find(keyMatch);
      if (existing) {
        return prev.map((l) => (keyMatch(l) ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          productId: p.id,
          name: variant ? `${p.name} (${variant.name})` : p.name,
          unitPrice,
          quantity: 1,
          variantId: variant?.id || null,
          variantName: variant?.name || null,
          isVeg: p.isVeg,
        },
      ];
    });
  };

  const updateCartQty = (idx: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((l, i) => (i === idx ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0)
    );
  };

  const cartTotal = cart.reduce((s, c) => s + c.unitPrice * c.quantity, 0);
  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);

  const handleSubmit = async () => {
    if (cart.length === 0) return;
    setSubmitting(true);
    try {
      const body: any = {
        propertyId,
        orderType: target.mode,
        guestCount,
        deliveryInstructions: orderNotes.trim() || null,
        items: cart.map((c) => ({
          productId: c.productId,
          quantity: c.quantity,
          unitPrice: c.unitPrice,
          variantId: c.variantId || null,
          variantName: c.variantName || null,
          name: c.name,
        })),
      };

      if (target.existingOrderId) {
        body.orderId = target.existingOrderId;
      }
      if (target.mode === 'DINE_IN' && target.table) {
        body.restaurantTableId = target.table.id;
        body.tableNo = target.table.name;
      }
      if (target.mode === 'ROOM_SERVICE' && target.room) {
        body.roomId = target.room.roomId;
        body.tableNo = `Room ${target.room.roomNumber}`;
        if (target.room.guestId) body.guestId = target.room.guestId;
        if (target.room.folioId) body.folioId = target.room.folioId;
      }

      const res = await fetch('/api/pos-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (json.success) {
        toast.success('KOT sent to Kitchen!');
        await onOrderSuccess();
        onClose();
      } else {
        toast.error(json.message || 'Failed to place order');
      }
    } catch {
      toast.error('Network error placing order');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#050814] flex flex-col">
      {/* Header */}
      <div className="px-4 py-3 bg-[#080d1e] border-b border-slate-800 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-black text-white truncate">{target.title}</h3>
          <p className="text-[11px] text-slate-400 truncate">{target.subtitle}</p>
        </div>
        <button
          onClick={onClose}
          className="p-2 rounded-xl bg-slate-900 text-slate-400 hover:text-white shrink-0"
        >
          <X size={18} />
        </button>
      </div>

      {/* Search + Veg Toggle + Guest Count */}
      <div className="p-3 space-y-2.5 bg-[#070b18] border-b border-slate-800/80">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={menuSearch}
              onChange={(e) => setMenuSearch(e.target.value)}
              placeholder="Search menu items..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
            />
          </div>
          <button
            onClick={() => setVegOnly((v) => !v)}
            className={`px-3 py-2 rounded-xl text-xs font-bold border shrink-0 ${
              vegOnly
                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                : 'bg-slate-900 border-slate-800 text-slate-400'
            }`}
          >
            Veg
          </button>
          {target.mode === 'DINE_IN' && !target.existingOrderId && (
            <div className="flex items-center gap-1.5 px-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-bold">
              <button
                onClick={() => setGuestCount((g) => Math.max(1, g - 1))}
                className="p-1 text-slate-400"
              >
                <Minus size={12} />
              </button>
              <span className="text-white">{guestCount}P</span>
              <button
                onClick={() => setGuestCount((g) => g + 1)}
                className="p-1 text-slate-400"
              >
                <Plus size={12} />
              </button>
            </div>
          )}
        </div>

        {/* Category Pills */}
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          <button
            onClick={() => setMenuCategoryId('ALL')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap ${
              menuCategoryId === 'ALL'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-900 text-slate-400 border border-slate-800'
            }`}
          >
            All
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              onClick={() => setMenuCategoryId(c.id)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                menuCategoryId === c.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-900 text-slate-400 border border-slate-800'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {/* Menu Items List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2 pb-44">
        {filteredProducts.map((p) => (
          <div
            key={p.id}
            className="p-3 rounded-2xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`w-2.5 h-2.5 rounded-sm border ${
                    p.isVeg ? 'border-emerald-400 bg-emerald-500/30' : 'border-rose-400 bg-rose-500/30'
                  }`}
                />
                <p className="text-xs font-bold text-white truncate">{p.name}</p>
              </div>
              <p className="text-[11px] text-emerald-400 font-bold mt-0.5">₹{p.sellingPrice}</p>
            </div>

            {p.variants && p.variants.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 justify-end">
                {p.variants.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => addToCart(p, v)}
                    className="px-2.5 py-1.5 rounded-lg bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 text-[10px] font-bold active:scale-95"
                  >
                    + {v.name} (₹{v.price})
                  </button>
                ))}
              </div>
            ) : (
              <button
                onClick={() => addToCart(p)}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black shrink-0 active:scale-95"
              >
                + Add
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Sticky Bottom Cart Bar */}
      {cart.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 bg-[#080d1e] border-t border-slate-800 p-3 space-y-2.5">
          <div className="max-h-28 overflow-y-auto space-y-1.5">
            {cart.map((line, idx) => (
              <div key={`${line.productId}-${idx}`} className="flex items-center justify-between text-xs">
                <span className="text-slate-200 truncate pr-2">{line.name}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => updateCartQty(idx, -1)}
                    className="w-6 h-6 rounded-lg bg-slate-800 flex items-center justify-center text-white"
                  >
                    <Minus size={12} />
                  </button>
                  <span className="font-black text-white w-4 text-center">{line.quantity}</span>
                  <button
                    onClick={() => updateCartQty(idx, 1)}
                    className="w-6 h-6 rounded-lg bg-slate-800 flex items-center justify-center text-white"
                  >
                    <Plus size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <input
            type="text"
            value={orderNotes}
            onChange={(e) => setOrderNotes(e.target.value)}
            placeholder="Kitchen / delivery note (e.g. Less spicy, cutlery for 2)..."
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
          />

          <button
            disabled={submitting}
            onClick={handleSubmit}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/30 disabled:opacity-60"
          >
            {submitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} />}
            Fire KOT ({cartCount} items{showRoomBillAmount ? ` · ₹${Math.round(cartTotal)}` : ''})
          </button>
        </div>
      )}
    </div>
  );
}
