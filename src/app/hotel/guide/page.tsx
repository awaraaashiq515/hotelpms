'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  BookOpen, Search, ArrowRight, CheckCircle2, Calendar, DoorOpen,
  Bed, BrushIcon, UtensilsCrossed, Users, Receipt, Settings, Globe,
  Handshake, QrCode, Tv, Moon, ShieldCheck, Sparkles, Clock
} from 'lucide-react';

interface GuideSection {
  id: string;
  title: string;
  badge: string;
  badgeColor: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  summary: string;
  steps: string[];
  links: { label: string; href: string }[];
}

const DAILY_FLOW = [
  { step: '1', title: 'Check Today Arrivals', desc: 'Open Bookings / Availability to see who is checking in today.', href: '/hotel/bookings' },
  { step: '2', title: 'Check-In & KYC', desc: 'Verify guest ID / KYC, assign room & hand over key/QR.', href: '/hotel/calendar' },
  { step: '3', title: 'In-Stay Orders & Services', desc: 'Guest orders food via Room QR or Reception posts charges to room.', href: '/hotel/room-service' },
  { step: '4', title: 'Check-Out & GST Bill', desc: 'Settle folio balance, collect payment & print/send GST Invoice.', href: '/hotel/checkout' },
  { step: '5', title: 'Housekeeping & Night Audit', desc: 'Mark room clean for next guest and run Night Audit at day end.', href: '/hotel/night-audit' },
];

