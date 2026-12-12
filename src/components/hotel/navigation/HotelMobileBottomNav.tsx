'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, CalendarDays, BedDouble, UtensilsCrossed, Menu } from 'lucide-react';
import { useSidebar } from '@/components/hotel/SidebarContext';

export function HotelMobileBottomNav() {
  const pathname = usePathname();
  const { isOpen, toggle } = useSidebar();

  const isActive = (href: string) => {
    if (!pathname) return false;
    if (href === '/hotel') {
      return pathname === '/hotel' || pathname === '/hotel/';
    }
    return pathname === href || pathname.startsWith(href + '/');
  };

  const navItems = [
    { label: 'Home', href: '/hotel', icon: Home },
    { label: 'Bookings', href: '/hotel/bookings', icon: CalendarDays },
    { label: 'Room Order', href: '/hotel/pos/room-orders', icon: BedDouble },
    { label: 'Tables', href: '/hotel/pos/tables', icon: UtensilsCrossed },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 inset-x-0 z-40 lg:hidden print:hidden bg-[#0b101d]/95 backdrop-blur-xl border-t border-slate-800/90 shadow-[0_-8px_30px_rgba(0,0,0,0.45)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-16 px-1">
        {navItems.map((item) => {
          const active = isActive(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="relative flex flex-col items-center justify-center gap-1 select-none active:scale-95 transition-transform"
            >
              {active && (
                <span className="absolute top-0 w-8 h-0.5 rounded-b-full bg-indigo-400 shadow-[0_0_8px_rgba(129,140,248,0.8)]" />
              )}
              <div
                className={`w-10 h-7 rounded-xl flex items-center justify-center transition-colors ${
                  active
                    ? 'bg-indigo-500/20 text-indigo-300'
                    : 'text-slate-400'
                }`}
              >
                <Icon size={19} strokeWidth={active ? 2.4 : 1.9} />
              </div>
              <span
                className={`text-[10px] leading-none tracking-tight ${
                  active ? 'font-bold text-indigo-300' : 'font-medium text-slate-400'
                }`}
              >
                {item.label}
              </span>
            </Link>
          );
        })}

        {/* Menu button toggles full Hotel Sidebar drawer */}
        <button
          type="button"
          onClick={toggle}
          className="relative flex flex-col items-center justify-center gap-1 select-none active:scale-95 transition-transform cursor-pointer"
        >
          {isOpen && (
            <span className="absolute top-0 w-8 h-0.5 rounded-b-full bg-indigo-400 shadow-[0_0_8px_rgba(129,140,248,0.8)]" />
          )}
          <div
            className={`w-10 h-7 rounded-xl flex items-center justify-center transition-colors ${
              isOpen ? 'bg-indigo-500/20 text-indigo-300' : 'text-slate-400'
            }`}
          >
            <Menu size={19} strokeWidth={isOpen ? 2.4 : 1.9} />
          </div>
          <span
            className={`text-[10px] leading-none tracking-tight ${
              isOpen ? 'font-bold text-indigo-300' : 'font-medium text-slate-400'
            }`}
          >
            Menu
          </span>
        </button>
      </div>
    </nav>
  );
}
