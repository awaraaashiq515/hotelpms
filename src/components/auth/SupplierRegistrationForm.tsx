'use client';

import React from 'react';

interface SupplierRegistrationFormProps {
  shopName: string;
  setShopName: (v: string) => void;
  category: string;
  setCategory: (v: string) => void;
  city: string;
  setCity: (v: string) => void;
  stateRegion: string;
  setStateRegion: (v: string) => void;
  gstNumber: string;
  setGstNumber: (v: string) => void;
  address: string;
  setAddress: (v: string) => void;
  upiId: string;
  setUpiId: (v: string) => void;
  minOrderAmount: string;
  setMinOrderAmount: (v: string) => void;
  deliveryNote: string;
  setDeliveryNote: (v: string) => void;
}

export function SupplierRegistrationForm({
  shopName, setShopName,
  category, setCategory,
  city, setCity,
  stateRegion, setStateRegion,
  gstNumber, setGstNumber,
  address, setAddress,
  upiId, setUpiId,
  minOrderAmount, setMinOrderAmount,
  deliveryNote, setDeliveryNote,
}: SupplierRegistrationFormProps) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
            Shop / Business Name <span className="text-rose-400">*</span>
          </label>
          <input
            type="text"
            required
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            className="w-full px-4 py-3 bg-slate-950/80 border border-white/15 rounded-2xl text-sm font-medium text-white placeholder-slate-500 focus:border-amber-500 outline-none"
            placeholder="e.g. Sharma Fresh Mart & Supplies"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
            Supply Category <span className="text-rose-400">*</span>
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-4 py-3 bg-slate-950/80 border border-white/15 rounded-2xl text-sm font-medium text-white focus:border-amber-500 outline-none"
          >
            <option value="Vegetables">Fresh Vegetables & Fruits</option>
            <option value="Grocery">Grocery & Spices</option>
            <option value="Dairy">Dairy & Bakery Products</option>
            <option value="Meat">Meat, Poultry & Seafood</option>
            <option value="Beverages">Beverages & Drinks</option>
            <option value="Housekeeping">Housekeeping & Cleaning</option>
            <option value="Toiletries">Hotel Toiletries & Amenities</option>
            <option value="Linen">Linen & Fabrics</option>
            <option value="Equipment">Kitchen & Hotel Equipment</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
            City <span className="text-rose-400">*</span>
          </label>
          <input
            type="text"
            required
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="w-full px-4 py-3 bg-slate-950/80 border border-white/15 rounded-2xl text-sm font-medium text-white placeholder-slate-500 focus:border-amber-500 outline-none"
            placeholder="e.g. Mandi"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
            State
          </label>
          <input
            type="text"
            value={stateRegion}
            onChange={(e) => setStateRegion(e.target.value)}
            className="w-full px-4 py-3 bg-slate-950/80 border border-white/15 rounded-2xl text-sm font-medium text-white placeholder-slate-500 focus:border-amber-500 outline-none"
            placeholder="e.g. Himachal Pradesh"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
          Shop / Warehouse Address <span className="text-rose-400">*</span>
        </label>
        <input
          type="text"
          required
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          className="w-full px-4 py-3 bg-slate-950/80 border border-white/15 rounded-2xl text-sm font-medium text-white placeholder-slate-500 focus:border-amber-500 outline-none"
          placeholder="Shop No., Market, Street Address"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
            GST Number (Optional)
          </label>
          <input
            type="text"
            value={gstNumber}
            onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
            className="w-full px-4 py-3 bg-slate-950/80 border border-white/15 rounded-2xl text-sm font-medium text-white placeholder-slate-500 focus:border-amber-500 outline-none"
            placeholder="02AAAAA0000A1Z5"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
            UPI ID (For Payments)
          </label>
          <input
            type="text"
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            className="w-full px-4 py-3 bg-slate-950/80 border border-white/15 rounded-2xl text-sm font-medium text-white placeholder-slate-500 focus:border-amber-500 outline-none"
            placeholder="shopname@okaxis"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
            Min Order (₹)
          </label>
          <input
            type="number"
            min="0"
            value={minOrderAmount}
            onChange={(e) => setMinOrderAmount(e.target.value)}
            className="w-full px-4 py-3 bg-slate-950/80 border border-white/15 rounded-2xl text-sm font-medium text-white placeholder-slate-500 focus:border-amber-500 outline-none"
            placeholder="500"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
          Delivery Timing / Note
        </label>
        <input
          type="text"
          value={deliveryNote}
          onChange={(e) => setDeliveryNote(e.target.value)}
          className="w-full px-4 py-3 bg-slate-950/80 border border-white/15 rounded-2xl text-sm font-medium text-white placeholder-slate-500 focus:border-amber-500 outline-none"
          placeholder="e.g. Same-day morning delivery 6 AM - 11 AM"
        />
      </div>
    </div>
  );
}
