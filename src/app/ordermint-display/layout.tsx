import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'OrderMint Live Display',
  description: 'Dedicated Kitchen, Bar, Meal & Order Display App',
  manifest: '/ordermint-display-manifest.json',
  icons: {
    icon: [
      { url: '/ordermint-display-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/ordermint-display-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/ordermint-display-192.png', sizes: '192x192', type: 'image/png' },
    ],
    shortcut: '/ordermint-display-192.png',
  },
  appleWebApp: {
    capable: true,
    title: 'OrderMint Display',
    statusBarStyle: 'black-translucent',
  },
};

export const viewport: Viewport = {
  themeColor: '#060913',
  width: 'device-width',
  initialScale: 1,
};

export default function OrderMintDisplayLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="min-h-screen bg-[#060913] text-slate-100">{children}</div>;
}
