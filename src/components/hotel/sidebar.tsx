'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useSidebar } from './SidebarContext';
import {
  LayoutDashboard,
  LayoutGrid,
  Calendar,
  Bed,
  Bell,
  PlusCircle,
  UserCheck,
  Receipt,
  Wrench,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Users,
  BarChart3,
  Settings,
  DoorOpen,
  BrushIcon,
  ClipboardList,
  MapPin,
  Building2,
  Hotel,
  ChevronDown,
  ChevronUp,
  ScrollText,
  Banknote,
  Star,
  ShieldCheck,
  ShieldAlert,
  MessageSquare,
  Shield,
  ChefHat,
  Globe,
  TrendingUp,
  Shirt,
  Sparkles,
  Moon,
  Package,
  Brain,
  ShoppingCart,
  IndianRupee,
  Crown,
  Cpu,
  Wifi,

  Key,
  Music,
  Waves,
  Tag,
  UtensilsCrossed,
  Handshake,
  Heart,
  BookOpen,
  Store,
  Tablet,
  Radio,
  Navigation,
  Tv,
  Monitor,
  Eye,
  Printer,
  Download,
  Trash2,
  FileText,
  Menu as MenuIcon,
  ShoppingBag,
  CreditCard,
  History,
  Wine,
  Coffee,
  Layers,
  Tent,
  Bike,
  Activity,
  BedDouble,
  QrCode,
} from 'lucide-react';


interface NavItem {
  name: string;
  path: string;
  icon: React.FC<{ size?: number; className?: string }>;
  badge?: string;
  badgeColor?: string;
  target?: string;
}

