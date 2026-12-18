'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import {
  BedDouble,
  Search,
  X,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  User,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

interface SimpleRoomItem {
  id: string;
  roomNumber: string;
  floor: number;
  status: string;
  roomTypeName?: string;
  activeGuest?: {
    reservationId?: string;
    bookingNo?: string;
    guestName?: string;
  } | null;
}

export default function PropertyRoomOrdersPage() {
  const router = useRouter();
  const params = useParams();
  const propertyCode = params?.propertyCode as string | undefined;
  const basePath = propertyCode ? `/${propertyCode}` : '';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rooms, setRooms] = useState<SimpleRoomItem[]>([]);
  const [floors, setFloors] = useState<number[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFloor, setSelectedFloor] = useState<number | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OCCUPIED' | 'AVAILABLE'>('ALL');

  const loadRooms = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);

    try {
      const res = await fetch('/api/hotel/rooms/board');
      const data = await res.json();

      if (data?.success && Array.isArray(data.data?.rooms)) {
        const list: SimpleRoomItem[] = data.data.rooms;
        setRooms(list);
        if (Array.isArray(data.data.floors) && data.data.floors.length > 0) {
          setFloors(data.data.floors);
        } else {
          const uniqueFloors = Array.from(
            new Set(list.map((r) => r.floor || 1))
          ).sort((a, b) => a - b);
          setFloors(uniqueFloors);
        }
      }
    } catch (err) {
      console.error('Failed to load rooms:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadRooms();
  }, []);

  const filteredRooms = useMemo(() => {
    return rooms.filter((room) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchNumber = room.roomNumber.toLowerCase().includes(q);
        const matchGuest = room.activeGuest?.guestName?.toLowerCase().includes(q) || false;
        const matchType = room.roomTypeName?.toLowerCase().includes(q) || false;
        if (!matchNumber && !matchGuest && !matchType) return false;
      }

      const isOccupied = room.status === 'OCCUPIED' || Boolean(room.activeGuest);
      if (statusFilter === 'OCCUPIED' && !isOccupied) return false;
      if (statusFilter === 'AVAILABLE' && isOccupied) return false;

      if (selectedFloor !== 'ALL' && room.floor !== selectedFloor) return false;

      return true;
    });
  }, [rooms, searchQuery, statusFilter, selectedFloor]);

  const handleSelectRoom = (room: SimpleRoomItem) => {
    const guestParam = room.activeGuest?.guestName
      ? `&guestName=${encodeURIComponent(room.activeGuest.guestName)}`
      : '';
    const bookingParam = room.activeGuest?.reservationId
      ? `&bookingId=${encodeURIComponent(room.activeGuest.reservationId)}`
      : '';
    const targetUrl = `${basePath}/billing?type=ROOM_SERVICE&room=${encodeURIComponent(
      room.roomNumber
    )}&roomId=${encodeURIComponent(room.id)}${guestParam}${bookingParam}`;
    router.push(targetUrl);
  };

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 p-3 sm:p-5 md:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <Link
            href={basePath ? `${basePath}/operations` : '/operations'}
            className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 flex items-center justify-center text-slate-300 hover:text-white transition shrink-0"
            title="Back to Operations"
          >
            <ArrowLeft size={16} />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
                <BedDouble size={17} />
              </div>
              <h1 className="text-lg sm:text-xl font-black text-white tracking-tight">
                Select Room for Order
              </h1>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Tap any room below to open POS billing with that room selected.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => loadRooms(true)}
          disabled={refreshing || loading}
          className="h-9 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-xs font-bold flex items-center gap-2 transition self-start sm:self-auto cursor-pointer disabled:opacity-50"
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin text-amber-400' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Search & Filters */}
      <div className="p-3 rounded-2xl bg-[#0b1120] border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search room number or guest name..."
            className="w-full h-10 pl-10 pr-8 text-xs font-semibold text-white bg-slate-900 border border-slate-700/80 rounded-xl focus:border-amber-500 focus:outline-none placeholder:text-slate-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`h-8 px-3 rounded-lg text-[11px] font-black uppercase tracking-wider transition cursor-pointer ${
                statusFilter === 'ALL'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All ({rooms.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('OCCUPIED')}
              className={`h-8 px-3 rounded-lg text-[11px] font-black uppercase tracking-wider transition cursor-pointer ${
                statusFilter === 'OCCUPIED'
                  ? 'bg-emerald-600 text-white'
                  : 'text-emerald-400 hover:bg-emerald-950/30'
              }`}
            >
              In-House
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('AVAILABLE')}
              className={`h-8 px-3 rounded-lg text-[11px] font-black uppercase tracking-wider transition cursor-pointer ${
                statusFilter === 'AVAILABLE'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Vacant
            </button>
          </div>

          {floors.length > 1 && (
            <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setSelectedFloor('ALL')}
                className={`h-8 px-2.5 rounded-lg text-[10px] font-black transition cursor-pointer ${
                  selectedFloor === 'ALL'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                All Floors
              </button>
              {floors.map((fl) => (
                <button
                  key={fl}
                  type="button"
                  onClick={() => setSelectedFloor(fl)}
                  className={`h-8 px-2.5 rounded-lg text-[10px] font-black transition cursor-pointer ${
                    selectedFloor === fl
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  F{fl}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Rooms Grid */}
      {loading ? (
        <div className="min-h-[320px] flex flex-col items-center justify-center gap-3 text-slate-400">
          <div className="w-9 h-9 border-4 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold uppercase tracking-widest">Loading Rooms...</p>
        </div>
      ) : filteredRooms.length === 0 ? (
        <div className="min-h-[320px] flex flex-col items-center justify-center p-8 border border-dashed border-white/10 rounded-3xl text-center bg-[#090e1a]/40">
          <AlertCircle size={40} className="text-slate-600 mb-2" />
          <h3 className="text-sm font-bold text-white">No rooms found</h3>
          <p className="text-xs text-slate-400 mt-1">
            Try clearing your search or floor filter.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
          {filteredRooms.map((room) => {
            const isOccupied = room.status === 'OCCUPIED' || Boolean(room.activeGuest);
            const guestName = room.activeGuest?.guestName;

            return (
              <button
                key={room.id}
                type="button"
                onClick={() => handleSelectRoom(room)}
                className={`group text-left p-4 rounded-2xl border transition-all duration-200 flex flex-col justify-between gap-4 cursor-pointer active:scale-[0.98] ${
                  isOccupied
                    ? 'bg-gradient-to-b from-[#111d2e] to-[#080e18] border-emerald-500/40 hover:border-emerald-400 shadow-lg'
                    : 'bg-slate-900/75 border-slate-800 hover:border-amber-500/50 hover:bg-slate-900'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-1">
                    <div className="flex items-baseline gap-1">
                      <span className="text-2xl font-black text-white group-hover:text-amber-300 transition-colors">
                        {room.roomNumber}
                      </span>
                      <span className="text-[10px] font-bold text-slate-500 uppercase">
                        F{room.floor}
                      </span>
                    </div>

                    {isOccupied ? (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[9px] font-black text-emerald-400 uppercase">
                        In-House
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[9px] font-bold text-slate-400 uppercase">
                        Vacant
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] font-semibold text-slate-400 mt-1 truncate">
                    {room.roomTypeName || 'Room'}
                  </p>
                </div>

                {guestName && (
                  <div className="flex items-center gap-1.5 text-xs text-emerald-300 font-bold truncate">
                    <User size={12} className="shrink-0" />
                    <span className="truncate">{guestName}</span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-white/5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-300 group-hover:text-amber-300 transition-colors">
                    Take Room Order
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-white/5 group-hover:bg-amber-500 text-slate-400 group-hover:text-black flex items-center justify-center transition-all">
                    <ArrowRight size={13} />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
