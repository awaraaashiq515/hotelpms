'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { toast, Toaster } from 'sonner';
import {
  Tv,
  ChefHat,
  Wine,
  Monitor,
  Utensils,
  Truck,
  KeyRound,
  LogIn,
  LogOut,
  Maximize2,
  Minimize2,
  RefreshCw,
  LayoutGrid,
  Download,
  Eye,
  EyeOff,
  Building2,
  ChevronRight,
  ChevronLeft,
  Delete,
} from 'lucide-react';
import { DisplayKey, getDisplayByKey } from '@/lib/displays';

interface DisplaySessionUser {
  id: string;
  name: string;
  username: string;
  organizationName: string | null;
  propertyId: string;
  propertyCode: string | null;
  propertyName: string | null;
  assignedDisplays: DisplayKey[];
  defaultDisplay: string | null;
  autoOpen: boolean;
}

function getDisplayIcon(key: DisplayKey) {
  switch (key) {
    case 'KITCHEN_DISPLAY':
    case 'KITCHEN_PORTAL':
      return ChefHat;
    case 'BAR_DISPLAY':
      return Wine;
    case 'MEAL_DISPLAY':
      return Utensils;
    case 'DELIVERY_DISPLAY':
      return Truck;
    case 'MASTER_ORDER_DISPLAY':
      return Tv;
    case 'ORDER_DISPLAY':
    default:
      return Monitor;
  }
}

