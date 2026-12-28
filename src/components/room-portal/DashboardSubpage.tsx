'use client';

import { useRouter } from 'next/navigation';
import { ArrowLeft, Home } from 'lucide-react';

interface DashboardSubpageProps {
  title: string;
  emoji: string;
  accentColor: string;
  children: React.ReactNode;
}

export default function DashboardSubpage({ title, emoji, accentColor, children }: DashboardSubpageProps) {
  const router = useRouter();

  return (
    <div style={{ minHeight: '100vh', background: '#030712', display: 'flex', flexDirection: 'column' }}>
      {/* Sub-header */}
      <header
        className="px-3.5 sm:px-7 sticky top-0 z-50"
        style={{
          paddingTop: 'env(safe-area-inset-top, 0px)',
          background: 'rgba(5,10,20,0.9)',
          backdropFilter: 'blur(20px)',
          borderBottom: '1px solid rgba(99,102,241,0.15)',
        }}
      >
        <div className="flex items-center justify-between gap-2 h-14 sm:h-[68px] max-w-[900px] mx-auto">
          <div className="flex items-center gap-2.5 sm:gap-4 min-w-0 flex-1">
            <button
              onClick={() => router.push('/room-portal/dashboard')}
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl sm:rounded-[14px] flex items-center justify-center cursor-pointer shrink-0 text-indigo-400"
              style={{
                background: 'rgba(99,102,241,0.1)',
                border: '1px solid rgba(99,102,241,0.25)',
              }}
            >
              <ArrowLeft size={18} />
            </button>
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <span className="text-xl sm:text-[28px] shrink-0">{emoji}</span>
              <h1 className="text-white text-base sm:text-[20px] font-black m-0 truncate">{title}</h1>
            </div>
          </div>
          <button
            onClick={() => router.push('/room-portal/dashboard')}
            className="flex items-center gap-2 px-3 py-2 sm:px-4 sm:py-2.5 rounded-xl text-slate-400 hover:text-white text-xs sm:text-[13px] font-bold cursor-pointer shrink-0"
            style={{
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.1)',
            }}
          >
            <Home size={16} />
            <span className="hidden sm:inline">Home</span>
          </button>
        </div>
      </header>

      {/* Content */}
      <main className="flex-1 max-w-[900px] mx-auto w-full px-3.5 py-4 pb-20 sm:p-7 sm:pb-20 box-border">
        {children}
      </main>
    </div>
  );
}
