'use client';

import React, { useState } from 'react';
import { Clock, Plus } from 'lucide-react';
import { CaptainFloor, CaptainTable, CaptainWaiter, formatTimeAgo } from '../types';

interface TablesTabProps {
  floors: CaptainFloor[];
  tables: CaptainTable[];
  waiters: CaptainWaiter[];
  selectedFloorId: string;
  onSelectFloor: (floorId: string) => void;
  onSelectTable: (table: CaptainTable) => void;
}

export default function TablesTab({
  floors,
  tables,
  waiters,
  selectedFloorId,
  onSelectFloor,
  onSelectTable,
}: TablesTabProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'RUNNING' | 'READY' | 'FREE'>('ALL');

  const floorFiltered =
    selectedFloorId === 'ALL'
      ? tables
      : tables.filter((t) => t.floorId === selectedFloorId);

  const runningCount = floorFiltered.filter((t) => Boolean(t.activeOrder)).length;
  const readyCount = floorFiltered.filter((t) => t.activeOrder?.latestKotStatus === 'READY').length;
  const freeCount = floorFiltered.filter((t) => !t.activeOrder).length;
  const onDutyWaiters = waiters.filter((w) => w.isOnDuty).length;

  const filteredTables = floorFiltered.filter((t) => {
    if (statusFilter === 'RUNNING') return Boolean(t.activeOrder);
    if (statusFilter === 'READY') return t.activeOrder?.latestKotStatus === 'READY';
    if (statusFilter === 'FREE') return !t.activeOrder;
    return true;
  });

  return (
    <div className="space-y-4">
      {/* Quick Shift KPIs */}
      <div className="grid grid-cols-4 gap-2">
        <div className="p-2.5 rounded-xl bg-amber-950/20 border border-amber-500/30 text-center">
          <p className="text-base font-black text-amber-300">{runningCount}</p>
          <p className="text-[9px] font-bold uppercase text-slate-400">Running</p>
        </div>
        <div className="p-2.5 rounded-xl bg-cyan-950/20 border border-cyan-500/30 text-center">
          <p className="text-base font-black text-cyan-300">{readyCount}</p>
          <p className="text-[9px] font-bold uppercase text-slate-400">Ready</p>
        </div>
        <div className="p-2.5 rounded-xl bg-emerald-950/20 border border-emerald-500/30 text-center">
          <p className="text-base font-black text-emerald-300">{freeCount}</p>
          <p className="text-[9px] font-bold uppercase text-slate-400">Free</p>
        </div>
        <div className="p-2.5 rounded-xl bg-indigo-950/20 border border-indigo-500/30 text-center">
          <p className="text-base font-black text-indigo-300">{onDutyWaiters}</p>
          <p className="text-[9px] font-bold uppercase text-slate-400">On Duty</p>
        </div>
      </div>

      {/* Floor Filter Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        <button
          onClick={() => onSelectFloor('ALL')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            selectedFloorId === 'ALL'
              ? 'bg-indigo-600 text-white'
              : 'bg-slate-900 border border-slate-800 text-slate-400'
          }`}
        >
          All Floors ({tables.length})
        </button>
        {floors.map((f) => (
          <button
            key={f.id}
            onClick={() => onSelectFloor(f.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              selectedFloorId === f.id
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-900 border border-slate-800 text-slate-400'
            }`}
          >
            {f.name}
          </button>
        ))}
      </div>

      {/* Status Quick Filters */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {(['ALL', 'RUNNING', 'READY', 'FREE'] as const).map((st) => (
          <button
            key={st}
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${
              statusFilter === st
                ? 'bg-white/15 text-white border border-white/25'
                : 'bg-slate-900/60 text-slate-400 border border-slate-800'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Responsive Table Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {filteredTables.map((table) => {
          const order = table.activeOrder;
          const kotReady = order?.latestKotStatus === 'READY';
          const billReq = order?.paymentRequested;
          const borderStyle = billReq
            ? 'border-rose-500/60 bg-rose-950/15'
            : kotReady
            ? 'border-cyan-500/60 bg-cyan-950/15'
            : order
            ? 'border-amber-500/50 bg-amber-950/10'
            : 'border-emerald-500/30 bg-slate-900/60';

          return (
            <button
              key={table.id}
              onClick={() => onSelectTable(table)}
              className={`p-3.5 rounded-2xl border text-left transition-all active:scale-[0.98] flex flex-col justify-between min-h-[124px] ${borderStyle}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-black text-white">Table {table.name}</p>
                  <p className="text-[10px] text-slate-400 font-semibold">
                    {order ? `${order.guestCount} Pax` : `${table.capacity} Seats`}
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                    billReq
                      ? 'bg-rose-500/20 text-rose-300'
                      : kotReady
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : order
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {billReq ? 'Bill' : kotReady ? 'Ready' : order ? 'Running' : 'Free'}
                </span>
              </div>

              <div className="mt-3 space-y-1">
                {order ? (
                  <>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium">
                        {order.items.length} item{order.items.length === 1 ? '' : 's'}
                      </span>
                      {order.grandTotal > 0 && (
                        <span className="font-black text-white">
                          ₹{Math.round(order.grandTotal).toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span className="truncate">
                        {order.servedByName ||
                          table.assignedWaiters?.[0]?.fullName ||
                          'Unassigned'}
                      </span>
                      <span className="shrink-0 flex items-center gap-0.5 text-amber-300 font-bold">
                        <Clock size={10} /> {formatTimeAgo(order.createdAt)}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2">
                    <span className="truncate">
                      {table.assignedWaiters?.[0]?.fullName || 'Tap to take order'}
                    </span>
                    <Plus size={14} className="text-emerald-400 shrink-0" />
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