interface NavGroup {
  label: string;
  emoji: string;
  color: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    emoji: '📊',
    color: 'text-indigo-400',
    items: [
      { name: 'Quick Setup Wizard',   path: '/hotel/setup',                icon: Sparkles, badge: 'SETUP', badgeColor: 'bg-indigo-500/20 text-indigo-300' },
      { name: 'How to Use (Guide)',   path: '/hotel/guide',                icon: BookOpen, badge: 'GUIDE', badgeColor: 'bg-amber-500/20 text-amber-300' },
      { name: 'Operations Dashboard', path: '/hotel/operations-dashboard', icon: LayoutGrid, badge: 'LIVE', badgeColor: 'bg-emerald-500/20 text-emerald-300' },
      { name: 'Dashboard', path: '/hotel', icon: LayoutDashboard },
      { name: 'Notifications', path: '/hotel/notifications', icon: Bell },
    ],
  },
  {
    label: 'Front Office',
    emoji: '🏨',
    color: 'text-sky-400',
    items: [
      { name: 'Bookings',           path: '/hotel/bookings',        icon: PlusCircle },
      { name: 'Availability',       path: '/hotel/calendar',       icon: Calendar },
      { name: 'Check-out',          path: '/hotel/checkout',       icon: DoorOpen },
      { name: 'Agent Bookings',     path: '/hotel/agent-bookings', icon: Handshake, badge: 'NEW', badgeColor: 'bg-violet-500/20 text-violet-300' },
      { name: 'OTA / Email',        path: '/hotel/bookings?source=EMAIL', icon: ScrollText, badge: 'AI', badgeColor: 'bg-cyan-500/20 text-cyan-300' },
      { name: 'Security Portal',    path: '/security-portal',      icon: Shield, badge: 'VERIFY', badgeColor: 'bg-cyan-500/20 text-cyan-300' },
    ],
  },
  {
    label: 'Revenue & Distribution',
    emoji: '📈',
    color: 'text-emerald-400',
    items: [
      { name: 'Revenue Management', path: '/hotel/revenue',         icon: TrendingUp, badge: 'AI', badgeColor: 'bg-violet-500/20 text-violet-300' },
      { name: 'Channel Manager',    path: '/hotel/channel-manager', icon: Globe },
      { name: 'Analytics & BI',     path: '/hotel/analytics',       icon: BarChart3 },
      { name: 'Reports',            path: '/hotel/reports',         icon: ScrollText },
    ],
  },
  {
    label: 'Rooms',
    emoji: '🛏️',
    color: 'text-violet-400',
    items: [
      { name: 'Rooms & Types',      path: '/hotel/rooms',           icon: Bed },
      { name: 'Room Status Board',  path: '/hotel/rooms?tab=board', icon: MapPin },
      { name: 'Room QR Standees',   path: '/hotel/rooms/qr-codes',  icon: QrCode, badge: 'SCAN', badgeColor: 'bg-emerald-500/20 text-emerald-300' },
      { name: 'Room In-Stay Portal',path: '/room-portal',           icon: Tablet, badge: 'ROOM', badgeColor: 'bg-amber-500/20 text-amber-300', target: '_blank' },
    ],
  },
  {
    label: 'Operations',
    emoji: '⚙️',
    color: 'text-amber-400',
    items: [
      { name: 'Housekeeping',       path: '/hotel/housekeeping',    icon: BrushIcon },
      { name: 'Maintenance',        path: '/hotel/maintenance',      icon: Wrench },
      { name: 'Engineering',        path: '/hotel/engineering',      icon: Cpu },
      { name: 'Lost & Found',       path: '/hotel/lost-found',       icon: MapPin },
      { name: 'Laundry',            path: '/hotel/laundry',          icon: Shirt },
    ],
  },
  {
    label: 'Procurement & Kitchen',
    emoji: '🛒',
    color: 'text-orange-400',
    items: [
      { name: 'Purchase Orders',      path: '/hotel/purchasing',             icon: ShoppingCart,    badge: 'WHATSAPP', badgeColor: 'bg-emerald-500/20 text-emerald-300' },
      { name: 'Kitchen Indents',      path: '/hotel/purchasing?tab=kitchen', icon: UtensilsCrossed, badge: 'CHEF',     badgeColor: 'bg-amber-500/20 text-amber-300' },
      { name: 'Inventory & Stock',    path: '/hotel/inventory',              icon: Package },
      { name: 'Vendor Management',    path: '/hotel/vendor',                 icon: Building2 },
    ],
  },
  {
    label: 'Hospitality',
    emoji: '✨',
    color: 'text-pink-400',
    items: [
      { name: 'Spa & Wellness',     path: '/hotel/spa',             icon: Sparkles },
      { name: 'Spa Owners',         path: '/hotel/spa-owners',      icon: Store, badge: 'B2B', badgeColor: 'bg-teal-500/20 text-teal-300' },
      { name: 'Swimming Pool',      path: '/hotel/pool',            icon: Waves, badge: 'POOL', badgeColor: 'bg-cyan-500/20 text-cyan-300' },
      { name: 'Local Sightseeing',  path: '/hotel/sightseeing',     icon: Tent, badge: 'TOURS', badgeColor: 'bg-indigo-500/20 text-indigo-300' },
      { name: 'Bike Rentals',       path: '/bike-rental-portal',    icon: Bike, badge: 'FLEET', badgeColor: 'bg-rose-500/20 text-rose-300' },
      { name: 'Banquet & Events',   path: '/hotel/banquet',         icon: Calendar },
      { name: 'Live Music',         path: '/hotel/singers',         icon: Music },
      { name: 'Room Service',       path: '/hotel/room-service',    icon: ChefHat },
      { name: 'Guest Requests',     path: '/hotel/guest-requests',  icon: Sparkles, badge: 'LIVE', badgeColor: 'bg-emerald-500/20 text-emerald-300' },
      { name: 'Room Order Payments', path: '/hotel/room-payments',  icon: CreditCard, badge: 'UPI', badgeColor: 'bg-cyan-500/20 text-cyan-300' },
      { name: "Today's Meal Menus", path: '/hotel/daily-menus',     icon: UtensilsCrossed, badge: 'BUFFET', badgeColor: 'bg-amber-500/20 text-amber-300' },
    ],
  },

  {
    label: 'Finance & Accounting',
    emoji: '💰',
    color: 'text-emerald-400',
    items: [
      { name: 'Folios & Billing',   path: '/hotel/billing',          icon: Receipt },
      { name: 'Invoices',           path: '/hotel/billing/invoices', icon: ScrollText },
      { name: 'Credit Notes',       path: '/hotel/billing/credit-notes', icon: ScrollText, badge: 'GST', badgeColor: 'bg-cyan-500/20 text-cyan-300' },
      { name: 'Purchase GST & ITC', path: '/hotel/gst/purchases',    icon: Receipt, badge: 'GST', badgeColor: 'bg-cyan-500/20 text-cyan-300' },
      { name: 'Discount Approvals', path: '/hotel/discounts',        icon: ShieldAlert, badge: 'CONTROL', badgeColor: 'bg-amber-500/20 text-amber-300' },
      { name: 'Night Audit',        path: '/hotel/night-audit',      icon: Moon },
      { name: 'Daily Audit Report', path: '/hotel/night-audit/daily-report', icon: BarChart3, badge: 'NEW', badgeColor: 'bg-amber-500/20 text-amber-300' },
      { name: 'Expenses',           path: '/hotel/expenses',         icon: Banknote },
      { name: 'Expense Categories', path: '/hotel/expenses/categories', icon: Layers },
      { name: 'Accounting Hub',     path: '/hotel/accounts',         icon: BookOpen },
      { name: 'Vouchers List',      path: '/hotel/vouchers',          icon: Receipt },
      { name: 'Cash Book',          path: '/hotel/accounts/cash-book', icon: Banknote },
      { name: 'Day Book',           path: '/hotel/accounts/day-book', icon: BookOpen },
      { name: 'Ledger',             path: '/hotel/accounts/ledger',   icon: BookOpen },
      { name: 'Hotel Payroll',      path: '/hotel/payroll',          icon: IndianRupee },
    ],
  },
  {
    label: 'Guests & CRM',
    emoji: '👥',
    color: 'text-rose-400',
    items: [
      { name: 'Customer Directory', path: '/hotel/guests',          icon: Users, badge: 'KYC', badgeColor: 'bg-rose-500/20 text-rose-300' },
      { name: 'Guest Portal',       path: '/guest-portal',          icon: Globe, badge: 'GUEST', badgeColor: 'bg-indigo-500/20 text-indigo-300', target: '_blank' },
      { name: 'Guest CRM',          path: '/hotel/crm',             icon: Heart, badge: 'CRM', badgeColor: 'bg-purple-500/20 text-purple-300' },
      { name: 'Loyalty & Rewards',  path: '/hotel/loyalty',          icon: Crown },
      { name: 'Travel Agents',      path: '/hotel/agents',           icon: Handshake, badge: 'NEW', badgeColor: 'bg-violet-500/20 text-violet-300' },
    ],
  },
  {
    label: 'AI Features',
    emoji: '🤖',
    color: 'text-violet-400',
    items: [
      { name: 'AI Concierge',       path: '/hotel/ai-concierge',     icon: Brain, badge: 'AI', badgeColor: 'bg-violet-500/20 text-violet-300' },
      { name: 'Room Tablet Portal', path: '/hotel/room-portal-admin', icon: Tablet, badge: 'NEW', badgeColor: 'bg-emerald-500/20 text-emerald-300' },
      { name: 'Smart Hotel IoT',    path: '/hotel/smart-hotel',      icon: Wifi },
      { name: 'Booking Engine',     path: '/hotel/booking-engine',   icon: Globe },
    ],
  },
  {
    label: 'Staff & GPS Attendance',
    emoji: '📍',
    color: 'text-emerald-400',
    items: [
      { name: 'Live GPS Tracking',  path: '/hotel/staff?tab=location',        icon: MapPin, badge: 'GPS', badgeColor: 'bg-emerald-500/20 text-emerald-300' },
      { name: 'Staff Attendance',   path: '/hotel/staff/attendance',          icon: UserCheck },
      { name: 'Punch Locations',    path: '/hotel/staff/attendance-location', icon: Navigation },
      { name: 'Proximity Radar',    path: '/hotel/staff/location',            icon: Radio, badge: 'LIVE', badgeColor: 'bg-indigo-500/20 text-indigo-300' },
      { name: 'Staff & Team',       path: '/hotel/staff',                     icon: Users },
      { name: 'Attendance Reports', path: '/hotel/reports/attendance',        icon: ScrollText },
      { name: 'HR & Leaves Hub',    path: '/hotel/hr',                        icon: Calendar },
    ],
  },

  {
    label: 'Settings',
    emoji: '⚙️',
    color: 'text-slate-400',
    items: [
      { name: 'Backup & Restore',       path: '/hotel/backup',       icon: ShieldCheck, badge: 'AUTO', badgeColor: 'bg-emerald-500/20 text-emerald-300' },
      { name: 'Deleted Records',        path: '/hotel/deleted-records', icon: Trash2, badge: 'RECOVER', badgeColor: 'bg-amber-500/20 text-amber-300' },
      { name: 'My Plan / Subscription', path: '/hotel/subscription', icon: Sparkles, badge: 'PLAN', badgeColor: 'bg-violet-500/20 text-violet-300' },
      { name: 'Messages & Credits',     path: '/hotel/messages',     icon: MessageSquare, badge: 'MSG', badgeColor: 'bg-cyan-500/20 text-cyan-300' },
      { name: 'TallyPrime Sync',        path: '/hotel/settings/tally', icon: Receipt, badge: 'TALLY', badgeColor: 'bg-emerald-500/20 text-emerald-300' },
      { name: 'Hotel Settings',         path: '/hotel/settings',     icon: Settings },
    ],
  },
];

