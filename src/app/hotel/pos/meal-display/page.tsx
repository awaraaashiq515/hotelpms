'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  Coffee,
  Sun,
  Moon,
  RefreshCw,
  Search,
  CheckCircle2,
  Clock,
  Users,
  History,
  RotateCcw,
} from 'lucide-react';
import { useSidebar } from '@/context/sidebar-context';

interface RoomMealData {
  checkInId: string;
  reservationId?: string;
  roomId: string;
  roomNumber: string;
  roomType: string;
  floor: string;
  guestName: string;
  guestMobile?: string;
  mealPlanCode: string;
  mealPlanLabel: string;
  mealsIncluded: string[];
  pax: number;
  mealConsumption?: Record<string, { status: string; markedBy: string; markedAt: string }>;
}

interface MealHistoryEntry {
  id: string;
  checkInId: string;
  roomNumber: string;
  guestName: string;
  mealPlanCode: string;
  mealType: string;
  date: string;
  pax: number;
  markedBy: string;
  markedAt: string;
}

type MealSlot = 'Breakfast' | 'Lunch' | 'Dinner';

function getDefaultMealSlot(): MealSlot {
  const h = new Date().getHours();
  if (h < 11) return 'Breakfast';
  if (h < 16) return 'Lunch';
  return 'Dinner';
}

