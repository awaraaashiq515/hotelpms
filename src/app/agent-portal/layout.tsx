import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'OrderMint Agent',
  description: 'Dedicated Travel Agent Portal App for OrderMint PMS',
  manifest: '/ordermint-agent-manifest.json',
  icons: {
    icon: [
      { url: '/ordermint-agent-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/ordermint-agent-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/ordermint-agent-192.png', sizes: '192x192', type: 'image/png' }],
    shortcut: '/ordermint-agent-192.png',
  },
  appleWebApp: {
    capable: true,
    title: 'OrderMint Agent',
    statusBarStyle: 'black-translucent',
  },
};

export const viewport: Viewport = {
  themeColor: '#060913',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function AgentPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div
      className="min-h-dvh bg-[#060913] text-slate-100"
      style={{
        paddingLeft: 'env(safe-area-inset-left, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
      }}
    >
      {children}
    </div>
  );
}
