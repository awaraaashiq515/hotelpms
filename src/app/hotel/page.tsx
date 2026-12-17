'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Sparkles, Search, X, Calendar, Bed, PlusCircle, DoorOpen, ScrollText,
  TrendingUp, Globe, BarChart3, MapPin, BrushIcon, Wrench, Cpu, Shirt,
  Package, Building2, ChefHat, Receipt, Moon, Banknote,
  IndianRupee, Users, Crown, Brain, Wifi, Settings,
  ChevronDown, ChevronRight, Hotel, LayoutGrid, Star, Handshake, BookOpen, Tablet,
  UserCheck, Radio, Navigation, UtensilsCrossed, Monitor, Bell,
  Trash2, Download, Eye, Printer, ShoppingCart, ShoppingBag, Tag, Bike, FileText,
  Phone, Music2, Lock, Plus,
  Wine, Coffee, Store, ClipboardList, CalendarDays, History, Layers, BedDouble, ConciergeBell, CreditCard,
  ShieldCheck, Tv, Waves, ShieldAlert, QrCode, Heart, MessageSquare,
} from 'lucide-react';
import { LiveClock } from '@/components/hotel/ui/LiveClock';
import { SelectRoomOrderModal } from '@/components/hotel/pos/SelectRoomOrderModal';
import { DailyShortcutsSection } from '@/components/hotel/DailyShortcutsSection';

/* ─── Module sub-card (same as before) ─── */
function ModuleCard({ name, href, icon: Icon, iconColor, iconBg, cardBorder }: {
  name: string; href: string; icon: React.ComponentType<any>;
  iconColor: string; iconBg: string; cardBorder: string;
  key?: any;
}) {
  return (
    <Link
      href={href}
      className={`group relative flex flex-col items-center justify-center gap-2.5 p-4 rounded-2xl bg-[#0f172a] border ${cardBorder} hover:bg-[#131f35] transition-all duration-200 text-center min-h-[100px] w-full cursor-pointer overflow-hidden`}
    >
      <div className={`w-10 h-10 rounded-xl ${iconBg} flex items-center justify-center transition-transform duration-200 group-hover:scale-110`}>
        <Icon className={`w-[18px] h-[18px] ${iconColor}`} strokeWidth={1.8} />
      </div>
      <span className="text-[11px] font-semibold text-slate-300 group-hover:text-white leading-tight px-1 transition-colors line-clamp-2">
        {name}
      </span>
    </Link>
  );
}