export default function MealDisplayPage() {
  useSidebar();

  const [rooms, setRooms] = useState<RoomMealData[]>([]);
  const [mealHistory, setMealHistory] = useState<MealHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedMeal, setSelectedMeal] = useState<MealSlot>(getDefaultMealSlot);
  const [viewTab, setViewTab] = useState<'BOARD' | 'HISTORY'>('BOARD');
  const [search, setSearch] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState<Date>(new Date());
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchData = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const res = await fetch('/api/hotel/meal-display');
      if (!res.ok) return;
      const json = await res.json();
      if (json.data) {
        setRooms(json.data.rooms || []);
        setMealHistory(json.data.mealHistory || []);
      }
    } catch (e) {
      console.error('Meal display fetch error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    intervalRef.current = setInterval(() => fetchData(false), 30000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [fetchData]);

  useEffect(() => {
    const t = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const handleToggleMeal = async (room: RoomMealData, mealType: MealSlot, nextStatus: 'SERVED' | 'PENDING') => {
    const key = `${room.checkInId}_${mealType}`;
    setBusyKey(key);
    try {
      const res = await fetch('/api/hotel/meal-display', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checkInId: room.checkInId,
          roomNumber: room.roomNumber,
          guestName: room.guestName,
          mealPlanCode: room.mealPlanCode,
          mealType,
          status: nextStatus,
          pax: room.pax,
        }),
      });
      if (res.ok) {
        await fetchData(false);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const q = search.trim().toLowerCase();
  const eligibleRooms = rooms.filter((r) => {
    if (!r.mealsIncluded.includes(selectedMeal)) return false;
    if (!q) return true;
    return (
      r.roomNumber.toLowerCase().includes(q) ||
      r.guestName.toLowerCase().includes(q) ||
      r.mealPlanCode.toLowerCase().includes(q)
    );
  });

  const pendingRooms = eligibleRooms.filter(
    (r) => r.mealConsumption?.[selectedMeal]?.status !== 'SERVED'
  );
  const servedRooms = eligibleRooms.filter(
    (r) => r.mealConsumption?.[selectedMeal]?.status === 'SERVED'
  );

  const pendingPax = pendingRooms.reduce((sum, r) => sum + (r.pax || 1), 0);
  const servedPax = servedRooms.reduce((sum, r) => sum + (r.pax || 1), 0);

  const mealIcon = (slot: MealSlot) => {
    if (slot === 'Breakfast') return <Coffee size={15} />;
    if (slot === 'Lunch') return <Sun size={15} />;
    return <Moon size={15} />;
  };

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 p-4 sm:p-6 space-y-5 rounded-2xl">
      {/* ── SIMPLE HEADER ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            Guest Meal Board
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            See who is included in today&apos;s meal, who is remaining, and who has already eaten.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono text-slate-300 flex items-center gap-1.5">
            <Clock size={13} className="text-amber-400" />
            <span>
              {currentTime.toLocaleTimeString('en-IN', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </div>

          <button
            type="button"
            onClick={() => fetchData(true)}
            disabled={refreshing}
            className="h-9 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin text-amber-400' : ''} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => setViewTab(viewTab === 'BOARD' ? 'HISTORY' : 'BOARD')}
            className={`h-9 px-3.5 rounded-xl border text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all ${
              viewTab === 'HISTORY'
                ? 'bg-indigo-600 border-indigo-500 text-white'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300'
            }`}
          >
            <History size={14} />
            <span>{viewTab === 'HISTORY' ? 'Back to Meal Board' : `History (${mealHistory.length})`}</span>
          </button>
        </div>
      </div>

      {/* ── MEAL TABS + SEARCH ── */}
      {viewTab === 'BOARD' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {(['Breakfast', 'Lunch', 'Dinner'] as MealSlot[]).map((slot) => {
              const active = selectedMeal === slot;
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setSelectedMeal(slot)}
                  className={`h-10 px-4 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20'
                      : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {mealIcon(slot)}
                  <span>{slot}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search room or guest..."
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-900 border border-slate-800 focus:border-amber-500 focus:outline-none text-xs text-white placeholder:text-slate-500"
            />
          </div>
        </div>
      )}

      {loading ? (
        <div className="min-h-[300px] flex flex-col items-center justify-center gap-3 text-slate-400">
          <div className="w-9 h-9 border-4 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold uppercase tracking-widest">Loading Meal Board...</p>
        </div>
      ) : viewTab === 'HISTORY' ? (
        /* ── SIMPLE HISTORY LIST ── */
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black uppercase tracking-wider text-emerald-400">
              Served Meals History ({mealHistory.length})
            </h2>
          </div>

          {mealHistory.length === 0 ? (
            <div className="p-10 text-center rounded-2xl border border-dashed border-white/10 text-slate-500 text-sm">
              No meals have been marked as served yet.
            </div>
          ) : (
            <div className="space-y-2">
              {mealHistory.map((h) => (
                <div
                  key={h.id}
                  className="p-3.5 rounded-2xl bg-[#0c1424] border border-emerald-500/25 flex items-center justify-between gap-3 flex-wrap"
                >
                  <div className="flex items-center gap-3">
                    <div className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-black text-sm">
                      #{h.roomNumber}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-white">
                        {h.guestName} <span className="text-xs text-slate-400 font-normal">({h.pax} Guests)</span>
                      </p>
                      <p className="text-xs text-slate-400">
                        {h.mealType} • Plan: <strong className="text-slate-200">{h.mealPlanCode}</strong> • Served by{' '}
                        <strong className="text-indigo-300">{h.markedBy}</strong>
                      </p>
                    </div>
                  </div>
                  <div className="text-xs font-semibold text-slate-400">
                    {new Date(h.markedAt).toLocaleString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* ── TWO SIMPLE COLUMNS: YET TO EAT vs ALREADY SERVED ── */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* LEFT: YET TO EAT (REMAINING) */}
          <div className="rounded-2xl bg-[#0b1120] border border-amber-500/30 p-4 space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-white/10">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
                <h2 className="text-sm font-black uppercase tracking-wider text-amber-300">
                  Yet to Eat ({pendingRooms.length} Rooms)
                </h2>
              </div>
              <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-xs font-black text-amber-300 flex items-center gap-1">
                <Users size={12} /> {pendingPax} Guests
              </span>
            </div>

            {pendingRooms.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No remaining guests for {selectedMeal}.
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingRooms.map((room) => {
                  const key = `${room.checkInId}_${selectedMeal}`;
                  const isBusy = busyKey === key;
                  return (
                    <div
                      key={room.checkInId}
                      className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center font-black text-base text-amber-300 shrink-0">
                          {room.roomNumber}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-black text-white truncate">
                            {room.guestName || 'Guest'}
                          </p>
                          <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                            <span className="font-bold text-slate-200">{room.pax} Guests</span>
                            <span>•</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-bold text-indigo-300">
                              {room.mealPlanCode}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleMeal(room, selectedMeal, 'SERVED')}
                        className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50 transition-colors shadow-md shadow-emerald-600/20"
                      >
                        <CheckCircle2 size={15} />
                        <span>{isBusy ? 'Saving...' : 'Mark Served'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT: ALREADY SERVED (EATEN) */}
          <div className="rounded-2xl bg-[#0b1120] border border-emerald-500/30 p-4 space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-white/10">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                <h2 className="text-sm font-black uppercase tracking-wider text-emerald-300">
                  Already Eaten ({servedRooms.length} Rooms)
                </h2>
              </div>
              <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs font-black text-emerald-300 flex items-center gap-1">
                <Users size={12} /> {servedPax} Guests
              </span>
            </div>

            {servedRooms.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Nobody has been marked served for {selectedMeal} yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {servedRooms.map((room) => {
                  const info = room.mealConsumption?.[selectedMeal];
                  const key = `${room.checkInId}_${selectedMeal}`;
                  const isBusy = busyKey === key;
                  return (
                    <div
                      key={room.checkInId}
                      className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-500/25 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center font-black text-base text-emerald-300 shrink-0">
                          {room.roomNumber}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-black text-white truncate">
                            {room.guestName || 'Guest'}
                          </p>
                          <p className="text-xs text-emerald-300/90 mt-0.5">
                            ✓ {room.pax} Guests •{' '}
                            {info?.markedAt
                              ? new Date(info.markedAt).toLocaleTimeString('en-IN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : 'Served'}{' '}
                            {info?.markedBy ? `(${info.markedBy})` : ''}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleMeal(room, selectedMeal, 'PENDING')}
                        title="Undo and move back to Yet to Eat"
                        className="h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw size={13} />
                        <span>Undo</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