/* ── OrderMint PMS Brand Logo ── */
function OrderMintLogo({ collapsed }: { collapsed: boolean }) {
  if (collapsed) {
    return (
      <div className="w-9 h-9 rounded-xl bg-black border border-[#00FFB3]/30 flex items-center justify-center shadow-lg shadow-[#00FFB3]/10 shrink-0">
        <span style={{ fontFamily: 'sans-serif', fontWeight: 900, fontSize: 10, letterSpacing: '-0.5px', lineHeight: 1 }}>
          <span style={{ color: '#fff' }}>O</span><span style={{ color: '#00FFB3' }}>M</span>
        </span>
      </div>
    );
  }
  return (
    <div className="rounded-xl bg-black px-3 py-1.5 inline-flex flex-col items-end shadow-lg border border-[#00FFB3]/20 shrink-0">
      <div style={{ fontFamily: 'sans-serif', fontWeight: 900, fontSize: 18, lineHeight: 1, letterSpacing: '-0.5px' }}>
        <span style={{ color: '#fff' }}>ORDER</span>
        <span style={{ color: '#00FFB3' }}>MINT</span>
        <sup style={{ color: '#fff', fontSize: 8, verticalAlign: 'super', marginLeft: 1 }}>™</sup>
      </div>
      <div style={{ color: '#fff', fontWeight: 800, fontSize: 9, letterSpacing: '0.3em', marginTop: 1 }}>PMS</div>
    </div>
  );
}

