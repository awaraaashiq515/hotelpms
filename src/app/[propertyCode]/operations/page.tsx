'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { ActionTile } from '@/components/shared/action-tile';

import {
  Menu,
  Printer,
  ShieldCheck,
  Percent,
  Monitor,
  Settings,
  ToggleLeft,
  RefreshCw,
  PlusCircle,
  Receipt,
  Users,
  Map,
  CreditCard,
  FileText,
  ShoppingBag,
  Activity,
  Package,
  TrendingDown,
  BookOpen,
  History as DayClosing,
  Layers,
  CalendarDays,
  CarFront,
  Eye,
  PieChart,
  Wine,
  Coffee,
  Utensils,
  Trophy,
  LayoutDashboard,
  Database,
  History,
  ClipboardList,
  Contact,
  Store,
  FileJson,
  Star,
  LayoutGrid,
  Sparkles,
  ArrowRight,

  Bell,
  Trash2,
  Truck,
  Home,
  Bike,
  Tablet,
  Search,
  X,

  Download,
  BedDouble,
  Building2
} from 'lucide-react';

import { useRouter, useParams } from 'next/navigation';
import { useSidebar } from '@/context/sidebar-context';
import { LiveClock } from '@/components/hotel/ui/LiveClock';
import { RestaurantPosWorkspace } from '@/components/pos/RestaurantPosWorkspace';

interface DashboardAction {
  label: string;
  path?: string;
  icon: any;
  perm?: string;
  feature?: string;
  roles?: string[];
  variant?: 'config' | 'default';
}

