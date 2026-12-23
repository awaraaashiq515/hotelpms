'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useParams } from 'next/navigation';
import { ChevronDown, ChevronRight, LogOut, Building2 } from 'lucide-react';
import { getSidebarMenu } from '@/lib/menu-config';
import { useSidebar } from '@/context/sidebar-context';

export const Sidebar: React.FC = () => {
  const pathname = usePathname();
  const router = useRouter();
  const params = useParams();
  const propertyCode = typeof params?.propertyCode === 'string' ? params.propertyCode : null;
  const { isOpen, isHidden } = useSidebar();
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [restaurantPosEnabled, setRestaurantPosEnabled] = useState(true);
  const [barPosEnabled, setBarPosEnabled] = useState(false);
  const [cafePosEnabled, setCafePosEnabled] = useState(false);
  const [property, setProperty] = useState<any>(null);
  const [websiteSettings, setWebsiteSettings] = useState<any>(null);
  const [unreadNotifications, setUnreadNotifications] = useState<any[]>([]);

  React.useEffect(() => {
    fetch(`/api/website/settings?_t=${Date.now()}`)
      .then(res => res.json())
      .then(d => { if (d.success && d.data) setWebsiteSettings(d.data); })
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    const fetchUnreadCount = () => {
      fetch('/api/notifications?status=UNREAD')
        .then(res => res.json())
        .then(data => {
          if (data.success && Array.isArray(data.data)) {
            setUnreadNotifications(data.data);
          }
        })
        .catch(err => console.error('Failed to fetch unread notifications', err));
    };

    fetchUnreadCount();
    const interval = setInterval(fetchUnreadCount, 8000);
    return () => clearInterval(interval);
  }, []);

  const getBadgeForMenu = (name: string) => {
    const label = name.toLowerCase().trim();
    
    if (label === 'live dashboard' || label === 'pos terminal') {
      const count = unreadNotifications.filter(n => n.type === 'ORDER' || n.type === 'CANCELLATION').length;
      return count > 0 ? count : undefined;
    }

    if (label === 'counter payments' || label === 'payments' || label === 'invoices' || label === 'billing & payments') {
      const count = unreadNotifications.filter(n => n.type === 'PAYMENT' || n.type === 'REFUND').length;
      return count > 0 ? count : undefined;
    }

    if (label === 'kots' || label === 'kitchen display' || label === 'bar display' || label === 'orders & table control') {
      const count = unreadNotifications.filter(n => n.type === 'KITCHEN').length;
      return count > 0 ? count : undefined;
    }

    if (label === 'inventory') {
      const count = unreadNotifications.filter(n => n.type === 'INVENTORY').length;
      return count > 0 ? count : undefined;
    }

    return undefined;
  };

  React.useEffect(() => {
    fetch('/api/auth/session')
      .then(res => res.json())
      .then(data => {
        if (data.authenticated) {
          setSession(data.user);
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));

    // Fetch barPosEnabled setting and property details
    fetch('/api/setup/properties/current')
      .then(r => r.json())
      .then(data => { 
        if (data.success) {
          setProperty(data.data);
          setRestaurantPosEnabled(data.data.restaurantPosEnabled !== false);
          setBarPosEnabled(!!data.data.barPosEnabled);
          setCafePosEnabled(!!data.data.cafePosEnabled);
        }
      })
      .catch(() => {});
  }, []);

  // Filter menu based on role
  const isHotelAdmin = session?.role === 'HOTEL_ADMIN' || session?.role === 'HOTEL_MANAGER';
  const menu = session ? getSidebarMenu(isHotelAdmin ? 'RESTAURANTS_ADMIN' : session.role, session.organizationSlug, propertyCode) : [];
  
  // Names of pages that belong strictly to Restaurant Admin Hub and NOT POS terminal sidebar
  const adminHubNames = [
    'Dashboard',
    'Live Dashboard',
    'Businesses',
    'Rider Approvals',
  ];

  const filteredMenu = menu.filter(item => {
    // 0. Filter out Admin Hub items from the POS Sidebar
    if (adminHubNames.includes(item.name)) return false;
    if (item.path.includes('/restaurantadmin') || item.path.includes('/manage-properties') || item.path.startsWith('/admin')) {
      return false;
    }

    // Exclude Staff Management, POS Access, Global Access, and Role Management from the POS sidebar unless user is admin
    if (
      (
        item.name === 'POS Access' ||
        item.name === 'Global Access' ||
        item.name === 'Staff Management' ||
        item.name === 'Role Management'
      ) &&
      session?.role !== 'RESTAURANTS_ADMIN' &&
      session?.role !== 'SUPER_ADMIN' &&
      !isHotelAdmin
    ) {
      return false;
    }

    // Hide Bar POS menu item when barPosEnabled is false
    if (item.path.includes('/bar-pos') && !barPosEnabled) return false;
    // Hide Bar Display menu item when barPosEnabled is false
    if (item.path.includes('/bar-display') && !barPosEnabled) return false;
    // Hide Cafe POS menu item when cafePosEnabled is false
    if (item.path.includes('/cafe-pos') && !cafePosEnabled) return false;
    // Hide Restaurant POS menu item when restaurantPosEnabled is false
    if (item.path.includes('/billing') && !restaurantPosEnabled) return false;
    // Hide Counter Payments menu item when restaurantPosEnabled is false
    if (item.path.includes('/counter-payments') && !restaurantPosEnabled) return false;
    // Hide Kitchen Display menu item when BOTH restaurantPosEnabled and cafePosEnabled are false
    if (item.path.includes('/kitchen-display') && !restaurantPosEnabled && !cafePosEnabled) return false;
    // Hide Delivery Display when delivery is not enabled (checked via property.deliveryEnabled)
    if (item.path.includes('/delivery-display') && property && !property.deliveryEnabled) return false;

    // 1. Super admin always sees everything
    if (session.role === 'SUPER_ADMIN') return true;

    // 2. Package Feature Gating (Strict Enforcement)
    if (item.feature) {
      const hasFeature = session.packageFeatures?.includes(item.feature);
      if (!hasFeature) return false;
    }

    // 3. Role-based filtering
    if (item.roles && !item.roles.includes(session.role)) {
      if (isHotelAdmin && (item.roles.includes('RESTAURANTS_ADMIN') || item.roles.includes('POSSYSTEM'))) {
        // Allow hotel admin to see POS and restaurant items
      } else {
        return false;
      }
    }

    // 4. Permission-based filtering
    if (item.perm && session.permissions) {
      const hasPerm = session.permissions.some(
        (p: string) => p.toLowerCase() === item.perm?.toLowerCase()
      );
      if (!hasPerm) return false;
    }

    return true;
  }).map((item: any) => {
    if (item.subItems) {
      const filteredSubs = item.subItems.filter((sub: any) => {
        // Filter out Admin Hub sub-items from POS
        if (adminHubNames.includes(sub.name)) return false;
        if (sub.path && (sub.path.includes('/restaurantadmin') || sub.path.includes('/manage-properties') || sub.path.startsWith('/admin'))) {
          return false;
        }

        if (session.role === 'SUPER_ADMIN') return true;

        // Sub-item feature gating
        if (sub.feature) {
          const hasFeature = session.packageFeatures?.includes(sub.feature);
          if (!hasFeature) return false;
        }

        if (sub.roles && !sub.roles.includes(session.role)) return false;

        return true;
      });
      return { ...item, subItems: filteredSubs };
    }
    return item;
  // ── Strict Parent Gating: hide groups where ALL sub-items are filtered out ──
  }).filter((item: any) => {
    if (item.subItems) {
      return item.subItems.length > 0;
    }
    return true;
  });


  // Track which grouped menus are open
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    filteredMenu.forEach(item => {
      if (item.subItems) {
        initial[item.name] = pathname.startsWith(item.path);
      }
    });
    return initial;
  });

  const toggleGroup = (name: string) => {
    setOpenGroups(prev => ({ ...prev, [name]: !prev[name] }));
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (e) {
      console.error('Logout failed', e);
    }
    window.location.replace('/login');
  };


  const isLiveDashboard =
    pathname.endsWith('/restaurantadmin') ||
    pathname.endsWith('/live-overview') ||
    pathname.endsWith('/operations') ||
    pathname.endsWith('/room-orders') ||
    pathname.includes('/operations/delivery');

  return (
    <aside className={`
      bg-pos-sidebar text-pos-sidebar-text flex flex-col sticky top-16 left-0 z-40 shadow-xl
      transition-all duration-500 ease-in-out overflow-hidden shrink-0
      dark:bg-[#080d1a] dark:border-slate-800/60
      ${isHidden 
        ? 'w-0 opacity-0 pointer-events-none border-none' 
        : isOpen 
          ? 'w-[260px] border-r' 
          : isLiveDashboard
            ? 'w-0 opacity-0 pointer-events-none border-none'
            : 'w-20 border-r'
      }
    `}>
      {/* Inner wrapper — fixed width so content doesn't squeeze during animation */}
      <div className={`${isOpen ? 'w-[260px]' : isLiveDashboard ? 'w-0' : 'w-20'} flex flex-col h-full transition-all duration-500`}>
        {/* Branding Area */}
        <div className={`px-6 py-6 border-b border-white/5 bg-black/10 ${!isOpen && 'flex justify-center px-0'}`}>
          <div className="flex items-center gap-3">
             <div className="w-10 h-10 bg-pos-primary rounded-xl flex items-center justify-center shadow-lg shadow-pos-primary/20 overflow-hidden shrink-0">
                {(property?.logoUrl || websiteSettings?.logoUrl || websiteSettings?.logoScrolledUrl) ? (
                  <img 
                    src={property?.logoUrl || websiteSettings?.logoUrl || websiteSettings?.logoScrolledUrl} 
                    alt={property?.name || websiteSettings?.hotelName || 'Logo'} 
                    className="w-full h-full object-contain p-0.5"
                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                  />
                ) : (
                  <span className="text-white font-black text-2xl italic">
                    {(property?.name || websiteSettings?.hotelName || 'O').charAt(0).toUpperCase()}
                  </span>
                )}
             </div>
             {isOpen && (
                <div className="min-w-0">
                   <p className="text-sm font-black text-white tracking-tight uppercase leading-tight truncate">
                     {(() => {
                       const name = property?.name || websiteSettings?.hotelName || 'OrderMint';
                       return (
                         <>{name.split(' ')[0]}<span className="text-pos-primary font-light"> {name.split(' ').slice(1).join(' ')}</span></>
                       );
                     })()}
                   </p>
                   <p className="text-[9px] text-gray-500 font-bold uppercase tracking-widest mt-0.5 truncate">
                     {websiteSettings?.tagline || 'POS System'}
                   </p>
                </div>
             )}
          </div>
        </div>

        {/* Nav items */}
        <div className="flex-1 overflow-y-auto no-scrollbar py-4 scroll-smooth">
          {loading ? (
            <div className="flex justify-center py-4 text-gray-500 text-xs">Loading navigation...</div>
          ) : filteredMenu.map((item) => {
            const isGroupActive = pathname === item.path || pathname.startsWith(item.path + '/');

            if (item.subItems) {
              const isGroupOpen = !!openGroups[item.name];
              return (
                <div key={item.name} className="px-3 mb-1">
                  <Link
                    href={item.path}
                    onClick={() => toggleGroup(item.name)}
                    className={`w-full flex items-center justify-between py-3 rounded-xl transition-all duration-200 group ${
                      isOpen ? 'px-4' : 'px-0 justify-center'
                    } ${
                      isGroupActive
                        ? 'bg-pos-primary text-white shadow-lg shadow-pos-primary/20'
                        : 'hover:bg-pos-sidebar-hover text-gray-400'
                    }`}
                  >
                    <div className={`flex items-center ${isOpen ? 'gap-4' : 'justify-center w-full'}`}>
                      {isOpen ? (
                        <>
                          <item.icon
                            size={20}
                            className={isGroupActive ? 'text-white' : 'text-gray-500 group-hover:text-pos-primary transition-colors'}
                          />
                          <span className="text-[13px] font-semibold tracking-tight uppercase">{item.name}</span>
                          {getBadgeForMenu(item.name) !== undefined && (
                            <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 text-[8px] font-black text-white shadow-[0_0_8px_rgba(244,63,94,0.5)] border border-white dark:border-slate-950 px-1 animate-pulse ml-1">
                              {getBadgeForMenu(item.name)}
                            </span>
                          )}
                        </>
                      ) : (
                        <div className="relative flex items-center justify-center">
                          <item.icon
                            size={20}
                            className={isGroupActive ? 'text-white' : 'text-gray-500 group-hover:text-pos-primary transition-colors'}
                          />
                          {getBadgeForMenu(item.name) !== undefined && (
                            <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 text-[8px] font-black text-white shadow-[0_0_8px_rgba(244,63,94,0.6)] border border-white dark:border-slate-950 px-1 animate-pulse">
                              {getBadgeForMenu(item.name)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    {isOpen && (isGroupOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />)}
                  </Link>

                  {isOpen && isGroupOpen && (
                    <div className="mt-1 space-y-0.5 ml-9 border-l border-gray-800">
                      {item.subItems.map((sub: any) => {
                        const isSubActive = pathname === sub.path;
                        return (
                          <Link
                            key={sub.path}
                            href={sub.path}
                            target={sub.target}
                            className={`w-full flex items-center justify-between px-4 py-2.5 text-[11px] font-bold uppercase tracking-tight transition-all rounded-md ${
                              isSubActive
                                ? 'text-pos-primary bg-pos-primary/10'
                                : 'text-gray-500 hover:text-white hover:bg-pos-sidebar-hover'
                            }`}
                          >
                            <span className="truncate">{sub.name}</span>
                            {getBadgeForMenu(sub.name) !== undefined && (
                              <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 text-[8px] font-black text-white shadow-[0_0_8px_rgba(244,63,94,0.5)] border border-white dark:border-slate-950 px-1 animate-pulse">
                                {getBadgeForMenu(sub.name)}
                              </span>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div key={item.name} className="px-3 mb-1">
                <Link
                  href={item.path}
                  target={item.target}
                  className={`w-full flex items-center justify-between py-3 rounded-xl transition-all duration-200 group ${
                    isOpen ? 'px-4' : 'px-0 justify-center'
                  } ${
                    pathname === item.path
                      ? 'bg-pos-primary text-white shadow-lg shadow-pos-primary/20'
                      : 'hover:bg-pos-sidebar-hover text-gray-400 hover:text-white'
                  }`}
                >
                  <div className={`flex items-center ${isOpen ? 'gap-4' : 'justify-center w-full'}`}>
                    {isOpen ? (
                      <>
                        <item.icon
                          size={20}
                          className={pathname === item.path ? 'text-white' : 'text-gray-500 group-hover:text-pos-primary transition-colors'}
                        />
                        <span className="text-[13px] font-semibold tracking-tight uppercase">{item.name}</span>
                        {getBadgeForMenu(item.name) !== undefined && (
                          <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 text-[8px] font-black text-white shadow-[0_0_8px_rgba(244,63,94,0.5)] border border-white dark:border-slate-950 px-1 animate-pulse">
                            {getBadgeForMenu(item.name)}
                          </span>
                        )}
                      </>
                    ) : (
                      <div className="relative flex items-center justify-center">
                        <item.icon
                          size={20}
                          className={pathname === item.path ? 'text-white' : 'text-gray-500 group-hover:text-pos-primary transition-colors'}
                        />
                        {getBadgeForMenu(item.name) !== undefined && (
                          <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 text-[8px] font-black text-white shadow-[0_0_8px_rgba(244,63,94,0.6)] border border-white dark:border-slate-950 px-1 animate-pulse">
                            {getBadgeForMenu(item.name)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </Link>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className={`p-4 bg-black/20 ${!isOpen && 'flex flex-col items-center justify-center p-2'}`}>
          {/* Quick return to Hotel HMS if user is hotel admin or multi-property */}
          {(session?.isMultiProperty || session?.role === 'HOTEL_ADMIN' || session?.role === 'HOTEL_MANAGER' || isHotelAdmin || session?.propertyType === 'HOTEL') && (
            <Link
              href="/hotel"
              title={!isOpen ? 'Hotel Management' : undefined}
              className={`w-full flex items-center gap-2.5 py-2.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 hover:border-indigo-500/40 text-indigo-400 hover:text-indigo-300 transition-all text-xs font-bold group mb-3 ${
                isOpen ? 'px-3' : 'px-0 justify-center'
              }`}
            >
              <Building2 size={16} className="group-hover:scale-110 transition-transform shrink-0" />
              {isOpen && <span className="truncate">Hotel Management</span>}
            </Link>
          )}

          {isOpen && (
            <div className="space-y-2 opacity-50 border-b border-white/5 pb-4 mb-4">
              <div className="flex justify-between text-[10px] font-bold uppercase tracking-widest">
                <span className="text-gray-500">Ref ID</span>
                <span>#45920-A</span>
              </div>
              <div className="flex justify-between text-[10px] font-bold uppercase tracking-widest text-pos-primary">
                <span className="text-gray-500">Biller</span>
                <span>{session?.name || 'Ritchie POS'}</span>
              </div>
            </div>
          )}

          <button
            onClick={handleLogout}
            className={`w-full flex items-center gap-3 py-3 rounded-xl hover:bg-pos-primary text-gray-400 hover:text-white transition-all text-[13px] font-bold uppercase tracking-tight group ${
              isOpen ? 'px-4' : 'px-0 justify-center'
            }`}
          >
            <div className={`flex items-center ${isOpen ? 'gap-3' : 'justify-center w-full'}`}>
              <LogOut size={18} className="group-hover:rotate-12 transition-transform" />
              {isOpen && <span>Logout System</span>}
            </div>
          </button>
        </div>
      </div>
    </aside>
  );
};
