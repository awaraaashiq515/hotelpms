'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

export default function CaptainPortalRootPage() {
  const router = useRouter();

  useEffect(() => {
    let active = true;
    fetch('/api/staff-app/auth')
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        if (d.success && d.data?.authenticated && d.data?.user?.propertyCode) {
          router.replace(`/captain-portal/${String(d.data.user.propertyCode).toLowerCase()}`);
        } else if (d.success && d.data?.authenticated && d.data?.redirectUrl) {
          router.replace(d.data.redirectUrl);
        } else {
          router.replace('/staff-app');
        }
      })
      .catch(() => {
        if (active) router.replace('/staff-app');
      });
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <div className="min-h-screen bg-[#050814] flex flex-col items-center justify-center text-white gap-3">
      <Loader2 className="animate-spin text-indigo-400" size={32} />
      <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Loading Captain Portal...</p>
    </div>
  );
}