export default function OperationsPage() {
  const params = useParams();
  const propertyCode = params?.propertyCode as string;
  const p = propertyCode ? `/${propertyCode}` : '';

  const router = useRouter();
  const { setOpen, toggle } = useSidebar();
  const [session, setSession] = useState<any>(null);
  const [property, setProperty] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [debug, setDebug] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [barPosEnabled, setBarPosEnabled] = useState(true);
  const [cafePosEnabled, setCafePosEnabled] = useState(true);
  const [unreadNotifications, setUnreadNotifications] = useState<any[]>([]);
  const [kots, setKots] = useState<any[]>([]);
  const [readyPickupLimit, setReadyPickupLimit] = useState<number>(5);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedPickupLimit = localStorage.getItem('kds_ready_pickup_time');
      if (savedPickupLimit) {
        setReadyPickupLimit(parseInt(savedPickupLimit, 10));
      }
    }
  }, []);

  const fetchUnreadCount = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications?status=UNREAD');
      const data = await res.json();
      if (data.success) {
        setUnreadNotifications(data.data);
      }
    } catch (err) {
      console.error("Failed to fetch unread notifications", err);
    }
  }, []);

  const fetchKots = useCallback(async () => {
    try {
      const res = await fetch('/api/kots');
      const data = await res.json();
      if (data.success) {
        setKots(data.data || []);
      }
    } catch (err) {
      console.error("Failed to fetch KOTs for operations", err);
    }
  }, []);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setOpen(false));
    return () => {
      cancelAnimationFrame(raf);
      setOpen(true);
    };
  }, [setOpen]);

  useEffect(() => {
    fetchUnreadCount();
    fetchKots();
    const interval = setInterval(() => {
      fetchUnreadCount();
      fetchKots();
    }, 8000);
    return () => clearInterval(interval);
  }, [fetchUnreadCount, fetchKots]);

  const getBadgeForAction = (label: string) => {
    if (label === 'Live Notifications') {
      return unreadNotifications.length > 0 ? unreadNotifications.length : undefined;
    }
    
    if (label === 'Kitchen Display') {
      const count = unreadNotifications.filter(n => {
        if (n.type !== 'KITCHEN') return false;
        try {
          const meta = JSON.parse(n.metadata);
          return meta.hasKitchenItems !== false; // Default to true if not present
        } catch {
          return true;
        }
      }).length;
      return count > 0 ? count : undefined;
    }

    if (label === 'Bar Display') {
      const count = unreadNotifications.filter(n => {
        if (n.type !== 'KITCHEN') return false;
        try {
          const meta = JSON.parse(n.metadata);
          return meta.hasBarItems === true; // Only show if explicitly has bar items
        } catch {
          return false; // Old KOT notifications didn't have this, default to false for Bar
        }
      }).length;
      return count > 0 ? count : undefined;
    }

    if (label === 'KOTs List') {
      const count = unreadNotifications.filter(n => n.type === 'KITCHEN').length;
      return count > 0 ? count : undefined;
    }

    if (label === 'Live Dashboard' || label === 'Orders Control' || label === 'POS Terminal' || label === 'Table Layout') {
      const count = unreadNotifications.filter(n => n.type === 'ORDER' || n.type === 'CANCELLATION').length;
      return count > 0 ? count : undefined;
    }

    if (label === 'Counter Payments' || label === 'Payments' || label === 'Invoices' || label === 'All Bills') {
      const count = unreadNotifications.filter(n => n.type === 'PAYMENT' || n.type === 'REFUND').length;
      return count > 0 ? count : undefined;
    }

    if (label === 'Table Bookings') {
      const count = unreadNotifications.filter(n => n.type === 'RESERVATION').length;
      return count > 0 ? count : undefined;
    }

    if (label === 'Staff Portal' || label === 'POS Staff' || label === 'Staff Attendance') {
      const count = unreadNotifications.filter(n => n.type === 'STAFF').length;
      return count > 0 ? count : undefined;
    }

    if (label === 'Expenses') {
      const count = unreadNotifications.filter(n => n.type === 'EXPENSE').length;
      return count > 0 ? count : undefined;
    }

    if (label === 'Customer Feedback') {
      const count = unreadNotifications.filter(n => n.type === 'FEEDBACK').length;
      return count > 0 ? count : undefined;
    }

    if (label === 'Inventory') {
      const count = unreadNotifications.filter(n => n.type === 'INVENTORY').length;
      return count > 0 ? count : undefined;
    }

    if (label === 'Accounting') {
      const count = unreadNotifications.filter(n => n.type === 'ACCOUNTING').length;
      return count > 0 ? count : undefined;
    }

    return undefined;
  };

  const getLateStatusForAction = (label: string): 'LATE_PREP' | 'LATE_PICKUP' | null => {
    if (label !== 'Kitchen Display' && label !== 'Bar Display' && label !== 'Cafe POS') {
      return null;
    }

    const menuTypeFilter = label === 'Kitchen Display' 
      ? 'KITCHEN' 
      : label === 'Bar Display' 
      ? 'BAR' 
      : 'CAFE';

    // 1. Check for Late Preparation first (higher priority warning)
    const hasLatePrep = kots.some(kot => {
      if (kot.status !== 'NEW' && kot.status !== 'PREPARING') return false;

      const hasMatchingItems = kot.items?.some((item: any) => {
        const itemType = item.product?.menuType || 'RESTAURANT';
        if (menuTypeFilter === 'BAR') return itemType === 'BAR';
        if (menuTypeFilter === 'CAFE') return itemType === 'CAFE';
        return itemType !== 'BAR' && itemType !== 'CAFE';
      });

      if (!hasMatchingItems) return false;

      if (!kot.createdAt) return false;
      const createdTime = new Date(kot.createdAt).getTime();
      if (isNaN(createdTime)) return false;
      const waitMin = Math.max(0, Math.floor((Date.now() - createdTime) / 60000));

      const prepLimit = kot.order?.preparationTime || 15;
      return waitMin >= prepLimit;
    });

    if (hasLatePrep) return 'LATE_PREP';

    // 2. Check for Late Pickup second
    const hasLatePickup = kots.some(kot => {
      if (kot.status !== 'READY') return false;

      const hasMatchingItems = kot.items?.some((item: any) => {
        const itemType = item.product?.menuType || 'RESTAURANT';
        if (menuTypeFilter === 'BAR') return itemType === 'BAR';
        if (menuTypeFilter === 'CAFE') return itemType === 'CAFE';
        return itemType !== 'BAR' && itemType !== 'CAFE';
      });

      if (!hasMatchingItems) return false;

      if (!kot.updatedAt) return false;
      const readyTime = new Date(kot.updatedAt).getTime();
      if (isNaN(readyTime)) return false;
      const readyWaitMin = Math.max(0, Math.floor((Date.now() - readyTime) / 60000));

      return readyPickupLimit > 0 && readyWaitMin >= readyPickupLimit;
    });

    if (hasLatePickup) return 'LATE_PICKUP';

    return null;
  };

  useEffect(() => {
    fetch('/api/auth/session')
      .then(res => res.json())
      .then(data => {
        if (data.authenticated) {
          setSession(data.user);
          if (data.user.role === 'DELIVERY_RIDER') {
            router.push('/driver-portal');
          }
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));

    // Fetch property flags for Bar/Cafe POS
    fetch('/api/admin/properties')
      .then(res => res.json())
      .then(data => {
        if (data.success && data.data?.length > 0) {
          const slugifyInline = (str: string) => str.toLowerCase().trim().replace(/[^\w\s-]/g, '').replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '');
          const prop = data.data.find((p: any) => 
            p.code === propertyCode || 
            slugifyInline(p.name) === propertyCode || 
            p.id === propertyCode
          ) || data.data[0];
          setProperty(prop);
          setBarPosEnabled(prop.barPosEnabled !== false);
          setCafePosEnabled(prop.cafePosEnabled !== false);
        }
      })
      .catch(() => {});

    fetch('/api/setup/properties/current')
      .then(r => r.json())
      .then(d => { if (d.success && d.data) setProperty((prev: any) => prev || d.data); })
      .catch(() => {});

    if (typeof window !== 'undefined' && window.location.search.includes('debug=true')) {
      setDebug(true);
    }
  }, []);

  if (loading) return null;

  const role = session?.role;
  const isAdmin = role === 'RESTAURANTS_ADMIN' || role === 'SUPER_ADMIN' || role === 'POSSYSTEM' || role === 'HOTEL_ADMIN' || role === 'HOTEL_MANAGER';

  const hasPermission = (perm?: string) => {
    if (!perm || isAdmin) return true;
    return session?.permissions?.some((p: string) => p.toLowerCase() === perm.toLowerCase());
  };

  const hasFeature = (feature?: string) => {
    if (role === 'SUPER_ADMIN') return true;
    if (!feature) return true;
    const isCrmBypass = feature === 'CRM' && (role === 'RESTAURANTS_ADMIN' || role === 'POSSYSTEM' || role === 'HOTEL_ADMIN');
    return isCrmBypass || session?.packageFeatures?.includes(feature);
  };

  const posBillingActions: DashboardAction[] = [
    { label: 'One-Page Setup', icon: LayoutGrid, path: `${p}/setup`, roles: ['RESTAURANTS_ADMIN', 'SUPER_ADMIN', 'POSSYSTEM'] },
    { label: 'POS Terminal',      perm: 'POS Terminal',    icon: Monitor,        path: `${p}/billing`,           feature: 'POS' },
    { label: 'Counter Payments',  perm: 'POS Terminal',    icon: Store,          path: `${p}/counter-payments`,  feature: 'POS' },
    ...(barPosEnabled ? [{ label: 'Bar POS', perm: 'POS Terminal', icon: Wine, path: `${p}/bar-pos`, feature: 'BARPOS' } as DashboardAction] : []),
    ...(cafePosEnabled ? [{ label: 'Cafe POS', perm: 'POS Terminal', icon: Coffee, path: `${p}/cafe-pos`, feature: 'CAFEPOS' } as DashboardAction] : []),
  ];

  const displayActions: DashboardAction[] = [
    { label: 'Kitchen Display',   perm: 'Kitchen Display', icon: Eye,            path: `${p}/kitchen-display`,   feature: 'POS' },
    { label: 'Meal Display',      perm: 'POS Terminal',    icon: Utensils,       path: `${p}/meal-display`,      feature: 'POS' },
    ...(barPosEnabled ? [{ label: 'Bar Display', perm: 'Kitchen Display', icon: Wine, path: `${p}/bar-display`, feature: 'BARPOS' } as DashboardAction] : []),
    { label: 'Customer Display',  perm: 'POS Terminal',    icon: Monitor,         path: `/order-display`,         feature: 'POS' },
  ];

  const orderControlActions: DashboardAction[] = [
    // POS users get the 6-box Live Overview; Restaurant admins get the detailed dashboard
    { label: 'Live Overview',     icon: LayoutGrid,        path: `${p}/live-overview`,     feature: 'POS', roles: ['POSSYSTEM'] },
    { label: 'Live Dashboard',    icon: Activity,          path: `${p}/restaurantadmin`,   feature: 'POS', roles: ['RESTAURANTS_ADMIN'] },
    { label: 'Orders Control',    perm: 'Orders Control',  icon: ShoppingBag,    path: `${p}/orders`,            feature: 'POS', roles: ['RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
    { label: 'KOTs List',         perm: 'KOTs',            icon: ClipboardList,  path: `${p}/kots`,              feature: 'POS' },
    { label: 'Room Orders',       perm: 'POS Terminal',    icon: BedDouble,      path: `${p}/room-orders`,       feature: 'POS' },
    { label: 'Meal Plans & Menu', perm: 'POS Terminal',    icon: Utensils,       path: `${p}/daily-menus`,       feature: 'POS' },
    { label: 'Meal Plan Grid',    perm: 'POS Terminal',    icon: LayoutGrid,     path: `/hotel/meal-and-service-hub`, feature: 'POS' },
    { label: 'Live Notifications', icon: Bell,             path: `${p}/operations/notifications`, feature: 'POS' },
    { label: 'Table Bookings',    perm: 'Table Bookings',  icon: CalendarDays,   path: `${p}/table-reservations`, feature: 'TABLES', roles: ['POSSYSTEM'] },
    { label: 'Live Occupancy',    perm: 'Table Layout',    icon: Eye,            path: `${p}/operations/occupancy`, feature: 'HMS' },
    { label: 'Waste Management',  perm: 'POS Terminal',    icon: Trash2,         path: `${p}/operations/waste-management`, feature: 'POS' },
  ];

  const deliveryActions: DashboardAction[] = [];


  const staffActions: DashboardAction[] = [
    { label: 'Staff Portal',      perm: 'POS Terminal',    icon: Tablet,         path: `/staff-portal${p}`,      feature: 'POS' },
    { label: 'POS Staff',         perm: 'POS Staff',       icon: Users,          path: `${p}/pos-staff`,         feature: 'STAFF' },
  ];

  const billingPaymentsActions: DashboardAction[] = [
    { label: 'Day Closing', perm: 'Day Closing', icon: DayClosing, path: `${p}/day-closing`, feature: 'POS' },
    { label: 'Payments', perm: 'Payments', icon: CreditCard, path: `${p}/payments`, feature: 'POS', roles: ['POSSYSTEM', 'RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
    { label: 'Invoices', perm: 'Invoices', icon: FileText, path: `${p}/invoices`, feature: 'POS', roles: ['POSSYSTEM', 'RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
  ];

  const accountingExpensesActions: DashboardAction[] = [
    { label: 'Expenses', perm: 'Expenses', icon: TrendingDown, path: `${p}/expenses`, feature: 'ACCOUNTING', roles: ['POSSYSTEM', 'RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
    { label: 'New Expense', perm: 'Expenses', icon: PlusCircle, path: `${p}/expenses/new`, feature: 'ACCOUNTING', roles: ['POSSYSTEM', 'RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
    { label: 'Expense Categories', perm: 'Expenses', icon: Layers, path: `${p}/expenses/categories`, feature: 'ACCOUNTING', roles: ['POSSYSTEM', 'RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
    { label: 'Accounting', perm: 'Accounting', icon: BookOpen, path: `${p}/accounts`, feature: 'ACCOUNTING' },
    { label: 'New Voucher', perm: 'Accounting', icon: PlusCircle, path: `${p}/vouchers/new`, feature: 'ACCOUNTING' },
    { label: 'Vouchers List', perm: 'Accounting', icon: FileText, path: `${p}/vouchers`, feature: 'ACCOUNTING' },
    { label: 'Cash Book', perm: 'Accounting', icon: BookOpen, path: `${p}/accounts/cash-book`, feature: 'ACCOUNTING' },
    { label: 'Day Book', perm: 'Accounting', icon: BookOpen, path: `${p}/accounts/day-book`, feature: 'ACCOUNTING' },
    { label: 'Ledger', perm: 'Accounting', icon: BookOpen, path: `${p}/accounts/ledger`, feature: 'ACCOUNTING' },
  ];

  const reportsAnalyticsActions: DashboardAction[] = [
    { label: 'Analytics Dashboard', icon: LayoutDashboard, path: session?.organizationSlug ? `/restaurantadmin/${session.organizationSlug}` : '/dashboard', roles: ['RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
    { label: 'Customer Feedback', icon: Star, path: `${p}/reports/ratings`, feature: 'REPORTS' },
    { label: 'Reports', perm: 'Reports', icon: PieChart, path: `${p}/reports`, feature: 'REPORTS' },
    { label: 'Sales Intelligence', perm: 'Reports', icon: PieChart, path: `${p}/reports/sales`, feature: 'REPORTS' },
    { label: 'Settlements Report', perm: 'Reports', icon: Receipt, path: `${p}/reports/settlements`, feature: 'REPORTS' },
    { label: 'Tax Report', perm: 'Reports', icon: FileText, path: `${p}/reports/tax`, feature: 'REPORTS' },
    { label: 'Inventory Report', perm: 'Reports', icon: Package, path: `${p}/reports/inventory`, feature: 'REPORTS' },
    { label: 'Audit Logs', perm: 'Reports', icon: ClipboardList, path: `${p}/reports/audit`, feature: 'REPORTS' },
  ];

  const menuInventoryActions: DashboardAction[] = [
    { label: 'Inventory', perm: 'Inventory', icon: Package, path: `${p}/inventory`, feature: 'INVENTORY', roles: ['POSSYSTEM', 'RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
    { label: 'Menu Items', perm: 'Inventory', icon: Menu, path: `${p}/products`, feature: 'POS', roles: ['POSSYSTEM', 'RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
    { label: 'Categories', perm: 'Inventory', icon: Layers, path: `${p}/categories`, feature: 'POS', roles: ['POSSYSTEM', 'RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
    { label: 'Table Layout', perm: 'Table Layout', icon: Layers, path: `${p}/operations/tables`, feature: 'TABLES', roles: ['POSSYSTEM', 'RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
    { label: 'QR Gallery', perm: 'Table Layout', icon: Printer, path: `${p}/operations/tables/qr-gallery`, feature: 'TABLES' },
    { label: 'QR Downloads', perm: 'Table Layout', icon: Download, path: `${p}/operations/qr-download`, feature: 'TABLES' },
  ];

  const systemSettingsActions: DashboardAction[] = [
    { label: 'Tablet Setup', perm: 'Settings', icon: Tablet, path: `${p}/settings/tablets`, feature: 'TABLETS', roles: ['RESTAURANTS_ADMIN', 'SUPER_ADMIN', 'POSSYSTEM'] },
    { label: role === 'SUPER_ADMIN' ? 'Global Access' : 'POS Access', perm: 'POS Access', icon: Users, path: `${p}/manage-users`, roles: ['RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
    { label: 'Role Management', perm: 'POS Access', icon: ShieldCheck, path: `${p}/manage-roles`, roles: ['RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
    { label: 'Payment Modes', perm: 'Settings', icon: CreditCard, path: `${p}/payment-modes`, roles: ['RESTAURANTS_ADMIN', 'SUPER_ADMIN', 'POSSYSTEM'] },
    { label: 'General Settings', perm: 'Settings', icon: Settings, path: `${p}/settings`, roles: ['RESTAURANTS_ADMIN', 'SUPER_ADMIN', 'POSSYSTEM'] },
    { label: 'Notification Settings', perm: 'Settings', icon: Settings, path: `${p}/settings/notifications`, feature: 'POS' },
    { label: 'Data Backup', perm: 'Settings', icon: Database, path: `${p}/settings/backup`, roles: ['RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
    { label: role === 'SUPER_ADMIN' ? 'Global Businesses' : 'My Properties', perm: 'Businesses', icon: Map, path: role === 'SUPER_ADMIN' ? '/admin/properties' : '/manage-properties', roles: ['RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
    { label: 'GST Filing', perm: 'GST Filing', icon: FileJson, path: `${p}/pos/gst-filing`, feature: 'GST', roles: ['POSSYSTEM', 'RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
    { label: 'GST Settings', perm: 'GST Filing', icon: FileJson, path: `${p}/pos/gst-settings`, feature: 'GST', roles: ['POSSYSTEM', 'RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
  ];

  const crmActions: DashboardAction[] = [
    { label: 'Customers List', icon: Contact, path: `${p}/customers`, feature: 'CRM', roles: ['RESTAURANTS_ADMIN', 'SUPER_ADMIN', 'POSSYSTEM'] },
  ];

  const b2bActions: DashboardAction[] = [
    { label: 'B2B Marketplace',   icon: ShoppingBag,    path: `${p}/b2b/market`,   feature: 'B2B', roles: ['RESTAURANTS_ADMIN', 'SUPER_ADMIN', 'POSSYSTEM'] },
    { label: 'Order History',    icon: Truck,          path: `${p}/b2b/orders`,   feature: 'B2B', roles: ['RESTAURANTS_ADMIN', 'SUPER_ADMIN', 'POSSYSTEM'] },
    { label: 'Supplier Hub',     icon: Store,          path: `${p}/b2b/supplier`, feature: 'B2B', roles: ['RESTAURANTS_ADMIN', 'SUPER_ADMIN'] },
  ];

  const isVisible = (a: DashboardAction) => {
    const isHotelAdmin = session?.role === 'HOTEL_ADMIN' || session?.role === 'HOTEL_MANAGER';
    const hasCorrectRole = !a.roles || a.roles.includes(session?.role) || (isHotelAdmin && (a.roles.includes('RESTAURANTS_ADMIN') || a.roles.includes('POSSYSTEM')));
    if (!hasCorrectRole) return false;
    const hasCorrectFeature = hasFeature(a.feature);
    if (!hasCorrectFeature) return false;
    return hasPermission(a.perm);
  };

  const visiblePosBilling = posBillingActions.filter(isVisible);
  const visibleDisplays = displayActions.filter(isVisible);
  const visibleOrderControl = orderControlActions.filter(isVisible);
  const visibleDelivery = deliveryActions.filter(isVisible);
  const visibleStaff = staffActions.filter(isVisible);
  const visibleBillingPayments = billingPaymentsActions.filter(isVisible);
  const visibleAccountingExpenses = accountingExpensesActions.filter(isVisible);
  const visibleReportsAnalytics = reportsAnalyticsActions.filter(isVisible);
  const visibleMenuInventory = menuInventoryActions.filter(isVisible);
  const visibleSystemSettings = systemSettingsActions.filter(isVisible);
  const visibleCRM = crmActions.filter(isVisible);
  const visibleB2B = b2bActions.filter(isVisible);

  const allVisibleActions = [
    ...visiblePosBilling.map(a => ({ ...a, category: 'POS Billing' })),
    ...visibleDisplays.map(a => ({ ...a, category: 'Screen Displays' })),
    ...visibleOrderControl.map(a => ({ ...a, category: 'Orders & Table Control' })),
    ...visibleDelivery.map(a => ({ ...a, category: 'Delivery & Logistics' })),
    ...visibleStaff.map(a => ({ ...a, category: 'Staff & Attendance' })),
    ...visibleBillingPayments.map(a => ({ ...a, category: 'Billing & Payments' })),
    ...visibleReportsAnalytics.map(a => ({ ...a, category: 'Reports & Analytics' })),
    ...visibleMenuInventory.map(a => ({ ...a, category: 'Inventory & Menu Setup' })),
    ...visibleSystemSettings.map(a => ({ ...a, category: 'Store Settings & Setup' })),
    ...visibleCRM.map(a => ({ ...a, category: 'CRM & Loyalty' })),
    ...visibleB2B.map(a => ({ ...a, category: 'B2B Supply Chain' }))
  ];

  const filteredActions = searchQuery.trim() === ''
    ? []
    : allVisibleActions.filter(action =>
        action.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
        action.category.toLowerCase().includes(searchQuery.toLowerCase())
      );

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && filteredActions.length > 0) {
      const firstAction = filteredActions[0];
      if (firstAction.path) {
        if (firstAction.path.endsWith('/kitchen-display') || firstAction.path.endsWith('/bar-display') || firstAction.path.endsWith('/order-display')) {
          window.open(firstAction.path, '_blank');
        } else {
          router.push(firstAction.path);
        }
      }
    } else if (e.key === 'Escape') {
      setSearchQuery('');
    }
  };

  return (
    <div className="space-y-4 pb-20">
      {/* Main Categories Panel */}
      {searchQuery.trim() === '' && (
        <div className="space-y-8 animate-in fade-in duration-300">
          {/* ── RESTAURANT & POS WORKSPACE (Same design as Hotel Restaurant & POS) ── */}
          <section className="rounded-3xl bg-[#070b14]/90 border border-orange-500/25 p-4 sm:p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={toggle}
                  className="w-8 h-8 rounded-xl bg-slate-900 border border-slate-800 hover:border-orange-500/50 flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
                  title="Toggle Navigation Sidebar"
                >
                  <Menu size={16} />
                </button>
                <span className="w-2.5 h-2.5 rounded-full bg-orange-400 shadow-[0_0_8px_rgba(251,146,60,0.7)]" />
                <h2 className="text-xs sm:text-sm font-black uppercase tracking-[0.18em] text-orange-400">
                  Restaurant &amp; POS
                </h2>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => window.open(`/staff-portal${p}`, '_blank')}
                  className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-indigo-900/30 hover:bg-indigo-900/50 border border-indigo-700/50 text-indigo-300 rounded-xl font-bold text-[10px] uppercase tracking-wider transition-colors cursor-pointer"
                >
                  <Tablet className="w-3.5 h-3.5" />
                  <span>Staff Portal</span>
                </button>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  {property?.name || propertyCode}
                </span>
              </div>
            </div>
            <RestaurantPosWorkspace
              propertyCode={propertyCode}
              barPosEnabled={barPosEnabled}
              cafePosEnabled={cafePosEnabled}
            />
          </section>
        </div>
      )}
    </div>
  );
}

const CATEGORY_CONFIGS: Record<string, {
  name: string;
  emoji: string;
  labelColor: string;
  dotColor: string;
  iconColor: string;
  iconBg: string;
  cardBorder: string;
  glowColor: 'sky' | 'cyan' | 'indigo' | 'emerald' | 'violet' | 'amber' | 'teal' | 'orange' | 'rose' | 'slate';
}> = {
  posBilling: {
    name: 'POS Billing',
    emoji: '💳',
    labelColor: 'text-sky-400',
    dotColor: 'bg-sky-400',
    iconColor: 'text-sky-400',
    iconBg: 'bg-sky-500/15',
    cardBorder: 'border-slate-800 hover:border-sky-500/40',
    glowColor: 'sky',
  },
  displays: {
    name: 'Screen Displays',
    emoji: '🖥️',
    labelColor: 'text-cyan-400',
    dotColor: 'bg-cyan-400',
    iconColor: 'text-cyan-400',
    iconBg: 'bg-cyan-500/15',
    cardBorder: 'border-slate-800 hover:border-cyan-500/40',
    glowColor: 'cyan',
  },
  orderControl: {
    name: 'Orders & Table Control',
    emoji: '🍽️',
    labelColor: 'text-indigo-400',
    dotColor: 'bg-indigo-400',
    iconColor: 'text-indigo-400',
    iconBg: 'bg-indigo-500/15',
    cardBorder: 'border-slate-800 hover:border-indigo-500/40',
    glowColor: 'indigo',
  },
  billingPayments: {
    name: 'Billing & Payments',
    emoji: '🧾',
    labelColor: 'text-emerald-400',
    dotColor: 'bg-emerald-400',
    iconColor: 'text-emerald-400',
    iconBg: 'bg-emerald-500/15',
    cardBorder: 'border-slate-800 hover:border-emerald-500/40',
    glowColor: 'emerald',
  },
  staff: {
    name: 'Staff & Attendance',
    emoji: '👥',
    labelColor: 'text-violet-400',
    dotColor: 'bg-violet-400',
    iconColor: 'text-violet-400',
    iconBg: 'bg-violet-500/15',
    cardBorder: 'border-slate-800 hover:border-violet-500/40',
    glowColor: 'violet',
  },
  menuInventory: {
    name: 'Inventory & Menu Setup',
    emoji: '📦',
    labelColor: 'text-amber-400',
    dotColor: 'bg-amber-400',
    iconColor: 'text-amber-400',
    iconBg: 'bg-amber-500/15',
    cardBorder: 'border-slate-800 hover:border-amber-500/40',
    glowColor: 'amber',
  },
  accountingExpenses: {
    name: 'Expenses & Accounting',
    emoji: '💰',
    labelColor: 'text-teal-400',
    dotColor: 'bg-teal-400',
    iconColor: 'text-teal-400',
    iconBg: 'bg-teal-500/15',
    cardBorder: 'border-slate-800 hover:border-teal-500/40',
    glowColor: 'teal',
  },
  delivery: {
    name: 'Delivery & Logistics',
    emoji: '🛵',
    labelColor: 'text-orange-400',
    dotColor: 'bg-orange-400',
    iconColor: 'text-orange-400',
    iconBg: 'bg-orange-500/15',
    cardBorder: 'border-slate-800 hover:border-orange-500/40',
    glowColor: 'orange',
  },
  reportsAnalytics: {
    name: 'Reports & Analytics',
    emoji: '📈',
    labelColor: 'text-indigo-400',
    dotColor: 'bg-indigo-400',
    iconColor: 'text-indigo-400',
    iconBg: 'bg-indigo-500/15',
    cardBorder: 'border-slate-800 hover:border-indigo-500/40',
    glowColor: 'indigo',
  },
  crm: {
    name: 'CRM & Loyalty',
    emoji: '⭐',
    labelColor: 'text-rose-400',
    dotColor: 'bg-rose-400',
    iconColor: 'text-rose-400',
    iconBg: 'bg-rose-500/15',
    cardBorder: 'border-slate-800 hover:border-rose-500/40',
    glowColor: 'rose',
  },
  b2b: {
    name: 'B2B Supply Chain',
    emoji: '🏭',
    labelColor: 'text-amber-400',
    dotColor: 'bg-amber-400',
    iconColor: 'text-amber-400',
    iconBg: 'bg-amber-500/15',
    cardBorder: 'border-slate-800 hover:border-amber-500/40',
    glowColor: 'amber',
  },
  systemSettings: {
    name: 'Store Settings & Setup',
    emoji: '⚙️',
    labelColor: 'text-slate-400',
    dotColor: 'bg-slate-400',
    iconColor: 'text-slate-400',
    iconBg: 'bg-slate-500/15',
    cardBorder: 'border-slate-800 hover:border-slate-500/40',
    glowColor: 'slate',
  },
  'POS Billing': {
    name: 'POS Billing',
    emoji: '💳',
    labelColor: 'text-sky-400',
    dotColor: 'bg-sky-400',
    iconColor: 'text-sky-400',
    iconBg: 'bg-sky-500/15',
    cardBorder: 'border-slate-800 hover:border-sky-500/40',
    glowColor: 'sky',
  },
  'Screen Displays': {
    name: 'Screen Displays',
    emoji: '🖥️',
    labelColor: 'text-cyan-400',
    dotColor: 'bg-cyan-400',
    iconColor: 'text-cyan-400',
    iconBg: 'bg-cyan-500/15',
    cardBorder: 'border-slate-800 hover:border-cyan-500/40',
    glowColor: 'cyan',
  },
  'Orders & Table Control': {
    name: 'Orders & Table Control',
    emoji: '🍽️',
    labelColor: 'text-indigo-400',
    dotColor: 'bg-indigo-400',
    iconColor: 'text-indigo-400',
    iconBg: 'bg-indigo-500/15',
    cardBorder: 'border-slate-800 hover:border-indigo-500/40',
    glowColor: 'indigo',
  },
  'Billing & Payments': {
    name: 'Billing & Payments',
    emoji: '🧾',
    labelColor: 'text-emerald-400',
    dotColor: 'bg-emerald-400',
    iconColor: 'text-emerald-400',
    iconBg: 'bg-emerald-500/15',
    cardBorder: 'border-slate-800 hover:border-emerald-500/40',
    glowColor: 'emerald',
  },
  'Staff & Attendance': {
    name: 'Staff & Attendance',
    emoji: '👥',
    labelColor: 'text-violet-400',
    dotColor: 'bg-violet-400',
    iconColor: 'text-violet-400',
    iconBg: 'bg-violet-500/15',
    cardBorder: 'border-slate-800 hover:border-violet-500/40',
    glowColor: 'violet',
  },
  'Inventory & Menu Setup': {
    name: 'Inventory & Menu Setup',
    emoji: '📦',
    labelColor: 'text-amber-400',
    dotColor: 'bg-amber-400',
    iconColor: 'text-amber-400',
    iconBg: 'bg-amber-500/15',
    cardBorder: 'border-slate-800 hover:border-amber-500/40',
    glowColor: 'amber',
  },
  'Expenses & Accounting': {
    name: 'Expenses & Accounting',
    emoji: '💰',
    labelColor: 'text-teal-400',
    dotColor: 'bg-teal-400',
    iconColor: 'text-teal-400',
    iconBg: 'bg-teal-500/15',
    cardBorder: 'border-slate-800 hover:border-teal-500/40',
    glowColor: 'teal',
  },
  'Delivery & Logistics': {
    name: 'Delivery & Logistics',
    emoji: '🛵',
    labelColor: 'text-orange-400',
    dotColor: 'bg-orange-400',
    iconColor: 'text-orange-400',
    iconBg: 'bg-orange-500/15',
    cardBorder: 'border-slate-800 hover:border-orange-500/40',
    glowColor: 'orange',
  },
  'Reports & Analytics': {
    name: 'Reports & Analytics',
    emoji: '📈',
    labelColor: 'text-indigo-400',
    dotColor: 'bg-indigo-400',
    iconColor: 'text-indigo-400',
    iconBg: 'bg-indigo-500/15',
    cardBorder: 'border-slate-800 hover:border-indigo-500/40',
    glowColor: 'indigo',
  },
  'CRM & Loyalty': {
    name: 'CRM & Loyalty',
    emoji: '⭐',
    labelColor: 'text-rose-400',
    dotColor: 'bg-rose-400',
    iconColor: 'text-rose-400',
    iconBg: 'bg-rose-500/15',
    cardBorder: 'border-slate-800 hover:border-rose-500/40',
    glowColor: 'rose',
  },
  'B2B Supply Chain': {
    name: 'B2B Supply Chain',
    emoji: '🏭',
    labelColor: 'text-amber-400',
    dotColor: 'bg-amber-400',
    iconColor: 'text-amber-400',
    iconBg: 'bg-amber-500/15',
    cardBorder: 'border-slate-800 hover:border-amber-500/40',
    glowColor: 'amber',
  },
  'Store Settings & Setup': {
    name: 'Store Settings & Setup',
    emoji: '⚙️',
    labelColor: 'text-slate-400',
    dotColor: 'bg-slate-400',
    iconColor: 'text-slate-400',
    iconBg: 'bg-slate-500/15',
    cardBorder: 'border-slate-800 hover:border-slate-500/40',
    glowColor: 'slate',
  },
};

function OperationsCategorySection({
  configKey,
  actions,
  getBadgeForAction,
  getLateStatusForAction
}: {
  configKey: string;
  actions: DashboardAction[];
  getBadgeForAction: (label: string) => number | undefined;
  getLateStatusForAction: (label: string) => 'LATE_PREP' | 'LATE_PICKUP' | null;
}) {
  const config = CATEGORY_CONFIGS[configKey];
  if (!config || actions.length === 0) return null;

  return (
    <section className="space-y-6">
      <div className="flex items-center gap-4">
        <div className={`h-6 w-1 ${config.dotColor} rounded-full`}></div>
        <h2 className={`text-sm font-black section-heading uppercase tracking-[0.2em] ${config.labelColor}`}>{config.name}</h2>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
        {actions.map((action) => (
          <ActionTile
            key={action.label}
            icon={action.icon}
            label={action.label}
            path={action.path}
            badge={getBadgeForAction(action.label)}
            lateStatus={getLateStatusForAction(action.label)}
            iconColor={config.iconColor}
            iconBg={config.iconBg}
            cardBorder={config.cardBorder}
            glowColor={config.glowColor}
          />
        ))}
      </div>
    </section>
  );
}
