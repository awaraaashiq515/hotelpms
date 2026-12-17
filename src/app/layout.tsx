import type { Metadata } from "next";
import { Geist, Geist_Mono, Bebas_Neue } from "next/font/google";
import "./globals.css";
import "@/lib/ist-time";
import { IstTimeShim } from "@/components/common/IstTimeShim";
import { DynamicFavicon } from "@/components/common/DynamicFavicon";
import { ToastProvider } from "@/components/ui/Toast";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { PWAInstallBanner } from "@/components/website/PWAInstallBanner";
import { OfflineSyncStatus } from "@/components/common/OfflineSyncStatus";
import { ConflictBadge } from "@/components/common/ConflictBadge";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const bebasNeue = Bebas_Neue({
  weight: '400',
  variable: "--font-bebas-neue",
  subsets: ["latin"],
});

import { prisma } from "@/lib/prisma";

export async function generateMetadata(): Promise<Metadata> {
  let settings = null;
  
  try {
    // Only attempt to fetch if we are not in a strict build environment that might lack a DB
    // We also use a very defensive fetch to avoid "missing column" crashes
    if (process.env.DATABASE_URL) {
      settings = await prisma.websiteSettings.findFirst({
        select: {
          hotelName: true,
          tagline: true,
          heroSubtitle: true,
          logoUrl: true,
          faviconUrl: true,
          updatedAt: true
        }
      }).catch(() => null);
    }
  } catch (error) {
    // Completely silent to avoid polluting build logs
  }

  const title = settings?.hotelName || "OrderMint PMS";
  const tagline = settings?.tagline || "Cloud Hotel PMS & Management System";
  const rawIcon = settings?.faviconUrl || settings?.logoUrl || "/favicon.ico";
  const iconVersion = settings?.updatedAt ? new Date(settings.updatedAt).getTime() : 1;
  const iconUrl = rawIcon.startsWith('/') && rawIcon !== '/favicon.ico'
    ? `${rawIcon}${rawIcon.includes('?') ? '&' : '?'}v=${iconVersion}`
    : rawIcon;
  
  return {
    // Pages set their own name; it is shown as "Page | OrderMint PMS"
    title: {
      default: `${title} - ${tagline}`,
      template: `%s | ${title}`,
    },
    description: settings?.heroSubtitle || "Cloud hotel PMS with front desk, 2-way OTA channel manager, housekeeping, POS, GST billing and night audit.",
    manifest: "/manifest.json",
    icons: {
      icon: iconUrl,
      shortcut: iconUrl,
      apple: iconUrl,
    },
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: title,
    },
  };
}

export const viewport = {
  themeColor: "#0a0a0a",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover" as const,
};

import { getProjectStatus } from "@/lib/project-status";
import { redirect } from "next/navigation";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Project Status Check (Kill Switch)
  const projectStatus = getProjectStatus();
  
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${bebasNeue.variable} antialiased`}
      >
        <IstTimeShim />
        <DynamicFavicon />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                var ua = navigator.userAgent || navigator.vendor || window.opera || '';
                var isStandalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || (window.navigator.standalone === true);
                var isAndroidRef = (document.referrer || '').indexOf('android-app://') === 0;
                var isWebView = ua.indexOf('; wv)') > -1;
                var isCapacitor = (typeof window.Capacitor !== 'undefined') || ua.indexOf('Capacitor') > -1;
                var isApp = isCapacitor || ua.indexOf('Electron') > -1 || isStandalone || isAndroidRef || isWebView || (document.cookie.indexOf('ordermint_app_mode=1') > -1);

                if (isApp) {
                  try {
                    document.cookie = 'ordermint_app_mode=1; path=/; max-age=31536000; SameSite=Lax';
                  } catch (e) {}

                  var path = window.location.pathname;

                  // Block website/marketing pages in the app — always route to /login
                  var blockedRoutes = ['/', '/features', '/pricing', '/about', '/blog', '/contact'];
                  var isBlocked = blockedRoutes.some(function(route) {
                    return path === route || path.indexOf(route + '/') === 0;
                  });

                  if (isBlocked) {
                    window.location.replace('/login');
                    return;
                  }
                }

                // ── Inject native bridge scripts ──
                if (isCapacitor) {
                  var baseUrl = 'https://localhost';
                  if (ua.indexOf('iPhone') > -1 || ua.indexOf('iPad') > -1 || ua.indexOf('iPod') > -1) {
                    baseUrl = 'capacitor://localhost';
                  }
                  console.log('Capacitor detected: Injecting native bridge scripts from ' + baseUrl);
                  
                  var cap = document.createElement('script');
                  cap.src = baseUrl + '/capacitor.js';
                  document.head.appendChild(cap);
                  
                  var cord = document.createElement('script');
                  cord.src = baseUrl + '/cordova.js';
                  document.head.appendChild(cord);
                }
              })();
            `
          }}
        />
        <ThemeProvider>
          <ToastProvider>
            {(projectStatus.status === 'LOCKED' || projectStatus.status === 'TERMINATED') ? (
              // If you want to force redirect even if they try to bypass CSS
              redirect('/expired')
            ) : (
              <>
                {children}
                <PWAInstallBanner />
                <div className="fixed top-4 right-4 z-[99998]">
                  <ConflictBadge />
                </div>
                <OfflineSyncStatus />
              </>
            )}
          </ToastProvider>
        </ThemeProvider>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  navigator.serviceWorker.register('/sw.js').then(function(registration) {
                    console.log('ServiceWorker registration successful with scope: ', registration.scope);
                  }, function(err) {
                    console.log('ServiceWorker registration failed: ', err);
                  });
                });
              }
            `,
          }}
        />
      </body>
    </html>
  );
}
