'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Search, X, Bed, MapPin, ChefHat, Receipt, Users, Settings,
  ChevronDown, LayoutGrid, UtensilsCrossed, Monitor, Bell,
  Trash2, Download, Eye, Printer, ShoppingCart, ShoppingBag, FileText,
  Phone, Plus, Wine, Coffee, Store, ClipboardList, CalendarDays, History,
  Layers, BedDouble, Tv, Tablet,
} from 'lucide-react';
import { SelectRoomOrderModal } from '@/components/hotel/pos/SelectRoomOrderModal';

export interface RestaurantPosWorkspaceProps {
  propertyCode?: string | null;
  restaurantCode?: string | null;
  barPosEnabled?: boolean;
  cafePosEnabled?: boolean;
}

export function RestaurantPosWorkspace({
  propertyCode,
  barPosEnabled: barPosEnabledProp,
  cafePosEnabled: cafePosEnabledProp,
}: RestaurantPosWorkspaceProps) {
  const [showDisplays, setShowDisplays] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>('ALL');
  const [posSearch, setPosSearch] = useState<string>('');
  const [showRoomOrderModal, setShowRoomOrderModal] = useState(false);
  const [showInvoicesModal, setShowInvoicesModal] = useState(false);
  const [barEnabled, setBarEnabled] = useState<boolean>(barPosEnabledProp ?? true);
  const [cafeEnabled, setCafeEnabled] = useState<boolean>(cafePosEnabledProp ?? true);

  useEffect(() => {
    if (barPosEnabledProp !== undefined) setBarEnabled(barPosEnabledProp);
    if (cafePosEnabledProp !== undefined) setCafeEnabled(cafePosEnabledProp);
  }, [barPosEnabledProp, cafePosEnabledProp]);

  useEffect(() => {
    if (barPosEnabledProp !== undefined && cafePosEnabledProp !== undefined) return;
    fetch('/api/setup/properties')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.data) && data.data.length > 0) {
          const prop = propertyCode
            ? data.data.find((x: any) => x.code === propertyCode || x.id === propertyCode) || data.data[0]
            : data.data.find((x: any) => x.type === 'RESTAURANT') || data.data[0];
          if (prop) {
            if (barPosEnabledProp === undefined) setBarEnabled(prop.barPosEnabled !== false);
            if (cafePosEnabledProp === undefined) setCafeEnabled(prop.cafePosEnabled !== false);
          }
        }
      })
      .catch(() => {});
  }, [propertyCode, barPosEnabledProp, cafePosEnabledProp]);

  const p = propertyCode ? `/${propertyCode}` : '';
  const isPropMode = Boolean(propertyCode);

  const routes = {
    tables: isPropMode ? `${p}/operations/tables` : '/hotel/pos/tables',
    billing: isPropMode ? `${p}/billing` : '/hotel/pos/billing',
    roomOrders: isPropMode ? `${p}/room-orders` : '/hotel/pos/room-orders',
    dailyMenus: isPropMode ? `${p}/daily-menus` : '/hotel/daily-menus',
    mealPlans: isPropMode ? `${p}/meal-display` : '/hotel/pos/meal-display',
    masterDisplay: isPropMode ? `${p}/master-order-display` : '/master-order-display',
    kitchenPortal: '/kitchen-portal',
    kitchenDisplay: isPropMode ? `${p}/kitchen-display` : '/hotel/pos/kitchen-display',
    barDisplay: isPropMode ? `${p}/bar-display` : '/hotel/pos/bar-display',
    orderDisplay: '/order-display',
    mealHub: isPropMode ? `${p}/meal-display` : '/hotel/meal-and-service-hub',
    notifications: isPropMode ? `${p}/operations/notifications` : '/hotel/pos/notifications',
    settings: isPropMode ? `${p}/settings` : '/hotel/pos/settings',
    liveOverview: isPropMode ? `${p}/live-overview` : '/hotel/pos/live-overview',
    dayClosing: isPropMode ? `${p}/day-closing` : '/hotel/pos/day-closing',
    orders: isPropMode ? `${p}/orders` : '/hotel/pos/orders',
    kots: isPropMode ? `${p}/kots` : '/hotel/pos/kots',
    tableReservations: isPropMode ? `${p}/table-reservations` : '/hotel/pos/table-reservations',
    counterPayments: isPropMode ? `${p}/counter-payments` : '/hotel/pos/counter-payments',
    barPos: isPropMode ? `${p}/bar-pos` : '/hotel/pos/bar-pos',
    cafePos: isPropMode ? `${p}/cafe-pos` : '/hotel/pos/cafe-pos',
    occupancy: isPropMode ? `${p}/operations/occupancy` : '/hotel/pos/occupancy',
    products: isPropMode ? `${p}/products` : '/hotel/pos/products',
    categories: isPropMode ? `${p}/categories` : '/hotel/pos/categories',
    qrGallery: isPropMode ? `${p}/operations/tables/qr-gallery` : '/hotel/pos/tables/qr-gallery',
    qrDownload: isPropMode ? `${p}/operations/qr-download` : '/hotel/pos/qr-download',
    parking: isPropMode ? `${p}/operations/parking` : '/hotel/pos/parking',
    waste: isPropMode ? `${p}/operations/waste-management` : '/hotel/pos/waste-management',
    restaurantInvoices: isPropMode ? `${p}/invoices` : '/hotel/pos/invoices',
    hotelInvoices: isPropMode ? `${p}/hoteladmin/billing` : '/hotel/invoices?source=HOTEL',
    allInvoices: isPropMode ? `${p}/invoices` : '/hotel/invoices',
    payments: isPropMode ? `${p}/payments` : '/hotel/billing',
    staffPortal: isPropMode ? `/staff-portal${p}` : '/staff-portal',
    staffHub: isPropMode ? `${p}/staff` : '/hotel/staff',
  };

  const ordersCount = 4 + (barEnabled ? 1 : 0) + (cafeEnabled ? 1 : 0);
  const displaysCount = 5 + (barEnabled ? 1 : 0);
  const totalPosPagesCount = 6 + ordersCount + displaysCount + 8 + 5;

  const CATEGORIES = [
    { id: 'ALL', label: 'All POS Pages', count: totalPosPagesCount },
    { id: 'STATIONS', label: '⚡ Workstations', count: 6 },
    { id: 'ORDERS', label: '🛎️ Orders & KOTs', count: ordersCount },
    { id: 'DISPLAYS', label: '📺 Live Displays', count: displaysCount },
    { id: 'MENU', label: '📋 Menu & Floor', count: 8 },
    { id: 'BILLING', label: '💳 Billing & Staff', count: 5 },
  ];

  const matchesSearch = (text: string) => {
    if (!posSearch.trim()) return true;
    return text.toLowerCase().includes(posSearch.toLowerCase());
  };

  return (
    <div className="space-y-4 pt-1">
      {/* ── TOP CONTROL & QUICK CHANNELS DECK ── */}
      <div className="relative z-30 w-full flex flex-wrap xl:flex-nowrap items-center justify-between gap-2.5 p-2.5 sm:p-3 rounded-2xl bg-[#080d19]/95 border border-orange-500/35 shadow-2xl backdrop-blur-md">
        {/* Quick Action buttons */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
          {/* Dine In Direct */}
          <Link
            href={routes.tables}
            className="h-9 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-black text-[11px] uppercase tracking-wider flex items-center gap-2 shadow-md shadow-orange-500/25 active:scale-95 transition-all shrink-0"
            title="Dine In (Table Layout & Seating)"
          >
            <LayoutGrid size={14} />
            <span>Dine In</span>
          </Link>

          {/* Take Away Direct */}
          <Link
            href={routes.billing}
            className="h-9 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-black text-[11px] uppercase tracking-wider flex items-center gap-2 shadow-sm active:scale-95 transition-all shrink-0"
            title="Take Away Express Counter POS"
          >
            <Plus size={14} />
            <span>Take Away</span>
          </Link>

          {/* Room Order Direct (Dedicated Full Page) */}
          <Link
            href={routes.roomOrders}
            className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-[11px] uppercase tracking-wider flex items-center gap-2 shadow-md shadow-indigo-600/30 active:scale-95 transition-all shrink-0"
            title="Room Order (Dedicated Hotel Rooms Layout for POS)"
          >
            <BedDouble size={14} />
            <span>Room Order</span>
          </Link>

          {/* Daily Buffet & Menus Direct */}
          <Link
            href={routes.dailyMenus}
            className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-black text-[11px] uppercase tracking-wider flex items-center gap-2 shadow-md shadow-orange-500/25 active:scale-95 transition-all shrink-0"
            title="Today's Meal Menus & Daily Buffet Spreads (Breakfast, Lunch, Dinner)"
          >
            <UtensilsCrossed size={14} />
            <span>Daily Buffet Menus</span>
          </Link>

          {/* Meal Plans Direct */}
          <Link
            href={routes.mealPlans}
            className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white font-black text-[11px] uppercase tracking-wider flex items-center gap-2 shadow-md shadow-rose-500/25 active:scale-95 transition-all shrink-0"
            title="Meal Plans & Customer Meal Display"
          >
            <UtensilsCrossed size={14} />
            <span>Meal Plans</span>
          </Link>

          {/* Search Operations input */}
          <div className="relative hidden md:flex items-center shrink-0">
            <Search size={14} className="absolute left-3 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={posSearch}
              onChange={(e) => setPosSearch(e.target.value)}
              placeholder="Search POS pages, KOT, bill..."
              className="h-9 w-44 xl:w-48 pl-8 pr-8 text-xs font-medium text-slate-200 bg-slate-900/90 border border-slate-800 rounded-xl focus:border-orange-500/60 focus:outline-none placeholder:text-slate-500"
            />
            {posSearch && (
              <button
                onClick={() => setPosSearch('')}
                className="absolute right-2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Right Action Icons: Displays, Alerts, Settings, Support */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Displays Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowDisplays(!showDisplays);
              }}
              className={`flex items-center gap-1.5 h-9 px-3 rounded-xl transition-all border cursor-pointer ${showDisplays ? 'bg-indigo-950 text-indigo-300 border-indigo-500/50 shadow-md shadow-indigo-600/20' : 'bg-slate-900/90 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'}`}
              title="Kitchen, Bar, Master TV & Customer Displays"
            >
              <Monitor size={14} className="text-indigo-400" />
              <span className="text-[11px] font-bold">Displays</span>
              <ChevronDown size={11} className={`transition-transform duration-200 ${showDisplays ? 'rotate-180' : ''}`} />
            </button>
            {showDisplays && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowDisplays(false)}
                />
                <div className="absolute right-0 top-full mt-2 w-72 max-w-[90vw] bg-[#0c1322] border border-slate-700/90 rounded-2xl shadow-2xl py-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="px-3.5 py-1 text-[9px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-800 mb-1 flex items-center justify-between">
                    <span>Live Kitchen &amp; Displays</span>
                    <span className="text-[9px] text-indigo-400 font-bold">{displaysCount} Screens</span>
                  </div>

                  {/* 1. Master Order Display (TV) */}
                  <Link
                    href={routes.masterDisplay}
                    onClick={() => setShowDisplays(false)}
                    className="flex items-center gap-3 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-indigo-600/20 hover:text-indigo-300 transition-colors bg-indigo-950/40 border-b border-slate-800/80"
                  >
                    <span className="text-base">📺</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-black text-white">Master Order Display (TV)</span>
                        <span className="px-1.5 py-0.2 rounded bg-indigo-600 text-[8px] font-black text-white">50/50 TV</span>
                      </div>
                      <span className="text-[10px] text-slate-400 block truncate">Room dining + Staff delivery tracker</span>
                    </div>
                  </Link>

                  {/* 2. Kitchen Staff App (KDS) */}
                  <Link
                    href={routes.kitchenPortal}
                    onClick={() => setShowDisplays(false)}
                    className="flex items-center gap-3 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-orange-400 transition-colors"
                  >
                    <span className="text-base">👨‍🍳</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold">Kitchen Staff App (KDS)</span>
                        <span className="px-1.5 py-0.2 rounded bg-orange-600/30 text-orange-300 border border-orange-500/30 text-[8px] font-black">CHEF</span>
                      </div>
                      <span className="text-[10px] text-slate-400 block truncate">Chef order checklist &amp; stock portal</span>
                    </div>
                  </Link>

                  {/* 3. Station Kitchen Display */}
                  <Link
                    href={routes.kitchenDisplay}
                    onClick={() => setShowDisplays(false)}
                    className="flex items-center gap-3 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-rose-400 border-t border-slate-800/80 transition-colors"
                  >
                    <span className="text-base">🍳</span>
                    <div className="min-w-0 flex-1">
                      <span className="font-bold">Station Kitchen Display</span>
                      <span className="text-[10px] text-slate-400 block truncate">Station line cooking tickets</span>
                    </div>
                  </Link>

                  {/* 4. Bar Display (BDS) */}
                  {barEnabled && (
                    <Link
                      href={routes.barDisplay}
                      onClick={() => setShowDisplays(false)}
                      className="flex items-center gap-3 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-amber-400 border-t border-slate-800/80 transition-colors"
                    >
                      <span className="text-base">🍸</span>
                      <div className="min-w-0 flex-1">
                        <span className="font-bold">Bar Display (BDS)</span>
                        <span className="text-[10px] text-slate-400 block truncate">Beverages, cocktails &amp; drinks</span>
                      </div>
                    </Link>
                  )}

                  {/* 5. Customer Display (CDS) */}
                  <Link
                    href={routes.orderDisplay}
                    onClick={() => setShowDisplays(false)}
                    className="flex items-center gap-3 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-emerald-400 border-t border-slate-800/80 transition-colors"
                  >
                    <span className="text-base">📢</span>
                    <div className="min-w-0 flex-1">
                      <span className="font-bold">Customer Display (CDS)</span>
                      <span className="text-[10px] text-slate-400 block truncate">Audio chime &amp; guest TV pickup board</span>
                    </div>
                  </Link>

                  {/* 6. Meal & Service Hub */}
                  <Link
                    href={routes.mealHub}
                    onClick={() => setShowDisplays(false)}
                    className="flex items-center gap-3 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-sky-400 border-t border-slate-800/80 transition-colors"
                  >
                    <span className="text-base">🛎️</span>
                    <div className="min-w-0 flex-1">
                      <span className="font-bold">Meal &amp; Service Hub (Live)</span>
                      <span className="text-[10px] text-slate-400 block truncate">Floor runners &amp; service timing</span>
                    </div>
                  </Link>
                </div>
              </>
            )}
          </div>

          {/* POS Alerts */}
          <Link
            href={routes.notifications}
            className="flex items-center justify-center h-9 w-9 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white transition-all"
            title="Live POS Alerts & Orders"
          >
            <Bell size={15} className="text-amber-400" />
          </Link>

          {/* Restaurant Settings */}
          <Link
            href={routes.settings}
            className="flex items-center gap-1.5 h-9 px-3 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-orange-500/50 text-slate-300 hover:text-orange-300 transition-all shrink-0"
            title="Restaurant Settings (POS Profile, Bar/Cafe, UPI, Printers & Themes)"
          >
            <Settings size={14} className="text-orange-400" />
            <span className="text-[11px] font-bold hidden sm:inline">Settings</span>
          </Link>

          {/* Support Phone */}
          <a
            href="tel:+918679800074"
            className="hidden xl:flex items-center gap-2 h-9 px-3 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white transition-all text-xs font-bold shrink-0"
          >
            <Phone size={12} className="text-emerald-400" />
            <div className="flex flex-col text-left">
              <span className="text-[7px] uppercase font-black tracking-widest text-slate-500 leading-none">Support</span>
              <span className="text-[10px] font-black text-indigo-300 leading-none mt-0.5">+91 86798 00074</span>
            </div>
          </a>
        </div>
      </div>

      {/* ── CATEGORY QUICK FILTER PILLS ── */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        {CATEGORIES.map((cat) => {
          const isActive = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className={`h-7 px-3 rounded-lg text-[10px] font-bold uppercase tracking-wider shrink-0 transition-all cursor-pointer flex items-center gap-1.5 ${isActive
                ? 'bg-orange-500 text-white shadow-md shadow-orange-500/30 ring-1 ring-orange-400'
                : 'bg-slate-900/90 text-slate-400 hover:text-slate-200 border border-slate-800 hover:border-slate-700'
                }`}
            >
              <span>{cat.label}</span>
              <span className={`text-[9px] px-1.5 py-0.2 rounded-full font-black ${isActive ? 'bg-black/30 text-white' : 'bg-slate-800 text-slate-500'}`}>
                {cat.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* ── CORE WORKSTATIONS (TOP 6 HERO WORKSTATIONS) ── */}
      {(activeCategory === 'ALL' || activeCategory === 'STATIONS') && (
        <div>
          <div className="flex items-center justify-between mb-2.5 px-1">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-orange-400 shadow-[0_0_8px_rgba(251,146,60,0.6)]" />
              <span className="text-[11px] font-black uppercase tracking-wider text-orange-400">
                Primary POS Counters &amp; Workstations
              </span>
            </div>
            <span className="text-[10px] font-medium text-slate-500">6 Fast Terminals</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {/* 1: Billing Terminal */}
            {matchesSearch('POS Billing Terminal counter fast bill') && (
              <Link
                href={routes.billing}
                className="group relative flex flex-col justify-between p-3.5 rounded-2xl bg-gradient-to-br from-[#0c1424] to-[#080d19] border border-orange-500/30 hover:border-orange-500/70 hover:shadow-xl hover:shadow-orange-500/10 transition-all duration-200 active:scale-[0.98]"
              >
                <div className="flex items-start justify-between">
                  <div className="w-9 h-9 rounded-xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <Monitor className="w-4 h-4 text-orange-400" />
                  </div>
                  <span className="px-1.5 py-0.5 rounded text-[8px] font-black uppercase bg-orange-500/20 text-orange-300 border border-orange-500/30">
                    Fast Bill
                  </span>
                </div>
                <div className="mt-3">
                  <h4 className="text-xs font-bold text-white group-hover:text-orange-300 transition-colors truncate">
                    Billing Terminal
                  </h4>
                  <p className="text-[10px] text-slate-400 truncate mt-0.5">Quick split pay &amp; GST</p>
                </div>
              </Link>
            )}

            {/* 2: Table & Floor Layout */}
            {matchesSearch('Table Floor Layout Dine-in seating') && (
              <Link
                href={routes.tables}
                className="group relative flex flex-col justify-between p-3.5 rounded-2xl bg-gradient-to-br from-[#0c1424] to-[#080d19] border border-amber-500/30 hover:border-amber-500/70 hover:shadow-xl hover:shadow-amber-500/10 transition-all duration-200 active:scale-[0.98]"
              >
                <div className="flex items-start justify-between">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <LayoutGrid className="w-4 h-4 text-amber-400" />
                  </div>
                  <span className="px-1.5 py-0.5 rounded text-[8px] font-black uppercase bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    Floor Map
                  </span>
                </div>
                <div className="mt-3">
                  <h4 className="text-xs font-bold text-white group-hover:text-amber-300 transition-colors truncate">
                    Table &amp; Floors
                  </h4>
                  <p className="text-[10px] text-slate-400 truncate mt-0.5">Tables, seating &amp; occupancy</p>
                </div>
              </Link>
            )}

            {/* 3: Kitchen Display KDS */}
            {matchesSearch('Kitchen Display KDS orders chef prep') && (
              <Link
                href={routes.kitchenDisplay}
                className="group relative flex flex-col justify-between p-3.5 rounded-2xl bg-gradient-to-br from-[#0c1424] to-[#080d19] border border-rose-500/30 hover:border-rose-500/70 hover:shadow-xl hover:shadow-rose-500/10 transition-all duration-200 active:scale-[0.98]"
              >
                <div className="flex items-start justify-between">
                  <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <ChefHat className="w-4 h-4 text-rose-400" />
                  </div>
                  <span className="px-1.5 py-0.5 rounded text-[8px] font-black uppercase bg-rose-500/20 text-rose-300 border border-rose-500/30">
                    Live KDS
                  </span>
                </div>
                <div className="mt-3">
                  <h4 className="text-xs font-bold text-white group-hover:text-rose-300 transition-colors truncate">
                    Kitchen KDS
                  </h4>
                  <p className="text-[10px] text-slate-400 truncate mt-0.5">Tickets &amp; chef prep timer</p>
                </div>
              </Link>
            )}

            {/* 4: Room Service Orders */}
            {matchesSearch('Room Service Orders dining guest hotel') && (
              <Link
                href={routes.roomOrders}
                className="group relative flex flex-col justify-between p-3.5 rounded-2xl bg-gradient-to-br from-[#0c1424] to-[#080d19] border border-indigo-500/30 hover:border-indigo-500/70 hover:shadow-xl hover:shadow-indigo-500/10 transition-all duration-200 active:scale-[0.98]"
              >
                <div className="flex items-start justify-between">
                  <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <Bed className="w-4 h-4 text-indigo-400" />
                  </div>
                  <span className="px-1.5 py-0.5 rounded text-[8px] font-black uppercase bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                    In-Room
                  </span>
                </div>
                <div className="mt-3">
                  <h4 className="text-xs font-bold text-white group-hover:text-indigo-300 transition-colors truncate">
                    Room Orders
                  </h4>
                  <p className="text-[10px] text-slate-400 truncate mt-0.5">Guest rooms folio bill</p>
                </div>
              </Link>
            )}

            {/* 5: Live POS Overview */}
            {matchesSearch('Live Overview POS status radar tables') && (
              <Link
                href={routes.liveOverview}
                className="group relative flex flex-col justify-between p-3.5 rounded-2xl bg-gradient-to-br from-[#0c1424] to-[#080d19] border border-cyan-500/30 hover:border-cyan-500/70 hover:shadow-xl hover:shadow-cyan-500/10 transition-all duration-200 active:scale-[0.98]"
              >
                <div className="flex items-start justify-between">
                  <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <LayoutGrid className="w-4 h-4 text-cyan-400" />
                  </div>
                  <span className="px-1.5 py-0.5 rounded text-[8px] font-black uppercase bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                    Live Ops
                  </span>
                </div>
                <div className="mt-3">
                  <h4 className="text-xs font-bold text-white group-hover:text-cyan-300 transition-colors truncate">
                    Live Overview
                  </h4>
                  <p className="text-[10px] text-slate-400 truncate mt-0.5">Real-time orders radar</p>
                </div>
              </Link>
            )}

            {/* 6: Day Closing */}
            {matchesSearch('Day Closing register cash settlement shift') && (
              <Link
                href={routes.dayClosing}
                className="group relative flex flex-col justify-between p-3.5 rounded-2xl bg-gradient-to-br from-[#0c1424] to-[#080d19] border border-emerald-500/30 hover:border-emerald-500/70 hover:shadow-xl hover:shadow-emerald-500/10 transition-all duration-200 active:scale-[0.98]"
              >
                <div className="flex items-start justify-between">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <History className="w-4 h-4 text-emerald-400" />
                  </div>
                  <span className="px-1.5 py-0.5 rounded text-[8px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    Closing
                  </span>
                </div>
                <div className="mt-3">
                  <h4 className="text-xs font-bold text-white group-hover:text-emerald-300 transition-colors truncate">
                    Day Closing
                  </h4>
                  <p className="text-[10px] text-slate-400 truncate mt-0.5">Cash register &amp; daily tally</p>
                </div>
              </Link>
            )}
          </div>
        </div>
      )}

      {/* ── ALL REMAINING POS PAGES ORGANIZED BY DOMAINS ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-1">
        {/* Domain 1: Orders, KOTs & POS Terminals */}
        {(activeCategory === 'ALL' || activeCategory === 'ORDERS') && (
          <div className="p-3.5 rounded-2xl bg-[#090e1a]/85 border border-slate-800/90 space-y-2.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-orange-400" />
                <span className="text-[10px] font-black uppercase tracking-wider text-orange-400">
                  Orders, KOTs &amp; Specialized POS
                </span>
              </div>
              <span className="text-[9px] text-slate-500 font-bold">{ordersCount} Operations</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {matchesSearch('Orders Control Live order queue') && (
                <Link
                  href={routes.orders}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-orange-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-orange-500/15 flex items-center justify-center text-orange-400 group-hover:scale-110 transition-transform">
                    <ShoppingCart size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Orders Control
                    </span>
                    <span className="text-[9px] text-slate-500">Live order queue</span>
                  </div>
                </Link>
              )}

              {matchesSearch('KOTs List Kitchen tickets') && (
                <Link
                  href={routes.kots}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-orange-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-rose-500/15 flex items-center justify-center text-rose-400 group-hover:scale-110 transition-transform">
                    <ClipboardList size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      KOTs List
                    </span>
                    <span className="text-[9px] text-slate-500">Kitchen tickets</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Table Bookings Reservations') && (
                <Link
                  href={routes.tableReservations}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-amber-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center text-amber-400 group-hover:scale-110 transition-transform">
                    <CalendarDays size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Table Bookings
                    </span>
                    <span className="text-[9px] text-slate-500">Reservations</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Counter Payments Quick cashier') && (
                <Link
                  href={routes.counterPayments}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-emerald-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-400 group-hover:scale-110 transition-transform">
                    <Store size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Counter Payments
                    </span>
                    <span className="text-[9px] text-slate-500">Quick cashier</span>
                  </div>
                </Link>
              )}

              {barEnabled && matchesSearch('Bar POS Terminal Cocktails beers') && (
                <Link
                  href={routes.barPos}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-purple-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-purple-500/15 flex items-center justify-center text-purple-400 group-hover:scale-110 transition-transform">
                    <Wine size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Bar POS Terminal
                    </span>
                    <span className="text-[9px] text-slate-500">Cocktails &amp; beers</span>
                  </div>
                </Link>
              )}

              {cafeEnabled && matchesSearch('Cafe POS Terminal Bites coffee') && (
                <Link
                  href={routes.cafePos}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-amber-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center text-amber-400 group-hover:scale-110 transition-transform">
                    <Coffee size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Cafe POS Terminal
                    </span>
                    <span className="text-[9px] text-slate-500">Bites &amp; coffee</span>
                  </div>
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Domain 2: Live Displays & Monitoring */}
        {(activeCategory === 'ALL' || activeCategory === 'DISPLAYS') && (
          <div className="p-3.5 rounded-2xl bg-[#090e1a]/85 border border-slate-800/90 space-y-2.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
                <span className="text-[10px] font-black uppercase tracking-wider text-indigo-400">
                  Live Displays &amp; Kitchen Monitoring
                </span>
              </div>
              <span className="text-[9px] text-slate-500 font-bold">{displaysCount} Screens</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {matchesSearch('Master Order Display TV 50/50 Dual Room service dining Staff delivery tracker') && (
                <Link
                  href={routes.masterDisplay}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-indigo-950/40 border border-indigo-500/40 hover:border-indigo-400 hover:bg-indigo-900/40 transition-all group col-span-2 shadow-sm"
                >
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/20 flex items-center justify-center text-indigo-400 group-hover:scale-110 transition-transform">
                    <Tv size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[11.5px] font-black text-white group-hover:text-indigo-300 truncate">
                        Master Order Display (TV)
                      </span>
                      <span className="px-1.5 py-0.2 rounded bg-indigo-600 text-[8px] font-black text-white uppercase">
                        50/50 Dual TV
                      </span>
                    </div>
                    <span className="text-[9.5px] text-indigo-300/80 truncate block">
                      All-in-one Room service dining &amp; Staff delivery tracker
                    </span>
                  </div>
                </Link>
              )}

              {matchesSearch('Kitchen Staff App Chef KDS Portal') && (
                <Link
                  href={routes.kitchenPortal}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-orange-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-orange-500/15 flex items-center justify-center text-orange-400 group-hover:scale-110 transition-transform">
                    <ChefHat size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Kitchen Staff App
                    </span>
                    <span className="text-[9px] text-slate-500">Chef KDS Portal</span>
                  </div>
                </Link>
              )}

              {barEnabled && matchesSearch('Bar Display BDS Screen') && (
                <Link
                  href={routes.barDisplay}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-sky-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-sky-500/15 flex items-center justify-center text-sky-400 group-hover:scale-110 transition-transform">
                    <Wine size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Bar Display
                    </span>
                    <span className="text-[9px] text-slate-500">BDS Screen</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Customer Display CDS Screen') && (
                <Link
                  href={routes.orderDisplay}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-sky-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-sky-500/15 flex items-center justify-center text-sky-400 group-hover:scale-110 transition-transform">
                    <Monitor size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Customer Display
                    </span>
                    <span className="text-[9px] text-slate-500">CDS Screen</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Live Occupancy Table Radar') && (
                <Link
                  href={routes.occupancy}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-sky-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-sky-500/15 flex items-center justify-center text-sky-400 group-hover:scale-110 transition-transform">
                    <Eye size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Live Occupancy
                    </span>
                    <span className="text-[9px] text-slate-500">Table Radar</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Live Alerts Notifications Real-time audio chimes order updates') && (
                <Link
                  href={routes.notifications}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-amber-500/50 hover:bg-slate-800/60 transition-all group col-span-2"
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center text-amber-400 group-hover:scale-110 transition-transform">
                    <Bell size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Live Alerts &amp; Notifications
                    </span>
                    <span className="text-[9px] text-slate-500">Real-time audio chimes &amp; order updates</span>
                  </div>
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Domain 4: Menu, QR Standees & Floor Operations */}
        {(activeCategory === 'ALL' || activeCategory === 'MENU') && (
          <div className="p-3.5 rounded-2xl bg-[#090e1a]/85 border border-slate-800/90 space-y-2.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
                <span className="text-[10px] font-black uppercase tracking-wider text-violet-400">
                  Menu &amp; Floor Operations
                </span>
              </div>
              <span className="text-[9px] text-slate-500 font-bold">7 Operations</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {matchesSearch('Todays Buffet Menus Breakfast Lunch Dinner') && (
                <Link
                  href={routes.dailyMenus}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-gradient-to-r from-amber-500/10 to-orange-500/10 border border-amber-500/30 hover:border-amber-500/60 hover:bg-amber-500/20 transition-all group col-span-2 sm:col-span-1"
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-500/20 flex items-center justify-center text-amber-400 group-hover:scale-110 transition-transform">
                    <UtensilsCrossed size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-amber-300 group-hover:text-white truncate block flex items-center gap-1.5">
                      Today&apos;s Buffet Menus
                      <span className="text-[8px] px-1.5 py-0.2 rounded-full bg-amber-500/30 text-amber-200 border border-amber-500/40">BUFFET</span>
                    </span>
                    <span className="text-[9px] text-amber-400/80">Breakfast, Lunch &amp; Dinner</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Menu Items Dishes Pricing') && (
                <Link
                  href={routes.products}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-violet-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-violet-500/15 flex items-center justify-center text-violet-400 group-hover:scale-110 transition-transform">
                    <UtensilsCrossed size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Menu Items
                    </span>
                    <span className="text-[9px] text-slate-500">Dishes &amp; Pricing</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Categories Menu Groups') && (
                <Link
                  href={routes.categories}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-violet-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-violet-500/15 flex items-center justify-center text-violet-400 group-hover:scale-110 transition-transform">
                    <Layers size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Categories
                    </span>
                    <span className="text-[9px] text-slate-500">Menu Groups</span>
                  </div>
                </Link>
              )}

              {matchesSearch('QR Gallery Table Standees') && (
                <Link
                  href={routes.qrGallery}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-violet-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-violet-500/15 flex items-center justify-center text-violet-400 group-hover:scale-110 transition-transform">
                    <Printer size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      QR Gallery
                    </span>
                    <span className="text-[9px] text-slate-500">Table Standees</span>
                  </div>
                </Link>
              )}

              {matchesSearch('QR Downloads PDFs Assets') && (
                <Link
                  href={routes.qrDownload}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-violet-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-violet-500/15 flex items-center justify-center text-violet-400 group-hover:scale-110 transition-transform">
                    <Download size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      QR Downloads
                    </span>
                    <span className="text-[9px] text-slate-500">PDFs &amp; Assets</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Valet Parking Token Management') && (
                <Link
                  href={routes.parking}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-violet-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-violet-500/15 flex items-center justify-center text-violet-400 group-hover:scale-110 transition-transform">
                    <MapPin size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Valet Parking
                    </span>
                    <span className="text-[9px] text-slate-500">Token Management</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Food Waste Kitchen Logs') && (
                <Link
                  href={routes.waste}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-violet-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-violet-500/15 flex items-center justify-center text-violet-400 group-hover:scale-110 transition-transform">
                    <Trash2 size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Food Waste
                    </span>
                    <span className="text-[9px] text-slate-500">Kitchen Logs</span>
                  </div>
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Domain 5: Billing, Invoices, Cashier & Staff */}
        {(activeCategory === 'ALL' || activeCategory === 'BILLING') && (
          <div className="p-3.5 rounded-2xl bg-[#090e1a]/85 border border-slate-800/90 space-y-2.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
                <span className="text-[10px] font-black uppercase tracking-wider text-indigo-400">
                  Billing, Invoices &amp; Staff
                </span>
              </div>
              <span className="text-[9px] text-slate-500 font-bold">5 Operations</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {matchesSearch('Invoices Bills Hotel Restaurant GST bills') && (
                <button
                  type="button"
                  onClick={() => setShowInvoicesModal(true)}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-indigo-500/50 hover:bg-slate-800/60 transition-all group text-left cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/15 flex items-center justify-center text-indigo-400 group-hover:scale-110 transition-transform">
                    <FileText size={15} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Invoices &amp; Bills
                    </span>
                    <span className="text-[9px] text-slate-500">Hotel &amp; Restaurant GST bills</span>
                  </div>
                </button>
              )}

              {matchesSearch('Payments Settlements') && (
                <Link
                  href={routes.payments}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-indigo-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/15 flex items-center justify-center text-indigo-400 group-hover:scale-110 transition-transform">
                    <Receipt size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Payments
                    </span>
                    <span className="text-[9px] text-slate-500">Settlements</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Staff Portal Waiter tablet') && (
                <Link
                  href={routes.staffPortal}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-indigo-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/15 flex items-center justify-center text-indigo-400 group-hover:scale-110 transition-transform">
                    <Tablet size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Staff Portal
                    </span>
                    <span className="text-[9px] text-slate-500">Waiter tablet</span>
                  </div>
                </Link>
              )}

              {matchesSearch('POS Staff Hub Rosters shifts') && (
                <Link
                  href={routes.staffHub}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-indigo-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/15 flex items-center justify-center text-indigo-400 group-hover:scale-110 transition-transform">
                    <Users size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      POS Staff Hub
                    </span>
                    <span className="text-[9px] text-slate-500">Rosters &amp; shifts</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Restaurant Settings POS profile Bar Cafe UPI printers themes') && (
                <Link
                  href={routes.settings}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-orange-500/50 hover:bg-slate-800/60 transition-all group col-span-2"
                >
                  <div className="w-8 h-8 rounded-lg bg-orange-500/15 flex items-center justify-center text-orange-400 group-hover:scale-110 transition-transform">
                    <Settings size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Restaurant Settings
                    </span>
                    <span className="text-[9px] text-slate-500">POS profile, Bar/Cafe, UPI, printers &amp; themes</span>
                  </div>
                </Link>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Room Order Selector Modal ── */}
      <SelectRoomOrderModal
        isOpen={showRoomOrderModal}
        onClose={() => setShowRoomOrderModal(false)}
      />

      {/* ── Invoices & Bills Picker Modal (Restaurant / Hotel) ── */}
      {showInvoicesModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowInvoicesModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[#0d1122] border border-indigo-500/30 p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                  <FileText size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Invoices &amp; Bills</h3>
                  <p className="text-[11px] text-slate-400">Choose which invoices to open</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInvoicesModal(false)}
                className="p-2 rounded-xl bg-slate-800/80 text-slate-400 hover:text-white hover:bg-slate-700 transition-all cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Link
                href={routes.restaurantInvoices}
                onClick={() => setShowInvoicesModal(false)}
                className="group flex flex-col items-center justify-center gap-3 p-5 rounded-2xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/35 hover:border-emerald-400 transition-all duration-200 text-center active:scale-95"
              >
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300 group-hover:scale-110 transition-transform">
                  <UtensilsCrossed size={24} />
                </div>
                <div>
                  <p className="text-sm font-black text-white">Restaurant Invoices</p>
                  <p className="text-[11px] text-emerald-200/75 mt-0.5">Dine-In, Takeaway &amp; POS Bills</p>
                </div>
              </Link>

              <Link
                href={routes.hotelInvoices}
                onClick={() => setShowInvoicesModal(false)}
                className="group flex flex-col items-center justify-center gap-3 p-5 rounded-2xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/35 hover:border-indigo-400 transition-all duration-200 text-center active:scale-95"
              >
                <div className="w-12 h-12 rounded-2xl bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center text-indigo-300 group-hover:scale-110 transition-transform">
                  <Bed size={24} />
                </div>
                <div>
                  <p className="text-sm font-black text-white">Hotel Invoices</p>
                  <p className="text-[11px] text-indigo-200/75 mt-0.5">Room Stays &amp; Folio Bills</p>
                </div>
              </Link>
            </div>

            <Link
              href={routes.allInvoices}
              onClick={() => setShowInvoicesModal(false)}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/60 text-xs font-bold text-slate-300 hover:text-white flex items-center justify-center gap-2 transition-all"
            >
              <span>View All Combined Invoices (Hotel + Restaurant)</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
