import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'OrderMint Room — Hotel Room Portal',
  description: 'Access room services, housekeeping, dining, and more from your in-room tablet or mobile.',
  manifest: '/ordermint-room-manifest.json',
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    title: 'OrderMint Room',
    statusBarStyle: 'black-translucent',
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#030712',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RoomPortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#030712',
        fontFamily: "'Inter', 'SF Pro Display', -apple-system, sans-serif",
        WebkitUserSelect: 'none',
        userSelect: 'none',
        WebkitTapHighlightColor: 'transparent',
        touchAction: 'pan-y',
        overscrollBehavior: 'none',
      }}
    >
      {children}
    </div>
  );
}
