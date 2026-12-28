'use client';

import React, { useState, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Sidebar } from '@/components/layout/sidebar';
import { TopNavbar } from '@/components/layout/top-navbar';
import { DashboardAdminSidebar } from '@/components/layout/dashboard-admin-sidebar';
import { DashboardAdminTopNavbar } from '@/components/layout/dashboard-admin-top-navbar';
import { SupplierShell } from '@/components/layout/supplier-shell';
import { HotelAdminSidebar } from '@/components/layout/hotel-admin-sidebar';
import { HotelAdminMobileNav } from '@/components/layout/hotel-admin-mobile-nav';
import { useTheme } from '@/components/providers/ThemeProvider';

interface DashboardShellProps {
  children: React.ReactNode;
  session: any;
}

export const DashboardShell: React.FC<DashboardShellProps> = ({ children, session }) => {
  const pathname = usePathname();
  const router = useRouter();
  const { theme } = useTheme();

  // Extract relative path without property code prefix (if present)
  // e.g., /ashoka-dhaba/kitchen-display -> /kitchen-display
  const segments = pathname.split('/').filter(Boolean);
  const relativePath = segments.length > 1 ? '/' + segments.slice(1).join('/') : '/';

  // Hotel Admin: any /hoteladmin page gets a dedicated sidebar
  const isHotelAdminRoute = pathname.includes('/hoteladmin');

  // Force dark mode automatically on all /hoteladmin routes without overwriting
  // the user's saved theme preference for other routes.
  useEffect(() => {
    if (!isHotelAdminRoute) return;
    const root = document.documentElement;
    root.classList.add('dark');
    root.style.colorScheme = 'dark';
    return () => {
      root.classList.toggle('dark', theme === 'dark');
      root.style.colorScheme = theme === 'dark' ? 'dark' : 'light';
    };
  }, [isHotelAdminRoute, theme]);

  // Normal logic: Admins get Admin Hub, others get POS
  const isAdminRole = session.role === 'RESTAURANTS_ADMIN' || session.role === 'SUPER_ADMIN' || session.role === 'HOTEL_ADMIN';

  // The /hoteladmin/* route tree (HotelAdminSidebar, admin-only pages like Property
  // Settings and the full Backup & Restore console) is for hotel owners/admins only.
  // isHotelAdminRoute used to be purely path-based with no role check at all, so a
  // HOTEL_RECEPTIONIST who navigated straight to a /hoteladmin/* URL (e.g. by typing
  // /[propertyCode]/hoteladmin/backup) would get the full HotelAdminSidebar and admin
  // page chrome rendered before any API-level 403 ever fired. Send them to the
  // equivalent page in the role-filtered /hotel/* tree instead, which already shows
  // the correct, permission-scoped sidebar for their role.
  const isReceptionistInAdminArea = isHotelAdminRoute && session.role === 'HOTEL_RECEPTIONIST';

  useEffect(() => {
    if (!isReceptionistInAdminArea) return;
    const target = relativePath.startsWith('/hoteladmin/backup') ? '/hotel/backup' : '/hotel';
    router.replace(target);
  }, [isReceptionistInAdminArea, relativePath, router]);

  if (isReceptionistInAdminArea) {
    // Render nothing (not the admin shell) while the redirect above takes effect.
    return null;
  }
  
  // SPECIAL OVERRIDE: Kitchen Display / Bar Display always uses POS Layout
  const isKitchenDisplay = relativePath.startsWith('/kitchen-display') || pathname.includes('/kitchen-display') ||
    relativePath.startsWith('/bar-display') || pathname.includes('/bar-display') ||
    relativePath.startsWith('/delivery-display') || pathname.includes('/delivery-display');

  // Music page: show TopNavbar but hide sidebar for full DJ console view
  const isMusicPage = relativePath.startsWith('/music') || pathname.includes('/music');

  // Show admin layout only for strict property & user management configuration pages
  const isManagementAdminPage = 
    relativePath === '/manage-properties' || relativePath.startsWith('/manage-properties/') ||
    relativePath === '/manage-roles' || relativePath.startsWith('/manage-roles/') ||
    relativePath === '/manage-users' || relativePath.startsWith('/manage-users/');

  const showAdminLayout = !isKitchenDisplay && isManagementAdminPage;
  const isPos = !showAdminLayout;

  if (session.role === 'B2B_SUPPLIER') {
    return <SupplierShell>{children}</SupplierShell>;
  }

  // Full screen display monitor for kitchen/bar
  if (isKitchenDisplay) {
    return (
      <div className="h-screen flex flex-col bg-[#080d1a] selection:bg-pos-primary selection:text-white overflow-hidden relative">
        <main className="flex-1 relative overflow-hidden">
          {children}
        </main>
      </div>
    );
  }

  // Music page: TopNavbar visible, sidebar completely hidden, content fills remaining height
  if (isMusicPage) {
    return (
      <div className="h-screen flex flex-col bg-slate-950 selection:bg-pos-primary selection:text-white overflow-hidden relative">
        <TopNavbar />
        <main className="flex-1 overflow-y-auto no-scrollbar relative">
          <div className="h-full w-full p-4 md:p-5">
            {children}
          </div>
        </main>
      </div>
    );
  }

  const isOperationsPage = relativePath === '/operations';
  const navBar = isOperationsPage
    ? null
    : isHotelAdminRoute || (!isPos) ? <DashboardAdminTopNavbar /> : <TopNavbar />;
  const sideBar = isOperationsPage
    ? null
    : isHotelAdminRoute
      ? <HotelAdminSidebar />
      : isPos
        ? null
        : <DashboardAdminSidebar />;

  return (
    <div
      className={`h-dvh flex flex-col bg-[#f8fafc] dark:bg-[#090d16] text-slate-900 dark:text-slate-100 selection:bg-indigo-600 selection:text-white overflow-hidden relative print:h-auto print:overflow-visible print:block print:bg-white print:text-black ${isHotelAdminRoute ? 'dark' : ''}`}
      style={isHotelAdminRoute ? { colorScheme: 'only dark' } : undefined}
    >
      <div className="print:hidden shrink-0">
        {navBar}
      </div>
      
      <div className="flex flex-1 min-h-0 overflow-hidden print:h-auto print:overflow-visible print:block">
        <div className="print:hidden shrink-0 flex">
          {sideBar}
        </div>
        
        {(() => {
          const isChatRoute = pathname.includes('/hoteladmin/chat');
          return (
            <main className={`flex-1 min-w-0 overflow-y-auto bg-[#f8fafc] dark:bg-[#090d16] no-scrollbar relative print:h-auto print:overflow-visible print:bg-white print:pb-0 ${isHotelAdminRoute ? (isChatRoute ? 'pb-16 lg:pb-0' : 'pb-20 lg:pb-0') : ''}`}>
              <div className={`h-full w-full print:h-auto print:p-0 ${isChatRoute || relativePath === '/billing' || relativePath === '/bar-pos' || relativePath === '/cafe-pos' || relativePath === '/operations/delivery' ? 'p-0' : 'p-3 sm:p-4 md:p-6 lg:p-8'}`}>
                {children}
              </div>
            </main>
          );
        })()}
      </div>

      {/* Mobile App Bottom Bar for Hotel Admin */}
      {isHotelAdminRoute && (
        <div className="print:hidden">
          <HotelAdminMobileNav />
        </div>
      )}
    </div>
  );
};
