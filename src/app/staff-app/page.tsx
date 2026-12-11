'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { toast, Toaster } from 'sonner';
import {
  Users,
  KeyRound,
  LogIn,
  Eye,
  EyeOff,
  Download,
  Delete,
  Utensils,
  BedDouble,
  ChefHat,
  Bike,
  Shield,
  Music2,
  ArrowRight,
  Tablet,
  Crown,
} from 'lucide-react';

const ROLE_CHIPS = [
  { label: 'Captain', icon: Crown, color: 'text-indigo-400' },
  { label: 'Kitchen Staff', icon: ChefHat, color: 'text-amber-400' },
  { label: 'Waiter', icon: Utensils, color: 'text-orange-400' },
  { label: 'Housekeeper', icon: BedDouble, color: 'text-emerald-400' },
  { label: 'Room Tablet', icon: Tablet, color: 'text-cyan-400' },
  { label: 'Security', icon: Shield, color: 'text-blue-400' },
  { label: 'Delivery Rider', icon: Bike, color: 'text-purple-400' },
];

export default function StaffAppLoginPage() {
  const router = useRouter();
  const [checkingSession, setCheckingSession] = useState(true);
  const [loginMode, setLoginMode] = useState<'PASSWORD' | 'PIN'>('PASSWORD');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<any>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/staff-app/auth')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data.success && data.data?.authenticated && data.data?.redirectUrl) {
          router.replace(data.data.redirectUrl);
          return;
        }
        setCheckingSession(false);
      })
      .catch(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const result = await installPrompt.userChoice;
    if (result.outcome === 'accepted') {
      toast.success('OrderMint Staff installed!');
      setInstallPrompt(null);
    }
  };

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    if (loginMode === 'PASSWORD' && (!identifier.trim() || !password)) {
      toast.error('Enter your Email or Phone and Password');
      return;
    }
    if (loginMode === 'PIN' && pin.trim().length < 4) {
      toast.error('Enter your Staff PIN');
      return;
    }

    try {
      setLoggingIn(true);
      const body =
        loginMode === 'PASSWORD'
          ? { identifier: identifier.trim(), password }
          : { identifier: identifier.trim() || undefined, pin: pin.trim() };

      const res = await fetch('/api/staff-app/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        toast.error(data.message || 'Login failed');
        return;
      }

      toast.success(`Welcome, ${data.data.user.fullName}!`);
      router.replace(data.data.redirectUrl || '/staff-portal');
    } catch {
      toast.error('Network error while signing in');
    } finally {
      setLoggingIn(false);
    }
  };

  const appendPinDigit = (digit: string) => {
    if (pin.length < 6) {
      setPin((prev) => prev + digit);
    }
  };

  if (checkingSession) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#060913]">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg shadow-emerald-500/25">
          <Users className="h-7 w-7 text-white animate-pulse" />
        </div>
        <p className="mt-4 text-xs font-bold uppercase tracking-widest text-emerald-400">
          Loading OrderMint Staff...
        </p>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#060913] px-4 py-8">
      <Toaster theme="dark" position="top-center" richColors />

      {/* Ambient Glow */}
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-emerald-500/15 blur-3xl" />

      <div className="relative w-full max-w-md rounded-3xl border border-slate-800/90 bg-[#0b1120]/95 p-6 sm:p-7 shadow-2xl backdrop-blur-xl">
        {/* Header */}
        <div className="flex flex-col items-center text-center">
          <img
            src="/ordermint-staff-192.png"
            alt="OrderMint Staff"
            className="h-16 w-16 rounded-2xl object-cover shadow-xl shadow-emerald-500/20 border border-emerald-500/25"
          />
          <h1 className="mt-4 text-2xl font-black tracking-tight text-white">
            OrderMint Staff
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Unified staff login — automatically opens your role portal
          </p>

          {installPrompt && (
            <button
              onClick={handleInstallApp}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/20"
            >
              <Download className="h-3.5 w-3.5" />
              Install Staff App
            </button>
          )}
        </div>

        {/* Supported Staff Roles */}
        <div className="mt-5 flex flex-wrap justify-center gap-1.5">
          {ROLE_CHIPS.map((r) => {
            const Icon = r.icon;
            return (
              <span
                key={r.label}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#060913] px-2 py-1 text-[10px] font-semibold text-slate-300"
              >
                <Icon className={`h-3 w-3 ${r.color}`} />
                {r.label}
              </span>
            );
          })}
        </div>

        {/* Mode Switcher */}
        <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-800 bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => setLoginMode('PASSWORD')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
              loginMode === 'PASSWORD'
                ? 'bg-emerald-500 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            Email / Phone
          </button>
          <button
            type="button"
            onClick={() => setLoginMode('PIN')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
              loginMode === 'PIN'
                ? 'bg-emerald-500 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Staff PIN
          </button>
        </div>

        <form onSubmit={handleLogin} className="mt-5 space-y-4">
          {loginMode === 'PASSWORD' ? (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
                  Email or Phone Number
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="staff@hotel.com or 9876543210"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-white placeholder-slate-600 outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 pr-11 text-sm text-white placeholder-slate-600 outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
                  Email / Phone (optional if PIN is unique)
                </label>
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="staff@hotel.com or phone"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-4 py-2.5 text-sm text-white placeholder-slate-600 outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-center text-xs font-bold uppercase tracking-wider text-slate-400">
                  Enter Staff PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="• • • •"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 py-3 text-center font-mono text-2xl tracking-[0.5em] text-emerald-400 placeholder-slate-700 outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => appendPinDigit(digit)}
                    className="rounded-xl border border-slate-800 bg-slate-900/90 py-3 text-lg font-bold text-white transition active:scale-95 hover:bg-slate-800"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPin('')}
                  className="rounded-xl border border-slate-800 bg-slate-950 py-3 text-xs font-bold text-slate-400 hover:text-white"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => appendPinDigit('0')}
                  className="rounded-xl border border-slate-800 bg-slate-900/90 py-3 text-lg font-bold text-white transition active:scale-95 hover:bg-slate-800"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => setPin((p) => p.slice(0, -1))}
                  className="flex items-center justify-center rounded-xl border border-slate-800 bg-slate-950 py-3 text-slate-400 hover:text-white"
                >
                  <Delete className="h-5 w-5" />
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loggingIn}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-emerald-500/25 transition hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50"
          >
            {loggingIn ? 'Signing in...' : 'Sign In to Staff Portal'}
            {!loggingIn && <ArrowRight className="h-4 w-4" />}
          </button>
        </form>

        <div className="mt-5 border-t border-slate-800/80 pt-4 text-center">
          <a
            href="/room-portal"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-400 transition hover:text-cyan-300"
          >
            <Tablet className="h-3.5 w-3.5" />
            Room Tablet Device Login →
          </a>
        </div>
      </div>
    </div>
  );
}