export default function OrderMintDisplayAppPage() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [user, setUser] = useState<DisplaySessionUser | null>(null);
  const [activeDisplayKey, setActiveDisplayKey] = useState<DisplayKey | null>(null);

  // Login form state
  const [loginMode, setLoginMode] = useState<'PASSWORD' | 'PIN'>('PASSWORD');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);

  // App UI controls
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [nowTime, setNowTime] = useState('');

  useEffect(() => {
    const updateClock = () => {
      setNowTime(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 15000);
    return () => clearInterval(timer);
  }, []);

  // Listen for PWA install prompt
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Track fullscreen changes
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const checkSession = useCallback(async () => {
    try {
      setCheckingSession(true);
      const res = await fetch('/api/ordermint-display/auth');
      const data = await res.json();
      if (data.success && data.data?.authenticated && data.data?.user) {
        const loggedUser: DisplaySessionUser = data.data.user;
        setUser(loggedUser);
        if (loggedUser.autoOpen && loggedUser.assignedDisplays?.length > 0) {
          const preferred =
            loggedUser.defaultDisplay &&
            loggedUser.assignedDisplays.includes(loggedUser.defaultDisplay as DisplayKey)
              ? (loggedUser.defaultDisplay as DisplayKey)
              : loggedUser.assignedDisplays[0];
          setActiveDisplayKey(preferred);
        }
      } else {
        setUser(null);
        setActiveDisplayKey(null);
      }
    } catch {
      setUser(null);
    } finally {
      setCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const result = await installPrompt.userChoice;
    if (result.outcome === 'accepted') {
      toast.success('OrderMint Display installed!');
      setInstallPrompt(null);
    }
  };

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (loginMode === 'PASSWORD' && (!username.trim() || !password)) {
      toast.error('Enter your username and password');
      return;
    }
    if (loginMode === 'PIN' && pin.trim().length < 4) {
      toast.error('Enter your 4-6 digit Quick PIN');
      return;
    }

    try {
      setLoggingIn(true);
      const body =
        loginMode === 'PASSWORD'
          ? { username: username.trim(), password }
          : { username: username.trim() || undefined, pin: pin.trim() };

      const res = await fetch('/api/ordermint-display/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.message || 'Login failed');
        return;
      }

      const loggedUser: DisplaySessionUser = data.data.user;
      setUser(loggedUser);
      setPassword('');
      setPin('');
      toast.success(`Welcome to OrderMint Display, ${loggedUser.name}`);

      if (loggedUser.autoOpen && loggedUser.assignedDisplays?.length > 0) {
        const preferred =
          loggedUser.defaultDisplay &&
          loggedUser.assignedDisplays.includes(loggedUser.defaultDisplay as DisplayKey)
            ? (loggedUser.defaultDisplay as DisplayKey)
            : loggedUser.assignedDisplays[0];
        setActiveDisplayKey(preferred);
      }
    } catch {
      toast.error('Network error while logging in');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/ordermint-display/auth', { method: 'DELETE' });
    } catch {}
    setUser(null);
    setActiveDisplayKey(null);
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    toast.success('Logged out');
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {
        toast.error('Fullscreen blocked by browser');
      });
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const appendPinDigit = (digit: string) => {
    if (pin.length < 6) {
      setPin((prev) => prev + digit);
    }
  };

  if (checkingSession) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#070b14]">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-amber-600 shadow-lg shadow-orange-500/25">
          <Tv className="h-7 w-7 text-white animate-pulse" />
        </div>
        <p className="mt-4 text-xs font-bold uppercase tracking-widest text-orange-400">
          Starting OrderMint Display...
        </p>
      </div>
    );
  }

  // ── 1. ACTIVE DISPLAY FULLSCREEN VIEW ───────────────────────────────────────
  if (user && activeDisplayKey) {
    const activeDef = getDisplayByKey(activeDisplayKey);
    const displayUrl = activeDef ? activeDef.getPath(user.propertyCode) : '/order-display';

    return (
      <div className="relative h-screen w-screen overflow-hidden bg-black">
        <Toaster theme="dark" position="top-center" richColors />

        <iframe
          key={`${activeDisplayKey}-${iframeKey}`}
          src={displayUrl}
          title={activeDef?.label || 'OrderMint Display'}
          className="h-full w-full border-0"
          allow="autoplay; fullscreen"
        />

        {/* Floating OrderMint Display Control Pill */}
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-1.5 rounded-2xl border border-slate-700/80 bg-[#0b101d]/90 p-1.5 shadow-2xl backdrop-blur-xl">
          {!controlsCollapsed && (
            <>
              <div className="hidden items-center gap-2 px-2.5 sm:flex">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs font-bold text-white">{activeDef?.shortLabel}</span>
                <span className="text-[11px] text-slate-400">• {user.name}</span>
              </div>

              {user.assignedDisplays.length > 1 && (
                <button
                  onClick={() => setActiveDisplayKey(null)}
                  className="flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
                  title="Switch Display"
                >
                  <LayoutGrid className="h-3.5 w-3.5 text-orange-400" />
                  <span className="hidden sm:inline">Switch</span>
                </button>
              )}

              <button
                onClick={() => setIframeKey((k) => k + 1)}
                className="rounded-xl bg-slate-800 p-2 text-slate-300 transition hover:bg-slate-700 hover:text-white"
                title="Refresh Display"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>

              <button
                onClick={toggleFullscreen}
                className="rounded-xl bg-slate-800 p-2 text-slate-300 transition hover:bg-slate-700 hover:text-white"
                title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                onClick={handleLogout}
                className="flex items-center gap-1 rounded-xl bg-rose-500/15 px-2.5 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/25"
                title="Logout"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Exit</span>
              </button>
            </>
          )}

          <button
            onClick={() => setControlsCollapsed((c) => !c)}
            className="rounded-xl bg-slate-900 p-2 text-slate-400 transition hover:text-white"
            title={controlsCollapsed ? 'Show Controls' : 'Minimize Controls'}
          >
            {controlsCollapsed ? (
              <ChevronLeft className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>
    );
  }

  // ── 2. DISPLAY LAUNCHER HUB (WHEN LOGGED IN & PICKING A DISPLAY) ────────────
  if (user) {
    return (
      <div className="min-h-screen bg-[#070b14] text-slate-100">
        <Toaster theme="dark" position="top-right" richColors />

        <header className="border-b border-slate-800/80 bg-[#0b101d]/90 px-6 py-4 backdrop-blur-xl">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src="/ordermint-display-192.png"
                alt="OrderMint Display"
                className="h-11 w-11 rounded-xl object-cover shadow-lg shadow-orange-500/25 border border-orange-500/25"
              />
              <div>
                <h1 className="text-lg font-black tracking-tight text-white">
                  OrderMint Display
                </h1>
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="font-semibold text-orange-400">{user.name}</span>
                  {user.propertyName && (
                    <>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="h-3 w-3" />
                        {user.propertyName} ({user.propertyCode})
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {nowTime && (
                <span className="hidden rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2 font-mono text-xs font-bold text-slate-200 sm:inline-block">
                  {nowTime}
                </span>
              )}
              {installPrompt && (
                <button
                  onClick={handleInstallApp}
                  className="flex items-center gap-2 rounded-xl border border-orange-500/30 bg-orange-500/10 px-3.5 py-2 text-xs font-bold text-orange-300 transition hover:bg-orange-500/20"
                >
                  <Download className="h-3.5 w-3.5" />
                  Install App
                </button>
              )}
              <button
                onClick={toggleFullscreen}
                className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                Fullscreen
              </button>
              <button
                onClick={handleLogout}
                className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20"
              >
                <LogOut className="h-3.5 w-3.5" />
                Logout
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-6 py-10">
          <div className="mb-8">
            <h2 className="text-2xl font-black text-white">Select Your Display</h2>
            <p className="mt-1 text-sm text-slate-400">
              Tap any assigned display below to launch it in fullscreen mode.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {user.assignedDisplays.map((key) => {
              const def = getDisplayByKey(key);
              if (!def) return null;
              const Icon = getDisplayIcon(key);
              return (
                <button
                  key={key}
                  onClick={() => setActiveDisplayKey(key)}
                  className="group flex flex-col justify-between rounded-3xl border border-slate-800 bg-[#0d1424] p-6 text-left transition hover:-translate-y-0.5 hover:border-orange-500/60 hover:bg-[#111a2e] hover:shadow-2xl hover:shadow-orange-500/10"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <div
                        className="flex h-14 w-14 items-center justify-center rounded-2xl"
                        style={{
                          backgroundColor: `${def.accentColor}20`,
                          color: def.accentColor,
                        }}
                      >
                        <Icon className="h-7 w-7" />
                      </div>
                      <span
                        className="rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider"
                        style={{
                          backgroundColor: `${def.accentColor}20`,
                          color: def.accentColor,
                        }}
                      >
                        {def.badgeText}
                      </span>
                    </div>

                    <h3 className="mt-5 text-xl font-extrabold text-white group-hover:text-orange-300">
                      {def.label}
                    </h3>
                    <p className="mt-1.5 text-sm text-slate-400">{def.description}</p>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-slate-800/80 pt-4 text-xs font-bold text-orange-400">
                    <span>Launch Display</span>
                    <ChevronRight className="h-4 w-4 transition group-hover:translate-x-1" />
                  </div>
                </button>
              );
            })}
          </div>
        </main>
      </div>
    );
  }

  // ── 3. ORDERMINT DISPLAY LOGIN SCREEN ───────────────────────────────────────
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#060913] px-4 py-10">
      <Toaster theme="dark" position="top-center" richColors />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-orange-500/15 blur-3xl" />

      {nowTime && (
        <div className="fixed right-5 top-5 rounded-xl border border-slate-800/80 bg-[#0b1120]/80 px-3.5 py-2 font-mono text-xs font-bold text-slate-300 backdrop-blur">
          {nowTime}
        </div>
      )}

      <div className="relative w-full max-w-md rounded-3xl border border-slate-800/90 bg-[#0b1120]/95 p-7 shadow-2xl backdrop-blur-xl">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <img
            src="/ordermint-display-192.png"
            alt="OrderMint Display"
            className="h-16 w-16 rounded-2xl object-cover shadow-xl shadow-orange-500/25 border border-orange-500/25"
          />
          <h1 className="mt-4 text-2xl font-black tracking-tight text-white">
            OrderMint Display
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Sign in to open your Kitchen, Bar, Meal or Order TV display
          </p>

          {installPrompt && (
            <button
              onClick={handleInstallApp}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-orange-500/30 bg-orange-500/10 px-3.5 py-1.5 text-xs font-bold text-orange-300 transition hover:bg-orange-500/20"
            >
              <Download className="h-3.5 w-3.5" />
              Install OrderMint Display App
            </button>
          )}
        </div>

        {/* Mode Switcher */}
        <div className="mt-6 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-800 bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => setLoginMode('PASSWORD')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
              loginMode === 'PASSWORD'
                ? 'bg-orange-500 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            Username &amp; Password
          </button>
          <button
            type="button"
            onClick={() => setLoginMode('PIN')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
              loginMode === 'PIN'
                ? 'bg-orange-500 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Quick PIN
          </button>
        </div>

        <form onSubmit={handleLogin} className="mt-5 space-y-4">
          {loginMode === 'PASSWORD' ? (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
                  Display Username
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. kitchen1"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 font-mono text-sm text-white placeholder-slate-600 outline-none focus:border-orange-500"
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
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 pr-11 text-sm text-white placeholder-slate-600 outline-none focus:border-orange-500"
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
                  Username (optional if PIN is unique)
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. kitchen1"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-4 py-2.5 font-mono text-sm text-white placeholder-slate-600 outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-center text-xs font-bold uppercase tracking-wider text-slate-400">
                  Enter Quick PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="• • • •"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 py-3 text-center font-mono text-2xl tracking-[0.5em] text-orange-400 placeholder-slate-700 outline-none focus:border-orange-500"
                />
              </div>

              {/* Touch Keypad */}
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
            className="w-full rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-orange-500/25 transition hover:from-orange-400 hover:to-amber-400 disabled:opacity-50"
          >
            {loggingIn ? 'Signing in...' : 'Open My Display'}
          </button>
        </form>
      </div>
    </div>
  );
}
