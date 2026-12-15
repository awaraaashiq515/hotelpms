'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { toast, Toaster } from 'sonner';
import {
  Tv,
  Plus,
  Search,
  Edit3,
  Trash2,
  Copy,
  ExternalLink,
  ArrowLeft,
  ShieldCheck,
  KeyRound,
  Monitor,
  ChefHat,
  Wine,
  Utensils,
  Truck,
  CheckCircle2,
  XCircle,
  Power,
  X,
  Eye,
  EyeOff,
  Sparkles,
  Building2,
  Clock,
  AlertTriangle,
  Wand2,
  SlidersHorizontal,
  Smartphone,
} from 'lucide-react';
import { DISPLAY_REGISTRY, DisplayKey, getDisplayByKey } from '@/lib/displays';

interface PropertyOption {
  id: string;
  name: string;
  code: string;
  type: string;
}

interface DisplayUserRecord {
  id: string;
  name: string;
  username: string;
  pin: string | null;
  propertyId: string;
  property?: PropertyOption;
  assignedDisplays: DisplayKey[];
  defaultDisplay: string | null;
  autoOpen: boolean;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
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

export default function DisplayUsersManager() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [displayUsers, setDisplayUsers] = useState<DisplayUserRecord[]>([]);
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [search, setSearch] = useState('');
  const [filterDisplay, setFilterDisplay] = useState<string>('ALL');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<DisplayUserRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Form fields
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [propertyId, setPropertyId] = useState('');
  const [assignedDisplays, setAssignedDisplays] = useState<DisplayKey[]>(['KITCHEN_DISPLAY']);
  const [defaultDisplay, setDefaultDisplay] = useState<string>('KITCHEN_DISPLAY');
  const [autoOpen, setAutoOpen] = useState(true);
  const [isActive, setIsActive] = useState(true);

