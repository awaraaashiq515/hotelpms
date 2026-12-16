'use client';

import React from 'react';
import { MessageSquare } from 'lucide-react';
import { Toaster } from 'sonner';
import { MessageCreditsPanel } from '@/components/hotel/MessageCreditsPanel';

export default function HotelMessagesPage() {
  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-20">
      <Toaster richColors position="top-right" />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-900/90 border border-slate-800 p-6 rounded-3xl">
        <div>
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-cyan-400 mb-1">
            <MessageSquare size={14} /> WhatsApp &amp; SMS Quota
          </div>
          <h1 className="text-2xl md:text-3xl font-black text-white">Messages &amp; Credit Recharge</h1>
          <p className="text-slate-400 text-sm mt-1">
            Track your free message limit, remaining paid credits, and pay instantly via Razorpay or UPI/Bank to top up.
          </p>
        </div>
      </div>

      <MessageCreditsPanel />
    </div>
  );
}
