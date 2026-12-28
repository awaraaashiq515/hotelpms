import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'OrderMint Guest — Guest Portal',
  description: 'Access your hotel booking, digital key, room service, bills, and concierge.',
  manifest: '/ordermint-guest-manifest.json',
  icons: {
    icon: [
      { url: '/ordermint-guest-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/ordermint-guest-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/ordermint-guest-192.png', sizes: '192x192', type: 'image/png' }],
    shortcut: '/ordermint-guest-192.png',
  },
  appleWebApp: {
    capable: true,
    title: 'OrderMint Guest',
    statusBarStyle: 'black-translucent',
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#050a14',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function GuestPortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="min-h-screen bg-[#050a14] text-slate-100"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      {children}
    </div>
  );
}
