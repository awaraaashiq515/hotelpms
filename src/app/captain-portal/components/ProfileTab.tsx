'use client';

import React from 'react';
import { LogOut } from 'lucide-react';
import { CaptainOverviewData } from '../types';

interface ProfileTabProps {
  user: CaptainOverviewData['user'];
  property: CaptainOverviewData['property'];
  onLogout: () => void;
}

export default function ProfileTab({ user, property, onLogout }: ProfileTabProps) {
  return (
    <div className="space-y-4">
      <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400 font-black text-lg">
            {(user?.fullName || 'C').charAt(0)}
          </div>
          <div>
            <h2 className="text-base font-black text-white">{user?.fullName}</h2>
            <p className="text-xs text-indigo-300 font-bold">{user?.designation}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-2 text-xs">
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-[10px] text-slate-500 font-bold uppercase">Property</p>
            <p className="font-bold text-white mt-0.5">{property?.name}</p>
          </div>
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-[10px] text-slate-500 font-bold uppercase">Email</p>
            <p className="font-bold text-white mt-0.5 truncate">{user?.email}</p>
          </div>
        </div>

        <button
          onClick={onLogout}
          className="w-full py-3 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300 text-xs font-black flex items-center justify-center gap-2"
        >
          <LogOut size={15} /> Sign Out
        </button>
      </div>
    </div>
  );
}
