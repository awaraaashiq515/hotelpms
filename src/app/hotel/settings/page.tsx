'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Modal } from '@/components/ui/Modal';
import { DeleteAccountCard } from '@/components/settings/DeleteAccountCard';
import {
  Settings, Building2, Clock, Star, Percent, Utensils,
  XCircle, MessageSquare, Phone, Globe, Users, Shield, ShieldAlert,
  Save, ChevronDown, ChevronUp, CheckCircle2, RefreshCw, Hotel, ExternalLink, Key, Lock, Heart, IndianRupee,
  Mail, Eye, EyeOff, Sparkles, Inbox, Calendar as CalendarIcon, User, DollarSign, AlertCircle, ArrowRight, Trash2, Filter, Layers
} from 'lucide-react';

interface SettingSection {
  id: string;
  emoji: string;
  title: string;
  desc: string;
  color: string;
}

const SECTIONS: SettingSection[] = [
  { id: 'property',      emoji: '🏨', title: 'Property Info',        desc: 'Name, address, star rating, category',     color: 'text-indigo-400' },
  { id: 'gmailsync',     emoji: '📧', title: 'Gmail & OTA Booking Sync', desc: 'Auto-import bookings from Booking.com, Agoda, MakeMyTrip via Gmail', color: 'text-indigo-400' },
  { id: 'timing',        emoji: '⏰', title: 'Check-in / Check-out', desc: 'Standard times, early/late policy',         color: 'text-sky-400' },
  { id: 'rates',         emoji: '💰', title: 'Rate Settings',        desc: 'Base rates, seasonal pricing, weekend',     color: 'text-emerald-400' },
  { id: 'taxes',         emoji: '📋', title: 'Tax Configuration',    desc: 'Room GST rule, service charge, inclusive/exclusive',color: 'text-amber-400' },
  { id: 'meals',         emoji: '🍽️', title: 'Meal Plans',           desc: 'EP, CP, MAP, AP — rates per person',        color: 'text-orange-400' },
  { id: 'cancellation',  emoji: '❌', title: 'Cancellation Policy',  desc: 'Refund rules based on days before arrival', color: 'text-rose-400' },
  { id: 'communication', emoji: '💬', title: 'Communication',        desc: 'SMS, Email, WhatsApp templates',            color: 'text-violet-400' },
  { id: 'users',         emoji: '👥', title: 'User Management',      desc: 'Staff roles: Receptionist, HK, Manager',   color: 'text-pink-400' },
  { id: 'ota',           emoji: '🌐', title: 'OTA & Channels',       desc: 'Booking.com, MakeMyTrip, OYO labels',      color: 'text-cyan-400' },
  { id: 'audit',         emoji: '🔐', title: 'Audit Log',            desc: 'Who did what and when',                    color: 'text-slate-400' },
  { id: 'guestportal',   emoji: '🛎️', title: 'Guest Portal Settings', desc: 'Self-service portal for guests to view bookings', color: 'text-emerald-400' },
  { id: 'wifirules',     emoji: '📶', title: 'WiFi & House Rules',    desc: 'WiFi network name, password, and stay timings shown to guests', color: 'text-indigo-400' },
  { id: 'roomcharging',  emoji: '🏨', title: 'Restaurant Room Billing', desc: 'Allow restaurant guests to charge food bill to their hotel room', color: 'text-violet-400' },
  { id: 'googlereview',  emoji: '🌟', title: 'Google Reviews & Reputation', desc: 'Hotel Google Maps review direct link for in-room tablets and feedback QR', color: 'text-amber-400' },
  { id: 'demodata',      emoji: '🧹', title: 'Demo & Sample Data',       desc: 'Clear or reset pre-loaded demo rooms, bookings, and sample guests', color: 'text-rose-400' },
];