const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'front-office',
    title: '1. Front Office: Bookings, Calendar & Check-Out',
    badge: 'DAILY USE',
    badgeColor: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    icon: Calendar,
    summary: 'Handle walk-ins, phone reservations, room availability, guest check-in, and final checkout billing.',
    steps: [
      'Go to Bookings or Availability Calendar to see free rooms by date.',
      'Click "+ New Booking" (or click any empty date slot on the Calendar) to create a reservation.',
      'Enter Guest Name, Phone, Check-in/Out dates, Room Type & Advance payment (if any).',
      'When the guest arrives, click "Check-In" and capture Guest KYC / ID proof.',
      'On departure day, open Check-out, review room rent + food/service charges, collect balance & generate GST Invoice.',
    ],
    links: [
      { label: 'Bookings', href: '/hotel/bookings' },
      { label: 'Availability Calendar', href: '/hotel/calendar' },
      { label: 'Check-out', href: '/hotel/checkout' },
    ],
  },
  {
    id: 'rooms-qr',
    title: '2. Rooms, Room Status Board & Room QR Standees',
    badge: 'ROOMS',
    badgeColor: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    icon: Bed,
    summary: 'Manage room types, prices, live room occupancy status, and in-room QR / Tablet portals.',
    steps: [
      'Use Rooms & Types to add or edit room categories (Deluxe, Suite) and individual room numbers.',
      'Open Room Status Board to see which rooms are Occupied, Vacant Clean, Dirty, or Under Maintenance.',
      'Open Room QR Standees to print QR codes for each room table/desk.',
      'Guests scan the QR code to view WiFi password, order Room Service, request Housekeeping, or leave a Google Review.',
    ],
    links: [
      { label: 'Rooms & Types', href: '/hotel/rooms' },
      { label: 'Room Status Board', href: '/hotel/rooms?tab=board' },
      { label: 'Room QR Standees', href: '/hotel/rooms/qr-codes' },
    ],
  },
  {
    id: 'housekeeping',
    title: '3. Housekeeping, Maintenance & Lost-Found',
    badge: 'OPERATIONS',
    badgeColor: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    icon: BrushIcon,
    summary: 'Keep rooms clean between checkouts, track repair tickets, and log guest lost & found items.',
    steps: [
      'After checkout, the room automatically shows as Dirty in Housekeeping.',
      'Assign a Housekeeper; once cleaned, they mark it "Clean / Ready" from their Staff Portal or Housekeeping page.',
      'If a room has an AC/plumbing issue, log a Maintenance ticket so reception does not assign that room.',
      'Use Lost & Found to record items left behind by guests with photo/room details.',
    ],
    links: [
      { label: 'Housekeeping', href: '/hotel/housekeeping' },
      { label: 'Maintenance', href: '/hotel/maintenance' },
      { label: 'Lost & Found', href: '/hotel/lost-found' },
    ],
  },
  {
    id: 'restaurant-pos',
    title: '4. Restaurant POS, Room Service & Kitchen Display (KDS)',
    badge: 'FOOD & POS',
    badgeColor: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
    icon: UtensilsCrossed,
    summary: 'Take restaurant/cafe orders, room service orders, send KOTs to kitchen, and post food bills to rooms.',
    steps: [
      'Add your food & beverage items in Menu & Products.',
      'Use Restaurant POS or Room Service to punch guest orders and generate a KOT (Kitchen Order Ticket).',
      'Open Kitchen Display (KDS) or Master Order Display on a kitchen tablet/TV so chefs see live orders.',
      'If Restaurant Room Charging is enabled, select "Charge to Room" to add the food bill directly to the guest’s checkout folio.',
    ],
    links: [
      { label: 'POS & Dining', href: '/hotel?dept=pos' },
      { label: 'Room Service', href: '/hotel/room-service' },
      { label: 'Master Order Display', href: '/master-order-display' },
    ],
  },
  {
    id: 'ota-agents',
    title: '5. OTA Sync (Booking.com / MMT) & Travel Agents',
    badge: 'CHANNELS',
    badgeColor: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    icon: Globe,
    summary: 'Auto-import OTA bookings from Gmail and manage B2B travel agent bookings & commissions.',
    steps: [
      'Connect your hotel Gmail in Setup Wizard (Step 5) or Settings -> Gmail & OTA Sync.',
      'New confirmation emails from Booking.com, MakeMyTrip, Agoda, or Goibibo appear in OTA / Email Bookings for 1-click import.',
      'Add B2B agents in Travel Agents — each agent gets a Portal PIN to view availability and submit bookings.',
      'Track agent commissions and payouts directly in the Agent Bookings tab.',
    ],
    links: [
      { label: 'OTA / Email Bookings', href: '/hotel/bookings?source=EMAIL' },
      { label: 'Channel Manager', href: '/hotel/channel-manager' },
      { label: 'Travel Agents', href: '/hotel/agents' },
    ],
  },
  {
    id: 'staff-attendance',
    title: '6. Staff, GPS Attendance & Payroll',
    badge: 'TEAM & HR',
    badgeColor: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    icon: Users,
    summary: 'Manage staff logins, GPS-verified daily attendance punches, leaves, and monthly salary payroll.',
    steps: [
      'Add all team members with their designation (Receptionist, Housekeeper, Chef, etc.) and login password.',
      'Set your hotel GPS Punch Location so staff can punch in/out only when inside the property.',
      'Review daily attendance and approve leaves in HR & Leaves Hub.',
      'Generate monthly salary slips and track advances in Hotel Payroll.',
    ],
    links: [
      { label: 'Staff & Team', href: '/hotel/staff' },
      { label: 'Staff Attendance', href: '/hotel/staff/attendance' },
      { label: 'Hotel Payroll', href: '/hotel/payroll' },
    ],
  },
  {
    id: 'finance-night-audit',
    title: '7. Finance, Folios, Expenses & Night Audit',
    badge: 'ACCOUNTS',
    badgeColor: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    icon: Receipt,
    summary: 'Track all guest folios, GST invoices, daily hotel expenses, cash book, and end-of-day Night Audit.',
    steps: [
      'View all active and settled guest bills in Folios & Billing and Invoices.',
      'Record daily purchases, electricity, or petty cash spending under Expenses.',
      'At the end of every night (around 11:30 PM – 12:00 AM), open Night Audit and run the daily closing.',
      'Check Reports & Daily Audit Report for total revenue, occupancy %, tax summary, and cash vs UPI/card totals.',
    ],
    links: [
      { label: 'Folios & Billing', href: '/hotel/billing' },
      { label: 'Expenses', href: '/hotel/expenses' },
      { label: 'Night Audit', href: '/hotel/night-audit' },
      { label: 'Reports', href: '/hotel/reports' },
    ],
  },
  {
    id: 'settings-backup',
    title: '8. Settings, Printers, Backup & Recovery',
    badge: 'ADMIN',
    badgeColor: 'bg-slate-500/20 text-slate-300 border-slate-500/30',
    icon: Settings,
    summary: 'Configure thermal/A4 printers, manage backups, and recover accidentally deleted records.',
    steps: [
      'Use Quick Setup Wizard anytime to update property info, rooms, staff, WiFi, or OTA sync.',
      'Configure thermal receipt/KOT printers in Printers Setup.',
      'Use Backup & Restore to download a safe copy of your property data.',
      'If anything is deleted by mistake, restore it from Deleted Records.',
    ],
    links: [
      { label: 'Quick Setup Wizard', href: '/hotel/setup' },
      { label: 'Hotel Settings', href: '/hotel/settings' },
      { label: 'Backup & Restore', href: '/hotel/backup' },
    ],
  },
];

