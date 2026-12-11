'use client';

import React from 'react';
import { Phone, Mail, Building2, MessageSquare } from 'lucide-react';
import StaffAttendancePanel from '@/components/staff/StaffAttendancePanel';
import { CaptainOverviewData, CaptainWaiter } from '../types';

interface TeamTabProps {
  waiters: CaptainWaiter[];
  user: CaptainOverviewData['user'];
  property: CaptainOverviewData['property'];
  onOpenChat?: (staffId: string) => void;
}

export default function TeamTab({ waiters, user, property, onOpenChat }: TeamTabProps) {
  const onDutyCount = waiters.filter((w) => w.isOnDuty).length;
  const offDutyCount = waiters.length - onDutyCount;

  const fmtTime = (iso: string | null) => {
    if (!iso) return '';
    return new Date(iso).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  };

  return (
    <div className="space-y-4">
      {/* Duty Summary */}
      <div className="grid grid-cols-2 gap-3">
        <div className="p-3.5 rounded-2xl bg-emerald-950/20 border border-emerald-500/30">
          <p className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
            On Duty Today
          </p>
          <p className="text-2xl font-black text-white mt-0.5">{onDutyCount}</p>
        </div>
        <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800">
          <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Not Clocked In / Out
          </p>
          <p className="text-2xl font-black text-slate-300 mt-0.5">{offDutyCount}</p>
        </div>
      </div>

      {/* Team List with Full Staff Details & Live Attendance */}
      <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
        <h2 className="text-xs font-black uppercase tracking-wider text-indigo-400">
          Department Team ({waiters.length})
        </h2>
        {waiters.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            No staff members assigned to this department yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {waiters.map((w) => (
              <div
                key={w.id}
                className={`p-3.5 rounded-2xl border space-y-2.5 ${
                  w.isOnDuty
                    ? 'bg-emerald-950/15 border-emerald-500/30'
                    : 'bg-slate-950/70 border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-black text-white truncate">{w.name}</p>
                    <p className="text-[11px] font-bold text-indigo-300 truncate">{w.role}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-black shrink-0 ${
                      w.isOnDuty
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : w.clockOutTime
                        ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                    }`}
                  >
                    {w.isOnDuty ? 'ON DUTY' : w.clockOutTime ? 'OUT' : 'ABSENT'}
                  </span>
                </div>

                {/* Staff Contact & Property Details */}
                <div className="space-y-1 text-[11px] text-slate-400">
                  {w.propertyName && (
                    <p className="flex items-center gap-1.5 truncate">
                      <Building2 size={11} className="text-slate-500 shrink-0" />
                      <span className="truncate">{w.propertyName}</span>
                    </p>
                  )}
                  {w.email && (
                    <p className="flex items-center gap-1.5 truncate">
                      <Mail size={11} className="text-slate-500 shrink-0" />
                      <span className="truncate">{w.email}</span>
                    </p>
                  )}
                </div>

                {/* Bottom Row: Attendance Time + Quick Call */}
                <div className="flex items-center justify-between pt-1.5 border-t border-slate-800/70">
                  <div>
                    {w.isOnDuty && w.clockInTime ? (
                      <p className="text-[10px] text-emerald-400 font-semibold">
                        In at {fmtTime(w.clockInTime)}
                      </p>
                    ) : w.clockOutTime ? (
                      <p className="text-[10px] text-amber-400 font-semibold">
                        Out at {fmtTime(w.clockOutTime)}
                      </p>
                    ) : (
                      <p className="text-[10px] text-rose-400/80 font-semibold">
                        Not clocked in today
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {w.phone && (
                      <a
                        href={`tel:${w.phone}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold"
                      >
                        <Phone size={11} /> Call
                      </a>
                    )}
                    {onOpenChat && w.id !== user.id && (
                      <button
                        type="button"
                        onClick={() => onOpenChat(w.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-[10px] font-bold"
                      >
                        <MessageSquare size={11} /> Chat
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Captain's Own Attendance */}
      {user?.id && (
        <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-2">
          <StaffAttendancePanel
            wtToken={typeof window !== 'undefined' ? localStorage.getItem('wt_token') || '' : ''}
            user={{
              id: user.id,
              fullName: user.fullName,
              email: user.email,
              propertyId: property?.id || null,
              property: property ? { name: property.name } : null,
            }}
          />
        </div>
      )}
    </div>
  );
}