const getSection = (id: string) => SECTIONS.find(s => s.id === id) || SECTIONS[0];

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!value)}
      className={`relative w-10 h-5 rounded-full transition-colors duration-300 ${value ? 'bg-indigo-500' : 'bg-slate-700'}`}
    >
      <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all duration-300 ${value ? 'left-5' : 'left-0.5'}`} />
    </button>
  );
}

function SectionCard({ section, children, defaultOpen }: { section: SettingSection; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen ?? false);
  return (
    <div className={`rounded-2xl bg-slate-900/60 border border-slate-800/60 overflow-hidden transition-all duration-200 ${open ? 'border-slate-700/60' : 'hover:border-slate-700/40'}`}>
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-4 p-5 text-left group"
      >
        <div className="text-2xl shrink-0">{section.emoji}</div>
        <div className="flex-1 min-w-0">
          <p className={`text-sm font-black ${section.color} leading-tight`}>{section.title}</p>
          <p className="text-[10px] text-slate-600 font-bold mt-0.5">{section.desc}</p>
        </div>
        <div className="shrink-0 text-slate-600">
          {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </div>
      </button>
      {open && (
        <div className="border-t border-slate-800/40 px-5 py-5">
          {children}
        </div>
      )}
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-bold text-slate-400 mb-1.5">{label}</label>
      {children}
      {hint && <p className="text-[9px] text-slate-700 mt-1">{hint}</p>}
    </div>
  );
}

const inputClass = "w-full px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white text-sm font-semibold placeholder-slate-600 focus:outline-none focus:border-indigo-500/50 transition-all";

export default function HotelSettingsPage() {
  const [saved, setSaved] = useState(false);
  const [propertyId, setPropertyId] = useState('');

  // Property
  const [propertyName, setPropertyName] = useState('');
  const [address, setAddress] = useState('');
  const [starRating, setStarRating] = useState('3');
  const [category, setCategory] = useState('MIDSCALE');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');

  // Gmail & Booking Email Sync
  const [bookingEmail, setBookingEmail] = useState('');
  const [gmailAppPassword, setGmailAppPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [syncingGmail, setSyncingGmail] = useState(false);
  const [syncMessage, setSyncMessage] = useState<{ text: string; isError: boolean } | null>(null);

  // Live Synced Bookings State
  const [syncedBookings, setSyncedBookings] = useState<any[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [bookingTab, setBookingTab] = useState<'ALL' | 'PENDING' | 'IMPORTED' | 'REJECTED'>('ALL');
  const [selectedBooking, setSelectedBooking] = useState<any | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [simulatingOta, setSimulatingOta] = useState(false);

  const loadEmailBookings = async (targetPropId?: string) => {
    const pId = targetPropId || propertyId;
    if (!pId) return;
    setLoadingBookings(true);
    try {
      const res = await fetch(`/api/hotel/email-bookings?propertyId=${pId}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setSyncedBookings(json.data);
      }
    } catch (err) {
      console.error('Failed to load synced email bookings:', err);
    } finally {
      setLoadingBookings(false);
    }
  };

  const handleQuickImport = async (bookingId: string) => {
    setImportingId(bookingId);
    try {
      const res = await fetch('/api/hotel/email-bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'IMPORT', emailBookingId: bookingId }),
      });
      const data = await res.json();
      if (data.success) {
        setSyncMessage({ text: '✅ Booking successfully imported to PMS Reservations!', isError: false });
        await loadEmailBookings(propertyId);
      } else {
        alert(data.message || 'Failed to import booking');
      }
    } catch (err: any) {
      alert(err.message || 'Import error');
    } finally {
      setImportingId(null);
    }
  };

  const handleRejectBooking = async (bookingId: string) => {
    if (!confirm('Are you sure you want to reject this booking email?')) return;
    try {
      const res = await fetch('/api/hotel/email-bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'REJECT', emailBookingId: bookingId }),
      });
      const data = await res.json();
      if (data.success) {
        await loadEmailBookings(propertyId);
      }
    } catch (err) {
      console.error('Failed to reject booking:', err);
    }
  };

  const handleSimulateOta = async (source: string) => {
    if (!propertyId) return;
    setSimulatingOta(true);
    try {
      const res = await fetch('/api/hotel/email-bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SIMULATE',
          propertyId,
          source,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setSyncMessage({ text: `✅ Sample ${source} reservation received and synced!`, isError: false });
        await loadEmailBookings(propertyId);
      }
    } catch (err) {
      console.error('Simulation error:', err);
    } finally {
      setSimulatingOta(false);
    }
  };

  // Timing
  const [checkIn, setCheckIn] = useState('14:00');
  const [checkOut, setCheckOut] = useState('11:00');
  const [earlyCheckIn, setEarlyCheckIn] = useState(false);
  const [lateCheckOut, setLateCheckOut] = useState(false);
  const [earlyCharge, setEarlyCharge] = useState('500');
  const [lateCharge, setLateCharge] = useState('500');

  // WiFi & House Rules Timings
  const [hotelWifiName, setHotelWifiName] = useState('');
  const [hotelWifiPassword, setHotelWifiPassword] = useState('');
  const [breakfastTimings, setBreakfastTimings] = useState('');
  const [poolTimings, setPoolTimings] = useState('');
  const [gymTimings, setGymTimings] = useState('');
  const [checkoutPolicy, setCheckoutPolicy] = useState('');

  // Google Reviews
  const [googleReviewUrl, setGoogleReviewUrl] = useState('');
  const [googlePlaceId, setGooglePlaceId] = useState('');

  // Taxes
  const [gstPercent, setGstPercent] = useState('12');
  const [serviceCharge, setServiceCharge] = useState('0');
  const [taxType, setTaxType] = useState('EXCLUSIVE');

  // Meal Plans
  const [epEnabled, setEpEnabled] = useState(true);
  const [cpEnabled, setCpEnabled] = useState(true);
  const [mapEnabled, setMapEnabled] = useState(false);
  const [apEnabled, setApEnabled] = useState(false);
  const [cpRate, setCpRate] = useState('150');
  const [mapRate, setMapRate] = useState('350');
  const [apRate, setApRate] = useState('600');

  // Cancellation
  const [freeCancelDays, setFreeCancelDays] = useState('3');
  const [cancelCharge, setCancelCharge] = useState('1000');

  // Communication
  const [whatsappEnabled, setWhatsappEnabled] = useState(false);
  const [smsEnabled, setSmsEnabled] = useState(false);
  const [emailEnabled, setEmailEnabled] = useState(true);

  // Guest Portal
  const [guestPortalEnabled, setGuestPortalEnabled] = useState(true);
  const [guestPortalPasswordMode, setGuestPortalPasswordMode] = useState<'PHONE' | 'CUSTOM'>('PHONE');
  const [guestPortalDefaultPassword, setGuestPortalDefaultPassword] = useState('');

  // Restaurant Room Billing
  const [restaurantRoomChargingEnabled, setRestaurantRoomChargingEnabled] = useState(false);

  // Tipping
  const [tippingEnabled, setTippingEnabled] = useState(false);
  const [tippingStaffRoles, setTippingStaffRoles] = useState('Waiter,Housekeeping');
  const [tippingPresets, setTippingPresets] = useState('10,20,50,100');
  const [tippingSaving, setTippingSaving] = useState(false);
  const [tippingSaved, setTippingSaved] = useState(false);

  // Demo Data Management
  const [demoInfo, setDemoInfo] = useState<any>(null);
  const [clearingDemo, setClearingDemo] = useState(false);
  const [demoClearMode, setDemoClearMode] = useState<'bookings' | 'all'>('bookings');
  const [demoMsg, setDemoMsg] = useState<string | null>(null);

  // User role access check (H1, H10)
  const [userRole, setUserRole] = useState<string | null>(null);

  const loadDemoDataInfo = () => {
    fetch('/api/hotel/demo-data')
      .then(r => r.json())
      .then(d => {
        if (d.success) setDemoInfo(d.data);
      })
      .catch(() => {});
  };

  // Fetch settings on mount
  useEffect(() => {
    fetch('/api/auth/session')
      .then(r => r.json())
      .then(d => {
        if (d.authenticated) {
          setUserRole(d.user?.role || null);
        }
      })
      .catch(() => {});

    loadDemoDataInfo();
    fetch('/api/setup/properties/current')
      .then(r => r.json())
      .then(d => {
        if (d.success && d.data) {
          const p = d.data;
          setPropertyId(p.id || '');
          setPropertyName(p.name || '');
          setAddress(p.address || '');
          setPhone(p.phone || '');
          setEmail(p.bookingEmail || p.email || '');
          setBookingEmail(p.bookingEmail || p.email || '');
          setGmailAppPassword(p.gmailAppPassword || '');
          if (p.id) loadEmailBookings(p.id);
          setWebsite(p.website || '');
          setStarRating(String(p.starRating || '3'));
          setCategory(p.hotelCategory || 'MIDSCALE');
          setCheckIn(p.checkInTime || '14:00');
          setCheckOut(p.checkOutTime || '11:00');

          // Load guest portal settings
          setGuestPortalEnabled(p.guestPortalEnabled !== false);
          setGuestPortalPasswordMode(p.guestPortalPasswordMode || 'PHONE');
          setGuestPortalDefaultPassword(p.guestPortalDefaultPassword || '');

          // Load WiFi & House Rules Timings
          setHotelWifiName(p.hotelWifiName || '');
          setHotelWifiPassword(p.hotelWifiPassword || '');
          setBreakfastTimings(p.breakfastTimings || '');
          setPoolTimings(p.poolTimings || '');
          setGymTimings(p.gymTimings || '');
          setCheckoutPolicy(p.checkoutPolicy || '');

          // Load Restaurant Room Billing
          setRestaurantRoomChargingEnabled(p.restaurantRoomChargingEnabled === true);

          // Load Tipping
          setTippingEnabled(p.tippingEnabled === true);
          setTippingStaffRoles(p.tippingStaffRoles || 'Waiter,Housekeeping');
          setTippingPresets(p.tippingPresets || '10,20,50,100');

          // Load Google Review config
          fetch('/api/room-portal/config?adminMode=true')
            .then(r => r.json())
            .then(d => {
              if (d.success && d.data) {
                if (d.data.googleReviewUrl) setGoogleReviewUrl(d.data.googleReviewUrl);
                if (d.data.googlePlaceId) setGooglePlaceId(d.data.googlePlaceId);
              }
            })
            .catch(() => {});
        }
      })
      .catch(err => console.error('Error fetching settings:', err));
  }, []);

  const handleSave = async () => {
    if (!propertyId) return;
    try {
      const activeEmail = (bookingEmail || email || '').trim();
      const res = await fetch(`/api/setup/properties/${propertyId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: propertyName,
          address,
          phone,
          email: activeEmail,
          bookingEmail: activeEmail,
          gmailAppPassword,
          website,
          starRating: Number(starRating),
          hotelCategory: category,
          checkInTime: checkIn,
          checkOutTime: checkOut,
          guestPortalEnabled,
          guestPortalPasswordMode,
          ...(guestPortalPasswordMode === 'CUSTOM'
            ? { guestPortalDefaultPassword: guestPortalDefaultPassword.trim() }
            : {}),
          hotelWifiName,
          hotelWifiPassword,
          breakfastTimings,
          poolTimings,
          gymTimings,
          checkoutPolicy,
          restaurantRoomChargingEnabled,
        })
      });

      // Save Google review config
      await fetch('/api/room-portal/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          propertyId,
          googleReviewUrl,
          googlePlaceId,
        })
      }).catch(() => {});

      const data = await res.json();
      if (data.success) {
        setSaved(true);
        setTimeout(() => setSaved(false), 2500);
      } else {
        alert(data.message || 'Failed to save settings.');
      }
    } catch (err) {
      console.error('Save settings error:', err);
      alert('Failed to save settings.');
    }
  };

  const handleTestAndSync = async () => {
    const targetEmail = (bookingEmail || email || '').trim();
    if (!targetEmail || !gmailAppPassword) {
      alert('Please enter both your Gmail address and Google App Password.');
      return;
    }
    setSyncingGmail(true);
    setSyncMessage(null);
    try {
      // 1. Save credentials to property first
      const saveRes = await fetch(`/api/setup/properties/${propertyId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingEmail: targetEmail,
          gmailAppPassword,
        })
      });
      const saveData = await saveRes.json();
      if (!saveData.success) {
        setSyncMessage({ text: saveData.message || 'Failed to save credentials', isError: true });
        return;
      }

      // 2. Call Gmail IMAP sync
      const syncRes = await fetch('/api/hotel/email-bookings/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ propertyId }),
      });
      const syncData = await syncRes.json();
      if (syncData.success) {
        setSyncMessage({ text: syncData.message || 'Gmail sync connected successfully!', isError: false });
      } else {
        setSyncMessage({ text: syncData.message || 'Sync failed. Please verify credentials.', isError: true });
      }

      // Re-fetch email bookings to show newly synced records immediately
      await loadEmailBookings(propertyId);
    } catch (err: any) {
      setSyncMessage({ text: err.message || 'Network error during sync test', isError: true });
    } finally {
      setSyncingGmail(false);
    }
  };

  // H1 & H10: Strict access restriction — Receptionist role cannot view or edit Hotel Settings
  if (userRole === 'HOTEL_RECEPTIONIST') {
    return (
      <div className="max-w-2xl py-12 px-6 rounded-3xl bg-slate-900/60 border border-slate-800 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
          <ShieldAlert size={32} />
        </div>
        <h2 className="text-xl font-black text-white">Access Denied: Owner & GM Only</h2>
        <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
          Hotel Settings, tax slabs, system configurations, and credentials are restricted to the General Manager and Property Owners.
        </p>
        <Link
          href="/hotel/bookings"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition-all"
        >
          Return to Bookings
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10 max-w-3xl">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
            <Settings className="text-slate-400" size={24} /> Hotel Settings
          </h1>
          <p className="text-xs text-slate-500 font-bold mt-1">Configure your property's behaviour and policies</p>
        </div>
        <button
          onClick={handleSave}
          className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold text-white transition-all shadow-lg ${
            saved ? 'bg-emerald-600 shadow-emerald-900/40' : 'bg-indigo-600 hover:bg-indigo-500 shadow-indigo-900/40'
          }`}
        >
          {saved ? <><CheckCircle2 size={14} /> Saved!</> : <><Save size={14} /> Save Changes</>}
        </button>
      </div>

      <div className="space-y-3">

        {/* Property Info */}
        <SectionCard section={getSection('property')}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Hotel Name"><input value={propertyName} onChange={e => setPropertyName(e.target.value)} placeholder="e.g. Hotel Paradise" className={inputClass} /></Field>
            <Field label="Phone"><input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 9876543210" className={inputClass} /></Field>
            <Field label="Email / Gmail" hint="Primary email for hotel notifications & bookings">
              <input
                value={email}
                onChange={e => {
                  setEmail(e.target.value);
                  if (!bookingEmail || bookingEmail === email) setBookingEmail(e.target.value);
                }}
                placeholder="hotel@example.com"
                className={inputClass}
              />
            </Field>
            <Field label="Website"><input value={website} onChange={e => setWebsite(e.target.value)} placeholder="https://..." className={inputClass} /></Field>
            <Field label="Star Rating">
              <select value={starRating} onChange={e => setStarRating(e.target.value)} className={inputClass}>
                {[1,2,3,4,5].map(n => <option key={n} value={n}>{'⭐'.repeat(n)} {n} Star</option>)}
              </select>
            </Field>
            <Field label="Category">
              <select value={category} onChange={e => setCategory(e.target.value)} className={inputClass}>
                <option value="BUDGET">🏠 Budget</option>
                <option value="MIDSCALE">🏨 Midscale</option>
                <option value="LUXURY">🌟 Luxury</option>
                <option value="BOUTIQUE">💎 Boutique</option>
              </select>
            </Field>
            <div className="col-span-full">
              <Field label="Address"><textarea value={address} onChange={e => setAddress(e.target.value)} rows={2} placeholder="Full address…" className={`${inputClass} resize-none`} /></Field>
            </div>
          </div>
        </SectionCard>

        {/* Gmail & OTA Booking Sync */}
        <SectionCard section={getSection('gmailsync')} defaultOpen={true}>
          <div className="space-y-6">
            {/* Status indicator banner */}
            <div className={`p-4 rounded-xl border flex items-center justify-between flex-wrap gap-3 ${
              bookingEmail && gmailAppPassword
                ? 'bg-emerald-500/10 border-emerald-500/30'
                : 'bg-amber-500/10 border-amber-500/30'
            }`}>
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                  bookingEmail && gmailAppPassword ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'
                }`}>
                  <Mail size={18} />
                </div>
                <div>
                  <p className="text-xs font-black text-white flex items-center gap-2">
                    {bookingEmail && gmailAppPassword ? 'Gmail Sync Configured & Active' : 'Gmail Credentials Required'}
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      bookingEmail && gmailAppPassword ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                    }`}>
                      {bookingEmail && gmailAppPassword ? '🟢 Connected' : 'Setup Needed'}
                    </span>
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {bookingEmail ? `Connected account: ${bookingEmail}` : 'Enter your Gmail address and 16-digit App Password below'}
                  </p>
                </div>
              </div>
              <Link
                href="/hotel/email-bookings"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-indigo-400 text-xs font-bold border border-indigo-500/20 transition-colors"
              >
                <ExternalLink size={12} /> Go to Full Inbox
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Hotel Gmail Address" hint="Gmail where your hotel receives OTA reservation emails (Agoda, Booking.com, MMT, Airbnb)">
                <input
                  type="email"
                  value={bookingEmail}
                  onChange={e => {
                    setBookingEmail(e.target.value);
                    if (!email || email === bookingEmail) setEmail(e.target.value);
                  }}
                  placeholder="e.g. hotelstayparadise@gmail.com"
                  className={inputClass}
                />
              </Field>
              <Field label="Google 16-Digit App Password" hint="Created in Google Account Security (NOT your normal Gmail login password)">
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={gmailAppPassword}
                    onChange={e => setGmailAppPassword(e.target.value)}
                    placeholder="xxxx xxxx xxxx xxxx"
                    className={`${inputClass} pr-10 font-mono`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(v => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </Field>
            </div>

            {/* Step-by-step instructions */}
            <div className="p-4 rounded-xl bg-slate-800/40 border border-slate-700/50 space-y-2">
              <p className="text-[11px] font-black text-indigo-400 uppercase tracking-wider flex items-center gap-1.5">
                <Key size={13} /> How to generate your 16-digit Google App Password:
              </p>
              <ol className="text-[10px] text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
                <li>Go to <a href="https://myaccount.google.com/security" target="_blank" rel="noreferrer" className="text-indigo-400 underline font-bold">Google Account Security</a> and make sure <strong>2-Step Verification</strong> is ON.</li>
                <li>Go to <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer" className="text-indigo-400 underline font-bold">Google App Passwords</a>.</li>
                <li>Under App name, enter <strong>OrderMint PMS</strong> and click <strong>Create</strong>.</li>
                <li>Google will show a 16-digit password (e.g. <code className="text-amber-300 bg-black/40 px-1 py-0.5 rounded">abcd efgh ijkl mnop</code>). Copy and paste it above.</li>
                <li>Click <strong>⚡ Save & Sync Gmail Bookings Now</strong> below to import all reservations.</li>
              </ol>
            </div>

            {/* Action Bar */}
            <div className="flex items-center justify-between flex-wrap gap-3 pt-1">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleTestAndSync}
                  disabled={syncingGmail}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-black shadow-lg shadow-indigo-900/30 transition-all cursor-pointer"
                >
                  <RefreshCw size={14} className={syncingGmail ? 'animate-spin' : ''} />
                  {syncingGmail ? 'Syncing Gmail Inbox…' : '⚡ Save & Sync Gmail Bookings Now'}
                </button>

                <button
                  type="button"
                  onClick={() => loadEmailBookings(propertyId)}
                  disabled={loadingBookings}
                  className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-bold border border-white/10 transition-colors cursor-pointer"
                  title="Refresh synced bookings"
                >
                  <RefreshCw size={13} className={loadingBookings ? 'animate-spin' : ''} />
                  <span>Refresh</span>
                </button>
              </div>

              {/* Sample Simulation buttons */}
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1">
                  <Sparkles size={11} className="text-amber-400" /> Test Sample:
                </span>
                <button
                  type="button"
                  onClick={() => handleSimulateOta('Booking.com')}
                  disabled={simulatingOta}
                  className="px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 text-[10px] font-bold transition-colors cursor-pointer"
                >
                  + Booking.com
                </button>
                <button
                  type="button"
                  onClick={() => handleSimulateOta('Agoda')}
                  disabled={simulatingOta}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold transition-colors cursor-pointer"
                >
                  + Agoda
                </button>
                <button
                  type="button"
                  onClick={() => handleSimulateOta('MakeMyTrip')}
                  disabled={simulatingOta}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/30 text-[10px] font-bold transition-colors cursor-pointer"
                >
                  + MakeMyTrip
                </button>
              </div>
            </div>

            {syncMessage && (
              <div className={`text-xs font-bold p-3 rounded-xl border flex items-center justify-between gap-3 ${
                syncMessage.isError
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              }`}>
                <span>{syncMessage.text}</span>
                <button
                  type="button"
                  onClick={() => setSyncMessage(null)}
                  className="text-slate-400 hover:text-white text-xs ml-auto"
                >
                  ✕
                </button>
              </div>
            )}

            {/* LIVE SYNCED BOOKINGS VIEWER */}
            <div className="pt-4 border-t border-slate-800/60 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h4 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
                    <Inbox size={15} className="text-indigo-400" />
                    Live Synced OTA Bookings ({syncedBookings.length})
                  </h4>
                  <p className="text-[10px] text-slate-400">
                    {bookingEmail ? `Showing reservations synced from ${bookingEmail}` : 'Connect your Gmail account to auto-import incoming bookings'}
                  </p>
                </div>

                {/* Filter Tabs */}
                <div className="flex items-center gap-1 bg-slate-950/60 p-1 rounded-xl border border-slate-800">
                  {(['ALL', 'PENDING', 'IMPORTED', 'REJECTED'] as const).map(tab => {
                    const count = tab === 'ALL' 
                      ? syncedBookings.length 
                      : syncedBookings.filter(b => b.status === tab).length;
                    return (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setBookingTab(tab)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                          bookingTab === tab
                            ? 'bg-indigo-600 text-white shadow-sm'
                            : 'text-slate-400 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        {tab === 'ALL' ? 'All' : tab.charAt(0) + tab.slice(1).toLowerCase()} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bookings List Display */}
              {loadingBookings ? (
                <div className="p-8 text-center bg-slate-950/40 rounded-xl border border-slate-800/60 text-slate-400 space-y-2">
                  <RefreshCw size={22} className="animate-spin mx-auto text-indigo-400" />
                  <p className="text-xs font-bold">Loading synced reservations…</p>
                </div>
              ) : syncedBookings.filter(b => bookingTab === 'ALL' || b.status === bookingTab).length === 0 ? (
                <div className="p-8 text-center bg-slate-950/40 rounded-xl border border-dashed border-slate-800/80 text-slate-400 space-y-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center mx-auto">
                    <Inbox size={20} />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-white">
                      {bookingTab === 'ALL' 
                        ? 'No OTA Bookings Synced Yet' 
                        : `No ${bookingTab.toLowerCase()} bookings found`}
                    </p>
                    <p className="text-[10px] text-slate-500 max-w-sm mx-auto mt-1">
                      {bookingEmail 
                        ? `Incoming confirmation emails from Agoda, Booking.com, MakeMyTrip, and Airbnb sent to ${bookingEmail} will be automatically displayed here.`
                        : 'Please enter your hotel Gmail address and 16-digit Google App Password above, then click "⚡ Save & Sync Gmail Bookings Now".'}
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSimulateOta('Booking.com')}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 text-xs font-bold border border-indigo-500/30 transition-colors"
                    >
                      + Add Sample Booking.com Reservation
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5">
                  {syncedBookings
                    .filter(b => bookingTab === 'ALL' || b.status === bookingTab)
                    .map(booking => {
                      const sourceStyles: Record<string, string> = {
                        'Booking.com': 'bg-blue-600/20 text-blue-300 border-blue-500/30',
                        'Agoda': 'bg-emerald-600/20 text-emerald-300 border-emerald-500/30',
                        'MakeMyTrip': 'bg-rose-600/20 text-rose-300 border-rose-500/30',
                        'Airbnb': 'bg-pink-600/20 text-pink-300 border-pink-500/30',
                        'Direct': 'bg-indigo-600/20 text-indigo-300 border-indigo-500/30',
                      };
                      const channelStyle = sourceStyles[booking.source] || 'bg-slate-700/30 text-slate-300 border-slate-600/40';

                      const checkInFmt = booking.checkIn 
                        ? new Date(booking.checkIn).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                        : '—';
                      const checkOutFmt = booking.checkOut 
                        ? new Date(booking.checkOut).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                        : '—';

                      return (
                        <div
                          key={booking.id}
                          className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          {/* Left: OTA Channel & Guest Details */}
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${channelStyle}`}>
                                {booking.source || 'OTA'}
                              </span>
                              <span className="text-xs font-black text-white truncate">
                                {booking.guestName || 'Guest'}
                              </span>
                              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                                booking.status === 'PENDING'
                                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                  : booking.status === 'IMPORTED'
                                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                              }`}>
                                {booking.status === 'PENDING' ? '⏳ Pending' : booking.status === 'IMPORTED' ? '✅ Imported' : '❌ Rejected'}
                              </span>
                            </div>

                            <p className="text-[11px] text-slate-400 truncate flex items-center gap-2">
                              <span>📅 {checkInFmt} → {checkOutFmt}</span>
                              {booking.guestPhone && <span className="text-slate-500">· 📞 {booking.guestPhone}</span>}
                              {booking.guestEmail && <span className="text-slate-500">· ✉️ {booking.guestEmail}</span>}
                            </p>
                          </div>

                          {/* Middle: Amount */}
                          <div className="text-left sm:text-right shrink-0">
                            <div className="text-xs font-black text-emerald-400">
                              {booking.amount ? `₹${Number(booking.amount).toLocaleString('en-IN')}` : '—'}
                            </div>
                            <p className="text-[9px] text-slate-500 truncate max-w-[200px]" title={booking.subject}>
                              {booking.subject || 'Reservation Email'}
                            </p>
                          </div>

                          {/* Right: Actions */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            {booking.status === 'PENDING' && (
                              <button
                                type="button"
                                onClick={() => handleQuickImport(booking.id)}
                                disabled={importingId === booking.id}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold shadow-md shadow-emerald-950/40 transition-colors flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                              >
                                {importingId === booking.id ? <RefreshCw size={11} className="animate-spin" /> : '⚡'}
                                Import to PMS
                              </button>
                            )}

                            {booking.status === 'IMPORTED' && (
                              <Link
                                href="/hotel/bookings"
                                className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-bold transition-colors"
                              >
                                View in Bookings →
                              </Link>
                            )}

                            <button
                              type="button"
                              onClick={() => setSelectedBooking(booking)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold border border-slate-700/60 transition-colors cursor-pointer"
                            >
                              Details
                            </button>

                            {booking.status === 'PENDING' && (
                              <button
                                type="button"
                                onClick={() => handleRejectBooking(booking.id)}
                                className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-700/50 transition-colors cursor-pointer"
                                title="Reject booking"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Selected Booking Detail Modal */}
            {selectedBooking && (
              <Modal
                isOpen={!!selectedBooking}
                onClose={() => setSelectedBooking(null)}
                title="Booking Confirmation Details"
                isDark={true}
                maxWidth="3xl"
              >
                <div className="space-y-4 text-xs">
                  {/* Top Badges */}
                  <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-slate-800">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black px-2.5 py-1 rounded-md bg-indigo-600/20 text-indigo-300 border border-indigo-500/30">
                        {selectedBooking.source || 'Direct'}
                      </span>
                      <span className="text-slate-400 font-mono text-[11px]">
                        From: {selectedBooking.sender}
                      </span>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      selectedBooking.status === 'PENDING'
                        ? 'bg-amber-500/20 text-amber-300'
                        : selectedBooking.status === 'IMPORTED'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                    }`}>
                      {selectedBooking.status}
                    </span>
                  </div>

                  {/* Subject */}
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Subject</p>
                    <p className="text-sm font-bold text-white">{selectedBooking.subject}</p>
                  </div>

                  {/* 2-Column Info Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Guest Name</p>
                      <p className="text-xs font-bold text-white">{selectedBooking.guestName || '—'}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Phone</p>
                      <p className="text-xs font-bold text-white">{selectedBooking.guestPhone || '—'}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Email</p>
                      <p className="text-xs font-bold text-white truncate">{selectedBooking.guestEmail || '—'}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Check-In</p>
                      <p className="text-xs font-bold text-white">
                        {selectedBooking.checkIn ? new Date(selectedBooking.checkIn).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Check-Out</p>
                      <p className="text-xs font-bold text-white">
                        {selectedBooking.checkOut ? new Date(selectedBooking.checkOut).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Total Amount</p>
                      <p className="text-sm font-black text-emerald-400">
                        {selectedBooking.amount ? `₹${Number(selectedBooking.amount).toLocaleString('en-IN')}` : '—'}
                      </p>
                    </div>
                  </div>

                  {/* Raw Email Snippet */}
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Raw Email Snippet</p>
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 max-h-48 overflow-y-auto">
                      <pre className="text-[11px] font-mono text-slate-400 whitespace-pre-wrap">
                        {selectedBooking.body || 'No text snippet available.'}
                      </pre>
                    </div>
                  </div>

                  {/* Modal Footer Actions */}
                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => setSelectedBooking(null)}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold transition-colors cursor-pointer"
                    >
                      Close
                    </button>
                    {selectedBooking.status === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() => {
                          const id = selectedBooking.id;
                          setSelectedBooking(null);
                          handleQuickImport(id);
                        }}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition-colors shadow-lg shadow-emerald-950/40 cursor-pointer"
                      >
                        ⚡ Import as PMS Reservation
                      </button>
                    )}
                  </div>
                </div>
              </Modal>
            )}
          </div>
        </SectionCard>

        {/* Check-in / Check-out Timing */}
        <SectionCard section={getSection('timing')}>
          <div className="grid grid-cols-2 gap-4 mb-4">
            <Field label="Standard Check-in Time"><input type="time" value={checkIn} onChange={e => setCheckIn(e.target.value)} className={inputClass} /></Field>
            <Field label="Standard Check-out Time"><input type="time" value={checkOut} onChange={e => setCheckOut(e.target.value)} className={inputClass} /></Field>
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/5">
              <div>
                <p className="text-xs font-bold text-white">Early Check-in Available</p>
                <p className="text-[9px] text-slate-600">Allow guests to check-in before standard time</p>
              </div>
              <Toggle value={earlyCheckIn} onChange={setEarlyCheckIn} />
            </div>
            {earlyCheckIn && <Field label="Early Check-in Charge (₹/hour)"><input type="number" value={earlyCharge} onChange={e => setEarlyCharge(e.target.value)} placeholder="500" className={inputClass} /></Field>}
            <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/5">
              <div>
                <p className="text-xs font-bold text-white">Late Check-out Available</p>
                <p className="text-[9px] text-slate-600">Allow guests to extend stay after standard checkout</p>
              </div>
              <Toggle value={lateCheckOut} onChange={setLateCheckOut} />
            </div>
            {lateCheckOut && <Field label="Late Check-out Charge (₹/hour)"><input type="number" value={lateCharge} onChange={e => setLateCharge(e.target.value)} placeholder="500" className={inputClass} /></Field>}
          </div>
        </SectionCard>

        {/* Tax Configuration */}
        <SectionCard section={getSection('taxes')}>
          <div className="grid grid-cols-2 gap-4 mb-4">
            {/* E2E-10: this "GST %" (default 12) was saved but never used — room GST is set by law
                per room and date, and the 12% slab ended on 21 Sep 2025. Show the rule instead. */}
            <Field label="Room GST" hint="Set automatically for each room and night">
              <div className="text-[11px] text-slate-300 leading-relaxed p-2.5 rounded-xl bg-white/[0.02] border border-white/8">
                5% (no ITC) up to ₹7,500 per room per night · 18% above. GSTIN and restaurant GST:{' '}
                <a href="/hotel/setup" className="text-amber-400 underline">Setup Wizard → GST</a>
              </div>
            </Field>
            <Field label="Service Charge %" hint="0% if not applicable">
              <input type="number" value={serviceCharge} onChange={e => setServiceCharge(e.target.value)} placeholder="0" className={inputClass} />
            </Field>
          </div>
          <Field label="Tax Display">
            <div className="flex gap-2">
              {['EXCLUSIVE', 'INCLUSIVE'].map(t => (
                <button key={t} onClick={() => setTaxType(t)}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-all ${taxType === t ? 'bg-amber-500/15 border-amber-500/30 text-amber-400' : 'bg-white/[0.02] border-white/8 text-slate-500 hover:text-slate-300'}`}>
                  {t === 'EXCLUSIVE' ? '+ Tax on top' : 'Tax included'}
                </button>
              ))}
            </div>
          </Field>
        </SectionCard>

        {/* Meal Plans */}
        <SectionCard section={getSection('meals')}>
          <div className="space-y-3">
            {[
              { key: 'EP', label: 'EP — European Plan', desc: 'Room only, no meals', enabled: epEnabled, setEnabled: setEpEnabled, rate: null },
              { key: 'CP', label: 'CP — Continental Plan', desc: 'Room + Breakfast', enabled: cpEnabled, setEnabled: setCpEnabled, rate: cpRate, setRate: setCpRate },
              { key: 'MAP', label: 'MAP — Modified American', desc: 'Room + Breakfast + Dinner', enabled: mapEnabled, setEnabled: setMapEnabled, rate: mapRate, setRate: setMapRate },
              { key: 'AP', label: 'AP — American Plan', desc: 'Room + All 3 meals', enabled: apEnabled, setEnabled: setApEnabled, rate: apRate, setRate: setApRate },
            ].map(plan => (
              <div key={plan.key} className="p-3 rounded-xl bg-white/[0.03] border border-white/8">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <p className="text-xs font-bold text-white">{plan.label}</p>
                    <p className="text-[9px] text-slate-600">{plan.desc}</p>
                  </div>
                  <Toggle value={plan.enabled} onChange={plan.setEnabled} />
                </div>
                {plan.enabled && plan.rate !== null && plan.setRate && (
                  <Field label="Extra charge per person (₹)">
                    <input type="number" value={plan.rate} onChange={e => plan.setRate!(e.target.value)} placeholder="150" className={inputClass} />
                  </Field>
                )}
              </div>
            ))}
          </div>
        </SectionCard>

        {/* Cancellation Policy */}
        <SectionCard section={getSection('cancellation')}>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Free Cancellation Window" hint="Number of days before arrival for free cancel">
              <input type="number" value={freeCancelDays} onChange={e => setFreeCancelDays(e.target.value)} placeholder="3" className={inputClass} />
            </Field>
            <Field label="Cancellation Charge (₹)" hint="Charge if cancelled within the window">
              <input type="number" value={cancelCharge} onChange={e => setCancelCharge(e.target.value)} placeholder="1000" className={inputClass} />
            </Field>
          </div>
        </SectionCard>

        {/* Communication */}
        <SectionCard section={getSection('communication')}>
          <div className="space-y-3">
            {[
              { label: 'WhatsApp Notifications', desc: 'Send booking confirmations via WhatsApp', value: whatsappEnabled, set: setWhatsappEnabled },
              { label: 'SMS Notifications', desc: 'Send SMS alerts to guests', value: smsEnabled, set: setSmsEnabled },
              { label: 'Email Notifications', desc: 'Send emails for bookings, invoices', value: emailEnabled, set: setEmailEnabled },
            ].map(n => (
              <div key={n.label} className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/8">
                <div>
                  <p className="text-xs font-bold text-white">{n.label}</p>
                  <p className="text-[9px] text-slate-600">{n.desc}</p>
                </div>
                <Toggle value={n.value} onChange={n.set} />
              </div>
            ))}
          </div>
        </SectionCard>

        {/* OTA Channels */}
        <SectionCard section={getSection('ota')}>
          <div className="space-y-2">
            <p className="text-xs text-slate-500 mb-3">Label bookings from each channel for reporting</p>
            {['Booking.com', 'MakeMyTrip', 'OYO', 'Airbnb', 'Goibibo', 'Direct Website', 'Phone / Walk-in'].map(ota => (
              <div key={ota} className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.02] border border-white/5">
                <div className="w-6 h-6 rounded-lg bg-slate-800 flex items-center justify-center">
                  <Globe size={12} className="text-slate-600" />
                </div>
                <p className="text-xs text-slate-400 font-bold flex-1">{ota}</p>
                <span className="text-[9px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/15">Active</span>
              </div>
            ))}
          </div>
        </SectionCard>

        {/* Guest Portal Settings */}
        <SectionCard section={getSection('guestportal')}>
          <div className="space-y-5">
            <div className="flex items-center justify-between p-4 rounded-xl bg-white/[0.03] border border-white/8">
              <div>
                <p className="text-xs font-bold text-white">Enable Guest Self-Service Portal</p>
                <p className="text-[9px] text-slate-600 mt-0.5">When enabled, guests receive login credentials automatically upon booking confirmation</p>
              </div>
              <Toggle value={guestPortalEnabled} onChange={setGuestPortalEnabled} />
            </div>

            {guestPortalEnabled && (
              <>
                {/* Portal URL */}
                <div className="p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/20">
                  <p className="text-[10px] font-black uppercase tracking-wider text-emerald-400 mb-1">Guest Portal URL</p>
                  <div className="flex items-center gap-2">
                    <code className="text-xs text-emerald-300 font-mono flex-1">
                      {typeof window !== 'undefined' ? `${window.location.origin}/guest-portal` : '/guest-portal'}
                    </code>
                    <a
                      href="/guest-portal"
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 text-[10px] font-bold border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors"
                    >
                      <ExternalLink size={11} /> Open Portal
                    </a>
                  </div>
                </div>

                {/* Password Mode */}
                <Field label="Guest Password Mode" hint="How is the guest's login password determined?">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setGuestPortalPasswordMode('PHONE')}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        guestPortalPasswordMode === 'PHONE'
                          ? 'border-indigo-500/50 bg-indigo-500/10 text-indigo-300'
                          : 'border-white/8 bg-white/[0.02] text-slate-400 hover:border-white/15'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <Phone size={13} />
                        <span className="text-xs font-black">Phone Number</span>
                      </div>
                      <p className="text-[9px] opacity-70">Guest's mobile number becomes their password (e.g. 9876543210)</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setGuestPortalPasswordMode('CUSTOM')}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        guestPortalPasswordMode === 'CUSTOM'
                          ? 'border-indigo-500/50 bg-indigo-500/10 text-indigo-300'
                          : 'border-white/8 bg-white/[0.02] text-slate-400 hover:border-white/15'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <Key size={13} />
                        <span className="text-xs font-black">Custom Password</span>
                      </div>
                      <p className="text-[9px] opacity-70">All guests get the same default password you set below</p>
                    </button>
                  </div>
                </Field>

                {guestPortalPasswordMode === 'CUSTOM' && (
                  <Field label="Default Password" hint="This password will be sent to all new guests">
                    <div className="relative">
                      <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                      <input
                        type="text"
                        value={guestPortalDefaultPassword}
                        onChange={(e) => setGuestPortalDefaultPassword(e.target.value)}
                        placeholder="At least 8 characters, not easy to guess"
                        className={`${inputClass} pl-9`}
                      />
                    </div>
                  </Field>
                )}

                <div className="p-3 rounded-xl bg-indigo-500/5 border border-indigo-500/15 text-[10px] text-slate-400 leading-relaxed">
                  <span className="text-indigo-400 font-black">ℹ️ How it works: </span>
                  When a booking is confirmed, the system automatically sends the guest a WhatsApp/Email message with their login credentials. The guest can then log in to the portal to view their booking details, billing breakdown, and stay information.
                </div>
              </>
            )}
          </div>
        </SectionCard>

        {/* Restaurant Room Billing */}
        <SectionCard section={getSection('roomcharging')}>
          <div className="space-y-5">
            <div className="flex items-center justify-between p-4 rounded-xl bg-white/[0.03] border border-white/8">
              <div>
                <p className="text-xs font-bold text-white">Enable Restaurant → Room Billing</p>
                <p className="text-[9px] text-slate-600 mt-0.5">
                  When ON, staff can select a guest's room when opening a table in the restaurant,
                  so the food bill is directly posted to the room folio.
                </p>
              </div>
              <Toggle value={restaurantRoomChargingEnabled} onChange={setRestaurantRoomChargingEnabled} />
            </div>

            {restaurantRoomChargingEnabled && (
              <>
                <div className="p-4 rounded-xl bg-violet-500/5 border border-violet-500/15">
                  <p className="text-[10px] font-black uppercase tracking-wider text-violet-400 mb-2">✅ Feature is Active</p>
                  <p className="text-[10px] text-slate-400 leading-relaxed">
                    When a staff member clicks a <span className="text-white font-bold">vacant table</span> in the restaurant, a popup will appear asking:
                  </p>
                  <ul className="mt-2 space-y-1 text-[10px] text-slate-500">
                    <li className="flex items-start gap-2">
                      <span className="text-violet-400 mt-0.5">🏨</span>
                      <span><span className="text-white font-bold">Hotel Guest</span> — Select the guest's room; the entire food bill will be charged to their room folio automatically.</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-slate-500 mt-0.5">🚶</span>
                      <span><span className="text-white font-bold">Walk-in Guest</span> — Proceed normally to the billing screen with cash/card payment.</span>
                    </li>
                  </ul>
                </div>

                <div className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/15 text-[10px] text-slate-400 leading-relaxed">
                  <span className="text-amber-400 font-black">⚠️ Requires HMS: </span>
                  This feature only works when Hotel Management System (HMS) is active and guests are checked in. Make sure rooms have active check-ins with open folios.
                </div>
              </>
            )}

            {!restaurantRoomChargingEnabled && (
              <div className="p-3 rounded-xl bg-white/[0.02] border border-white/5 text-[10px] text-slate-600 leading-relaxed">
                <span className="text-slate-400 font-bold">When disabled: </span>
                The table opening flow will work normally — staff will be taken directly to the billing/POS screen without any room selection prompt.
              </div>
            )}
          </div>
        </SectionCard>

        {/* WiFi & House Rules Settings Card */}
        <SectionCard section={getSection('wifirules')}>
          <div className="space-y-5">
            <div>
              <p className="text-xs font-bold text-white mb-1">📶 Complimentary WiFi Details</p>
              <p className="text-[9px] text-slate-500 leading-tight">These details are shown on the Guest Portal to checked-in guests if their assigned room has the "WiFi" amenity.</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="WiFi Network Name"><input value={hotelWifiName} onChange={e => setHotelWifiName(e.target.value)} placeholder="e.g. Paradise-Free-WiFi" className={inputClass} /></Field>
              <Field label="WiFi Password"><input value={hotelWifiPassword} onChange={e => setHotelWifiPassword(e.target.value)} placeholder="e.g. welcome123" className={inputClass} /></Field>
            </div>

            <div className="pt-4 border-t border-slate-800/60">
              <p className="text-xs font-bold text-white mb-1">🕒 Timings & Stay Policies</p>
              <p className="text-[9px] text-slate-500 leading-tight">These timings are shown to the guests in the Rules & Timings section of the Guest Portal.</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Breakfast Timings"><input value={breakfastTimings} onChange={e => setBreakfastTimings(e.target.value)} placeholder="e.g. 08:00 AM - 10:30 AM" className={inputClass} /></Field>
              <Field label="Pool & Gym Timings"><input value={poolTimings} onChange={e => setPoolTimings(e.target.value)} placeholder="e.g. 07:00 AM - 08:00 PM" className={inputClass} /></Field>
              <div className="col-span-full">
                <Field label="Checkout Policy"><textarea value={checkoutPolicy} onChange={e => setCheckoutPolicy(e.target.value)} rows={2} placeholder="e.g. Standard checkout time is 11:00 AM. Late checkouts may incur additional charges." className={`${inputClass} resize-none`} /></Field>
              </div>
            </div>
          </div>
        </SectionCard>

        {/* Tipping Settings */}
        <SectionCard section={getSection('tipping')}>
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-white flex items-center gap-2">
                  <Heart size={14} className="text-amber-400 fill-amber-400" /> Enable Staff Tipping
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">Guests can tip staff via UPI from Guest Portal or QR code</p>
              </div>
              <Toggle value={tippingEnabled} onChange={setTippingEnabled} />
            </div>

            {tippingEnabled && (
              <>
                <div className="pt-3 border-t border-slate-800/60 space-y-4">
                  <Field label="Staff Roles Eligible for Tips" hint="Comma-separated designations e.g. Waiter,Housekeeping,Bartender">
                    <input
                      value={tippingStaffRoles}
                      onChange={e => setTippingStaffRoles(e.target.value)}
                      placeholder="Waiter,Housekeeping"
                      className={inputClass}
                    />
                  </Field>

                  <Field label="Tip Preset Amounts (₹)" hint="Comma-separated amounts shown as quick-select buttons e.g. 10,20,50,100">
                    <div className="relative">
                      <IndianRupee size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                      <input
                        value={tippingPresets}
                        onChange={e => setTippingPresets(e.target.value)}
                        placeholder="10,20,50,100"
                        className={`${inputClass} pl-8`}
                      />
                    </div>
                  </Field>

                  <div className="flex flex-wrap gap-2">
                    {tippingPresets.split(',').map(p => p.trim()).filter(p => !isNaN(Number(p)) && p).map(p => (
                      <span key={p} className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/25 text-amber-400 text-xs font-black">
                        ₹{p}
                      </span>
                    ))}
                  </div>

                  <div className="bg-amber-500/5 border border-amber-500/15 rounded-2xl p-4">
                    <p className="text-amber-400 text-xs font-bold mb-1">📱 Public QR Tip Link</p>
                    <p className="text-slate-400 text-[10px] leading-relaxed">
                      Share this link or print QR for guests to tip without login:<br />
                      <code className="text-amber-300 font-mono text-[10px]">/tip/[your-property-code]</code>
                    </p>
                  </div>

                  <button
                    onClick={async () => {
                      if (!propertyId) return;
                      setTippingSaving(true);
                      try {
                        const res = await fetch('/api/hotel/settings/tipping', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ propertyId, tippingEnabled, tippingStaffRoles, tippingPresets }),
                        });
                        const data = await res.json();
                        if (data.success) { setTippingSaved(true); setTimeout(() => setTippingSaved(false), 2500); }
                      } finally { setTippingSaving(false); }
                    }}
                    disabled={tippingSaving}
                    className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white transition-all ${
                      tippingSaved ? 'bg-emerald-600' : 'bg-amber-500 hover:bg-amber-400'
                    } disabled:opacity-60`}
                  >
                    {tippingSaved ? <><CheckCircle2 size={13} /> Saved!</> : <><Save size={13} /> Save Tipping Settings</>}
                  </button>
                </div>
              </>
            )}
          </div>
        </SectionCard>

        {/* Google Reviews & Reputation */}
        <SectionCard section={getSection('googlereview')}>
          <div className="space-y-4">
            <Field label="Google Review Direct URL" hint="Direct link to your hotel's review dialog on Google Maps">
              <input
                type="text"
                value={googleReviewUrl}
                onChange={e => setGoogleReviewUrl(e.target.value)}
                placeholder="https://g.page/r/your-hotel/review or https://search.google.com/local/writereview?placeid=..."
                className={inputClass}
              />
            </Field>
            <Field label="Google Place ID (Optional)" hint="Your hotel's Google Maps Place ID">
              <input
                type="text"
                value={googlePlaceId}
                onChange={e => setGooglePlaceId(e.target.value)}
                placeholder="e.g. ChIJN1t_tDeuEmsRUsoyG83frY4"
                className={inputClass}
              />
            </Field>
          </div>
        </SectionCard>

        {/* Demo & Sample Data Management */}
        <SectionCard section={getSection('demodata')}>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-white flex items-center gap-2">
                  <span>🧹</span> Manage Demo & Sample Data
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  When new hotel accounts are created, sample rooms and bookings are loaded to help explore features. You can remove them here.
                </p>
              </div>
              {demoInfo?.hasDemoData ? (
                <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  Demo Data Active
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Clean / Live Data
                </span>
              )}
            </div>

            {demoInfo?.hasDemoData ? (
              <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-center">
                  <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                    <p className="text-lg font-black text-amber-400">{demoInfo.demoReservationsCount}</p>
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Demo Bookings</p>
                  </div>
                  <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                    <p className="text-lg font-black text-sky-400">{demoInfo.demoGuestsCount}</p>
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Demo Guests</p>
                  </div>
                  <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                    <p className="text-lg font-black text-violet-400">{demoInfo.demoRoomsCount}</p>
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Demo Rooms</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${demoClearMode === 'bookings' ? 'bg-indigo-500/10 border-indigo-500/40' : 'bg-slate-900 border-slate-800'}`}>
                    <input
                      type="radio"
                      name="demoClearMode"
                      checked={demoClearMode === 'bookings'}
                      onChange={() => setDemoClearMode('bookings')}
                      className="mt-0.5 accent-indigo-500"
                    />
                    <div>
                      <p className="text-xs font-bold text-white">Remove Demo Bookings & Guests Only (Recommended)</p>
                      <p className="text-[10px] text-slate-400">Deletes Tarun & Priya bookings and folios, but keeps your Rooms (101-203) set to Available.</p>
                    </div>
                  </label>

                  <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${demoClearMode === 'all' ? 'bg-rose-500/10 border-rose-500/40' : 'bg-slate-900 border-slate-800'}`}>
                    <input
                      type="radio"
                      name="demoClearMode"
                      checked={demoClearMode === 'all'}
                      onChange={() => setDemoClearMode('all')}
                      className="mt-0.5 accent-rose-500"
                    />
                    <div>
                      <p className="text-xs font-bold text-rose-300">Remove All Demo Data (Complete Clean Slate)</p>
                      <p className="text-[10px] text-slate-400">Deletes demo rooms, room types, sample guests, and bookings.</p>
                    </div>
                  </label>
                </div>

                {demoMsg && (
                  <p className="text-xs font-bold text-emerald-400">{demoMsg}</p>
                )}

                <button
                  type="button"
                  disabled={clearingDemo}
                  onClick={async () => {
                    if (!confirm('Are you sure you want to remove the selected demo data?')) return;
                    setClearingDemo(true);
                    try {
                      const res = await fetch(`/api/hotel/demo-data?mode=${demoClearMode}`, { method: 'DELETE' });
                      const d = await res.json();
                      if (d.success) {
                        setDemoMsg(d.message || 'Demo data removed successfully!');
                        loadDemoDataInfo();
                        setTimeout(() => setDemoMsg(null), 4000);
                      } else {
                        alert(d.error || 'Failed to remove demo data');
                      }
                    } catch (e: any) {
                      alert(e.message || 'Error removing demo data');
                    } finally {
                      setClearingDemo(false);
                    }
                  }}
                  className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-all shadow-md active:scale-95 disabled:opacity-50 flex items-center gap-2"
                >
                  <span>🗑️</span> {clearingDemo ? 'Removing Demo Data...' : 'Remove Demo Data Now'}
                </button>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs">
                ✨ No demo data found. Your hotel is clean and configured with real live data.
              </div>
            )}
          </div>
        </SectionCard>

        <DeleteAccountCard />

      </div>

      {/* Save Footer */}
      <div className="flex items-center justify-end gap-3 pt-2">
        <button onClick={handleSave} className={`flex items-center gap-2 px-6 py-3 rounded-2xl text-sm font-black text-white transition-all shadow-xl ${saved ? 'bg-emerald-600 shadow-emerald-900/40' : 'bg-indigo-600 hover:bg-indigo-500 shadow-indigo-900/40'}`}>
          {saved ? <><CheckCircle2 size={16} /> All Settings Saved!</> : <><Save size={16} /> Save All Settings</>}
        </button>
      </div>
    </div>
  );
}
