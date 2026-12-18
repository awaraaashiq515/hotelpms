'use client';

import React, { useState, useEffect, useId, useMemo } from 'react';
import {
  Plus,
  Trash2,
  MessageCircle,
  UserPlus,
  X,
  Loader2,
  Package,
  Calendar,
  Save,
  Check,
  Store,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import type { POFormItem, VendorOption, StaffOption, ProductOption } from './PurchaseOrderForm';
import { HOTEL_SHOPS } from './ShopProcurementHub';

const SIMPLE_UNITS = [
  'Kg',
  'Litre',
  'Pcs',
  'Packet',
  'Box',
  'Bag',
  'Bottle',
  'Tin',
  'Dozen',
  'Tray',
  'Gram',
];

interface SimplePurchaseOrderCardProps {
  vendors: VendorOption[];
  staffMembers?: StaffOption[];
  stockProducts?: ProductOption[];
  initialItems?: POFormItem[];
  initialNotes?: string;
  stockRequestIds?: string[];
  onVendorCreated?: (newVendor: VendorOption) => void;
  onSubmit: (data: {
    vendorId: string;
    vendorName: string;
    vendorPhone?: string;
    expectedDate: string;
    notes: string;
    items: POFormItem[];
    totalAmount: number;
    sendWhatsAppImmediately: boolean;
    receiveImmediately: boolean;
    stockRequestIds?: string[];
    assignedStaffName?: string;
    assignedStaffPhone?: string;
  }) => Promise<void> | void;
}

export function SimplePurchaseOrderCard({
  vendors,
  staffMembers = [],
  stockProducts = [],
  initialItems,
  initialNotes = '',
  stockRequestIds = [],
  onVendorCreated,
  onSubmit,
}: SimplePurchaseOrderCardProps) {
  const datalistId = useId();
  const [selectedShopId, setSelectedShopId] = useState<string>(HOTEL_SHOPS[0]?.id || 'ALL');
  const [vendorList, setVendorList] = useState<VendorOption[]>(vendors);
  // Separate vendor selection per shop group key (vendorCategory or 'General Supplies')
  const [vendorByGroup, setVendorByGroup] = useState<Record<string, string>>({});
  const [expectedDate, setExpectedDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState(initialNotes);
  const [assignedStaffId, setAssignedStaffId] = useState('');
  const [submittingGroup, setSubmittingGroup] = useState<string | null>(null);

  // Inline Add Vendor (scoped to whichever shop group opened it)
  const [addingVendorForGroup, setAddingVendorForGroup] = useState<string | null>(null);
  const [newVendorName, setNewVendorName] = useState('');
  const [newVendorPhone, setNewVendorPhone] = useState('');
  const [savingVendor, setSavingVendor] = useState(false);

  // Items (Name, Qty, Unit, Category — no rate/price)
  const [items, setItems] = useState<POFormItem[]>(
    initialItems && initialItems.length > 0 ? initialItems : []
  );
  const [productSearch, setProductSearch] = useState('');

  const selectedShop = useMemo(
    () => HOTEL_SHOPS.find((s) => s.id === selectedShopId) || null,
    [selectedShopId]
  );

  useEffect(() => {
    setVendorList(vendors);
  }, [vendors]);

  useEffect(() => {
    if (initialItems && initialItems.length > 0) {
      setItems(initialItems);
    }
  }, [initialItems]);

  useEffect(() => {
    if (initialNotes) {
      setNotes(initialNotes);
    }
  }, [initialNotes]);

  // Helper: find matching vendor for a shop category
  const getDefaultVendorForGroup = (groupCategory: string): string => {
    if (vendorByGroup[groupCategory]) return vendorByGroup[groupCategory];
    const match = vendorList.find(
      (v) => v.category && v.category.toLowerCase().includes(groupCategory.toLowerCase())
    );
    return match?.id || vendorList[0]?.id || '';
  };

  // Shop products filtered by search
  const shopProducts = useMemo(() => {
    const base = selectedShop
      ? selectedShop.items.map((i) => ({
          name: i.name,
          unit: i.unit,
          defaultQty: i.defaultQty || 1,
          category: selectedShop.vendorCategory || i.category,
        }))
      : HOTEL_SHOPS.flatMap((s) =>
          s.items.map((i) => ({
            name: i.name,
            unit: i.unit,
            defaultQty: i.defaultQty || 1,
            category: s.vendorCategory || i.category,
          }))
        );

    if (!productSearch.trim()) return base;
    const q = productSearch.toLowerCase().trim();
    return base.filter((p) => p.name.toLowerCase().includes(q));
  }, [selectedShop, productSearch]);

  // Group selected items by shop category so each shop gets its own vendor & WhatsApp
  const groupedItems = useMemo(() => {
    const groups = new Map<
      string,
      {
        category: string;
        emoji: string;
        shopName: string;
        items: Array<{ item: POFormItem; globalIndex: number }>;
      }
    >();

    items.forEach((item, globalIndex) => {
      const cat = item.category || 'General Supplies';
      if (!groups.has(cat)) {
        const shopMeta = HOTEL_SHOPS.find(
          (s) => s.vendorCategory.toLowerCase() === cat.toLowerCase()
        );
        groups.set(cat, {
          category: cat,
          emoji: shopMeta?.emoji || '📦',
          shopName: shopMeta?.name || cat,
          items: [],
        });
      }
      groups.get(cat)!.items.push({ item, globalIndex });
    });

    return Array.from(groups.values());
  }, [items]);

  const handleToggleProduct = (prod: {
    name: string;
    unit: string;
    defaultQty: number;
    category: string;
  }) => {
    setItems((prev) => {
      const existingIdx = prev.findIndex(
        (i) => i.name.trim().toLowerCase() === prod.name.trim().toLowerCase()
      );
      if (existingIdx >= 0) {
        return prev.map((item, idx) =>
          idx === existingIdx ? { ...item, qty: Number(item.qty || 1) + 1 } : item
        );
      }
      return [
        ...prev,
        {
          name: prod.name,
          qty: prod.defaultQty || 1,
          unit: prod.unit || 'Kg',
          category: prod.category,
          price: 0,
        },
      ];
    });
  };

  const handleSaveVendor = async (groupCategory: string) => {
    if (!newVendorName.trim()) {
      toast.error('Please enter vendor name');
      return;
    }
    if (!newVendorPhone.trim()) {
      toast.error('Please enter vendor WhatsApp number');
      return;
    }

    setSavingVendor(true);
    try {
      const res = await fetch('/api/hotel/vendor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newVendorName.trim(),
          phone: newVendorPhone.trim(),
          category: groupCategory,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.data) {
        toast.error(json.error || 'Failed to add vendor');
        return;
      }

      const created: VendorOption = {
        id: json.data.id,
        name: json.data.name,
        phone: json.data.phone,
        category: json.data.category,
      };

      setVendorList((prev) => {
        if (prev.some((v) => v.id === created.id)) return prev;
        return [created, ...prev];
      });
      setVendorByGroup((prev) => ({ ...prev, [groupCategory]: created.id }));
      setAddingVendorForGroup(null);
      setNewVendorName('');
      setNewVendorPhone('');
      onVendorCreated?.(created);
      toast.success(`Vendor "${created.name}" added for ${groupCategory}!`);
    } catch {
      toast.error('Error saving vendor');
    } finally {
      setSavingVendor(false);
    }
  };

  const handleItemChange = (index: number, field: keyof POFormItem, value: string | number) => {
    setItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const updated = { ...item, [field]: value };
        if (field === 'name' && typeof value === 'string') {
          const match = stockProducts.find(
            (p) => p.name.trim().toLowerCase() === value.trim().toLowerCase()
          );
          if (match?.unit) {
            updated.unit = match.unit;
          }
        }
        return updated;
      })
    );
  };

  const addCustomRow = () => {
    const cat = selectedShop?.vendorCategory || 'General Supplies';
    setItems((prev) => [
      ...prev,
      {
        name: '',
        qty: 1,
        unit: 'Kg',
        category: cat,
        price: 0,
      },
    ]);
  };

  const removeItemRow = (index: number) => {
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSendGroup = async (groupCategory: string, sendWhatsApp: boolean) => {
    const group = groupedItems.find((g) => g.category === groupCategory);
    if (!group) return;

    const chosenVendorId = getDefaultVendorForGroup(groupCategory);
    const chosenVendor = vendorList.find((v) => v.id === chosenVendorId);
    if (!chosenVendor) {
      toast.error(`Please select or add a vendor for ${group.shopName}`);
      return;
    }

    const validItems = group.items
      .map((entry) => entry.item)
      .filter((i) => i.name.trim().length > 0 && Number(i.qty) > 0)
      .map((i) => ({
        ...i,
        name: i.name.trim(),
        qty: Number(i.qty) || 1,
        unit: i.unit || 'Pcs',
        price: 0,
      }));

    if (validItems.length === 0) {
      toast.error('Please enter valid item names');
      return;
    }

    const selectedStaff = staffMembers.find((s) => s.id === assignedStaffId);

    setSubmittingGroup(groupCategory);
    try {
      await onSubmit({
        vendorId: chosenVendor.id,
        vendorName: chosenVendor.name,
        vendorPhone: chosenVendor.phone,
        expectedDate,
        notes: notes.trim(),
        items: validItems,
        totalAmount: 0,
        sendWhatsAppImmediately: sendWhatsApp,
        receiveImmediately: false,
        stockRequestIds,
        assignedStaffName: selectedStaff?.name,
        assignedStaffPhone: selectedStaff?.phone,
      });

      // Remove only the submitted shop's items so other shops remain intact
      setItems((prev) => prev.filter((i) => (i.category || 'General Supplies') !== groupCategory));
    } finally {
      setSubmittingGroup(null);
    }
  };

  const handleSendAllGroups = async (sendWhatsApp: boolean) => {
    if (groupedItems.length === 0) {
      toast.error('Please select or add at least 1 item');
      return;
    }

    // Validate every shop group has a vendor
    for (const group of groupedItems) {
      const vid = getDefaultVendorForGroup(group.category);
      if (!vendorList.find((v) => v.id === vid)) {
        toast.error(`Please select or add a vendor for ${group.shopName}`);
        return;
      }
    }

    const selectedStaff = staffMembers.find((s) => s.id === assignedStaffId);

    setSubmittingGroup('ALL');
    try {
      for (const group of groupedItems) {
        const vid = getDefaultVendorForGroup(group.category);
        const chosenVendor = vendorList.find((v) => v.id === vid)!;
        const validItems = group.items
          .map((e) => e.item)
          .filter((i) => i.name.trim().length > 0 && Number(i.qty) > 0)
          .map((i) => ({
            ...i,
            name: i.name.trim(),
            qty: Number(i.qty) || 1,
            unit: i.unit || 'Pcs',
            price: 0,
          }));

        if (validItems.length === 0) continue;

        await onSubmit({
          vendorId: chosenVendor.id,
          vendorName: chosenVendor.name,
          vendorPhone: chosenVendor.phone,
          expectedDate,
          notes: notes.trim(),
          items: validItems,
          totalAmount: 0,
          sendWhatsAppImmediately: sendWhatsApp,
          receiveImmediately: false,
          stockRequestIds,
          assignedStaffName: selectedStaff?.name,
          assignedStaffPhone: selectedStaff?.phone,
        });
      }
      setItems([]);
      setNotes('');
      setAssignedStaffId('');
    } finally {
      setSubmittingGroup(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* ── Step 1: Select Shop Category ── */}
      <div className="rounded-2xl bg-[#0c1424] border border-slate-800 p-4 sm:p-5 space-y-3 shadow-xl">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Store size={16} className="text-cyan-400" />
            <h2 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
              1. Select Shop / Category
            </h2>
          </div>
          <span className="text-[11px] text-slate-400">
            Items from each shop are grouped separately with their own vendor
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {HOTEL_SHOPS.map((shop) => {
            const isActive = selectedShopId === shop.id;
            const shopCount = items.filter(
              (i) => (i.category || '').toLowerCase() === shop.vendorCategory.toLowerCase()
            ).length;
            return (
              <button
                key={shop.id}
                type="button"
                onClick={() => setSelectedShopId(shop.id)}
                className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  isActive
                    ? 'bg-cyan-500/20 border-cyan-400 text-white shadow-md shadow-cyan-500/10'
                    : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                }`}
              >
                <span>{shop.emoji}</span>
                <span>{shop.name}</span>
                {shopCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-emerald-500 text-black text-[10px] font-black">
                    {shopCount}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setSelectedShopId('ALL')}
            className={`px-3 py-2 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              selectedShopId === 'ALL'
                ? 'bg-indigo-500/20 border-indigo-400 text-white'
                : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
            }`}
          >
            All Shops
          </button>
        </div>
      </div>

      {/* ── Step 2 & 3: Product Picker (Left) + Shop-Wise Vendor Orders (Right) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Shop Products Quick-Select */}
        <div className="lg:col-span-6 rounded-2xl bg-[#0c1424] border border-slate-800 p-4 sm:p-5 space-y-3.5 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <span>{selectedShop ? `${selectedShop.emoji} ${selectedShop.name} — Products` : 'All Shop Products'}</span>
              </h3>
              <p className="text-[11px] text-slate-400">
                Tap any product to add it (tap again to +1 qty).
              </p>
            </div>
            <input
              type="text"
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              placeholder="Search products..."
              className="h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 sm:w-44"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[460px] overflow-y-auto pr-1">
            {shopProducts.map((prod) => {
              const addedItem = items.find(
                (i) => i.name.trim().toLowerCase() === prod.name.trim().toLowerCase()
              );
              return (
                <button
                  key={`${prod.category}-${prod.name}`}
                  type="button"
                  onClick={() => handleToggleProduct(prod)}
                  className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    addedItem
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-white shadow-sm'
                      : 'bg-slate-900/70 border-slate-800 hover:border-cyan-500/40 hover:bg-slate-900 text-slate-200'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{prod.name}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Default: {prod.defaultQty} {prod.unit}
                    </p>
                  </div>
                  {addedItem ? (
                    <span className="px-2 py-1 rounded-lg bg-emerald-500 text-black text-[10px] font-black flex items-center gap-1 shrink-0">
                      <Check size={11} />
                      {addedItem.qty} {addedItem.unit}
                    </span>
                  ) : (
                    <span className="w-7 h-7 rounded-lg bg-slate-800 text-cyan-400 flex items-center justify-center shrink-0">
                      <Plus size={14} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={addCustomRow}
            className="w-full h-9 rounded-xl border border-dashed border-slate-700 hover:border-cyan-500/50 bg-slate-900/40 text-slate-300 hover:text-cyan-300 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Plus size={14} />
            <span>Add Custom Item to {selectedShop ? selectedShop.name : 'Order'}</span>
          </button>
        </div>

        {/* Right: Separate Order Card Per Shop */}
        <div className="lg:col-span-6 rounded-2xl bg-[#0c1424] border border-slate-800 shadow-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/10 bg-[#090f1c] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Package size={16} className="text-emerald-400" />
              <h3 className="text-sm font-black text-white">
                2. Shop-Wise Vendor Orders ({groupedItems.length} Shop{groupedItems.length !== 1 ? 's' : ''})
              </h3>
            </div>
            <span className="text-[11px] font-bold text-emerald-300">
              {items.filter((i) => i.name.trim()).length} item(s)
            </span>
          </div>

          <datalist id={datalistId}>
            {stockProducts.map((p) => (
              <option key={p.id} value={p.name} />
            ))}
          </datalist>

          <div className="p-4 sm:p-5 space-y-4">
            {groupedItems.length === 0 ? (
              <div className="py-10 px-4 rounded-xl border border-dashed border-slate-800 text-center text-xs text-slate-500">
                Tap products on the left from any shop. Each shop will get its own vendor &amp; WhatsApp order here.
              </div>
            ) : (
              <div className="space-y-4 max-h-[420px] overflow-y-auto pr-1">
                {groupedItems.map((group) => {
                  const groupVendorId = getDefaultVendorForGroup(group.category);
                  const matchingVendors = vendorList.filter(
                    (v) => v.category && v.category.toLowerCase().includes(group.category.toLowerCase())
                  );
                  const otherVendors = vendorList.filter(
                    (v) => !v.category || !v.category.toLowerCase().includes(group.category.toLowerCase())
                  );
                  const isAddingHere = addingVendorForGroup === group.category;
                  const isSendingHere = submittingGroup === group.category;

                  return (
                    <div
                      key={group.category}
                      className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5 space-y-3"
                    >
                      {/* Shop Group Header + Add Vendor */}
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="text-base">{group.emoji}</span>
                          <div>
                            <p className="text-xs font-black text-white">{group.shopName}</p>
                            <p className="text-[10px] text-slate-400">
                              {group.items.length} item{group.items.length !== 1 ? 's' : ''}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setAddingVendorForGroup(isAddingHere ? null : group.category)
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-[10.5px] font-bold transition cursor-pointer"
                        >
                          {isAddingHere ? <X size={11} /> : <UserPlus size={11} />}
                          <span>{isAddingHere ? 'Cancel' : '+ Add Vendor'}</span>
                        </button>
                      </div>

                      {/* Vendor Selector or Inline Add Vendor for THIS shop */}
                      {isAddingHere ? (
                        <div className="p-2.5 rounded-xl bg-slate-950 border border-cyan-500/35 space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={newVendorName}
                              onChange={(e) => setNewVendorName(e.target.value)}
                              placeholder="Vendor Name"
                              className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                            />
                            <input
                              type="tel"
                              value={newVendorPhone}
                              onChange={(e) => setNewVendorPhone(e.target.value)}
                              placeholder="WhatsApp Number"
                              className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSaveVendor(group.category)}
                            disabled={savingVendor}
                            className="w-full h-8 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            {savingVendor ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                            <span>Save {group.shopName} Vendor</span>
                          </button>
                        </div>
                      ) : (
                        <select
                          value={groupVendorId}
                          onChange={(e) =>
                            setVendorByGroup((prev) => ({
                              ...prev,
                              [group.category]: e.target.value,
                            }))
                          }
                          className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-bold text-white focus:outline-none focus:border-cyan-500 cursor-pointer"
                        >
                          {vendorList.length === 0 ? (
                            <option value="">No vendors — click + Add Vendor</option>
                          ) : (
                            <>
                              {matchingVendors.length > 0 && (
                                <optgroup label={`${group.shopName} Vendors`}>
                                  {matchingVendors.map((v) => (
                                    <option key={v.id} value={v.id}>
                                      {v.name} {v.phone ? `(${v.phone})` : '— No Phone'}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {otherVendors.length > 0 && (
                                <optgroup label={matchingVendors.length > 0 ? 'Other Vendors' : 'All Vendors'}>
                                  {otherVendors.map((v) => (
                                    <option key={v.id} value={v.id}>
                                      {v.name} {v.phone ? `(${v.phone})` : '— No Phone'}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </>
                          )}
                        </select>
                      )}

                      {/* Shop's Items */}
                      <div className="space-y-1.5">
                        {group.items.map(({ item, globalIndex }) => (
                          <div
                            key={globalIndex}
                            className="grid grid-cols-12 gap-1.5 items-center bg-slate-950/80 p-1.5 rounded-lg border border-white/5"
                          >
                            <div className="col-span-6">
                              <input
                                type="text"
                                list={datalistId}
                                value={item.name}
                                onChange={(e) => handleItemChange(globalIndex, 'name', e.target.value)}
                                placeholder="Item name"
                                className="w-full h-7 px-2 rounded bg-slate-900 border border-slate-800 text-[11.5px] font-semibold text-white focus:outline-none focus:border-cyan-500"
                              />
                            </div>
                            <div className="col-span-2">
                              <input
                                type="number"
                                min="0.1"
                                step="any"
                                value={item.qty}
                                onChange={(e) => handleItemChange(globalIndex, 'qty', e.target.value)}
                                className="w-full h-7 px-1 rounded bg-slate-900 border border-slate-800 text-[11.5px] font-bold text-center text-white focus:outline-none focus:border-cyan-500 tabular-nums"
                              />
                            </div>
                            <div className="col-span-3">
                              <select
                                value={item.unit}
                                onChange={(e) => handleItemChange(globalIndex, 'unit', e.target.value)}
                                className="w-full h-7 px-1 rounded bg-slate-900 border border-slate-800 text-[11px] font-semibold text-slate-200 focus:outline-none focus:border-cyan-500 cursor-pointer"
                              >
                                {SIMPLE_UNITS.map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="col-span-1 flex justify-center">
                              <button
                                type="button"
                                onClick={() => removeItemRow(globalIndex)}
                                aria-label="Remove item"
                                className="w-6 h-6 rounded hover:bg-rose-500/20 text-slate-500 hover:text-rose-400 flex items-center justify-center transition cursor-pointer"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Send only this shop's order (useful when multiple shops are queued) */}
                      {groupedItems.length > 1 && (
                        <div className="flex justify-end pt-0.5">
                          <button
                            type="button"
                            disabled={submittingGroup !== null}
                            onClick={() => handleSendGroup(group.category, true)}
                            className="h-7 px-3 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[10.5px] font-black uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                          >
                            {isSendingHere ? (
                              <Loader2 size={11} className="animate-spin" />
                            ) : (
                              <MessageCircle size={11} />
                            )}
                            <span>Send Only {group.shopName}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Delivery Date, Staff & Note */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1 mb-1">
                  <Calendar size={10} />
                  <span>Delivery Date</span>
                </label>
                <input
                  type="date"
                  value={expectedDate}
                  onChange={(e) => setExpectedDate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1 mb-1">
                  <User size={10} />
                  <span>Assign Staff (Optional)</span>
                </label>
                <select
                  value={assignedStaffId}
                  onChange={(e) => setAssignedStaffId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-white focus:outline-none focus:border-cyan-500 cursor-pointer"
                >
                  <option value="">Vendor Delivery / Self</option>
                  {staffMembers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}{s.designation ? ` (${s.designation})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Morning delivery"
                  className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            {/* Primary Send Button */}
            <div className="pt-1 flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={submittingGroup !== null || groupedItems.length === 0}
                onClick={() => handleSendAllGroups(true)}
                className="flex-1 h-10 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 transition-all cursor-pointer disabled:opacity-50"
              >
                {submittingGroup === 'ALL' ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <MessageCircle size={15} />
                )}
                <span>
                  {groupedItems.length > 1
                    ? `Send All (${groupedItems.length} Shops) on WhatsApp`
                    : 'Send on WhatsApp'}
                </span>
              </button>
              <button
                type="button"
                disabled={submittingGroup !== null || groupedItems.length === 0}
                onClick={() => handleSendAllGroups(false)}
                className="h-10 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                Save Only
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
