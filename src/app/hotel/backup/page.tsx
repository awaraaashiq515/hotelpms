'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, Loader2 } from 'lucide-react';

/**
 * Backups now run automatically on the server every night (PostgreSQL → JSON).
 * The old page here managed Desktop / Google Drive folders on the server, which
 * never worked on the live system. Owners are sent to Admin → Backup; other staff
 * see who to ask.
 */
export default function HotelBackupRedirect() {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/backup');
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.property?.code) {
          router.replace(`/${encodeURIComponent(String(data.property.code))}/hoteladmin/backup`);
          return;
        }
        setMessage(res.status === 403
          ? 'Backups are managed by the hotel owner or admin. They run automatically every night.'
          : (data?.error || 'Could not open backups. Please try again.'));
      } catch {
        setMessage('Could not open backups. Please check your connection.');
      }
    })();
  }, [router]);

  return (
    <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ textAlign: 'center', maxWidth: 420 }}>
        <ShieldCheck size={40} style={{ margin: '0 auto 12px', color: '#10b981' }} />
        {message ? <p>{message}</p> : (<p style={{ display: 'flex', gap: 8, justifyContent: 'center' }}><Loader2 size={18} className="animate-spin" /> Opening backups…</p>)}
      </div>
    </div>
  );
}