export default function HotelUserGuidePage() {
  const [query, setQuery] = useState('');

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return GUIDE_SECTIONS;
    return GUIDE_SECTIONS.filter(
      s =>
        s.title.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        s.steps.some(st => st.toLowerCase().includes(q))
    );
  }, [query]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-bold mb-2">
            <BookOpen size={12} /> Complete PMS User Manual
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight">
            How to Use Your Hotel PMS — Step by Step
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Simple guide for owners, receptionists, kitchen & housekeeping staff to run daily operations smoothly.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            href="/hotel/setup"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors"
          >
            <Sparkles size={14} /> Open Setup Wizard
          </Link>
          <Link
            href="/hotel"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-bold transition-colors"
          >
            Dashboard
          </Link>
        </div>
      </div>

      {/* Daily Workflow Strip */}
      <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Clock size={16} className="text-emerald-400" />
          <h2 className="text-sm font-black text-white uppercase tracking-wider">
            Daily Hotel Routine (Morning to Night)
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {DAILY_FLOW.map(item => (
            <Link
              key={item.step}
              href={item.href}
              className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-indigo-500/50 transition-colors group"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="w-6 h-6 rounded-lg bg-indigo-500/20 text-indigo-300 text-xs font-black flex items-center justify-center">
                  {item.step}
                </span>
                <ArrowRight size={13} className="text-slate-600 group-hover:text-indigo-400 transition-colors" />
              </div>
              <p className="text-xs font-black text-white">{item.title}</p>
              <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{item.desc}</p>
            </Link>
          ))}
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search any topic (e.g. check-in, GST invoice, KOT, QR, night audit, OTA)..."
          className="w-full pl-11 pr-4 py-3 rounded-2xl bg-slate-900/70 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
        />
      </div>

      {/* Guide Modules */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filteredSections.map(section => {
          const Icon = section.icon;
          return (
            <div
              key={section.id}
              className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
                      <Icon size={18} className="text-indigo-400" />
                    </div>
                    <div>
                      <h3 className="text-base font-black text-white leading-snug">{section.title}</h3>
                      <p className="text-xs text-slate-400 mt-0.5">{section.summary}</p>
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[9px] font-black border shrink-0 ${section.badgeColor}`}>
                    {section.badge}
                  </span>
                </div>

                <ul className="space-y-2 pt-1">
                  {section.steps.map((st, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-xs text-slate-300 leading-relaxed">
                      <CheckCircle2 size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                      <span>{st}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-800/80">
                {section.links.map(link => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-indigo-600/30 border border-slate-700 hover:border-indigo-500/40 text-xs font-bold text-slate-200 transition-colors"
                  >
                    {link.label} <ArrowRight size={12} />
                  </Link>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {filteredSections.length === 0 && (
        <div className="text-center py-12 bg-slate-900/40 border border-slate-800 rounded-2xl">
          <p className="text-sm font-bold text-slate-400">No guide sections matched &quot;{query}&quot;.</p>
        </div>
      )}
    </div>
  );
}
