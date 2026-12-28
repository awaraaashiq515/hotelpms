import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'OrderMint Staff',
  description: 'Dedicated Staff App for Waiters, Housekeeping, Kitchen, Riders & Security',
  manifest: '/ordermint-staff-manifest.json',
  icons: {
    icon: [
      { url: '/ordermint-staff-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/ordermint-staff-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/ordermint-staff-192.png', sizes: '192x192', type: 'image/png' }],
    shortcut: '/ordermint-staff-192.png',
  },
  appleWebApp: {
    capable: true,
    title: 'OrderMint Staff',
    statusBarStyle: 'black-translucent',
  },
};

export const viewport: Viewport = {
  themeColor: '#060913',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function StaffAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div
      className="min-h-dvh bg-[#060913] text-slate-100"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      {children}
    </div>
  );
}
