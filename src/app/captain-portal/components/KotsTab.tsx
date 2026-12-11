'use client';

import React from 'react';
import { ChefHat } from 'lucide-react';
import { CaptainKot, formatTimeAgo } from '../types';

export default function KotsTab({ kots }: { kots: CaptainKot[] }) {
  if (kots.length === 0) {
    return (
      <div className="text-center py-14 rounded-3xl bg-slate-900/40 border border-slate-800 text-slate-500">
        <ChefHat size={36} className="mx-auto mb-2 opacity-30" />
        <p className="text-xs font-bold">No active KOTs in kitchen right now</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {kots.map((kot) => (
        <div
          key={kot.id}
          className={`p-4 rounded-2xl border space-y-2.5 ${
            kot.status === 'READY'
              ? 'bg-cyan-950/20 border-cyan-500/50'
              : 'bg-slate-900/70 border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-sm font-black text-white">#{kot.kotNo}</span>
              <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-[10px] font-bold text-slate-300">
                {kot.tableNo}
              </span>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                kot.status === 'READY'
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : kot.status === 'PREPARING'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-indigo-500/20 text-indigo-300'
              }`}
            >
              {kot.status}
            </span>
          </div>

          <div className="space-y-1 text-xs text-slate-300">
            {kot.items.map((it) => (
              <div key={it.id} className="flex justify-between">
                <span>
                  <strong className="text-indigo-400">{it.quantity}×</strong> {it.name}
                  {it.variantName ? ` (${it.variantName})` : ''}
                </span>
              </div>
            ))}
          </div>

          <div className="text-[10px] text-slate-400 flex items-center justify-between pt-1 border-t border-slate-800/70">
            <span>Station: {kot.kitchenStation}</span>
            <span>{formatTimeAgo(kot.createdAt)} ago</span>
          </div>
        </div>
      ))}
    </div>
  );
}
