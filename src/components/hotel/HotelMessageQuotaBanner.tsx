'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { AlertOctagon, AlertTriangle, ArrowRight, X } from 'lucide-react';

export const HotelMessageQuotaBanner: React.FC = () => {
  const router = useRouter();
  const pathname = usePathname();
  const [quota, setQuota] = useState<{
    quotaEnabled: boolean;
    totalRemaining: number;
    isExhausted: boolean;
    isLowBalance: boolean;
  } | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const isDismissed = sessionStorage.getItem('dismiss_msg_quota_banner');
    if (isDismissed === 'true') {
      setDismissed(true);
    }

    fetch('/api/hotel/message-credits')
      .then((res) => res.json())
      .then((json) => {
        if (json.success && json.data?.quota) {
          setQuota(json.data.quota);
        }
      })
      .catch(() => {});
  }, [pathname]);

  if (!quota || !quota.quotaEnabled) return null;
  if (!quota.isExhausted && (!quota.isLowBalance || dismissed)) return null;

  const isExhausted = quota.isExhausted;

  return (
    <div
      className={`w-full px-4 py-2 flex items-center justify-between gap-3 text-xs z-40 transition-all shadow-md ${
        isExhausted
          ? 'bg-gradient-to-r from-rose-950 via-red-900 to-rose-950 border-b border-red-500/50 text-red-100'
          : 'bg-gradient-to-r from-amber-950 via-amber-900 to-orange-950 border-b border-amber-500/50 text-amber-100'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
            isExhausted ? 'bg-red-500/25 text-red-300 animate-pulse' : 'bg-amber-500/20 text-amber-300'
          }`}
        >
          {isExhausted ? <AlertOctagon size={14} /> : <AlertTriangle size={14} />}
        </div>

        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <span
            className={`font-black uppercase tracking-wider text-[10px] px-2 py-0.5 rounded-full ${
              isExhausted ? 'bg-red-500 text-white' : 'bg-amber-500 text-slate-950'
            }`}
          >
            {isExhausted ? 'MESSAGES PAUSED' : 'LOW MESSAGE BALANCE'}
          </span>
          <span className="font-semibold truncate">
            {isExhausted
              ? 'Your free & paid message limit is exhausted (0 remaining). Pay & recharge to resume WhatsApp/SMS.'
              : `Only ${quota.totalRemaining} message${quota.totalRemaining === 1 ? '' : 's'} remaining. Recharge soon to avoid interruption.`}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {pathname !== '/hotel/messages' && (
          <button
            onClick={() => router.push('/hotel/messages')}
            className={`px-3 py-1 rounded-lg font-black text-[11px] flex items-center gap-1 transition-all ${
              isExhausted
                ? 'bg-white text-red-700 hover:bg-red-50'
                : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
            }`}
          >
            Pay & Recharge <ArrowRight size={12} />
          </button>
        )}
        {!isExhausted && (
          <button
            onClick={() => {
              setDismissed(true);
              sessionStorage.setItem('dismiss_msg_quota_banner', 'true');
            }}
            className="p-1 rounded hover:bg-white/10"
            aria-label="Dismiss message warning"
          >
            <X size={14} />
          </button>
        )}
      </div>
    </div>
  );
};