/* ─── Dedicated Daily Operations & Frequent Routine Workspace (Used Daily or Every 2-4 Days) ─── */
function DailyOperationsWorkspace({ modules, dept }: { modules: any[]; dept: any }) {
  const [activeCategory, setActiveCategory] = useState<string>('ALL');
  const [filterText, setFilterText] = useState<string>('');

  const CATEGORIES = [
    { id: 'ALL', label: 'All Daily & Routine', emoji: '⚡' },
    { id: 'FRONT_DESK', label: 'Front Desk & Arrival', emoji: '🏨' },
    { id: 'ROOMS_HK', label: 'Rooms & Housekeeping', emoji: '🛏️' },
    { id: 'DINING_POS', label: 'Dining, Kitchen & POS', emoji: '🍽️' },
    { id: 'FINANCE', label: 'Cash & Night Audit', emoji: '💰' },
    { id: 'STAFF', label: 'Staff & Attendance', emoji: '📍' },
  ];

  const filtered = modules.filter((m) => {
    const matchesCat = activeCategory === 'ALL' || m.category === activeCategory;
    const matchesSearch = !filterText.trim() || m.name.toLowerCase().includes(filterText.toLowerCase());
    return matchesCat && matchesSearch;
  });

  return (
    <div className="space-y-4 pt-1">
      {/* ── Sub-header Banner & Quick Filters ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-[#080d19]/95 border border-amber-500/35 shadow-xl backdrop-blur-md">
        {/* Category Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {CATEGORIES.map((cat) => {
            const count = cat.id === 'ALL' ? modules.length : modules.filter((m) => m.category === cat.id).length;
            if (count === 0) return null;
            const isSelected = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`h-8 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer ${isSelected
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black shadow-md shadow-amber-500/25 scale-[1.02]'
                  : 'bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 hover:text-white border border-slate-700/60'
                  }`}
              >
                <span>{cat.emoji}</span>
                <span>{cat.label}</span>
                <span
                  className={`text-[9.5px] px-1.5 py-0.5 rounded-full font-black ${isSelected ? 'bg-slate-950/30 text-slate-950' : 'bg-slate-700 text-slate-300'
                    }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Quick Search inside Daily Operations */}
        <div className="relative min-w-[220px] flex-1 sm:flex-initial">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Search daily routine pages..."
            className="w-full h-8 pl-8 pr-7 text-xs rounded-xl bg-slate-900 border border-slate-700/80 text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
          />
          {filterText && (
            <button
              onClick={() => setFilterText('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* ── Filtered Module Cards Grid ── */}
      {filtered.length === 0 ? (
        <div className="py-12 text-center text-slate-500 text-xs rounded-2xl border border-slate-800/80 bg-slate-900/40">
          No daily operations match &quot;{filterText}&quot; in this category.
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-3 relative z-10">
          {filtered.map((mod) => (
            <ModuleCard
              key={mod.name}
              name={mod.name}
              href={mod.href}
              icon={mod.icon}
              iconColor={dept.iconColor}
              iconBg={dept.iconBg}
              cardBorder={dept.cardBorder}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ─── Distinct Premium Restaurant & POS Workspace Component (All POS Pages Integrated) ─── */
function RestaurantPosWorkspace({ restaurantCode }: { restaurantCode: string | null }) {
  const router = useRouter();
  const [showLiveOrder, setShowLiveOrder] = useState(false);
  const [showDisplays, setShowDisplays] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>('ALL');
  const [posSearch, setPosSearch] = useState<string>('');
  const [showRoomOrderModal, setShowRoomOrderModal] = useState(false);
  const [showInvoicesModal, setShowInvoicesModal] = useState(false);

  const CATEGORIES = [
    { id: 'ALL', label: 'All POS Pages', count: 32 },
    { id: 'STATIONS', label: '⚡ Workstations', count: 6 },
    { id: 'ORDERS', label: '🛎️ Orders & KOTs', count: 6 },
    { id: 'DISPLAYS', label: '📺 Live Displays', count: 7 },
    { id: 'MENU', label: '📋 Menu & Floor', count: 8 },
    { id: 'BILLING', label: '💳 Billing & Staff', count: 5 },
  ];

  // Helper filter
  const matchesSearch = (text: string) => {
    if (!posSearch.trim()) return true;
    return text.toLowerCase().includes(posSearch.toLowerCase());
  };

  return (
    <div className="space-y-4 pt-1">
      {/* ── TOP CONTROL & QUICK CHANNELS DECK ── */}
      <div className="relative z-30 w-full flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-[#080d19]/95 border border-orange-500/35 shadow-2xl backdrop-blur-md">
        {/* Quick Action buttons */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
          {/* Dine In Direct */}
          <Link
            href="/hotel/pos/tables"
            className="h-9 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-black text-[11px] uppercase tracking-wider flex items-center gap-2 shadow-md shadow-orange-500/25 active:scale-95 transition-all shrink-0"
            title="Dine In (Table Layout & Seating)"
          >
            <LayoutGrid size={14} />
            <span>Dine In</span>
          </Link>

          {/* Take Away Direct */}
          <Link
            href="/hotel/pos/billing"
            className="h-9 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-black text-[11px] uppercase tracking-wider flex items-center gap-2 shadow-sm active:scale-95 transition-all shrink-0"
            title="Take Away Express Counter POS"
          >
            <Plus size={14} />
            <span>Take Away</span>
          </Link>

          {/* Room Order Direct (Dedicated Full Page) */}
          <Link
            href="/hotel/pos/room-orders"
            className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-[11px] uppercase tracking-wider flex items-center gap-2 shadow-md shadow-indigo-600/30 active:scale-95 transition-all shrink-0"
            title="Room Order (Dedicated Hotel Rooms Layout for POS)"
          >
            <BedDouble size={14} />
            <span>Room Order</span>
          </Link>

          {/* Daily Buffet & Menus Direct */}
          <Link
            href="/hotel/daily-menus"
            className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-black text-[11px] uppercase tracking-wider flex items-center gap-2 shadow-md shadow-orange-500/25 active:scale-95 transition-all shrink-0"
            title="Today's Meal Menus & Daily Buffet Spreads (Breakfast, Lunch, Dinner)"
          >
            <UtensilsCrossed size={14} />
            <span>Daily Buffet Menus</span>
          </Link>

          {/* Live Order Dropdown (Pickup / Room Service) */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowLiveOrder(!showLiveOrder);
                setShowDisplays(false);
              }}
              className="h-9 px-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-black text-[11px] uppercase tracking-wider flex items-center gap-2 shadow-md shadow-violet-600/25 active:scale-95 transition-all"
              title="Live Order Channels (Pickup, Room Service)"
            >
              <ShoppingBag size={14} />
              <span>Channels</span>
              <ChevronDown size={12} className={`transition-transform duration-200 ${showLiveOrder ? 'rotate-180' : ''}`} />
            </button>
            {showLiveOrder && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowLiveOrder(false)}
                />
                <div className="absolute left-0 top-full mt-2 w-60 bg-slate-900 border border-slate-700/90 rounded-2xl shadow-2xl py-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="px-3.5 py-1 text-[9px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-800 mb-1">
                    Select Channel
                  </div>
                  <Link
                    href="/hotel/pos/billing?type=PICKUP"
                    onClick={() => setShowLiveOrder(false)}
                    className="flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-orange-400 transition-colors"
                  >
                    <span className="text-base">🛍️</span> Counter Pick Up / Takeaway
                  </Link>
                  <Link
                    href="/hotel/pos/room-orders"
                    onClick={() => setShowLiveOrder(false)}
                    className="flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-indigo-400 transition-colors border-t border-slate-800/80"
                  >
                    <span className="text-base">🏨</span> Room Service
                  </Link>
                </div>
              </>
            )}
          </div>

          {/* Search Operations input */}
          <div className="relative hidden md:flex items-center shrink-0">
            <Search size={14} className="absolute left-3 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={posSearch}
              onChange={(e) => setPosSearch(e.target.value)}
              placeholder="Search POS pages, KOT, bill..."
              className="h-9 w-52 pl-8 pr-8 text-xs font-medium text-slate-200 bg-slate-900/90 border border-slate-800 rounded-xl focus:border-orange-500/60 focus:outline-none placeholder:text-slate-500"
            />
            {posSearch && (
              <button
                onClick={() => setPosSearch('')}
                className="absolute right-2 text-slate-400 hover:text-white"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Right Action Icons: Displays, Alerts, Support, Full POS */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Displays Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowDisplays(!showDisplays);
                setShowLiveOrder(false);
              }}
              className={`flex items-center gap-1.5 h-9 px-3 rounded-xl transition-all border ${showDisplays ? 'bg-indigo-950 text-indigo-300 border-indigo-500/50 shadow-md shadow-indigo-600/20' : 'bg-slate-900/90 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'}`}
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
                <div className="absolute left-0 top-full mt-2 w-72 max-w-[90vw] bg-[#0c1322] border border-slate-700/90 rounded-2xl shadow-2xl py-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="px-3.5 py-1 text-[9px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-800 mb-1 flex items-center justify-between">
                    <span>Live Kitchen &amp; Displays</span>
                    <span className="text-[9px] text-indigo-400 font-bold">6 Screens</span>
                  </div>

                  {/* 1. Master Order Display (TV) */}
                  <Link
                    href="/master-order-display"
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
                    href="/kitchen-portal"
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
                    href="/hotel/pos/kitchen-display"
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
                  <Link
                    href="/hotel/pos/bar-display"
                    onClick={() => setShowDisplays(false)}
                    className="flex items-center gap-3 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-amber-400 border-t border-slate-800/80 transition-colors"
                  >
                    <span className="text-base">🍸</span>
                    <div className="min-w-0 flex-1">
                      <span className="font-bold">Bar Display (BDS)</span>
                      <span className="text-[10px] text-slate-400 block truncate">Beverages, cocktails &amp; drinks</span>
                    </div>
                  </Link>

                  {/* 5. Customer Display (CDS) */}
                  <Link
                    href="/order-display"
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
                    href="/hotel/meal-and-service-hub"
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
            href="/hotel/pos/notifications"
            className="flex items-center justify-center h-9 w-9 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white transition-all"
            title="Live POS Alerts & Orders"
          >
            <Bell size={15} className="text-amber-400" />
          </Link>

          {/* Restaurant Settings */}
          <Link
            href="/hotel/pos/settings"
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
                Primary POS Counters & Workstations
              </span>
            </div>
            <span className="text-[10px] font-medium text-slate-500">6 Fast Terminals</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {/* 1: Billing Terminal */}
            {matchesSearch('POS Billing Terminal counter fast bill') && (
              <Link
                href="/hotel/pos/billing"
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
                  <p className="text-[10px] text-slate-400 truncate mt-0.5">Quick split pay & GST</p>
                </div>
              </Link>
            )}

            {/* 2: Table & Floor Layout */}
            {matchesSearch('Table Floor Layout Dine-in seating') && (
              <Link
                href="/hotel/pos/tables"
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
                    Table & Floors
                  </h4>
                  <p className="text-[10px] text-slate-400 truncate mt-0.5">Tables, seating & occupancy</p>
                </div>
              </Link>
            )}

            {/* 3: Kitchen Display KDS */}
            {matchesSearch('Kitchen Display KDS orders chef prep') && (
              <Link
                href="/hotel/pos/kitchen-display"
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
                  <p className="text-[10px] text-slate-400 truncate mt-0.5">Tickets & chef prep timer</p>
                </div>
              </Link>
            )}

            {/* 4: Room Service Orders */}
            {matchesSearch('Room Service Orders dining guest hotel') && (
              <Link
                href="/hotel/pos/room-orders"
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
                href="/hotel/pos/live-overview"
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
                href="/hotel/pos/day-closing"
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
                  <p className="text-[10px] text-slate-400 truncate mt-0.5">Cash register & daily tally</p>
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
                  Orders, KOTs & Specialized POS
                </span>
              </div>
              <span className="text-[9px] text-slate-500 font-bold">6 Operations</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/hotel/pos/orders"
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

              <Link
                href="/hotel/pos/kots"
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

              <Link
                href="/hotel/pos/table-reservations"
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

              <Link
                href="/hotel/pos/counter-payments"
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

              <Link
                href="/hotel/pos/bar-pos"
                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-purple-500/50 hover:bg-slate-800/60 transition-all group"
              >
                <div className="w-8 h-8 rounded-lg bg-purple-500/15 flex items-center justify-center text-purple-400 group-hover:scale-110 transition-transform">
                  <Wine size={15} />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                    Bar POS Terminal
                  </span>
                  <span className="text-[9px] text-slate-500">Cocktails & beers</span>
                </div>
              </Link>

              <Link
                href="/hotel/pos/cafe-pos"
                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-amber-500/50 hover:bg-slate-800/60 transition-all group"
              >
                <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center text-amber-400 group-hover:scale-110 transition-transform">
                  <Coffee size={15} />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                    Cafe POS Terminal
                  </span>
                  <span className="text-[9px] text-slate-500">Bites & coffee</span>
                </div>
              </Link>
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
              <span className="text-[9px] text-slate-500 font-bold">7 Screens</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/master-order-display"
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

              <Link
                href="/kitchen-portal"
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
              <Link
                href="/hotel/pos/kitchen-display"
                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-sky-500/50 hover:bg-slate-800/60 transition-all group"
              >
                <div className="w-8 h-8 rounded-lg bg-rose-500/15 flex items-center justify-center text-rose-400 group-hover:scale-110 transition-transform">
                  <ChefHat size={15} />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                    Kitchen Display
                  </span>
                  <span className="text-[9px] text-slate-500">KDS Screen</span>
                </div>
              </Link>

              <Link
                href="/hotel/pos/bar-display"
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

              <Link
                href="/order-display"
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

              <Link
                href="/hotel/pos/occupancy"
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

              <Link
                href="/hotel/pos/notifications"
                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-amber-500/50 hover:bg-slate-800/60 transition-all group col-span-2"
              >
                <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center text-amber-400 group-hover:scale-110 transition-transform">
                  <Bell size={15} />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                    Live Alerts & Notifications
                  </span>
                  <span className="text-[9px] text-slate-500">Real-time audio chimes & order updates</span>
                </div>
              </Link>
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
                  Menu & Floor Operations
                </span>
              </div>
              <span className="text-[9px] text-slate-500 font-bold">7 Operations</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/hotel/daily-menus"
                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-gradient-to-r from-amber-500/10 to-orange-500/10 border border-amber-500/30 hover:border-amber-500/60 hover:bg-amber-500/20 transition-all group col-span-2 sm:col-span-1"
              >
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 flex items-center justify-center text-amber-400 group-hover:scale-110 transition-transform">
                  <UtensilsCrossed size={15} />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-amber-300 group-hover:text-white truncate block flex items-center gap-1.5">
                    Today's Buffet Menus
                    <span className="text-[8px] px-1.5 py-0.2 rounded-full bg-amber-500/30 text-amber-200 border border-amber-500/40">BUFFET</span>
                  </span>
                  <span className="text-[9px] text-amber-400/80">Breakfast, Lunch & Dinner</span>
                </div>
              </Link>
              <Link
                href="/hotel/pos/products"
                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-violet-500/50 hover:bg-slate-800/60 transition-all group"
              >
                <div className="w-8 h-8 rounded-lg bg-violet-500/15 flex items-center justify-center text-violet-400 group-hover:scale-110 transition-transform">
                  <UtensilsCrossed size={15} />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                    Menu Items
                  </span>
                  <span className="text-[9px] text-slate-500">Dishes & Pricing</span>
                </div>
              </Link>

              <Link
                href="/hotel/pos/categories"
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

              <Link
                href="/hotel/pos/tables/qr-gallery"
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

              <Link
                href="/hotel/pos/qr-download"
                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-violet-500/50 hover:bg-slate-800/60 transition-all group"
              >
                <div className="w-8 h-8 rounded-lg bg-violet-500/15 flex items-center justify-center text-violet-400 group-hover:scale-110 transition-transform">
                  <Download size={15} />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                    QR Downloads
                  </span>
                  <span className="text-[9px] text-slate-500">PDFs & Assets</span>
                </div>
              </Link>

              <Link
                href="/hotel/pos/parking"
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

              <Link
                href="/hotel/pos/waste-management"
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
                  Billing, Invoices & Staff
                </span>
              </div>
              <span className="text-[9px] text-slate-500 font-bold">5 Operations</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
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

              <Link
                href="/hotel/billing"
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

              <Link
                href="/staff-portal"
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

              <Link
                href="/hotel/staff"
                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-indigo-500/50 hover:bg-slate-800/60 transition-all group"
              >
                <div className="w-8 h-8 rounded-lg bg-indigo-500/15 flex items-center justify-center text-indigo-400 group-hover:scale-110 transition-transform">
                  <Users size={15} />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                    POS Staff Hub
                  </span>
                  <span className="text-[9px] text-slate-500">Rosters & shifts</span>
                </div>
              </Link>

              <Link
                href="/hotel/pos/settings"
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
                className="p-2 rounded-xl bg-slate-800/80 text-slate-400 hover:text-white hover:bg-slate-700 transition-all"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Restaurant Invoices -> dedicated /hotel/pos/invoices page */}
              <Link
                href="/hotel/pos/invoices"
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

              {/* Hotel Invoices */}
              <Link
                href="/hotel/invoices?source=HOTEL"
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
              href="/hotel/invoices"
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

const DEPARTMENTS = [
  {
    name: 'Daily Operations & Routine',
    shortName: 'Daily Routine',
    badge: 'DAILY USE',
    emoji: '⚡',
    labelColor: 'text-amber-400',
    dotColor: 'bg-amber-400',
    glowColor: 'rgba(251,191,36,0.35)',
    borderActive: 'rgba(251,191,36,0.6)',
    borderIdle: 'rgba(251,191,36,0.22)',
    gradFrom: 'rgba(251,191,36,0.18)',
    gradTo: 'rgba(251,191,36,0.05)',
    iconColor: 'text-amber-400',
    iconBg: 'bg-amber-500/15',
    cardBorder: 'border-slate-800 hover:border-amber-500/40',
    modules: [
      // ── Front Desk & Guest Arrival (Daily) ──
      { name: 'Check-In Terminal', href: '/hotel/checkin', icon: DoorOpen, category: 'FRONT_DESK' },
      { name: 'Check-Out Terminal', href: '/hotel/checkout', icon: DoorOpen, category: 'FRONT_DESK' },
      { name: 'Invoices & Billing', href: '/hotel/invoices', icon: Receipt, category: 'FRONT_DESK' },
      { name: 'Room Availability Matrix', href: '/hotel/calendar', icon: Calendar, category: 'FRONT_DESK' },
      { name: 'Bookings Manager', href: '/hotel/bookings', icon: PlusCircle, category: 'FRONT_DESK' },
      { name: 'Customers & Guests', href: '/hotel/guests', icon: Users, category: 'FRONT_DESK' },
      { name: 'Room Door QR Placards', href: '/hotel/rooms/qr-codes', icon: QrCode, category: 'FRONT_DESK' },
      { name: 'Agent Bookings', href: '/hotel/agent-bookings', icon: Handshake, category: 'FRONT_DESK' },
      { name: 'Live Notifications', href: '/hotel/notifications', icon: Bell, category: 'FRONT_DESK' },

      // ── Rooms, Housekeeping & Floor Routine (Daily / 2-4 Days) ──
      { name: 'Room Status Board', href: '/hotel/rooms?tab=board', icon: MapPin, category: 'ROOMS_HK' },
      { name: 'Housekeeping Console', href: '/hotel/housekeeping', icon: BrushIcon, category: 'ROOMS_HK' },
      { name: 'Lost & Found Registry', href: '/hotel/lost-found', icon: MapPin, category: 'ROOMS_HK' },
      { name: 'Maintenance Control', href: '/hotel/maintenance', icon: Wrench, category: 'ROOMS_HK' },
      { name: 'Laundry Service', href: '/hotel/laundry', icon: Shirt, category: 'ROOMS_HK' },

      // ── Dining, Kitchen & POS Routine (Daily) ──
      { name: 'POS Billing Terminal', href: '/hotel/pos/billing', icon: Monitor, category: 'DINING_POS', isPosOnly: true },
      { name: 'Table Layout & Floors', href: '/hotel/pos/tables', icon: LayoutGrid, category: 'DINING_POS', isPosOnly: true },
      { name: 'Room Service Orders', href: '/hotel/pos/room-orders', icon: Bed, category: 'DINING_POS', isPosOnly: true },
      { name: "Today's Meal Menus", href: '/hotel/daily-menus', icon: UtensilsCrossed, category: 'DINING_POS' },
      { name: 'Master Order Display (TV)', href: '/master-order-display', icon: Tv, category: 'DINING_POS', isPosOnly: true },
      { name: 'Kitchen Display (KDS)', href: '/hotel/pos/kitchen-display', icon: ChefHat, category: 'DINING_POS', isPosOnly: true },
      { name: 'Counter Payments', href: '/hotel/pos/counter-payments', icon: Store, category: 'DINING_POS', isPosOnly: true },
      { name: 'Day Closing', href: '/hotel/pos/day-closing', icon: History, category: 'DINING_POS', isPosOnly: true },

      // ── Finance, Cash & Night Audit Routine (Daily / 2-4 Days) ──
      { name: 'Night Audit Console', href: '/hotel/night-audit', icon: Moon, category: 'FINANCE' },
      { name: 'Daily Audit Report', href: '/hotel/night-audit/daily-report', icon: BarChart3, category: 'FINANCE' },
      { name: 'Add New Expense', href: '/hotel/expenses/new', icon: PlusCircle, category: 'FINANCE' },
      { name: 'Expenses Controller', href: '/hotel/expenses', icon: Banknote, category: 'FINANCE' },
      { name: 'Cash Book', href: '/hotel/accounts/cash-book', icon: Banknote, category: 'FINANCE' },
      { name: 'Day Book', href: '/hotel/accounts/day-book', icon: BookOpen, category: 'FINANCE' },
      { name: 'Financial Vouchers', href: '/hotel/vouchers', icon: Receipt, category: 'FINANCE' },
      { name: 'Folios & Billing', href: '/hotel/billing', icon: Receipt, category: 'FINANCE' },
      { name: 'Discount Approvals', href: '/hotel/discounts', icon: ShieldAlert, category: 'FINANCE' },

      // ── Staff, Attendance & Daily Tracking ──
      { name: 'Staff Attendance Hub', href: '/hotel/staff/attendance', icon: UserCheck, category: 'STAFF' },
      { name: 'Live GPS Tracking', href: '/hotel/staff?tab=location', icon: MapPin, category: 'STAFF' },
      { name: 'Operations Reports', href: '/hotel/reports', icon: ScrollText, category: 'STAFF' },
    ],
  },
  {
    name: 'Front Office & Desk',
    emoji: '🏨',
    labelColor: 'text-sky-400',
    dotColor: 'bg-sky-400',
    glowColor: 'rgba(56,189,248,0.3)',
    borderActive: 'rgba(56,189,248,0.55)',
    borderIdle: 'rgba(56,189,248,0.13)',
    gradFrom: 'rgba(56,189,248,0.13)',
    gradTo: 'rgba(56,189,248,0.04)',
    iconColor: 'text-sky-400',
    iconBg: 'bg-sky-500/15',
    cardBorder: 'border-slate-800 hover:border-sky-500/40',
    modules: [
      { name: 'Check-In Terminal', href: '/hotel/checkin', icon: DoorOpen },
      { name: 'Check-Out Terminal', href: '/hotel/checkout', icon: DoorOpen },
      { name: 'Invoices & Billing', href: '/hotel/invoices', icon: Receipt },
      { name: 'Room Door QR Placards', href: '/hotel/rooms/qr-codes', icon: QrCode },
      { name: 'Operations Dashboard', href: '/hotel/operations-dashboard', icon: LayoutGrid },
      { name: 'Bookings Manager', href: '/hotel/bookings', icon: PlusCircle },
      { name: 'Customers & Guests', href: '/hotel/guests', icon: Users },
      { name: 'Agent Bookings', href: '/hotel/agent-bookings', icon: Handshake },
      { name: 'Room Availability', href: '/hotel/calendar', icon: Calendar },
      { name: 'Email Bookings', href: '/hotel/email-bookings', icon: ScrollText },
      { name: 'Booking Engine', href: '/hotel/booking-engine', icon: Globe },
      { name: 'Live Notifications', href: '/hotel/notifications', icon: Bell },
    ],
  },
  {
    name: 'Rooms & Housekeeping',
    emoji: '🛏️',
    labelColor: 'text-violet-400',
    dotColor: 'bg-violet-400',
    glowColor: 'rgba(167,139,250,0.3)',
    borderActive: 'rgba(167,139,250,0.55)',
    borderIdle: 'rgba(167,139,250,0.13)',
    gradFrom: 'rgba(167,139,250,0.13)',
    gradTo: 'rgba(167,139,250,0.04)',
    iconColor: 'text-violet-400',
    iconBg: 'bg-violet-500/15',
    cardBorder: 'border-slate-800 hover:border-violet-500/40',
    modules: [
      { name: 'Rooms & Types', href: '/hotel/rooms', icon: Bed },
      { name: 'Room Status Board', href: '/hotel/rooms?tab=board', icon: MapPin },
      { name: 'Room Door QR Placards', href: '/hotel/rooms/qr-codes', icon: QrCode },
      { name: 'Housekeeping Console', href: '/hotel/housekeeping', icon: BrushIcon },
      { name: 'Maintenance Control', href: '/hotel/maintenance', icon: Wrench },
      { name: 'Lost & Found Registry', href: '/hotel/lost-found', icon: MapPin },
      { name: 'Laundry Service', href: '/hotel/laundry', icon: Shirt },
      { name: 'Engineering Center', href: '/hotel/engineering', icon: Cpu },
    ],
  },
  {
    name: 'Hospitality & Guest Services',
    emoji: '✨',
    labelColor: 'text-rose-400',
    dotColor: 'bg-rose-400',
    glowColor: 'rgba(251,113,133,0.3)',
    borderActive: 'rgba(251,113,133,0.55)',
    borderIdle: 'rgba(251,113,133,0.13)',
    gradFrom: 'rgba(251,113,133,0.13)',
    gradTo: 'rgba(251,113,133,0.04)',
    iconColor: 'text-rose-400',
    iconBg: 'bg-rose-500/15',
    cardBorder: 'border-slate-800 hover:border-rose-500/40',
    modules: [
      { name: 'Spa & Wellness', href: '/hotel/spa', icon: Sparkles },
      { name: 'Spa Owners (B2B)', href: '/hotel/spa-owners', icon: Store },
      { name: 'Swimming Pool', href: '/hotel/pool', icon: Waves },
      { name: 'Banquet & Events', href: '/hotel/banquet', icon: Calendar },
      { name: 'Live Music & Singers', href: '/hotel/singers', icon: Music2 },
      { name: 'Room Service Dining', href: '/hotel/room-service', icon: ChefHat },
      { name: "Today's Meal Menus", href: '/hotel/daily-menus', icon: UtensilsCrossed },
      { name: 'Guest CRM Profiles', href: '/hotel/crm', icon: Heart },
      { name: 'Local Sightseeing', href: '/hotel/sightseeing', icon: MapPin },
      { name: 'Bike Rentals', href: '/bike-rental-portal', icon: Bike },
      { name: 'Travel Agents', href: '/hotel/agents', icon: Handshake },
      { name: 'Guest Directory', href: '/hotel/guests', icon: Users },
      { name: 'Loyalty & Rewards', href: '/hotel/loyalty', icon: Crown },
    ],
  },
  {
    name: 'Revenue & Analytics',
    emoji: '📈',
    labelColor: 'text-emerald-400',
    dotColor: 'bg-emerald-400',
    glowColor: 'rgba(52,211,153,0.3)',
    borderActive: 'rgba(52,211,153,0.55)',
    borderIdle: 'rgba(52,211,153,0.13)',
    gradFrom: 'rgba(52,211,153,0.13)',
    gradTo: 'rgba(52,211,153,0.04)',
    iconColor: 'text-emerald-400',
    iconBg: 'bg-emerald-500/15',
    cardBorder: 'border-slate-800 hover:border-emerald-500/40',
    modules: [
      { name: 'AI Revenue Advisor', href: '/hotel/revenue', icon: TrendingUp },
      { name: 'Channel Manager', href: '/hotel/channel-manager', icon: Globe },
      { name: 'Analytics & BI', href: '/hotel/analytics', icon: BarChart3 },
      { name: 'Operations Reports', href: '/hotel/reports', icon: ScrollText },
      { name: 'Attendance Reports', href: '/hotel/reports/attendance', icon: ScrollText },
      { name: 'Daily Audit Report', href: '/hotel/night-audit/daily-report', icon: BarChart3 },
    ],
  },
  {
    name: 'Finance & Procurement',
    emoji: '💰',
    labelColor: 'text-amber-400',
    dotColor: 'bg-amber-400',
    glowColor: 'rgba(251,191,36,0.3)',
    borderActive: 'rgba(251,191,36,0.55)',
    borderIdle: 'rgba(251,191,36,0.13)',
    gradFrom: 'rgba(251,191,36,0.13)',
    gradTo: 'rgba(251,191,36,0.04)',
    iconColor: 'text-amber-400',
    iconBg: 'bg-amber-500/15',
    cardBorder: 'border-slate-800 hover:border-amber-500/40',
    modules: [
      { name: 'Folios & Billing', href: '/hotel/billing', icon: Receipt },
      { name: 'Invoices & Tax Bills', href: '/hotel/invoices', icon: ScrollText },
      { name: 'Night Audit Console', href: '/hotel/night-audit', icon: Moon },
      { name: 'Daily Audit Report', href: '/hotel/night-audit/daily-report', icon: BarChart3 },
      { name: 'Discount Approvals', href: '/hotel/discounts', icon: ShieldAlert },
      { name: 'Expenses Controller', href: '/hotel/expenses', icon: Banknote },
      { name: 'Add New Expense', href: '/hotel/expenses/new', icon: PlusCircle },
      { name: 'Expense Categories', href: '/hotel/expenses/categories', icon: Layers },
      { name: 'Purchase Orders', href: '/hotel/purchasing', icon: ShoppingCart },
      { name: 'Kitchen Indents', href: '/hotel/purchasing?tab=kitchen', icon: UtensilsCrossed },
      { name: 'Payroll Structures', href: '/hotel/payroll', icon: IndianRupee },
      { name: 'Inventory & Stock', href: '/hotel/inventory', icon: Package },
      { name: 'Vendor Directory', href: '/hotel/vendor', icon: Building2 },
      { name: 'Accounting Hub', href: '/hotel/accounts', icon: BookOpen },
      { name: 'Cash Book', href: '/hotel/accounts/cash-book', icon: Banknote },
      { name: 'Day Book', href: '/hotel/accounts/day-book', icon: BookOpen },
      { name: 'Ledger', href: '/hotel/accounts/ledger', icon: BookOpen },
      { name: 'Vouchers List', href: '/hotel/vouchers', icon: Receipt },
      { name: 'New Voucher', href: '/hotel/vouchers/new', icon: PlusCircle },
    ],
  },
  {
    name: 'AI & Smart Hotel',
    emoji: '🤖',
    labelColor: 'text-indigo-400',
    dotColor: 'bg-indigo-400',
    glowColor: 'rgba(129,140,248,0.3)',
    borderActive: 'rgba(129,140,248,0.55)',
    borderIdle: 'rgba(129,140,248,0.13)',
    gradFrom: 'rgba(129,140,248,0.13)',
    gradTo: 'rgba(129,140,248,0.04)',
    iconColor: 'text-indigo-400',
    iconBg: 'bg-indigo-500/15',
    cardBorder: 'border-slate-800 hover:border-indigo-500/40',
    modules: [
      { name: 'AI Concierge Desk', href: '/hotel/ai-concierge', icon: Brain },
      { name: 'Room Tablet Manager', href: '/hotel/room-portal-admin', icon: Tablet },
      { name: 'Smart Hotel IoT', href: '/hotel/smart-hotel', icon: Wifi },
      { name: 'Booking Engine', href: '/hotel/booking-engine', icon: Globe },
    ],
  },
  {
    name: 'Staff & GPS Attendance',
    emoji: '📍',
    labelColor: 'text-emerald-400',
    dotColor: 'bg-emerald-400',
    glowColor: 'rgba(52,211,153,0.3)',
    borderActive: 'rgba(52,211,153,0.55)',
    borderIdle: 'rgba(52,211,153,0.13)',
    gradFrom: 'rgba(52,211,153,0.13)',
    gradTo: 'rgba(52,211,153,0.04)',
    iconColor: 'text-emerald-400',
    iconBg: 'bg-emerald-500/15',
    cardBorder: 'border-slate-800 hover:border-emerald-500/40',
    modules: [
      { name: 'Live GPS Tracking', href: '/hotel/staff?tab=location', icon: MapPin },
      { name: 'Staff Attendance Hub', href: '/hotel/staff/attendance', icon: UserCheck },
      { name: 'Punch Locations Verifier', href: '/hotel/staff/attendance-location', icon: Navigation },
      { name: 'Live Proximity Radar', href: '/hotel/staff/location', icon: Radio },
      { name: 'Staff Directory & Roster', href: '/hotel/staff', icon: Users },
      { name: 'Staff Mobile Portal', href: '/staff-portal', icon: Tablet },
      { name: 'Attendance Reports', href: '/hotel/reports/attendance', icon: ScrollText },
      { name: 'HR & Leaves Hub', href: '/hotel/hr', icon: Calendar },
      { name: 'Payroll Structures', href: '/hotel/payroll', icon: IndianRupee },
    ],
  },
  {
    name: 'Restaurant & POS',
    emoji: '🍽️',
    labelColor: 'text-orange-400',
    dotColor: 'bg-orange-400',
    glowColor: 'rgba(251,146,60,0.3)',
    borderActive: 'rgba(251,146,60,0.55)',
    borderIdle: 'rgba(251,146,60,0.15)',
    gradFrom: 'rgba(251,146,60,0.13)',
    gradTo: 'rgba(251,146,60,0.04)',
    iconColor: 'text-orange-400',
    iconBg: 'bg-orange-500/15',
    cardBorder: 'border-slate-800 hover:border-orange-500/40',
    modules: [
      { name: 'POS Billing Terminal', href: '/hotel/pos/billing', icon: Monitor },
      { name: 'Table Layout & Floors', href: '/hotel/pos/tables', icon: LayoutGrid },
      { name: 'Master Order Display', href: '/master-order-display', icon: Tv },
      { name: 'Kitchen Staff App', href: '/kitchen-portal', icon: ChefHat },
      { name: 'Kitchen Display (KDS)', href: '/hotel/pos/kitchen-display', icon: ChefHat },
      { name: 'Meal Display (Live)', href: '/hotel/pos/meal-display', icon: UtensilsCrossed },
      { name: 'Meal & Service Hub', href: '/hotel/meal-and-service-hub', icon: ConciergeBell },
      { name: 'Room Service Orders', href: '/hotel/pos/room-orders', icon: Bed },
      { name: 'Live Overview', href: '/hotel/pos/live-overview', icon: LayoutGrid },
      { name: 'Day Closing', href: '/hotel/pos/day-closing', icon: History },
      { name: 'Orders Control', href: '/hotel/pos/orders', icon: ShoppingCart },
      { name: 'KOTs List', href: '/hotel/pos/kots', icon: ClipboardList },
      { name: 'Table Bookings', href: '/hotel/pos/table-reservations', icon: CalendarDays },
      { name: 'Counter Payments', href: '/hotel/pos/counter-payments', icon: Store },
      { name: 'Bar POS Terminal', href: '/hotel/pos/bar-pos', icon: Wine },
      { name: 'Cafe POS Terminal', href: '/hotel/pos/cafe-pos', icon: Coffee },
      { name: 'Bar Display (BDS)', href: '/hotel/pos/bar-display', icon: Wine },
      { name: 'Customer Display (CDS)', href: '/order-display', icon: Monitor },
      { name: 'Live Occupancy Radar', href: '/hotel/pos/occupancy', icon: Eye },
      { name: 'Live Notifications', href: '/hotel/pos/notifications', icon: Bell },
      { name: 'Menu Items', href: '/hotel/pos/products', icon: UtensilsCrossed },
      { name: 'Menu Categories', href: '/hotel/pos/categories', icon: Layers },
      { name: "Today's Meal Menus", href: '/hotel/daily-menus', icon: UtensilsCrossed },
      { name: 'Table QR Gallery', href: '/hotel/pos/tables/qr-gallery', icon: Printer },
      { name: 'QR Downloads', href: '/hotel/pos/qr-download', icon: Download },
      { name: 'Valet Parking', href: '/hotel/pos/parking', icon: MapPin },
      { name: 'Waste Management', href: '/hotel/pos/waste-management', icon: Trash2 },
      { name: 'Restaurant Invoices', href: '/hotel/invoices', icon: FileText },
      { name: 'Payments & Billing', href: '/hotel/billing', icon: Receipt },
      { name: 'Staff Portal', href: '/staff-portal', icon: Tablet },
      { name: 'Restaurant POS Hub', href: '/hotel/pos', icon: UtensilsCrossed },
      { name: 'Restaurant Settings', href: '/hotel/pos/settings', icon: Settings },
    ],
  },
  {
    name: 'System Admin & Security',
    emoji: '🔐',
    labelColor: 'text-slate-400',
    dotColor: 'bg-slate-500',
    glowColor: 'rgba(148,163,184,0.2)',
    borderActive: 'rgba(148,163,184,0.45)',
    borderIdle: 'rgba(148,163,184,0.1)',
    gradFrom: 'rgba(148,163,184,0.1)',
    gradTo: 'rgba(148,163,184,0.03)',
    iconColor: 'text-slate-400',
    iconBg: 'bg-slate-700/40',
    cardBorder: 'border-slate-800 hover:border-slate-600/60',
    modules: [
      { name: 'Backup & Restore', href: '/hotel/backup', icon: ShieldCheck },
      { name: 'My Subscription', href: '/hotel/subscription', icon: Sparkles },
      { name: 'Hotel Settings', href: '/hotel/settings', icon: Settings },
      { name: 'Printer Settings', href: '/hotel/settings/printers', icon: Printer },
      { name: 'Staff & Team', href: '/hotel/staff', icon: Users },
      { name: 'Tablet Devices', href: '/hotel/room-portal-admin', icon: Tablet },
      { name: 'Display Users', href: '/hotel/display-users', icon: UserCheck },
      { name: 'OrderMint Display', href: '/ordermint-display', icon: Tv },
    ],
  },
];

export default function HotelDashboard() {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeDept, setActiveDept] = useState<string | null>(null);
  const [session, setSession] = useState<any>(null);
  const [property, setProperty] = useState<any>(null);

  // Demo Data Management
  const [hasDemoData, setHasDemoData] = useState(false);
  const [demoInfo, setDemoInfo] = useState<any>(null);
  const [showClearModal, setShowClearModal] = useState(false);
  const [clearMode, setClearMode] = useState<'bookings' | 'all'>('bookings');
  const [clearing, setClearing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [pendingLeavesCount, setPendingLeavesCount] = useState(0);
  const [pendingAgentBookings, setPendingAgentBookings] = useState<any[]>([]);
  const [pendingRoomOrders, setPendingRoomOrders] = useState<any[]>([]);
  const [showRestaurantOrderModal, setShowRestaurantOrderModal] = useState(false);
  const [showSetupBanner, setShowSetupBanner] = useState(true);

  useEffect(() => {
    try {
      if (localStorage.getItem('hide_pms_setup_banner') === '1') {
        setShowSetupBanner(false);
      }
      const params = new URLSearchParams(window.location.search);
      const deptParam = params.get('dept');
      if (deptParam) {
        if (deptParam.toLowerCase() === 'pos' || deptParam === 'Restaurant & POS') {
          setActiveDept('Restaurant & POS');
        } else {
          setActiveDept(deptParam);
        }
      }
    } catch { }
  }, []);

  const checkDemoData = () => {
    fetch('/api/hotel/demo-data')
      .then(r => r.json())
      .then(d => {
        if (d.success && d.data?.hasDemoData) {
          setHasDemoData(true);
          setDemoInfo(d.data);
        } else {
          setHasDemoData(false);
          setDemoInfo(null);
        }
      })
      .catch(() => { });
  };

  const [restaurantCode, setRestaurantCode] = useState<string | null>(null);
  const [messageQuota, setMessageQuota] = useState<{
    quotaEnabled: boolean;
    freeLimit: number;
    freeUsed: number;
    freeRemaining: number;
    paidBalance: number;
    totalRemaining: number;
    totalSent: number;
    isExhausted: boolean;
    isLowBalance: boolean;
  } | null>(null);

  useEffect(() => {
    fetch('/api/auth/session')
      .then(r => r.json())
      .then(d => {
        if (d.authenticated) {
          setSession(d.user);
          const isAttached = d.user?.businessType === 'BOTH' || (d.user?.isMultiProperty === true && d.user?.businessType !== 'BOTH_SEPARATE');
          if (isAttached) {
            fetch('/api/admin/properties')
              .then(r => r.json())
              .then(data => {
                if (data.success && Array.isArray(data.data)) {
                  const rst = data.data.find((p: any) => p.type !== 'HOTEL');
                  if (rst?.code) setRestaurantCode(rst.code);
                }
              })
              .catch(() => { });
          }
        }
      })
      .catch(() => { });
    fetch('/api/setup/properties/current')
      .then(r => r.json())
      .then(d => { if (d.success) setProperty(d.data); })
      .catch(() => { });
    checkDemoData();
    fetch('/api/leave-requests?status=PENDING')
      .then(r => r.json())
      .then(d => { if (d.success && Array.isArray(d.data)) setPendingLeavesCount(d.data.length); })
      .catch(() => { });
    fetch('/api/hotel/message-credits')
      .then(r => r.json())
      .then(d => { if (d.success && d.data?.quota) setMessageQuota(d.data.quota); })
      .catch(() => { });

    const loadPendingAgentBookings = () => {
      fetch('/api/hotel/agent-bookings?status=PENDING')
        .then(r => r.json())
        .then(d => {
          if (d.success && Array.isArray(d.data)) {
            setPendingAgentBookings(d.data);
          }
        })
        .catch(() => { });
    };

    const loadPendingRoomOrders = () => {
      fetch('/api/hotel/room-service?date=all&status=PENDING')
        .then(r => r.json())
        .then(d => {
          if (d.success && Array.isArray(d.data)) {
            setPendingRoomOrders(d.data);
          }
        })
        .catch(() => { });
    };

    loadPendingAgentBookings();
    loadPendingRoomOrders();

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'hotel_room_service_order_placed') {
        loadPendingRoomOrders();
      }
    };
    window.addEventListener('storage', handleStorageChange);

    const pollInterval = setInterval(() => {
      loadPendingAgentBookings();
      loadPendingRoomOrders();
    }, 7000);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      clearInterval(pollInterval);
    };
  }, []);

  const handleClearDemoData = async () => {
    setClearing(true);
    try {
      const res = await fetch(`/api/hotel/demo-data?mode=${clearMode}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (data.success) {
        setHasDemoData(false);
        setShowClearModal(false);
        setToastMessage(data.message || 'Demo data removed successfully!');
        setTimeout(() => setToastMessage(null), 5000);
      } else {
        alert(data.error || 'Failed to remove demo data');
      }
    } catch (err: any) {
      alert(err.message || 'Failed to remove demo data');
    } finally {
      setClearing(false);
    }
  };

  const isSearching = searchQuery.trim().length > 0;

  const isAttached = session?.businessType === 'BOTH' || (session?.isMultiProperty === true && session?.businessType !== 'BOTH_SEPARATE');

  const visibleDepartments = DEPARTMENTS.filter(dept => {
    if (dept.name === 'Restaurant & POS') {
      return isAttached && !!restaurantCode;
    }
    return true;
  }).map(dept => {
    if (dept.name === 'Daily Operations & Routine' && (!isAttached || !restaurantCode)) {
      return {
        ...dept,
        modules: dept.modules.filter((m: any) => !m.isPosOnly),
      };
    }
    return dept;
  });

  const departmentsWithRestaurant = visibleDepartments.map((dept) => {
    return dept;
  });

  const filteredDepartments = departmentsWithRestaurant.map((dept) => {
    const matchingModules = dept.modules.filter((m) =>
      m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      dept.name.toLowerCase().includes(searchQuery.toLowerCase())
    );
    return { ...dept, modules: matchingModules };
  }).filter((dept) => dept.modules.length > 0);

  const toggle = (name: string) =>
    setActiveDept(prev => (prev === name ? null : name));

  useEffect(() => {
    if (activeDept && !departmentsWithRestaurant.some(d => d.name === activeDept)) {
      setActiveDept(null);
    }
  }, [departmentsWithRestaurant, activeDept]);

  // Greeting based on property timezone (Asia/Kolkata) (M5)
  const kolkataHour = parseInt(
    new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }).format(new Date()),
    10
  );
  const greeting = kolkataHour < 12 ? 'Good Morning' : kolkataHour < 17 ? 'Good Afternoon' : 'Good Evening';
  const greetingEmoji = kolkataHour < 12 ? '🌅' : kolkataHour < 17 ? '☀️' : '🌙';

  const hotelName = property?.name || session?.organizationName || 'OrderMint PMS';
  const userName = !session
    ? 'Loading...'
    : session.role === 'HOTEL_RECEPTIONIST'
      ? (session.fullName || 'Reception Desk')
      : (session.fullName || session.name || 'Hotel Admin');

  return (
    <div className="pb-4 max-w-[1500px] mx-auto select-none">

      {/* ── Premium Welcome Header (Compact Sleek Bar) ── */}
      <div className="relative mb-2.5 overflow-hidden rounded-2xl" style={{
        background: 'linear-gradient(135deg, #0d1117 0%, #0f172a 50%, #0d1525 100%)',
        border: '1px solid rgba(99,102,241,0.15)',
      }}>
        {/* Rich background layers */}
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'linear-gradient(135deg, rgba(99,102,241,0.18) 0%, transparent 55%, rgba(139,92,246,0.10) 100%)' }} />
        {/* Grid pattern */}
        <div className="pointer-events-none absolute inset-0 opacity-[0.03]"
          style={{ backgroundImage: 'repeating-linear-gradient(0deg,#fff 0,#fff 1px,transparent 1px,transparent 40px),repeating-linear-gradient(90deg,#fff 0,#fff 1px,transparent 1px,transparent 40px)' }} />

        {/* ── Compact 3-part layout ── */}
        <div className="relative flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 px-3.5 sm:px-5 py-3 sm:py-2.5 min-h-[56px]">

          {/* COL 1 — Left: PMS + date + live */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wider">
              OrderMint PMS
            </span>
            <span className="text-slate-600 hidden sm:inline">·</span>
            <span className="text-xs text-slate-400 font-medium hidden sm:inline">
              {new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' })}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold text-emerald-400"
              style={{ background: 'rgba(52,211,153,0.10)', border: '1px solid rgba(52,211,153,0.20)' }}>
              <LiveClock className="tabular-nums" />
            </span>
          </div>

          {/* Compact Message Limit Pill (fills empty space between clock & greeting) */}
          {messageQuota && (
            <Link
              href="/hotel/messages"
              className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-bold border transition-all duration-200 hover:scale-[1.02] shrink-0 ${messageQuota.isExhausted
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-200 hover:bg-rose-500/25'
                  : messageQuota.isLowBalance
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-200 hover:bg-amber-500/25'
                    : 'bg-cyan-500/10 border-cyan-500/25 text-slate-200 hover:bg-cyan-500/20'
                }`}
              title="Click to manage WhatsApp & SMS Message Credits"
            >
              <MessageSquare
                size={12}
                className={
                  messageQuota.isExhausted
                    ? 'text-rose-400 shrink-0'
                    : messageQuota.isLowBalance
                      ? 'text-amber-400 shrink-0'
                      : 'text-cyan-400 shrink-0'
                }
              />
              <span>
                Free:{' '}
                <strong className="text-white">
                  {messageQuota.freeUsed}/{messageQuota.freeLimit}
                </strong>
              </span>
              <span className="text-slate-600">·</span>
              <span>
                Paid: <strong className="text-emerald-400">{messageQuota.paidBalance}</strong>
              </span>
              <span className="text-slate-600">·</span>
              <span className={messageQuota.isExhausted ? 'text-rose-300 font-black' : 'text-cyan-300 font-black'}>
                {messageQuota.quotaEnabled
                  ? messageQuota.isExhausted
                    ? '0 Left · Recharge'
                    : `${messageQuota.totalRemaining} Left`
                  : 'Unlimited'}
              </span>
            </Link>
          )}

          {/* COL 2 — CENTER: greeting + hotel name + badge */}
          <div className="flex flex-wrap items-center justify-start sm:justify-center gap-2 sm:gap-2.5 text-left sm:text-center w-full sm:w-auto">
            <span className="text-xs text-indigo-300 font-medium hidden md:inline">
              {greetingEmoji} {greeting}, <span className="font-bold text-white">{userName}</span>
            </span>
            <span className="text-slate-600 hidden md:inline">·</span>
            <h1
              className="font-black tracking-tight text-base sm:text-lg leading-none truncate max-w-[220px] sm:max-w-xs"
              style={{
                background: 'linear-gradient(110deg, #ffffff 0%, #c7d2fe 45%, #a78bfa 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}>
              {hotelName}
            </h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[8.5px] font-black text-amber-300 shrink-0"
              style={{ background: 'rgba(251,191,36,0.12)', border: '1px solid rgba(251,191,36,0.25)' }}>
              <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
              All-Inclusive Enterprise
            </span>
          </div>

          {/* COL 3 — Right: search + all quick action buttons (scrollable pill strip on mobile, unchanged on desktop) */}
          <div className="w-full xl:w-auto flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-start xl:justify-end gap-2">
            {/* Search */}
            <div className="relative w-full sm:w-44 shrink-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500 pointer-events-none" />
              <input
                type="text"
                placeholder="Search modules..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 sm:h-8 w-full pl-8 pr-6 text-xs font-medium text-white placeholder-slate-500 rounded-xl outline-none transition-all duration-200"
                style={{
                  background: 'rgba(255,255,255,0.06)',
                  border: searchQuery ? '1px solid rgba(99,102,241,0.6)' : '1px solid rgba(255,255,255,0.09)',
                }}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-300 transition-colors"
                >
                  <X size={10} />
                </button>
              )}
            </div>

            <div className="flex flex-nowrap sm:flex-wrap items-center gap-2 overflow-x-auto sm:overflow-visible no-scrollbar pb-0.5 sm:pb-0">

              {/* If Hotel Admin / Owner is viewing Front Desk PMS, provide 1-click button to Hotel Admin Dashboard */}
              {(session?.role === 'HOTEL_ADMIN' || session?.role === 'SUPER_ADMIN') && (
                <Link
                  href={session?.propertyCode ? `/${session.propertyCode}/hoteladmin` : property?.code ? `/${property.code}/hoteladmin` : '/hoteladmin'}
                  className="h-8 flex items-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-black text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 transition-all duration-200 active:scale-95 shrink-0"
                  title="Go to Hotel Executive Admin Dashboard"
                >
                  <Crown size={13} className="text-amber-400 shrink-0" />
                  <span>Admin Dashboard</span>
                </Link>
              )}

              {/* Setup Wizard & User Guide */}
              <Link
                href="/hotel/setup"
                className="h-8 flex items-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-black text-indigo-300 bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/35 transition-all duration-200 active:scale-95 shrink-0"
                title="All-in-One Step-by-Step PMS Setup Wizard"
              >
                <Sparkles size={13} className="text-indigo-400 shrink-0" />
                <span>Setup Wizard</span>
              </Link>

              {/* New Booking */}
              <Link
                href="/hotel/bookings"
                className="h-8 flex items-center gap-1.5 px-3 sm:px-3.5 rounded-xl text-[11px] sm:text-xs font-black text-white transition-all duration-200 active:scale-95 shrink-0"
                style={{
                  background: 'linear-gradient(135deg, #6366f1 0%, #7c3aed 100%)',
                  boxShadow: '0 0 0 1px rgba(99,102,241,0.4), 0 4px 12px rgba(99,102,241,0.3)',
                }}
              >
                <PlusCircle size={13} className="shrink-0" />
                <span>New Booking</span>
              </Link>

              {/* Room Order Payments */}
              <Link
                href="/hotel/room-payments"
                className="h-8 flex items-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-black text-sky-300 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 transition-all duration-200 active:scale-95 shrink-0 shadow-sm"
                title="Prepaid Room Order Payments & Screenshots"
              >
                <CreditCard size={13} className="text-sky-400 shrink-0" />
                <span>Room Order Payments</span>
              </Link>

              {/* Guest Requests */}
              <Link
                href="/hotel/guest-requests"
                className="h-8 flex items-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-black text-teal-300 bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/35 transition-all duration-200 active:scale-95 shrink-0 shadow-sm"
                title="Live Guest Room & Housekeeping Requests"
              >
                <Sparkles size={13} className="text-teal-400 shrink-0" />
                <span>Guest Requests</span>
              </Link>

              {/* Room Order (Full Room Order Page) */}
              <Link
                href="/hotel/pos/room-orders"
                className="h-8 flex items-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-black text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 transition-all duration-200 active:scale-95 shrink-0 shadow-sm"
                title="Open Room Order Page (In-Room Dining & Orders)"
              >
                <BedDouble size={13} className="text-emerald-400 shrink-0" />
                <span>Room Order</span>
              </Link>

              {/* Restaurant Order (Take Away / Dine In) */}
              <button
                type="button"
                onClick={() => setShowRestaurantOrderModal(true)}
                className="h-8 flex items-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-black text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 transition-all duration-200 active:scale-95 shrink-0 shadow-sm cursor-pointer"
                title="Place Restaurant Order (Take Away or Dine In)"
              >
                <UtensilsCrossed size={13} className="text-amber-400 shrink-0" />
                <span>Restaurant Order</span>
                <ChevronDown size={12} className="text-amber-400/80 shrink-0" />
              </button>
            </div>
          </div>
        </div>

        {/* Thin accent line at bottom */}
        <div className="h-px w-full" style={{ background: 'linear-gradient(90deg, rgba(99,102,241,0.5) 0%, rgba(139,92,246,0.3) 50%, transparent 100%)' }} />
      </div>

      {/* ── Prominent First-Time Setup Wizard & User Guide Banner ── */}
      {showSetupBanner && (
        <div className="mb-3 rounded-2xl bg-gradient-to-r from-indigo-950/90 via-[#121830] to-emerald-950/70 border border-indigo-500/40 p-4 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center shrink-0">
              <Sparkles size={20} className="text-indigo-300" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-black text-white">
                  Complete PMS Setup &amp; User Guide
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Start Here
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Configure your Hotel, Rooms, Staff, WiFi, OTA Sync &amp; Agents step-by-step in one place, or read how to use every feature.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            <Link
              href="/hotel/setup"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black shadow-lg shadow-indigo-600/25 transition-all active:scale-95"
            >
              <Sparkles size={14} />
              <span>Start PMS Setup</span>
              <ChevronRight size={14} />
            </Link>
            <Link
              href="/hotel/guide"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition-all active:scale-95"
            >
              <BookOpen size={14} />
              <span>How to Use (Guide)</span>
            </Link>
            <button
              type="button"
              onClick={() => {
                setShowSetupBanner(false);
                try { localStorage.setItem('hide_pms_setup_banner', '1'); } catch { }
              }}
              title="Dismiss banner"
              className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* ── Live Front Desk Notifications (Split 50-50: Agent Bookings & Room Orders) ── */}
      {(pendingAgentBookings.length > 0 || pendingRoomOrders.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 mb-2.5 animate-in fade-in slide-in-from-top-2">
          {/* Left Column: Agent Bookings Alert */}
          {pendingAgentBookings.length > 0 ? (
            <div className="p-3 sm:p-3.5 rounded-2xl bg-gradient-to-r from-violet-950/80 via-[#15112e]/90 to-indigo-950/80 border border-violet-500/40 shadow-xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-violet-500/20 border border-violet-500/40 flex items-center justify-center text-violet-300 shrink-0">
                  <Handshake size={18} className="animate-pulse" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-2 gap-y-1">
                    <span className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping shrink-0" />
                      <span className="truncate">{pendingAgentBookings.length} New Agent {pendingAgentBookings.length === 1 ? 'Booking' : 'Bookings'}</span>
                    </span>
                    <span className="text-[9px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full font-bold shrink-0">
                      Action Required
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300 mt-0.5 truncate">
                    Guest: <span className="font-bold text-white">{pendingAgentBookings[0]?.guestName}</span> • Agent: <span className="text-violet-300 font-semibold">{pendingAgentBookings[0]?.agent?.name || 'Partner'}</span> • ₹{Number(pendingAgentBookings[0]?.totalAmount || 0).toLocaleString('en-IN')}
                  </p>
                </div>
              </div>
              <Link
                href="/hotel/agent-bookings"
                className="h-8 px-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-black text-xs flex items-center gap-1 shadow-md shadow-violet-600/30 active:scale-95 transition-all shrink-0"
              >
                <span>Review</span>
                <ChevronRight size={13} />
              </Link>
            </div>
          ) : (
            <div className="p-3 rounded-2xl bg-slate-900/60 border border-slate-800/80 flex items-center justify-between gap-3 text-slate-400">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-800 border border-slate-700/60 flex items-center justify-center text-slate-400 shrink-0">
                  <Handshake size={18} />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold text-slate-300">Agent Bookings Desk</span>
                  <p className="text-[11px] text-slate-500">All agent enquiries processed</p>
                </div>
              </div>
              <Link
                href="/hotel/agent-bookings"
                className="h-8 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1 transition-all shrink-0"
              >
                <span>Portal</span>
                <ChevronRight size={13} />
              </Link>
            </div>
          )}

          {/* Right Column: Room Service Orders Alert */}
          {pendingRoomOrders.length > 0 ? (
            <div className="p-3 sm:p-3.5 rounded-2xl bg-gradient-to-r from-amber-950/80 via-[#261709]/90 to-orange-950/80 border border-amber-500/40 shadow-xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 shrink-0 font-bold">
                  🛎️
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-2 gap-y-1">
                    <span className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping shrink-0" />
                      <span className="truncate">{pendingRoomOrders.length} New Room {pendingRoomOrders.length === 1 ? 'Order' : 'Orders'}</span>
                    </span>
                    <span className="text-[9px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-bold shrink-0">
                      Room {pendingRoomOrders[0]?.roomNumber || 'Service'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300 mt-0.5 truncate">
                    {pendingRoomOrders[0]?.items?.map((i: any) => `${i.name} x${i.qty}`).join(', ') || 'Room Service order'} • ₹{Number(pendingRoomOrders[0]?.totalAmount || 0).toLocaleString('en-IN')}
                  </p>
                </div>
              </div>
              <Link
                href="/hotel/pos/room-orders"
                className="h-8 px-3 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-black text-xs flex items-center gap-1 shadow-md shadow-amber-600/30 active:scale-95 transition-all shrink-0"
              >
                <span>Orders</span>
                <ChevronRight size={13} />
              </Link>
            </div>
          ) : (
            <div className="p-3 rounded-2xl bg-slate-900/60 border border-slate-800/80 flex items-center justify-between gap-3 text-slate-400">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-800 border border-slate-700/60 flex items-center justify-center text-slate-400 shrink-0">
                  <UtensilsCrossed size={18} />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold text-slate-300">Room Service Orders</span>
                  <p className="text-[11px] text-slate-500">No pending room orders</p>
                </div>
              </div>
              <Link
                href="/hotel/pos/room-orders"
                className="h-8 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1 transition-all shrink-0"
              >
                <span>View POS</span>
                <ChevronRight size={13} />
              </Link>
            </div>
          )}
        </div>
      )}

      {/* ── Demo Data Active Banner (Compact Single Row) ── */}
      {hasDemoData && (
        <div className="mb-2.5 py-1.5 px-3.5 rounded-xl bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-rose-500/10 border border-amber-500/30 flex items-center justify-between gap-2 shadow-sm text-xs">
          <div className="flex items-center gap-2 truncate">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
            <p className="text-[11.5px] font-bold text-amber-300 flex items-center gap-1.5 truncate">
              <span>Sample Demo Data Active</span>
              {demoInfo && (
                <span className="text-[10px] font-normal text-slate-400 hidden sm:inline">
                  ({demoInfo.demoReservationsCount} Bookings, {demoInfo.demoGuestsCount} Guests)
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowClearModal(true)}
            className="px-3 py-1 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-[10.5px] font-bold transition-all shadow-sm active:scale-95 flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <span>🗑️</span> Remove Demo Data
          </button>
        </div>
      )}

      {/* ── Pending Staff Leave Requests Alert Banner ── */}
      {pendingLeavesCount > 0 && (
        <div className="mb-2.5 py-2 px-3.5 rounded-xl bg-gradient-to-r from-purple-900/30 via-indigo-900/20 to-slate-900/40 border border-purple-500/40 flex items-center justify-between gap-2 shadow-lg text-xs animate-in fade-in duration-200">
          <div className="flex items-center gap-2.5 truncate">
            <div className="w-6 h-6 rounded-lg bg-purple-500/20 border border-purple-500/30 flex items-center justify-center shrink-0 text-purple-300">
              <Calendar className="w-3.5 h-3.5" />
            </div>
            <div className="truncate">
              <p className="text-[12px] font-bold text-white flex items-center gap-1.5 truncate">
                <span>{pendingLeavesCount} Staff Leave Request{pendingLeavesCount > 1 ? 's' : ''} Awaiting Approval</span>
                <span className="px-1.5 py-0.2 rounded-full text-[9px] font-black bg-purple-500 text-white">
                  Action Required
                </span>
              </p>
            </div>
          </div>
          <Link
            href="/hotel/hr"
            className="px-3 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-bold transition-all shadow-md active:scale-95 flex items-center gap-1 shrink-0"
          >
            Review &amp; Approve &rarr;
          </Link>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="mb-4 p-3.5 rounded-xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-2 shadow-lg animate-fade-in">
          <span>✅</span> {toastMessage}
        </div>
      )}

      {/* ── Search mode: flat expanded results ── */}
      {isSearching ? (
        filteredDepartments.length === 0 ? (
          <div className="py-20 text-center rounded-2xl border border-slate-800 text-slate-500 text-sm">
            🔍 No results for &quot;{searchQuery}&quot;
            <p className="text-xs text-slate-600 mt-1">Try: bookings, rooms, billing, spa…</p>
          </div>
        ) : (
          <div className="space-y-8">
            {filteredDepartments.map((dept) => (
              <div key={dept.name}>
                <div className="flex items-center gap-2.5 mb-4">
                  <span className={`w-2 h-2 rounded-full ${dept.dotColor}`} />
                  <span className={`text-xs font-bold uppercase tracking-widest ${dept.labelColor}`}>{dept.name}</span>
                  <div className="flex-1 h-px bg-slate-800" />
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-3">
                  {dept.modules.map((mod) => (
                    <ModuleCard key={mod.name} name={mod.name} href={mod.href} icon={mod.icon}
                      iconColor={dept.iconColor} iconBg={dept.iconBg} cardBorder={dept.cardBorder} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        /* ── Normal mode ── */
        <div className="space-y-2.5">

          {/* Step 1 — Category Boxes in a grid (always visible) */}
          <div className="flex items-center justify-between px-1 mb-3.5 sm:mb-1.5">
            <span className="text-[10.5px] font-black uppercase tracking-wider text-slate-400">
              Department Modules &amp; Operations
            </span>
            <span className="hidden sm:inline text-[9.5px] font-semibold text-slate-500">
              Click any department to explore
            </span>
          </div>
          <div className={`grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 ${departmentsWithRestaurant.length >= 10 ? 'xl:grid-cols-10 lg:grid-cols-5' : departmentsWithRestaurant.length > 8 ? 'lg:grid-cols-9' : 'lg:grid-cols-8'} gap-2.5 mb-1.5`}>
            {departmentsWithRestaurant.map((dept) => {
              const isActive = activeDept === dept.name;
              return (
                <button
                  key={dept.name}
                  onClick={() => toggle(dept.name)}
                  className="group relative flex flex-col items-center justify-center gap-1.5 p-2.5 px-2 rounded-2xl transition-all duration-200 text-center cursor-pointer active:scale-95 min-h-[82px] sm:min-h-[76px]"
                  style={{
                    background: isActive
                      ? `linear-gradient(135deg, ${dept.gradFrom} 0%, ${dept.gradTo} 100%)`
                      : 'rgba(15,23,42,0.85)',
                    border: `1px solid ${isActive ? dept.borderActive : dept.borderIdle}`,
                    boxShadow: isActive ? `0 0 18px ${dept.glowColor}` : 'none',
                  }}
                >
                  {/* Badge (e.g. DAILY USE) */}
                  {(dept as any).badge && (
                    <span className="absolute -top-2.5 px-2 py-0.5 rounded-full text-[7.5px] font-black uppercase tracking-wider bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-md shadow-amber-500/30 border border-amber-300/40 z-10 animate-pulse">
                      {(dept as any).badge}
                    </span>
                  )}
                  {/* Emoji */}
                  <span className="text-xl leading-none">{dept.emoji}</span>
                  {/* Name */}
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wide leading-tight transition-colors line-clamp-2 ${isActive ? dept.labelColor : 'text-slate-400 group-hover:text-slate-200'}`}
                  >
                    {(dept as any).shortName || dept.name}
                  </span>
                  {/* Module count badge */}
                  <span
                    className="text-[8.5px] font-semibold px-2 py-0.5 rounded-full"
                    style={{
                      background: isActive ? dept.gradFrom : 'rgba(255,255,255,0.05)',
                      color: isActive ? 'white' : 'rgb(100,116,139)',
                      border: `1px solid ${isActive ? dept.borderActive : 'rgba(255,255,255,0.07)'}`,
                    }}
                  >
                    {dept.modules.length} modules
                  </span>
                  {/* Active indicator dot */}
                  {isActive && (
                    <span
                      className={`absolute bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full ${dept.dotColor}`}
                      style={{ boxShadow: `0 0 4px ${dept.glowColor}` }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Step 2 — Expanded modules panel (slides open below grid) */}
          {departmentsWithRestaurant.map((dept) => {
            const isActive = activeDept === dept.name;
            return (
              <div
                key={dept.name}
                style={{
                  maxHeight: isActive ? '2500px' : '0px',
                  overflow: isActive ? 'visible' : 'hidden',
                  transition: 'max-height 0.4s cubic-bezier(0.4,0,0.2,1)',
                  marginTop: isActive ? '4px' : '0px',
                }}
              >
                {/* Panel header */}
                <div
                  className="rounded-2xl p-4"
                  style={{
                    background: `linear-gradient(135deg, ${dept.gradFrom} 0%, rgba(9,14,26,0.95) 100%)`,
                    border: `1px solid ${dept.borderActive}`,
                    boxShadow: `0 4px 32px ${dept.glowColor}`,
                  }}
                >
                  {/* Panel label */}
                  <div className="flex items-center gap-2 mb-4">
                    <span className={`w-2 h-2 rounded-full ${dept.dotColor}`} />
                    <span className={`text-xs font-bold uppercase tracking-widest ${dept.labelColor}`}>
                      {dept.name}
                    </span>
                    <div className="flex-1 h-px" style={{ background: dept.borderActive }} />
                    <button
                      onClick={() => toggle(dept.name)}
                      className="text-slate-500 hover:text-slate-300 transition-colors p-1"
                    >
                      <ChevronDown size={13} style={{ transform: 'rotate(180deg)' }} />
                    </button>
                  </div>

                  {/* Custom Workspace for Restaurant & POS, Daily Operations, Standard Grid for other departments */}
                  {dept.name === 'Restaurant & POS' ? (
                    <RestaurantPosWorkspace restaurantCode={restaurantCode} />
                  ) : dept.name === 'Daily Operations & Routine' ? (
                    <DailyOperationsWorkspace modules={dept.modules} dept={dept} />
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-3 relative z-10">
                      {dept.modules.map((mod) => (
                        <ModuleCard
                          key={mod.name}
                          name={mod.name}
                          href={mod.href}
                          icon={mod.icon}
                          iconColor={dept.iconColor}
                          iconBg={dept.iconBg}
                          cardBorder={dept.cardBorder}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* ── Daily Shortcuts & Quick Access (Customizable below Department Modules) ── */}
          <div className="pt-1.5 border-t border-slate-800/50">
            <DailyShortcutsSection propertyCode={property?.code} />
          </div>
        </div>
      )}

      {/* ── Remove Demo Data Confirmation Modal ── */}
      {showClearModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-fade-in">
          <div className="bg-[#0f172a] border border-slate-700 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-400 text-xl">
                🗑️
              </div>
              <div>
                <h3 className="text-base font-black text-white">Remove Demo Data</h3>
                <p className="text-xs text-slate-400">Clean up sample data from your hotel account</p>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <label className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all ${clearMode === 'bookings' ? 'bg-indigo-500/10 border-indigo-500/50' : 'bg-slate-900 border-slate-800'}`}>
                <input
                  type="radio"
                  name="clearMode"
                  checked={clearMode === 'bookings'}
                  onChange={() => setClearMode('bookings')}
                  className="mt-1 accent-indigo-500"
                />
                <div>
                  <p className="text-xs font-bold text-white">Remove Demo Bookings & Guests Only (Recommended)</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Deletes sample bookings for Tarun & Priya and folios. Keeps your Room Types and Rooms (101-203) and sets them to Available.
                  </p>
                </div>
              </label>

              <label className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all ${clearMode === 'all' ? 'bg-rose-500/10 border-rose-500/50' : 'bg-slate-900 border-slate-800'}`}>
                <input
                  type="radio"
                  name="clearMode"
                  checked={clearMode === 'all'}
                  onChange={() => setClearMode('all')}
                  className="mt-1 accent-rose-500"
                />
                <div>
                  <p className="text-xs font-bold text-rose-300">Remove All Demo Data (Complete Reset)</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Deletes demo bookings, sample guests, AND sample rooms & room types. Start 100% blank.
                  </p>
                </div>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={clearing}
                onClick={() => setShowClearModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearing}
                onClick={handleClearDemoData}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 transition-all shadow-lg active:scale-95 disabled:opacity-50 flex items-center gap-1.5"
              >
                {clearing ? 'Removing...' : 'Confirm & Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ── Restaurant Order Picker Modal (Take Away / Dine In) ── */}
      {showRestaurantOrderModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowRestaurantOrderModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[#0d1122] border border-amber-500/30 p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
                  <UtensilsCrossed size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Restaurant Order</h3>
                  <p className="text-[11px] text-slate-400">Select order type to continue</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRestaurantOrderModal(false)}
                className="p-2 rounded-xl bg-slate-800/80 text-slate-400 hover:text-white hover:bg-slate-700 transition-all"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Take Away -> /hotel/pos/billing */}
              <Link
                href="/hotel/pos/billing"
                onClick={() => setShowRestaurantOrderModal(false)}
                className="group flex flex-col items-center justify-center gap-3 p-5 rounded-2xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/35 hover:border-amber-400 transition-all duration-200 text-center active:scale-95"
              >
                <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 group-hover:scale-110 transition-transform">
                  <ShoppingBag size={24} />
                </div>
                <div>
                  <p className="text-sm font-black text-white">Take Away</p>
                  <p className="text-[11px] text-amber-200/75 mt-0.5">Direct POS Billing &amp; Parcel</p>
                </div>
              </Link>

              {/* Dine In -> /hotel/pos/tables */}
              <Link
                href="/hotel/pos/tables"
                onClick={() => setShowRestaurantOrderModal(false)}
                className="group flex flex-col items-center justify-center gap-3 p-5 rounded-2xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/35 hover:border-emerald-400 transition-all duration-200 text-center active:scale-95"
              >
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300 group-hover:scale-110 transition-transform">
                  <UtensilsCrossed size={24} />
                </div>
                <div>
                  <p className="text-sm font-black text-white">Dine In</p>
                  <p className="text-[11px] text-emerald-200/75 mt-0.5">Tables &amp; Restaurant Floor</p>
                </div>
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
