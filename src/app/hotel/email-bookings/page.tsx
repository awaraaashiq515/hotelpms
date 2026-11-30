'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

export default function EmailBookingsRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/hotel/bookings?source=EMAIL');
  }, [router]);

  return (
    <div className="h-[60vh] flex flex-col items-center justify-center gap-3 text-slate-400">
      <Loader2 className="animate-spin text-cyan-400" size={28} />
      <p className="text-sm font-semibold">Redirecting to unified OTA / Email Bookings Desk...</p>
    </div>
  );
}
