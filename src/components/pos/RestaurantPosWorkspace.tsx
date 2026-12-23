'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Search, X, Bed, MapPin, ChefHat, Receipt, Users, Settings,
  ChevronDown, LayoutGrid, UtensilsCrossed, Monitor, Bell,
  Trash2, Download, Eye, Printer, ShoppingCart, ShoppingBag, FileText,
  Phone, Plus, Wine, Coffee, Store, ClipboardList, CalendarDays, History,
  Layers, BedDouble, Tv, Tablet, Package, Music, Truck, TrendingDown,
  BookOpen, BarChart2, FileJson, ShieldCheck, Bike, Database, Star,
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
  const [floorsData, setFloorsData] = useState<any[]>([]);
  const [floorsLoading, setFloorsLoading] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    const loadFloors = () => {
      fetch('/api/floors?scope=org')
        .then((res) => res.json())
        .then((data) => {
          if (active && data.success && Array.isArray(data.data)) {
            setFloorsData(data.data);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setFloorsLoading(false);
        });
    };
    loadFloors();
    const timer = setInterval(loadFloors, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const totalFloors = floorsData.length;
  const allTablesList = floorsData.flatMap((f) => f.tables || []);
  const totalTables = allTablesList.length;
  const occupiedTables = allTablesList.filter((t) => t.status && t.status !== 'VACANT').length;
  const vacantTables = totalTables - occupiedTables;
  const hotelFloors = floorsData.filter((f) => f.property?.type === 'HOTEL');
  const restaurantFloors = floorsData.filter((f) => f.property?.type !== 'HOTEL');
  const hotelTablesCount = hotelFloors.reduce((sum, f) => sum + (f.tables?.length || 0), 0);
  const restaurantTablesCount = restaurantFloors.reduce((sum, f) => sum + (f.tables?.length || 0), 0);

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
    allBills: isPropMode ? `${p}/all-bills` : '/hotel/pos/all-bills',
    payments: isPropMode ? `${p}/payments` : '/hotel/billing',
    staffPortal: isPropMode ? `/staff-portal${p}` : '/staff-portal',
    staffHub: isPropMode ? `${p}/pos-staff` : '/hotel/staff',
    inventory: isPropMode ? `${p}/inventory` : '/hotel/pos/inventory',
    deliveryDisplay: isPropMode ? `${p}/delivery-display` : '/delivery-display',
    music: isPropMode ? `${p}/music` : '/music',
    printers: isPropMode ? `${p}/settings/printers` : '/hotel/settings/printers',
    tablets: isPropMode ? `${p}/settings/tablets` : '/settings/tablets',
    notificationSettings: isPropMode ? `${p}/settings/notifications` : '/settings/notifications',
    backup: isPropMode ? `${p}/settings/backup` : '/settings/backup',
    expenses: isPropMode ? `${p}/expenses` : '/expenses',
    newExpense: isPropMode ? `${p}/expenses/new` : '/expenses/new',
    accounts: isPropMode ? `${p}/accounts` : '/accounts',
    vouchers: isPropMode ? `${p}/vouchers` : '/vouchers',
    cashBook: isPropMode ? `${p}/accounts/cash-book` : '/accounts/cash-book',
    dayBook: isPropMode ? `${p}/accounts/day-book` : '/accounts/day-book',
    ledger: isPropMode ? `${p}/accounts/ledger` : '/accounts/ledger',
    gstFiling: isPropMode ? `${p}/pos/gst-filing` : '/pos/gst-filing',
    gstSettings: isPropMode ? `${p}/pos/gst-settings` : '/pos/gst-settings',
    reports: isPropMode ? `${p}/reports` : '/reports',
    reportsSales: isPropMode ? `${p}/reports/sales` : '/reports/sales',
    reportsSettlements: isPropMode ? `${p}/reports/settlements` : '/reports/settlements',
    reportsTax: isPropMode ? `${p}/reports/tax` : '/reports/tax',
    reportsInventory: isPropMode ? `${p}/reports/inventory` : '/reports/inventory',
    reportsAttendance: isPropMode ? `${p}/reports/attendance` : '/reports/attendance',
    reportsAudit: isPropMode ? `${p}/reports/audit` : '/reports/audit',
    reportsRatings: isPropMode ? `${p}/reports/ratings` : '/reports/ratings',
    deliveryHub: isPropMode ? `${p}/operations/delivery` : '/operations/delivery',
    drivers: isPropMode ? `${p}/drivers` : '/drivers',
    driverPortal: '/driver-portal',
    customers: isPropMode ? `${p}/customers` : '/customers',
    memberships: isPropMode ? `${p}/memberships/plans` : '/memberships/plans',
    b2bMarket: isPropMode ? `${p}/b2b/market` : '/b2b/market',
    b2bOrders: isPropMode ? `${p}/b2b/orders` : '/b2b/orders',
    manageUsers: isPropMode ? `${p}/manage-users` : '/manage-users',
    manageRoles: isPropMode ? `${p}/manage-roles` : '/manage-roles',
  };

  const ordersCount = 4 + (barEnabled ? 1 : 0) + (cafeEnabled ? 1 : 0);
  const displaysCount = 6 + (barEnabled ? 1 : 0);
  const totalPosPagesCount = 6 + ordersCount + displaysCount + 8 + 9 + 9 + 8 + 10;

  const CATEGORIES = [
    { id: 'ALL', label: 'All POS Pages', count: totalPosPagesCount },
    { id: 'STATIONS', label: '⚡ Workstations', count: 6 },
    { id: 'ORDERS', label: '🛎️ Orders & KOTs', count: ordersCount },
    { id: 'DISPLAYS', label: '📺 Live Displays', count: displaysCount },
    { id: 'MENU', label: '📋 Menu & Floor', count: 8 },
    { id: 'BILLING', label: '💳 Billing & Setup', count: 9 },
    { id: 'ACCOUNTS', label: '📒 Accounts & GST', count: 9 },
    { id: 'REPORTS', label: '📊 Reports', count: 8 },
    { id: 'CRM_B2B', label: '🚚 Delivery, CRM & Access', count: 10 },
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
          <Link prefetch={false}
            href={routes.tables}
            className="h-9 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-black text-[11px] uppercase tracking-wider flex items-center gap-2 shadow-md shadow-orange-500/25 active:scale-95 transition-all shrink-0"
            title="Dine In (Table Layout & Seating)"
          >
            <LayoutGrid size={14} />
            <span>Dine In</span>
          </Link>

          {/* Take Away Direct */}
          <Link prefetch={false}
            href={routes.billing}
            className="h-9 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-black text-[11px] uppercase tracking-wider flex items-center gap-2 shadow-sm active:scale-95 transition-all shrink-0"
            title="Take Away Express Counter POS"
          >
            <Plus size={14} />
            <span>Take Away</span>
          </Link>

          {/* Room Order Direct (Dedicated Full Page) */}
          <Link prefetch={false}
            href={routes.roomOrders}
            className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-[11px] uppercase tracking-wider flex items-center gap-2 shadow-md shadow-indigo-600/30 active:scale-95 transition-all shrink-0"
            title="Room Order (Dedicated Hotel Rooms Layout for POS)"
          >
            <BedDouble size={14} />
            <span>Room Order</span>
          </Link>

          {/* Daily Buffet & Menus Direct */}
          <Link prefetch={false}
            href={routes.dailyMenus}
            className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-black text-[11px] uppercase tracking-wider flex items-center gap-2 shadow-md shadow-orange-500/25 active:scale-95 transition-all shrink-0"
            title="Today's Meal Menus & Daily Buffet Spreads (Breakfast, Lunch, Dinner)"
          >
            <UtensilsCrossed size={14} />
            <span>Daily Buffet Menus</span>
          </Link>

          {/* Meal Plans Direct */}
          <Link prefetch={false}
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
                  <Link prefetch={false}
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
                  <Link prefetch={false}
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
                  <Link prefetch={false}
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
                    <Link prefetch={false}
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
                  <Link prefetch={false}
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
                  <Link prefetch={false}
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
          <Link prefetch={false}
            href={routes.notifications}
            className="flex items-center justify-center h-9 w-9 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white transition-all"
            title="Live POS Alerts & Orders"
          >
            <Bell size={15} className="text-amber-400" />
          </Link>

          {/* Restaurant Settings */}
          <Link prefetch={false}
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
              <Link prefetch={false}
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
              <Link prefetch={false}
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
                  <p className="text-[10px] text-slate-400 truncate mt-0.5">
                    {floorsLoading ? 'Tables, seating & occupancy' : `${totalFloors} Floors • ${totalTables} Tables (${vacantTables} Free)`}
                  </p>
                </div>
              </Link>
            )}

            {/* 3: Kitchen Display KDS */}
            {matchesSearch('Kitchen Display KDS orders chef prep') && (
              <Link prefetch={false}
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
              <Link prefetch={false}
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
              <Link prefetch={false}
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
              <Link prefetch={false}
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

      {/* ── LIVE FLOORS & TABLES OVERVIEW (HOTEL + RESTAURANT COMBINED) ── */}
      <div className="p-3.5 rounded-2xl bg-[#090e1a]/90 border border-amber-500/25 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/90">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.6)]" />
            <span className="text-[11px] font-black uppercase tracking-wider text-amber-400">
              Live Floors &amp; Tables Overview
            </span>
            <span className="text-[10px] text-slate-500 font-medium">(Hotel + Restaurant)</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
            <span className="px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200">
              Floors: {floorsLoading ? '...' : totalFloors}
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300">
              Tables: {floorsLoading ? '...' : totalTables}
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
              Vacant: {floorsLoading ? '...' : vacantTables}
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300">
              Occupied: {floorsLoading ? '...' : occupiedTables}
            </span>
            {hotelFloors.length > 0 && (
              <span className="px-2 py-0.5 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300">
                Hotel: {hotelFloors.length}F / {hotelTablesCount}T
              </span>
            )}
            {restaurantFloors.length > 0 && (
              <span className="px-2 py-0.5 rounded-lg bg-orange-500/15 border border-orange-500/30 text-orange-300">
                Restaurant: {restaurantFloors.length}F / {restaurantTablesCount}T
              </span>
            )}
          </div>
        </div>

        {floorsLoading ? (
          <div className="text-xs text-slate-500 py-2">Loading floors &amp; tables...</div>
        ) : floorsData.length === 0 ? (
          <div className="flex items-center justify-between text-xs text-slate-400 py-1">
            <span>Abhi koi floor ya table add nahi hai.</span>
            <Link prefetch={false} href={routes.tables} className="text-amber-400 hover:text-amber-300 font-bold underline">
              Add Floor / Table →
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
            {floorsData.map((floor) => {
              const fTables = floor.tables || [];
              const fOccupied = fTables.filter((t: any) => t.status && t.status !== 'VACANT').length;
              const isHotel = floor.property?.type === 'HOTEL';
              return (
                <Link
                  key={floor.id}
                  prefetch={false}
                  href={`${routes.tables}?floorId=${floor.id}`}
                  className="group flex flex-col justify-between p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-amber-500/50 hover:bg-slate-800/70 transition-all"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-white group-hover:text-amber-300 truncate">
                      {floor.name}
                    </span>
                    <span
                      className={`px-1.5 py-0.2 rounded text-[8px] font-black uppercase shrink-0 ${
                        isHotel
                          ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                          : 'bg-orange-500/20 text-orange-300 border border-orange-500/30'
                      }`}
                    >
                      {isHotel ? 'Hotel' : 'Rest'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between mt-1.5 text-[10px]">
                    <span className="text-slate-400 font-medium">{fTables.length} Tables</span>
                    <span className={fOccupied > 0 ? 'text-rose-400 font-bold' : 'text-emerald-400 font-bold'}>
                      {fOccupied > 0 ? `${fOccupied} Busy` : 'All Free'}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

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
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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

              {matchesSearch('Delivery Display Rider dispatch screen') && (
                <Link prefetch={false}
                  href={routes.deliveryDisplay}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-emerald-500/50 hover:bg-slate-800/60 transition-all group col-span-2"
                >
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-400 group-hover:scale-110 transition-transform">
                    <Truck size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Delivery Display
                    </span>
                    <span className="text-[9px] text-slate-500">Live rider &amp; dispatch board</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Live Alerts Notifications Real-time audio chimes order updates') && (
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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

              {matchesSearch('Inventory Stock Raw Materials') && (
                <Link prefetch={false}
                  href={routes.inventory}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-amber-500/50 hover:bg-slate-800/60 transition-all group col-span-2"
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center text-amber-400 group-hover:scale-110 transition-transform">
                    <Package size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Inventory &amp; Stock
                    </span>
                    <span className="text-[9px] text-slate-500">Raw materials, recipes &amp; stock levels</span>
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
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
                <Link prefetch={false}
                  href={routes.settings}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-orange-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-orange-500/15 flex items-center justify-center text-orange-400 group-hover:scale-110 transition-transform">
                    <Settings size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      POS Settings
                    </span>
                    <span className="text-[9px] text-slate-500">Profile, UPI &amp; themes</span>
                  </div>
                </Link>
              )}

              {matchesSearch('All Bills History') && (
                <Link prefetch={false}
                  href={routes.allBills}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-indigo-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/15 flex items-center justify-center text-indigo-400 group-hover:scale-110 transition-transform">
                    <Receipt size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      All Bills
                    </span>
                    <span className="text-[9px] text-slate-500">Bill archive</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Music Player DJ Audio') && (
                <Link prefetch={false}
                  href={routes.music}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-indigo-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-pink-500/15 flex items-center justify-center text-pink-400 group-hover:scale-110 transition-transform">
                    <Music size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Music Player
                    </span>
                    <span className="text-[9px] text-slate-500">In-store audio</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Printers Thermal KOT Setup') && (
                <Link prefetch={false}
                  href={routes.printers}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-indigo-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-slate-500/15 flex items-center justify-center text-slate-300 group-hover:scale-110 transition-transform">
                    <Printer size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Printers
                    </span>
                    <span className="text-[9px] text-slate-500">Thermal &amp; KOT</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Tablet Setup Devices') && (
                <Link prefetch={false}
                  href={routes.tablets}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-indigo-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-cyan-500/15 flex items-center justify-center text-cyan-400 group-hover:scale-110 transition-transform">
                    <Tablet size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Tablet Setup
                    </span>
                    <span className="text-[9px] text-slate-500">Kiosk &amp; tablets</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Notification Settings Alerts Sound') && (
                <Link prefetch={false}
                  href={routes.notificationSettings}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-indigo-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center text-amber-400 group-hover:scale-110 transition-transform">
                    <Bell size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Alert Settings
                    </span>
                    <span className="text-[9px] text-slate-500">Sound &amp; chimes</span>
                  </div>
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Domain 6: Expenses, Accounting & GST */}
        {(activeCategory === 'ALL' || activeCategory === 'ACCOUNTS') && (
          <div className="p-3.5 rounded-2xl bg-[#090e1a]/85 border border-slate-800/90 space-y-2.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400" />
                <span className="text-[10px] font-black uppercase tracking-wider text-teal-400">
                  Expenses, Accounting &amp; GST
                </span>
              </div>
              <span className="text-[9px] text-slate-500 font-bold">9 Operations</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {matchesSearch('Expenses All Expenses Spend') && (
                <Link prefetch={false}
                  href={routes.expenses}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-teal-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-teal-500/15 flex items-center justify-center text-teal-400 group-hover:scale-110 transition-transform">
                    <TrendingDown size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Expenses
                    </span>
                    <span className="text-[9px] text-slate-500">All expenses</span>
                  </div>
                </Link>
              )}

              {matchesSearch('New Expense Add Entry') && (
                <Link prefetch={false}
                  href={routes.newExpense}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-teal-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-teal-500/15 flex items-center justify-center text-teal-400 group-hover:scale-110 transition-transform">
                    <Plus size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      New Expense
                    </span>
                    <span className="text-[9px] text-slate-500">Add entry</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Accounts Summary Ledger') && (
                <Link prefetch={false}
                  href={routes.accounts}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-teal-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-teal-500/15 flex items-center justify-center text-teal-400 group-hover:scale-110 transition-transform">
                    <BookOpen size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Accounts
                    </span>
                    <span className="text-[9px] text-slate-500">Books overview</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Vouchers Payment Receipt') && (
                <Link prefetch={false}
                  href={routes.vouchers}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-teal-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-teal-500/15 flex items-center justify-center text-teal-400 group-hover:scale-110 transition-transform">
                    <FileText size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Vouchers
                    </span>
                    <span className="text-[9px] text-slate-500">Voucher list</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Cash Book Register') && (
                <Link prefetch={false}
                  href={routes.cashBook}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-teal-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-400 group-hover:scale-110 transition-transform">
                    <BookOpen size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Cash Book
                    </span>
                    <span className="text-[9px] text-slate-500">Cash register</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Day Book Daily entries') && (
                <Link prefetch={false}
                  href={routes.dayBook}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-teal-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-400 group-hover:scale-110 transition-transform">
                    <BookOpen size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Day Book
                    </span>
                    <span className="text-[9px] text-slate-500">Daily entries</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Ledger Party Accounts') && (
                <Link prefetch={false}
                  href={routes.ledger}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-teal-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-400 group-hover:scale-110 transition-transform">
                    <BookOpen size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Ledger
                    </span>
                    <span className="text-[9px] text-slate-500">Party ledger</span>
                  </div>
                </Link>
              )}

              {matchesSearch('GST Filing Generate Return') && (
                <Link prefetch={false}
                  href={routes.gstFiling}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-teal-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-cyan-500/15 flex items-center justify-center text-cyan-400 group-hover:scale-110 transition-transform">
                    <FileJson size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      GST Filing
                    </span>
                    <span className="text-[9px] text-slate-500">GSTR returns</span>
                  </div>
                </Link>
              )}

              {matchesSearch('GST Settings Tax Config') && (
                <Link prefetch={false}
                  href={routes.gstSettings}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-teal-500/50 hover:bg-slate-800/60 transition-all group col-span-2"
                >
                  <div className="w-8 h-8 rounded-lg bg-cyan-500/15 flex items-center justify-center text-cyan-400 group-hover:scale-110 transition-transform">
                    <Settings size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      GST Settings
                    </span>
                    <span className="text-[9px] text-slate-500">GSTIN &amp; tax slabs</span>
                  </div>
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Domain 7: Reports & Analytics */}
        {(activeCategory === 'ALL' || activeCategory === 'REPORTS') && (
          <div className="p-3.5 rounded-2xl bg-[#090e1a]/85 border border-slate-800/90 space-y-2.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                <span className="text-[10px] font-black uppercase tracking-wider text-sky-400">
                  Reports &amp; Analytics
                </span>
              </div>
              <span className="text-[9px] text-slate-500 font-bold">8 Reports</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {matchesSearch('Reports Hub Overview') && (
                <Link prefetch={false}
                  href={routes.reports}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-sky-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-sky-500/15 flex items-center justify-center text-sky-400 group-hover:scale-110 transition-transform">
                    <BarChart2 size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Reports Hub
                    </span>
                    <span className="text-[9px] text-slate-500">All reports</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Sales Intelligence Revenue') && (
                <Link prefetch={false}
                  href={routes.reportsSales}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-sky-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-sky-500/15 flex items-center justify-center text-sky-400 group-hover:scale-110 transition-transform">
                    <BarChart2 size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Sales Report
                    </span>
                    <span className="text-[9px] text-slate-500">Sales intelligence</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Settlements Report Payment modes') && (
                <Link prefetch={false}
                  href={routes.reportsSettlements}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-sky-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-400 group-hover:scale-110 transition-transform">
                    <Receipt size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Settlements
                    </span>
                    <span className="text-[9px] text-slate-500">Payment tally</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Tax Report GST Summary') && (
                <Link prefetch={false}
                  href={routes.reportsTax}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-sky-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-sky-500/15 flex items-center justify-center text-sky-400 group-hover:scale-110 transition-transform">
                    <FileJson size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Tax Report
                    </span>
                    <span className="text-[9px] text-slate-500">GST summary</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Inventory Report Stock Usage') && (
                <Link prefetch={false}
                  href={routes.reportsInventory}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-sky-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center text-amber-400 group-hover:scale-110 transition-transform">
                    <Package size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Inventory Report
                    </span>
                    <span className="text-[9px] text-slate-500">Stock &amp; usage</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Staff Attendance Report') && (
                <Link prefetch={false}
                  href={routes.reportsAttendance}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-sky-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-violet-500/15 flex items-center justify-center text-violet-400 group-hover:scale-110 transition-transform">
                    <Users size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Attendance
                    </span>
                    <span className="text-[9px] text-slate-500">Staff logs</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Audit Logs Security Activity') && (
                <Link prefetch={false}
                  href={routes.reportsAudit}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-sky-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-rose-500/15 flex items-center justify-center text-rose-400 group-hover:scale-110 transition-transform">
                    <ShieldCheck size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Audit Logs
                    </span>
                    <span className="text-[9px] text-slate-500">Activity trail</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Customer Feedback Ratings Reviews') && (
                <Link prefetch={false}
                  href={routes.reportsRatings}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-sky-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center text-amber-400 group-hover:scale-110 transition-transform">
                    <Star size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Feedback
                    </span>
                    <span className="text-[9px] text-slate-500">Guest ratings</span>
                  </div>
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Domain 8: Delivery, CRM, B2B & Access Control */}
        {(activeCategory === 'ALL' || activeCategory === 'CRM_B2B') && (
          <div className="p-3.5 rounded-2xl bg-[#090e1a]/85 border border-slate-800/90 space-y-2.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                <span className="text-[10px] font-black uppercase tracking-wider text-rose-400">
                  Delivery, CRM, B2B &amp; Access
                </span>
              </div>
              <span className="text-[9px] text-slate-500 font-bold">10 Operations</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {matchesSearch('Delivery Hub Online Orders') && (
                <Link prefetch={false}
                  href={routes.deliveryHub}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-orange-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-orange-500/15 flex items-center justify-center text-orange-400 group-hover:scale-110 transition-transform">
                    <Truck size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Delivery Hub
                    </span>
                    <span className="text-[9px] text-slate-500">Dispatch &amp; flyers</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Drivers Hub Riders') && (
                <Link prefetch={false}
                  href={routes.drivers}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-orange-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-orange-500/15 flex items-center justify-center text-orange-400 group-hover:scale-110 transition-transform">
                    <Bike size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Drivers Hub
                    </span>
                    <span className="text-[9px] text-slate-500">Riders &amp; offers</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Rider Portal Delivery App') && (
                <Link prefetch={false}
                  href={routes.driverPortal}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-orange-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-orange-500/15 flex items-center justify-center text-orange-400 group-hover:scale-110 transition-transform">
                    <Bike size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Rider Portal
                    </span>
                    <span className="text-[9px] text-slate-500">Driver app</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Customers CRM Loyalty') && (
                <Link prefetch={false}
                  href={routes.customers}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-rose-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-rose-500/15 flex items-center justify-center text-rose-400 group-hover:scale-110 transition-transform">
                    <Users size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Customers
                    </span>
                    <span className="text-[9px] text-slate-500">CRM &amp; loyalty</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Memberships Plans Cards') && (
                <Link prefetch={false}
                  href={routes.memberships}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-rose-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-rose-500/15 flex items-center justify-center text-rose-400 group-hover:scale-110 transition-transform">
                    <Star size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Memberships
                    </span>
                    <span className="text-[9px] text-slate-500">Plans &amp; cards</span>
                  </div>
                </Link>
              )}

              {matchesSearch('B2B Market Wholesale Suppliers') && (
                <Link prefetch={false}
                  href={routes.b2bMarket}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-amber-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center text-amber-400 group-hover:scale-110 transition-transform">
                    <ShoppingBag size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      B2B Market
                    </span>
                    <span className="text-[9px] text-slate-500">Wholesale supply</span>
                  </div>
                </Link>
              )}

              {matchesSearch('B2B Orders Purchase') && (
                <Link prefetch={false}
                  href={routes.b2bOrders}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-amber-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center text-amber-400 group-hover:scale-110 transition-transform">
                    <ClipboardList size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      B2B Orders
                    </span>
                    <span className="text-[9px] text-slate-500">Vendor orders</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Staff Management Manage Users') && (
                <Link prefetch={false}
                  href={routes.manageUsers}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-indigo-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/15 flex items-center justify-center text-indigo-400 group-hover:scale-110 transition-transform">
                    <Users size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Manage Users
                    </span>
                    <span className="text-[9px] text-slate-500">Staff access</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Role Management Permissions') && (
                <Link prefetch={false}
                  href={routes.manageRoles}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-indigo-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/15 flex items-center justify-center text-indigo-400 group-hover:scale-110 transition-transform">
                    <ShieldCheck size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Manage Roles
                    </span>
                    <span className="text-[9px] text-slate-500">Permissions</span>
                  </div>
                </Link>
              )}

              {matchesSearch('Data Backup Export') && (
                <Link prefetch={false}
                  href={routes.backup}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-slate-500/50 hover:bg-slate-800/60 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-slate-500/15 flex items-center justify-center text-slate-300 group-hover:scale-110 transition-transform">
                    <Database size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate block">
                      Data Backup
                    </span>
                    <span className="text-[9px] text-slate-500">Export &amp; restore</span>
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
              <Link prefetch={false}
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

              <Link prefetch={false}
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

            <Link prefetch={false}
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