  const fetchDisplayUsers = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const res = await fetch('/api/display-users');
      if (res.status === 401) {
        router.push('/login');
        return;
      }
      const data = await res.json();
      if (res.ok && data.success) {
        setDisplayUsers(data.data.displayUsers || []);
        setProperties(data.data.properties || []);
      } else {
        const msg = data.message || 'Failed to load display users';
        setLoadError(msg);
        toast.error(msg);
      }
    } catch {
      setLoadError('Network error while loading display users');
      toast.error('Network error while loading display users');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetchDisplayUsers();
  }, [fetchDisplayUsers]);

  const openCreateModal = () => {
    setEditingUser(null);
    setName('');
    setUsername('');
    setPassword('');
    setPin('');
    setPropertyId(properties[0]?.id || '');
    setAssignedDisplays(['KITCHEN_DISPLAY']);
    setDefaultDisplay('KITCHEN_DISPLAY');
    setAutoOpen(true);
    setIsActive(true);
    setShowPassword(false);
    setModalOpen(true);
  };

  const openEditModal = (user: DisplayUserRecord) => {
    setEditingUser(user);
    setName(user.name);
    setUsername(user.username);
    setPassword('');
    setPin(user.pin || '');
    setPropertyId(user.propertyId);
    setAssignedDisplays(user.assignedDisplays || []);
    setDefaultDisplay(user.defaultDisplay || user.assignedDisplays?.[0] || '');
    setAutoOpen(user.autoOpen);
    setIsActive(user.isActive);
    setShowPassword(false);
    setModalOpen(true);
  };

  const generateRandomPin = () => {
    const randomPin = String(Math.floor(1000 + Math.random() * 9000));
    setPin(randomPin);
  };

  const generateRandomPassword = () => {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let pass = '';
    for (let i = 0; i < 8; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setPassword(pass);
    setShowPassword(true);
  };

  const toggleDisplaySelection = (key: DisplayKey) => {
    setAssignedDisplays((prev) => {
      const exists = prev.includes(key);
      const next = exists ? prev.filter((k) => k !== key) : [...prev, key];
      if (next.length > 0 && !next.includes(defaultDisplay as DisplayKey)) {
        setDefaultDisplay(next[0]);
      }
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !username.trim()) {
      toast.error('Please enter Display Name and Username');
      return;
    }
    if (!editingUser && password.trim().length < 4) {
      toast.error('Password must be at least 4 characters');
      return;
    }
    if (assignedDisplays.length === 0) {
      toast.error('Select at least one display for this user');
      return;
    }
    if (pin && !/^\d{4,6}$/.test(pin.trim())) {
      toast.error('Quick PIN must be 4 to 6 digits');
      return;
    }

    try {
      setSaving(true);
      const payload: any = {
        name: name.trim(),
        username: username.trim().toLowerCase(),
        pin: pin.trim() || null,
        propertyId: propertyId || properties[0]?.id,
        assignedDisplays,
        defaultDisplay: defaultDisplay || assignedDisplays[0],
        autoOpen,
        isActive,
      };
      if (password.trim()) {
        payload.password = password.trim();
      }

      const url = editingUser ? `/api/display-users/${editingUser.id}` : '/api/display-users';
      const method = editingUser ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.message || 'Failed to save display user');
        return;
      }

      toast.success(editingUser ? 'Display user updated!' : 'Display user created!');
      setModalOpen(false);
      fetchDisplayUsers();
    } catch {
      toast.error('Failed to save display user');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (user: DisplayUserRecord) => {
    try {
      const res = await fetch(`/api/display-users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !user.isActive }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`${user.name} ${!user.isActive ? 'enabled' : 'disabled'}`);
        setDisplayUsers((prev) =>
          prev.map((u) => (u.id === user.id ? { ...u, isActive: !user.isActive } : u))
        );
      } else {
        toast.error(data.message || 'Failed to update status');
      }
    } catch {
      toast.error('Failed to update status');
    }
  };

  const handleDelete = async (user: DisplayUserRecord) => {
    if (!confirm(`Delete display user "${user.name}" (@${user.username})?`)) return;
    try {
      const res = await fetch(`/api/display-users/${user.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        toast.success('Display user deleted');
        setDisplayUsers((prev) => prev.filter((u) => u.id !== user.id));
      } else {
        toast.error(data.message || 'Failed to delete');
      }
    } catch {
      toast.error('Failed to delete');
    }
  };

  const copyAppLink = () => {
    const url = `${window.location.origin}/ordermint-display`;
    navigator.clipboard.writeText(url);
    toast.success('OrderMint Display App URL copied!');
  };

  const filteredUsers = useMemo(() => {
    return displayUsers.filter((u) => {
      const matchesSearch =
        !search.trim() ||
        u.name.toLowerCase().includes(search.toLowerCase()) ||
        u.username.toLowerCase().includes(search.toLowerCase()) ||
        (u.property?.name || '').toLowerCase().includes(search.toLowerCase());

      const matchesDisplay =
        filterDisplay === 'ALL' || u.assignedDisplays.includes(filterDisplay as DisplayKey);

      return matchesSearch && matchesDisplay;
    });
  }, [displayUsers, search, filterDisplay]);

  const stats = useMemo(() => {
    const active = displayUsers.filter((u) => u.isActive).length;
    const kitchenCount = displayUsers.filter(
      (u) =>
        u.assignedDisplays.includes('KITCHEN_DISPLAY') ||
        u.assignedDisplays.includes('KITCHEN_PORTAL') ||
        u.assignedDisplays.includes('BAR_DISPLAY')
    ).length;
    const customerCount = displayUsers.filter(
      (u) =>
        u.assignedDisplays.includes('ORDER_DISPLAY') ||
        u.assignedDisplays.includes('MASTER_ORDER_DISPLAY')
    ).length;
    return { total: displayUsers.length, active, kitchenCount, customerCount };
  }, [displayUsers]);

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100 selection:bg-orange-500/30">
      <Toaster theme="dark" position="top-right" richColors />

      {/* Subtle Ambient Glow */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-gradient-to-b from-orange-500/[0.06] via-amber-500/[0.02] to-transparent" />

      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090e1a]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3.5">
            <button
              onClick={() => router.push('/hotel')}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/90 text-slate-300 transition hover:border-slate-700 hover:bg-slate-800 hover:text-white"
              title="Back to Hotel Dashboard"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 via-amber-500 to-orange-600 shadow-lg shadow-orange-500/25">
              <Tv className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg font-black tracking-tight text-white sm:text-xl">
                  Display Users Manager
                </h1>
                <span className="rounded-full border border-orange-500/30 bg-orange-500/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-orange-300">
                  OrderMint Display
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Create dedicated screen logins for Kitchen, Bar, Meal &amp; Order TVs
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={copyAppLink}
              className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-slate-700 hover:bg-slate-800"
            >
              <Copy className="h-3.5 w-3.5 text-slate-400" />
              Copy App URL
            </button>
            <a
              href="/ordermint-display"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/20"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Launch OrderMint Display
            </a>
            <button
              onClick={openCreateModal}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-4 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-orange-500/25 transition hover:from-orange-400 hover:to-amber-400 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" />
              Create Display User
            </button>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {loadError && (
          <div className="mb-6 flex items-center justify-between gap-4 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3.5 text-xs text-rose-200">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{loadError}</span>
            </div>
            <button
              onClick={fetchDisplayUsers}
              className="rounded-lg bg-rose-500/20 px-3 py-1.5 font-bold text-rose-200 hover:bg-rose-500/30"
            >
              Retry
            </button>
          </div>
        )}

        {/* OrderMint Display App Banner */}
        <div className="mb-6 flex flex-col justify-between gap-4 rounded-2xl border border-orange-500/20 bg-gradient-to-r from-[#12182b] via-[#0e1424] to-[#13192b] p-4 sm:flex-row sm:items-center sm:px-6">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-orange-500/30 bg-orange-500/15 text-orange-400">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                Standalone App: <span className="text-orange-400">OrderMint Display</span>
              </h2>
              <p className="text-xs text-slate-400">
                Open <span className="font-mono text-slate-300">/ordermint-display</span> on any Kitchen TV, Bar Tablet, or Lobby Screen &amp; install it as a dedicated app.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={copyAppLink}
              className="rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              Copy Link
            </button>
            <a
              href="/ordermint-display"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl bg-orange-500/15 border border-orange-500/30 px-3.5 py-2 text-xs font-bold text-orange-300 hover:bg-orange-500/25"
            >
              Open App →
            </a>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="mb-6 grid grid-cols-2 gap-3.5 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-400">Total Display Users</p>
              <Tv className="h-4 w-4 text-slate-500" />
            </div>
            <p className="mt-2 text-2xl font-black text-white">{stats.total}</p>
          </div>
          <div className="rounded-2xl border border-emerald-500/20 bg-[#0b1120] p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-400">Active Screens</p>
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 text-2xl font-black text-emerald-400">{stats.active}</p>
          </div>
          <div className="rounded-2xl border border-orange-500/20 bg-[#0b1120] p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-400">Kitchen &amp; Bar</p>
              <ChefHat className="h-4 w-4 text-orange-400" />
            </div>
            <p className="mt-2 text-2xl font-black text-orange-400">{stats.kitchenCount}</p>
          </div>
          <div className="rounded-2xl border border-blue-500/20 bg-[#0b1120] p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-400">Master / Order TV</p>
              <Monitor className="h-4 w-4 text-blue-400" />
            </div>
            <p className="mt-2 text-2xl font-black text-blue-400">{stats.customerCount}</p>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-slate-800/80 bg-[#0b1120] p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search display name, username or property..."
              className="w-full rounded-xl border border-slate-800 bg-[#060913] py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 outline-none transition focus:border-orange-500/60"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <SlidersHorizontal className="mr-1 h-3.5 w-3.5 text-slate-500 hidden sm:block" />
            <button
              onClick={() => setFilterDisplay('ALL')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                filterDisplay === 'ALL'
                  ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/20'
                  : 'border border-slate-800 bg-[#060913] text-slate-400 hover:text-white'
              }`}
            >
              All
            </button>
            {DISPLAY_REGISTRY.map((d) => (
              <button
                key={d.key}
                onClick={() => setFilterDisplay(d.key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  filterDisplay === d.key
                    ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/20'
                    : 'border border-slate-800 bg-[#060913] text-slate-400 hover:text-white'
                }`}
              >
                {d.shortLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Users List */}
        {loading ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-slate-800/80 bg-[#0b1120] py-24">
            <div className="h-11 w-11 animate-spin rounded-full border-4 border-orange-500/20 border-t-orange-500" />
            <p className="mt-4 text-xs font-bold uppercase tracking-widest text-slate-400">
              Loading display users...
            </p>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-800 bg-[#0b1120]/70 px-6 py-20 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-orange-500/20 bg-orange-500/10 text-orange-400">
              <Tv className="h-8 w-8" />
            </div>
            <h2 className="mt-4 text-lg font-extrabold text-white">No Display Users Found</h2>
            <p className="mt-1.5 max-w-md text-sm text-slate-400">
              Create dedicated users for your Kitchen Display, Bar Display, Master Display, or Lobby Order TV so they can sign into{' '}
              <span className="font-semibold text-orange-400">OrderMint Display</span> and open only their assigned screens.
            </p>
            <button
              onClick={openCreateModal}
              className="mt-6 flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-orange-500/25 transition hover:from-orange-400 hover:to-amber-400"
            >
              <Plus className="h-4 w-4" />
              Create First Display User
            </button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredUsers.map((user) => {
              const primaryDef = getDisplayByKey(user.defaultDisplay || user.assignedDisplays[0] || 'KITCHEN_DISPLAY');
              const PrimaryIcon = getDisplayIcon((user.defaultDisplay || user.assignedDisplays[0] || 'KITCHEN_DISPLAY') as DisplayKey);

              return (
                <div
                  key={user.id}
                  className={`group relative flex flex-col justify-between rounded-3xl border p-5 transition-all duration-200 ${
                    user.isActive
                      ? 'border-slate-800/90 bg-[#0b1120] hover:border-slate-700 hover:bg-[#0e1629] hover:shadow-xl hover:shadow-black/30'
                      : 'border-slate-800/40 bg-[#080c17] opacity-65'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/5"
                          style={{
                            backgroundColor: `${primaryDef?.accentColor || '#f97316'}18`,
                            color: primaryDef?.accentColor || '#f97316',
                          }}
                        >
                          <PrimaryIcon className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-base font-extrabold text-white leading-tight">{user.name}</h3>
                            {user.isActive ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400 border border-emerald-500/20">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-400 border border-rose-500/20">
                                <XCircle className="h-3 w-3" /> Disabled
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 font-mono text-xs font-semibold text-orange-400">@{user.username}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleToggleActive(user)}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
                          title={user.isActive ? 'Disable user' : 'Enable user'}
                        >
                          <Power className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => openEditModal(user)}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
                          title="Edit user"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(user)}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-400"
                          title="Delete user"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Property & PIN info */}
                    <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      {user.property && (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#060913] px-2.5 py-1">
                          <Building2 className="h-3 w-3 text-slate-400" />
                          {user.property.name} ({user.property.code})
                        </span>
                      )}
                      {user.pin && (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/20 bg-amber-500/10 px-2.5 py-1 font-mono font-bold text-amber-300">
                          <KeyRound className="h-3 w-3" />
                          PIN: {user.pin}
                        </span>
                      )}
                    </div>

                    {/* Assigned Displays */}
                    <div className="mt-4">
                      <p className="mb-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                        Assigned Displays ({user.assignedDisplays.length})
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {user.assignedDisplays.map((key) => {
                          const def = getDisplayByKey(key);
                          if (!def) return null;
                          const Icon = getDisplayIcon(key);
                          const isDefault = user.defaultDisplay === key;
                          return (
                            <span
                              key={key}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#060913] px-2.5 py-1 text-xs font-semibold text-slate-200"
                            >
                              <Icon className="h-3.5 w-3.5" style={{ color: def.accentColor }} />
                              {def.shortLabel}
                              {isDefault && user.autoOpen && (
                                <span className="rounded bg-orange-500/20 px-1.5 py-0.5 text-[9px] font-extrabold text-orange-300">
                                  AUTO
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Footer */}
                  <div className="mt-5 flex items-center justify-between border-t border-slate-800/80 pt-3.5 text-[11px] text-slate-500">
                    <span className="flex items-center gap-1.5">
                      <Clock className="h-3 w-3" />
                      {user.lastLoginAt
                        ? `Last login: ${new Date(user.lastLoginAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}`
                        : 'Never logged in'}
                    </span>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(
                          `OrderMint Display App: ${window.location.origin}/ordermint-display\nUsername: ${user.username}${user.pin ? `\nPIN: ${user.pin}` : ''}`
                        );
                        toast.success('Login details copied!');
                      }}
                      className="inline-flex items-center gap-1 font-bold text-orange-400 transition hover:text-orange-300"
                    >
                      <Copy className="h-3 w-3" />
                      Copy Login
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-800 bg-[#0b1120] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500/20 to-amber-500/10 text-orange-400 border border-orange-500/25">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-extrabold text-white">
                    {editingUser ? 'Edit Display User' : 'Create Display User'}
                  </h2>
                  <p className="text-xs text-slate-400">
                    Isolated screen login for OrderMint Display
                  </p>
                </div>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-5">
              {/* Step 1: Credentials */}
              <div className="rounded-2xl border border-slate-800/80 bg-[#060913]/80 p-4 space-y-4">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-orange-400">
                  1. Screen Identity &amp; Login
                </p>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-300">
                      Display / Screen Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Main Kitchen TV"
                      className="w-full rounded-xl border border-slate-800 bg-[#0b1120] px-3.5 py-2.5 text-sm text-white placeholder-slate-600 outline-none focus:border-orange-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-300">
                      Login Username *
                    </label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                      placeholder="e.g. kitchen1"
                      className="w-full rounded-xl border border-slate-800 bg-[#0b1120] px-3.5 py-2.5 font-mono text-sm text-white placeholder-slate-600 outline-none focus:border-orange-500"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-300">
                        {editingUser ? 'New Password (optional)' : 'Password *'}
                      </label>
                      <button
                        type="button"
                        onClick={generateRandomPassword}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-400 hover:text-orange-300"
                      >
                        <Wand2 className="h-3 w-3" /> Generate
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required={!editingUser}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={editingUser ? 'Leave blank to keep current' : 'Min 4 characters'}
                        className="w-full rounded-xl border border-slate-800 bg-[#0b1120] px-3.5 py-2.5 pr-10 text-sm text-white placeholder-slate-600 outline-none focus:border-orange-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-300">Quick PIN</label>
                      <button
                        type="button"
                        onClick={generateRandomPin}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-400 hover:text-amber-300"
                      >
                        <Wand2 className="h-3 w-3" /> Auto
                      </button>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={pin}
                      onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="4-6 digits"
                      className="w-full rounded-xl border border-slate-800 bg-[#0b1120] px-3.5 py-2.5 font-mono text-sm text-white placeholder-slate-600 outline-none focus:border-orange-500"
                    />
                  </div>
                </div>

                {properties.length > 0 && (
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-300">
                      Property
                    </label>
                    <select
                      value={propertyId}
                      onChange={(e) => setPropertyId(e.target.value)}
                      className="w-full rounded-xl border border-slate-800 bg-[#0b1120] px-3.5 py-2.5 text-sm text-white outline-none focus:border-orange-500"
                    >
                      {properties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.code}) — {p.type}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Step 2: Display Selection Grid */}
              <div className="rounded-2xl border border-slate-800/80 bg-[#060913]/80 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-orange-400">
                    2. Allowed Displays ({assignedDisplays.length} selected)
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (assignedDisplays.length === DISPLAY_REGISTRY.length) {
                        setAssignedDisplays(['KITCHEN_DISPLAY']);
                        setDefaultDisplay('KITCHEN_DISPLAY');
                      } else {
                        setAssignedDisplays(DISPLAY_REGISTRY.map((d) => d.key));
                      }
                    }}
                    className="text-xs font-semibold text-orange-400 hover:text-orange-300"
                  >
                    {assignedDisplays.length === DISPLAY_REGISTRY.length
                      ? 'Reset to Kitchen Only'
                      : 'Select All Displays'}
                  </button>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  {DISPLAY_REGISTRY.map((d) => {
                    const selected = assignedDisplays.includes(d.key);
                    const Icon = getDisplayIcon(d.key);
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => toggleDisplaySelection(d.key)}
                        className={`flex items-start gap-3 rounded-xl border p-3 text-left transition ${
                          selected
                            ? 'border-orange-500/70 bg-orange-500/10 shadow-sm shadow-orange-500/10'
                            : 'border-slate-800 bg-[#0b1120] hover:border-slate-700'
                        }`}
                      >
                        <div
                          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                          style={{
                            backgroundColor: `${d.accentColor}20`,
                            color: d.accentColor,
                          }}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-white">{d.label}</span>
                            <span
                              className={`flex h-4 w-4 items-center justify-center rounded-full border text-[10px] ${
                                selected
                                  ? 'border-orange-500 bg-orange-500 text-white'
                                  : 'border-slate-600'
                              }`}
                            >
                              {selected ? '✓' : ''}
                            </span>
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">
                            {d.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 3: Default & Auto-open options */}
              <div className="grid gap-4 rounded-2xl border border-slate-800/80 bg-[#060913]/80 p-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-300">
                    Default Display on Login
                  </label>
                  <select
                    value={defaultDisplay}
                    onChange={(e) => setDefaultDisplay(e.target.value)}
                    disabled={assignedDisplays.length === 0}
                    className="w-full rounded-xl border border-slate-800 bg-[#0b1120] px-3 py-2 text-xs text-white outline-none focus:border-orange-500"
                  >
                    {assignedDisplays.map((key) => {
                      const def = getDisplayByKey(key);
                      return (
                        <option key={key} value={key}>
                          {def?.label || key}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="flex flex-col justify-center gap-2.5">
                  <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-200">
                    <input
                      type="checkbox"
                      checked={autoOpen}
                      onChange={(e) => setAutoOpen(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-700 bg-slate-900 accent-orange-500"
                    />
                    <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                    Auto-open default display on login
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-200">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-700 bg-slate-900 accent-emerald-500"
                    />
                    Account Active
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-6 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-orange-500/25 transition hover:from-orange-400 hover:to-amber-400 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingUser ? 'Save Changes' : 'Create Display User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