export const HotelSidebar: React.FC = () => {
  const pathname = usePathname();
  const router = useRouter();
  const { isOpen, toggle, setIsOpen } = useSidebar();
  const [collapsedGroups, setCollapsedGroups] = React.useState<Set<string>>(new Set());
  const [hasRestaurant, setHasRestaurant] = React.useState(false);
  const [restaurantCode, setRestaurantCode] = React.useState<string | null>(null);
  const [isOwnerOrAdmin, setIsOwnerOrAdmin] = React.useState(false);
  const [userRole, setUserRole] = React.useState<string | null>(null);
  const [websiteSettings, setWebsiteSettings] = React.useState<any>(null);
  const [logoFailed, setLogoFailed] = React.useState(false);
  const [isMobile, setIsMobile] = React.useState(false);

  // Detect mobile viewport
  React.useEffect(() => {
    // Same breakpoint as the bottom navigation bar (lg), so tablets never show both
    const checkMobile = () => setIsMobile(window.innerWidth < 1024);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Load website & branding settings from Super Admin
  React.useEffect(() => {
    const loadSettings = () => {
      fetch(`/api/website/settings?_t=${Date.now()}`)
        .then(r => r.json())
        .then(d => {
          if (d.success && d.data) {
            setWebsiteSettings(d.data);
            setLogoFailed(false);
          }
        })
        .catch(() => {});
    };

    loadSettings();
    window.addEventListener('website-settings-updated', loadSettings);
    return () => window.removeEventListener('website-settings-updated', loadSettings);
  }, []);

  // Detect if user is Hotel Admin/Owner, Super Admin, or has attached restaurant
  React.useEffect(() => {
    fetch('/api/auth/session')
      .then(r => r.json())
      .then(sessData => {
        if (!sessData?.authenticated) return;
        const u = sessData.user;
        setUserRole(u?.role || null);
        if (u?.role === 'HOTEL_ADMIN' || u?.role === 'SUPER_ADMIN' || u?.role === 'RESTAURANTS_ADMIN') {
          setIsOwnerOrAdmin(true);
        }
        const isAttached = u?.businessType === 'BOTH' || (u?.isMultiProperty === true && u?.businessType !== 'BOTH_SEPARATE');
        if (!isAttached) {
          return;
        }

        fetch('/api/admin/properties')
          .then(r => r.json())
          .then(d => {
            if (d.success && Array.isArray(d.data)) {
              const rst = d.data.find((p: any) => p.type !== 'HOTEL');
              if (rst) {
                setHasRestaurant(true);
                setRestaurantCode(rst.code || null);
              }
            }
          })
          .catch(() => {});
      })
      .catch(() => {});
  }, []);

  // Build the full dynamic restaurant nav group from restaurantCode
  const restaurantNavGroup: NavGroup | null = restaurantCode ? {
    label: 'Restaurant & POS',
    emoji: '🍽️',
    color: 'text-orange-400',
    items: [
      // ── Command Center ──
      { name: 'Restaurant POS Hub',     path: '/hotel/pos',                                   icon: UtensilsCrossed, badge: 'PORTAL', badgeColor: 'bg-orange-500/20 text-orange-300' },
      // ── POS Billing ──
      { name: 'POS Terminal',           path: '/hotel/pos/billing',                           icon: Monitor },
      { name: 'Counter Payments',       path: '/hotel/pos/counter-payments',                  icon: CreditCard },
      { name: 'Bar POS',                path: '/hotel/pos/bar-pos',                           icon: Wine },
      { name: 'Cafe POS',               path: '/hotel/pos/cafe-pos',                          icon: Coffee },
      // ── Displays ──
      { name: 'OrderMint Display App',  path: '/ordermint-display',                           icon: Tv, badge: 'APP', badgeColor: 'bg-orange-500/20 text-orange-300' },
      { name: 'Display Users',          path: '/hotel/display-users',                         icon: UserCheck, badge: 'USERS', badgeColor: 'bg-indigo-500/20 text-indigo-300' },
      { name: 'Master Order Display',   path: '/master-order-display',                        icon: Tv, badge: 'ALL-IN-1', badgeColor: 'bg-emerald-500/20 text-emerald-300' },
      { name: 'Kitchen Staff App',      path: '/kitchen-portal',                              icon: ChefHat, badge: 'STAFF', badgeColor: 'bg-orange-500/20 text-orange-300' },
      { name: 'Kitchen Display',        path: '/hotel/pos/kitchen-display',                   icon: Eye },
      { name: 'Bar Display',            path: '/hotel/pos/bar-display',                       icon: Wine },
      { name: 'Customer Display',       path: '/order-display',                               icon: Monitor },
      // ── Orders & Tables ──
      { name: 'Live Overview',          path: '/hotel/pos/live-overview',                     icon: LayoutGrid },
      { name: 'Orders Control',         path: '/hotel/pos/orders',                            icon: ShoppingBag },
      { name: 'KOTs List',              path: '/hotel/pos/kots',                              icon: ClipboardList },
      { name: 'Room Orders',            path: '/hotel/pos/room-service',                      icon: BedDouble },
      { name: 'Live Notifications',     path: '/hotel/pos/notifications',                     icon: Bell },
      { name: 'Table Layout',           path: '/hotel/pos/tables',                            icon: LayoutGrid },
      { name: 'Table Bookings',         path: '/hotel/pos/table-reservations',                icon: Calendar },
      { name: 'Live Occupancy',         path: '/hotel/pos/occupancy',                         icon: Eye },
      { name: 'Waste Management',       path: '/hotel/pos/waste-management',                  icon: Trash2 },
      // ── Billing & Payments ──
      { name: 'Day Closing',            path: '/hotel/pos/day-closing',                       icon: Moon },
      { name: 'Invoices',               path: '/hotel/pos/invoices',                          icon: FileText },
      // ── Inventory & Menu ──
      { name: 'Restaurant Inventory',   path: '/hotel/inventory',                             icon: Package },
      { name: 'Menu Items',             path: '/hotel/pos/products',                          icon: MenuIcon },
      { name: 'Menu Categories',        path: '/hotel/pos/categories',                        icon: Layers },
      { name: 'QR Gallery',             path: '/hotel/pos/tables/qr-gallery',                 icon: Printer },
      { name: 'QR Downloads',           path: '/hotel/pos/qr-download',                       icon: Download },
      // ── Settings ──
      { name: 'Restaurant Settings',    path: '/hotel/pos/settings',                          icon: Settings },
    ],
  } : null;

  // Merge static groups + dynamic restaurant group, filtered by user role (H1)
  const allNavGroups = React.useMemo(() => {
    const base = restaurantNavGroup ? [...NAV_GROUPS, restaurantNavGroup] : NAV_GROUPS;

    // N8: everyone who is not owner/admin/manager gets the front-desk menu (before: only the
    // exact role name HOTEL_RECEPTIONIST was limited, so other staff roles saw payroll etc.)
    const MANAGEMENT = ['SUPER_ADMIN', 'RESTAURANTS_ADMIN', 'HOTEL_ADMIN', 'ADMIN', 'OWNER', 'HOTEL_MANAGER', 'MANAGER', 'GM'];
    const isMgmt = Boolean(userRole && MANAGEMENT.includes(userRole));
    if (!isMgmt) {
      // Until session resolves or for non-management staff (Receptionist, etc.),
      // hide Settings, Backup, Owner Hub, Payroll, and Ledger from the sidebar.
      return base
        .filter((g) => g.label !== 'Settings' && g.label !== 'Owner & Admin')
        .map((g) => {
          if (g.label === 'Finance & Accounting') {
            return {
              ...g,
              items: g.items.filter((item) =>
                ['Folios & Billing', 'Invoices', 'Night Audit', 'Daily Audit Report'].includes(item.name)
              ),
            };
          }
          if (g.label === 'Staff & GPS Attendance') {
            return {
              ...g,
              items: g.items.filter((item) => !item.name.includes('Payroll') && !['Staff & Team', 'HR & Leaves Hub'].includes(item.name)),
            };
          }
          return {
            ...g,
            items: g.items.filter((item) => !['Owner Hub', 'Hotel Settings', 'Backup & Restore', 'General Ledger'].includes(item.name)),
          };
        });
    }

    return base;
  }, [restaurantNavGroup, userRole]);

  const toggleGroup = (label: string) => {
    setCollapsedGroups(prev => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  };

  const isActive = (navPath: string) => {
    const [cleanNavPath, navQuery] = navPath.split('?');
    if (cleanNavPath === '/hotel') return pathname === '/hotel';

    const currentPath = pathname || '';
    if (currentPath !== cleanNavPath && !currentPath.startsWith(cleanNavPath + '/')) {
      return false;
    }

    if (navQuery) {
      if (typeof window === 'undefined') return false;
      const navParams = new URLSearchParams(navQuery);
      const currentParams = new URLSearchParams(window.location.search);
      for (const [k, v] of navParams.entries()) {
        if (currentParams.get(k) !== v) return false;
      }
      return true;
    } else {
      if (typeof window !== 'undefined' && window.location.search && window.location.search.includes('tab=')) {
        return false;
      }
      return currentPath === cleanNavPath;
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (e) {
      console.error('Logout failed', e);
    }
    window.location.replace('/login');
  };

  return (
    <>
      {/* Mobile overlay backdrop */}
      {isMobile && isOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm"
          onClick={() => setIsOpen(false)}
        />
      )}

      <aside
        className={`
          bg-[#080d1a] text-slate-200 flex flex-col h-screen z-40
          shadow-2xl border-r border-slate-800/60
          transition-all duration-300 ease-in-out shrink-0
          ${isMobile
            ? `fixed top-0 left-0 ${isOpen ? 'w-[260px] translate-x-0' : 'w-[260px] -translate-x-full'}`
            : `max-lg:hidden sticky top-0 left-0 ${isOpen ? 'w-[260px]' : 'w-[68px]'}`
          }
        `}
      >
      {/* ── Brand ── */}
      <div className="px-4 py-4 border-b border-slate-800/60 bg-gradient-to-b from-slate-900/80 to-transparent flex items-center justify-between shrink-0 min-h-[68px]">
        <Link href="/hotel" className="flex items-center gap-3 min-w-0 hover:opacity-90 transition-opacity" onClick={() => isMobile && setIsOpen(false)}>
          <OrderMintLogo collapsed={!isOpen} />
          {isOpen && (
            <div className="min-w-0 flex-1">
              <p className="text-[10px] text-slate-400/80 font-bold uppercase tracking-widest leading-none">
                {websiteSettings?.hotelName ? 'Property' : 'Hotel'}
              </p>
              <p className="text-sm font-black text-white tracking-tight leading-tight truncate mt-0.5">
                {websiteSettings?.hotelName || 'Dashboard'}
              </p>
            </div>
          )}
        </Link>
        <button
          onClick={toggle}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-500 hover:text-slate-300 transition-colors shrink-0"
        >
          {isOpen ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
        </button>
      </div>

      {/* ── Nav Groups ── */}
      <div className="flex-1 overflow-y-auto py-3 space-y-0.5 px-2 no-scrollbar">
        {allNavGroups.map((group) => {
          const isCollapsed = collapsedGroups.has(group.label);
          const hasActive = group.items.some(i => isActive(i.path));

          return (
            <div key={group.label} className="mb-1">
              {/* Group Header */}
              {isOpen && (
                <button
                  onClick={() => toggleGroup(group.label)}
                  className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg transition-colors mb-0.5 group
                    ${hasActive ? 'text-white' : 'text-slate-500 hover:text-slate-300'}
                  `}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[11px]">{group.emoji}</span>
                    <span className={`text-[9px] font-black uppercase tracking-[0.2em] ${group.color}`}>
                      {group.label}
                    </span>
                  </div>
                  {isCollapsed
                    ? <ChevronDown size={10} className="text-slate-600" />
                    : <ChevronUp size={10} className="text-slate-600" />
                  }
                </button>
              )}

              {/* Group Items */}
              {(!isCollapsed || !isOpen) && (
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const active = isActive(item.path);
                    return (
                      <Link
                        key={item.path}
                        href={item.path}
                        target={item.target}
                        rel={item.target === '_blank' ? 'noopener noreferrer' : undefined}
                        onClick={() => setIsOpen(false)}
                        title={!isOpen ? item.name : undefined}
                        className={`
                          w-full flex items-center rounded-xl transition-all duration-200 group relative
                          ${isOpen ? 'px-3 py-2.5 gap-3' : 'px-0 py-2.5 justify-center'}
                          ${active
                            ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                            : 'hover:bg-slate-800/60 text-slate-500 hover:text-slate-200 border border-transparent'
                          }
                        `}
                      >
                        {/* Active indicator */}
                        {active && (
                          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 rounded-r-full bg-indigo-400" />
                        )}
                        <item.icon
                          size={16}
                          className={active ? 'text-indigo-400' : 'text-slate-600 group-hover:text-slate-300 transition-colors'}
                        />
                        {isOpen && (
                          <span className={`text-xs font-semibold tracking-tight ${active ? 'text-indigo-200' : ''}`}>
                            {item.name}
                          </span>
                        )}
                        {isOpen && item.badge && (
                          <span className={`ml-auto text-[9px] font-black px-1.5 py-0.5 rounded-full ${item.badgeColor || 'bg-indigo-500/20 text-indigo-400'}`}>
                            {item.badge}
                          </span>
                        )}

                        {/* Floating Tooltip when collapsed to the side */}
                        {!isOpen && (
                          <div className="absolute left-full ml-3 px-2.5 py-1 bg-slate-900 border border-slate-700/80 text-white text-xs font-bold rounded-xl shadow-2xl pointer-events-none opacity-0 group-hover:opacity-100 transition-all duration-150 whitespace-nowrap z-50 flex items-center gap-1.5">
                            <span>{item.name}</span>
                            {item.badge && (
                              <span className={`text-[8px] font-black px-1.5 py-0.5 rounded-full ${item.badgeColor || 'bg-indigo-500/20 text-indigo-400'}`}>
                                {item.badge}
                              </span>
                            )}
                          </div>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}

              {/* Divider between groups when open */}
              {isOpen && <div className="h-px bg-slate-800/40 mt-2 mx-1" />}
            </div>
          );
        })}
      </div>

      {/* ── Footer ── */}
      <div className="p-3 border-t border-slate-800/60 space-y-1 shrink-0 bg-slate-900/30">


        {/* Hotel Owner Hub link (visible for owners, admins, or multi-property) */}
        {(isOwnerOrAdmin || hasRestaurant) && (
          <Link
            href="/restaurantadmin"
            onClick={() => setIsOpen(false)}
            title={!isOpen ? 'Hotel Owner Hub' : undefined}
            className={`w-full flex items-center py-2 rounded-xl hover:bg-amber-500/10 text-amber-400/80 hover:text-amber-300 transition-all text-xs font-bold group relative ${isOpen ? 'px-3 gap-2.5' : 'px-0 justify-center'}`}
          >
            <Hotel size={14} className="group-hover:scale-110 transition-transform shrink-0 text-amber-400" />
            {isOpen && <span>Hotel Owner Hub</span>}
            {!isOpen && (
              <div className="absolute left-full ml-3 px-2.5 py-1 bg-slate-900 border border-slate-700/80 text-amber-300 text-xs font-bold rounded-xl shadow-2xl pointer-events-none opacity-0 group-hover:opacity-100 transition-all duration-150 whitespace-nowrap z-50">
                Hotel Owner Hub
              </div>
            )}
          </Link>
        )}

        <button
          onClick={handleLogout}
          title={!isOpen ? 'Logout' : undefined}
          className={`w-full flex items-center py-2 rounded-xl hover:bg-red-950/40 text-slate-600 hover:text-red-400 transition-all text-xs font-bold group ${isOpen ? 'px-3 gap-2.5' : 'px-0 justify-center'}`}
        >
          <LogOut size={14} className="group-hover:rotate-12 transition-transform shrink-0" />
          {isOpen && <span>Logout</span>}
        </button>
      </div>
      </aside>
    </>
  );
};
