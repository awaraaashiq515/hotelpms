import { mayCallApi } from '@/lib/api-role-rules'
import { isLoginPayload } from '@/lib/session-payload'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { jwtVerify } from 'jose'

import { getJwtKey } from '@/lib/jwt-secret'

// ─── Security Attack Detection Patterns ─────────────────────────
const SQL_PATTERNS = [
  /(\bUNION\s+SELECT|\bUNION\s+ALL\s+SELECT)/i,
  /(--\s*$|\/\*[\s\S]*?\*\/)/,
  /(\bEXEC\b|\bEXECUTE\b|\bxp_|\bsp_)/i,
  /(['";](\s*)(DROP|DELETE|TRUNCATE))/i,
];

const XSS_PATTERNS = [
  /<script[\s\S]*?>[\s\S]*?<\/script>/i,
  /javascript\s*:/i,
  /eval\s*\(/i,
];

const SUSPICIOUS_PATHS = [
  '/wp-admin', '/wp-login', '/phpmyadmin', '/.env',
  '/shell', '/cmd', '/eval', '/etc/passwd', '/.git',
  '/config.php', '/phpinfo', '/backup.zip', '/install.php',
];

const SUSPICIOUS_AGENTS = [
  'sqlmap', 'nikto', 'nmap', 'masscan', 'acunetix',
  'dirbuster', 'hydra', 'burpsuite', 'havij', 'nessus',
];

function getClientIP(req: NextRequest): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    '0.0.0.0'
  );
}

// ── CORS (security) ───────────────────────────────────────────────
// Before: every website's Origin was echoed back WITH credentials, so any site could
// call the API as the logged-in hotel user. Now only our own sites/apps may.
const DEFAULT_ALLOWED_ORIGINS = [
  'https://ordermintpms.in', 'https://www.ordermintpms.in',
  'https://ordermint.in', 'https://www.ordermint.in',
  'capacitor://localhost', 'ionic://localhost', 'https://localhost', 'http://localhost',
]
const EXTRA_ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)

function isPublicApi(pathname: string): boolean {
  return pathname.startsWith('/api/public/') || pathname.startsWith('/api/website/')
}

function setCorsHeaders(response: NextResponse, request: NextRequest, pathname: string) {
  const origin = request.headers.get('origin')
  if (!origin) return
  if (isPublicApi(pathname)) {
    // Public, read-only website APIs: any site, but never with cookies
    response.headers.set('Access-Control-Allow-Origin', '*')
  } else {
    const allowed =
      origin === request.nextUrl.origin ||
      DEFAULT_ALLOWED_ORIGINS.includes(origin) ||
      EXTRA_ALLOWED_ORIGINS.includes(origin) ||
      /^https?:\/\/localhost(:\d+)?$/.test(origin)
    if (!allowed) return
    response.headers.set('Access-Control-Allow-Origin', origin)
    response.headers.set('Access-Control-Allow-Credentials', 'true')
    response.headers.set('Vary', 'Origin')
  }
  response.headers.set('Access-Control-Allow-Methods', 'GET,DELETE,PATCH,POST,PUT,OPTIONS')
  response.headers.set('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization, Cookie, X-Kyc-Token')
}

/**
 * Next.js 16 Proxy (formerly middleware).
 * Handles security scanning, auth, paywalls, subscription expiry, dynamic slug routing,
 * and role/permission-based access control.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const origin = request.headers.get('origin') || '*'

  // ── 0. Security Attack Protection Check ──
  const ua = (request.headers.get('user-agent') || '').toLowerCase();
  const query = request.nextUrl.search;
  const ip = getClientIP(request);
  const method = request.method;

  let threatType: string | null = null;
  let severity: string = 'medium';

  for (const bot of SUSPICIOUS_AGENTS) {
    if (ua.includes(bot)) {
      threatType = 'BOT_DETECTED';
      severity = 'critical';
      break;
    }
  }

  if (!threatType) {
    for (const suspicious of SUSPICIOUS_PATHS) {
      if (pathname.toLowerCase().includes(suspicious)) {
        threatType = 'PATH_SCAN';
        severity = 'high';
        break;
      }
    }
  }

  if (!threatType && query) {
    for (const pattern of SQL_PATTERNS) {
      if (pattern.test(query)) {
        threatType = 'SQL_INJECTION';
        severity = 'critical';
        break;
      }
    }
  }

  if (!threatType && query) {
    for (const pattern of XSS_PATTERNS) {
      if (pattern.test(query)) {
        threatType = 'XSS';
        severity = 'high';
        break;
      }
    }
  }

  if (threatType && severity === 'critical') {
    return new NextResponse(
      JSON.stringify({ success: false, message: 'Request blocked' }),
      { status: 403, headers: { 'Content-Type': 'application/json' } }
    );
  }

  // Handle preflight OPTIONS request
  if (pathname.startsWith('/api/')) {
    if (request.method === 'OPTIONS') {
      const response = new NextResponse(null, { status: 204 })
      setCorsHeaders(response, request, pathname)
      return response
    }
  }

  const sessionCookie = request.cookies.get('session')?.value

  // Management APIs of the own hotel: the menus hide them from waiters, kitchen and housekeeping, so the
  // API refuses them as well. Runs before the early exits below, some of which skip the session logic.
  if (sessionCookie && pathname.startsWith('/api/')) {
    const caller = await jwtVerify(sessionCookie, getJwtKey()).then((v) => v.payload, () => null)
    if (caller && isLoginPayload(caller) && !mayCallApi(caller as { role?: string; permissions?: unknown }, request.method, pathname)) {
      return NextResponse.json({ success: false, message: 'Your role cannot do this. Please ask a manager.' }, { status: 403 })
    }
  }

  const userAgent = request.headers.get('user-agent') || ''
  const xRequestedWith = (request.headers.get('x-requested-with') || '').toLowerCase()
  const referer = request.headers.get('referer') || ''
  const isApp =
    userAgent.includes('Capacitor') ||
    userAgent.includes('Electron') ||
    userAgent.includes('; wv)') ||
    xRequestedWith.includes('com.ordermint') ||
    referer.startsWith('android-app://') ||
    request.cookies.get('ordermint_app_mode')?.value === '1'

  // ── App Route Guard (Mobile & Desktop App) ──
  // Block the 6 public marketing/website pages in the mobile and desktop apps.
  // When an app accesses these pages:
  // - If user has active session, redirect to /hotel
  // - Otherwise redirect to /login
  if (isApp) {
    const blockedWebsiteRoutes = ['/', '/features', '/pricing', '/about', '/blog', '/contact']
    const isBlockedRoute = blockedWebsiteRoutes.some(
      route => pathname === route || pathname.startsWith(route + '/')
    )
    if (isBlockedRoute) {
      if (sessionCookie) {
        try {
          const verified = await jwtVerify(sessionCookie, getJwtKey())
          if (isLoginPayload(verified?.payload)) {
            const role = verified.payload.role as string
            const pCode = verified.payload.propertyCode as string | undefined
            return NextResponse.redirect(new URL(role === 'HOTEL_ADMIN' ? (pCode ? `/${pCode}/restaurantadmin` : '/restaurantadmin') : '/hotel', request.url))
          }
        } catch {}
      }
      return NextResponse.redirect(new URL('/login', request.url))
    }
  }

  const parts = pathname.split('/').filter(Boolean)
  const dashboardRoots = [
    'dashboard', 'billing', 'bar-pos', 'counter-payments', 'invoices', 'payments',
    'inventory', 'kots', 'reports', 'settings', 'operations', 'drivers', 'pos-staff',
    'expenses', 'accounts', 'manage-properties', 'manage-users', 'manage-roles',
    'pos', 'vouchers', 'orders', 'all-bills', 'categories', 'products', 'day-closing',
    'table-reservations', 'memberships', 'customers', 'b2b', 'kitchen-display', 'bar-display',
    'staff', 'cafe-pos', 'hoteladmin', 'restaurantadmin'
  ]

  let strippedPathname = pathname
  let hasPropertyCode = false

  // staff-portal is a standalone portal — skip all dashboard auth logic
  if (pathname.startsWith('/staff-portal')) {
    return NextResponse.next()
  }

  // singer-portal is a standalone portal — skip dashboard auth logic
  if (pathname.startsWith('/singer-portal')) {
    return NextResponse.next()
  }

  // housekeeper-portal is a standalone portal — skip all dashboard auth logic
  if (pathname.startsWith('/housekeeper-portal')) {
    return NextResponse.next()
  }

  // Public Purchase Order view & PDF for vendors
  if (pathname.startsWith('/po')) {
    return NextResponse.next()
  }

  // guest-portal is a public self-service portal — no auth required
  if (pathname.startsWith('/guest-portal')) {
    return NextResponse.next()
  }

  // door is a public guest concierge portal accessed via room door QR codes
  if (pathname.startsWith('/door') || pathname.startsWith('/room-door')) {
    return NextResponse.next()
  }

  // room-door API routes are public for guests outside their room
  if (pathname.startsWith('/api/room-door')) {
    return NextResponse.next()
  }

  // guest-portal API routes are public
  if (pathname.startsWith('/api/guest-portal')) {
    return NextResponse.next()
  }

  // room-portal is an in-room tablet kiosk portal — skip dashboard auth logic
  if (pathname.startsWith('/room-portal')) {
    return NextResponse.next()
  }

  // room-portal API routes are handled by room portal JWT
  if (pathname.startsWith('/api/room-portal')) {
    return NextResponse.next()
  }

  // singer API routes bypass dashboard session logic
  if (pathname.startsWith('/api/singer')) {
    return NextResponse.next()
  }

  // housekeeper portal API routes use WT token auth (not session) — bypass session check
  if (
    pathname.startsWith('/api/housekeeper') || 
    pathname.startsWith('/api/housekeeping-rooms') || 
    pathname.startsWith('/api/staff-attendance') ||
    pathname.startsWith('/api/inventory/stock-items') ||
    pathname.startsWith('/api/inventory/seed') ||
    (pathname.startsWith('/api/hotel/maintenance') && request.method === 'POST')
  ) {
    return NextResponse.next()
  }

  // KYC mobile scanner portal & API bypass (allows instant phone camera photo upload by staff)
  if (pathname.startsWith('/kyc-scan') || pathname.startsWith('/api/hotel/kyc')) {
    return NextResponse.next()
  }

  // OrderMint Display standalone app & auth API bypasses dashboard redirect logic
  if (pathname.startsWith('/ordermint-display') || pathname.startsWith('/api/ordermint-display')) {
    return NextResponse.next()
  }

  // OrderMint Staff standalone app & auth API bypasses dashboard redirect logic
  if (pathname.startsWith('/staff-app') || pathname.startsWith('/api/staff-app')) {
    return NextResponse.next()
  }

  // OrderMint Agent standalone app & auth API bypasses dashboard redirect logic
  if (pathname.startsWith('/agent-portal') || pathname.startsWith('/api/agent-portal')) {
    return NextResponse.next()
  }

  // Block admin/PMS routes when inside the dedicated OrderMint Agent App
  if (
    userAgent.includes('OrderMintAgentApp') &&
    (pathname === '/hotel' ||
      pathname.startsWith('/hotel/') ||
      pathname === '/admin' ||
      pathname.startsWith('/admin/') ||
      pathname.startsWith('/hoteladmin') ||
      pathname.startsWith('/restaurantadmin'))
  ) {
    return NextResponse.redirect(new URL('/agent-portal', request.url))
  }

  // Block admin/PMS routes when inside the dedicated OrderMint Staff App
  const isStaffAppMode =
    userAgent.includes('OrderMintStaffApp') ||
    request.cookies.get('ordermint_staff_app')?.value === '1'
  if (
    isStaffAppMode &&
    (pathname === '/hotel' ||
      pathname.startsWith('/hotel/') ||
      pathname === '/admin' ||
      pathname.startsWith('/admin/') ||
      pathname.startsWith('/hoteladmin') ||
      pathname.startsWith('/restaurantadmin'))
  ) {
    return NextResponse.redirect(new URL('/staff-app', request.url))
  }

  if (parts.length > 0 && !['admin', 'restaurantadmin', 'hoteladmin', 'hotel', 'login', 'register', 'expired', 'payment-pending', 'api', '_next', 'images', 'downloads', 'driver-portal', 'staff-portal', 'housekeeper-portal', 'singer-portal', 'room-portal', 'guest-portal', 'kyc-scan', 'kitchen-portal', 'master-order-display', 'po'].includes(parts[0])) {
    if (dashboardRoots.includes(parts[0])) {
      // Legacy access without propertyCode
      strippedPathname = pathname
    } else {
      hasPropertyCode = true
      strippedPathname = '/' + parts.slice(1).join('/')
    }
  }

  const isDashboardRoute = dashboardRoots.some(root => strippedPathname === `/${root}` || strippedPathname.startsWith(`/${root}/`))
  const isDisplayUsersRoute = pathname === '/display-users' || pathname.startsWith('/display-users/')
  const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/')
  const isAuthRoute = pathname.startsWith('/login') || pathname.startsWith('/register')
  const isExpiredPage = pathname === '/expired'


  // Verify JWT once and reuse payload
  let payload: any = null
  if (sessionCookie) {
    try {
      const verified = await jwtVerify(sessionCookie, getJwtKey())
      if (!isLoginPayload(verified.payload)) throw new Error('not a login session')
      payload = verified.payload
    } catch (err) {
      // If token is invalid for a protected route, redirect to login
      if (isDashboardRoute || isDisplayUsersRoute || isAdminRoute || pathname === '/payment-pending' || pathname.startsWith('/restaurantadmin') || pathname.startsWith('/hoteladmin') || pathname.startsWith('/hotel')) {
        return NextResponse.redirect(new URL('/login', request.url))
      }
    }
  } else {
    // No session cookie and trying to access a protected route
    if (isDashboardRoute || isDisplayUsersRoute || isAdminRoute || pathname === '/payment-pending' || pathname.startsWith('/restaurantadmin') || pathname.startsWith('/hoteladmin') || pathname.startsWith('/hotel')) {
      return NextResponse.redirect(new URL('/login', request.url))
    }
  }

  const userRole = payload?.role as string | undefined
  const isHotelRole = userRole === 'HOTEL_ADMIN' || userRole === 'HOTEL_MANAGER' || (userRole ? userRole.startsWith('HOTEL_') : false) || payload?.propertyType === 'HOTEL'
  
  // ── Security: owner-only Admin panel, and staff stay on their own property ──
  if (payload) {
    const role = userRole || ''
    const OWNER_ROLES = ['SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'ADMIN', 'OWNER']
    const isHotelAdminPanel = strippedPathname === '/hoteladmin' || strippedPathname.startsWith('/hoteladmin/')
    if (isHotelAdminPanel && !OWNER_ROLES.includes(role)) {
      // Receptionists, managers and other staff use the Hotel Dashboard, not the owner panel
      return NextResponse.redirect(new URL(isHotelRole ? '/hotel' : '/login', request.url))
    }
    // N8 / H1: front-desk and other staff cannot open owner/manager areas, by page OR by API.
    // (Before, only the menu hid them; typing the address or calling the API still worked.)
    const MANAGEMENT_ROLES = [...OWNER_ROLES, 'HOTEL_MANAGER', 'MANAGER', 'GM']
    if (isHotelRole && !MANAGEMENT_ROLES.includes(role)) {
      const MGMT_PAGES = ['/hotel/payroll', '/hotel/hr', '/hotel/staff', '/hotel/settings', '/hotel/backup', '/hotel/subscription', '/hotel/accounts', '/hotel/vouchers', '/hotel/expenses']
      const ALL_METHODS_API = ['/api/payroll-runs', '/api/payroll-settings', '/api/hotel/portal-logins', '/api/hotel/subscription', '/api/upgrade-request', '/api/backup', '/api/admin/backup', '/api/accounts', '/api/vouchers']
      const WRITE_API = ['/api/hotel/settings', '/api/settings', '/api/staff', '/api/staff-members', '/api/users', '/api/hotel/whatsapp-settings', '/api/payment-modes']
      const path = strippedPathname
      const isStaffAttendance = path === '/hotel/staff/attendance' || path.startsWith('/hotel/staff/attendance/')
      const isStaffAttendanceApi = pathname === '/api/staff/attendance' || pathname.startsWith('/api/staff/attendance/')
      if (!isStaffAttendance && MGMT_PAGES.some((p) => path === p || path.startsWith(p + '/'))) {
        return NextResponse.redirect(new URL('/hotel', request.url))
      }
      const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(request.method)
      if (ALL_METHODS_API.some((p) => pathname === p || pathname.startsWith(p + '/')) ||
          (isWrite && !isStaffAttendanceApi && WRITE_API.some((p) => pathname === p || pathname.startsWith(p + '/')))) {
        return NextResponse.json({ success: false, message: 'Only the owner or a manager can do this.' }, { status: 403 })
      }
    }

    if (hasPropertyCode && isDashboardRoute && !OWNER_ROLES.includes(role)) {
      const urlCode = (parts[0] || '').toLowerCase()
      const own = [payload.propertyCode, payload.propertySlug].filter(Boolean).map((x: string) => String(x).toLowerCase())
      if (own.length && !own.includes(urlCode)) {
        // A staff user typed another hotel's code → back to their own hotel
        return NextResponse.redirect(new URL(`/${own[0]}${strippedPathname}`, request.url))
      }
    }
  }

  const getOperationsUrl = () => {
    // Hotel Owner → Hotel Admin Live Dashboard
    if (userRole === 'HOTEL_ADMIN') {
      const urlKey = payload?.propertySlug || payload?.propertyCode
      return urlKey ? `/${urlKey}/hoteladmin` : '/hoteladmin'
    }
    // Hotel staff roles and properties → /hotel PMS
    if (isHotelRole) {
      return '/hotel'
    }
    // Multi-property owner (BOTH hotel + restaurant) → Unified F&B Manager Hub
    if (payload?.isMultiProperty) {
      return '/restaurantadmin'
    }
    const urlKey = payload?.propertySlug || payload?.propertyCode
    return urlKey ? `/${urlKey}/operations` : '/operations'
  }

  // ── Helper: build the branded dashboard URL from the current session ──
  const getBrandedDashboardUrl = (): string => {
    const slug = payload?.organizationSlug as string | null
    if (slug) return `/restaurantadmin/${slug}`
    // Fallback: derive slug from organizationName if slug not yet in token
    const orgName = payload?.organizationName as string | null
    if (orgName) {
      const derived = orgName
        .toLowerCase()
        .trim()
        .replace(/[^\w\s-]/g, '')
        .replace(/[\s_]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '')
      if (derived) return `/restaurantadmin/${derived}`
    }
    return '/dashboard'
  }

  // ── Helper: Return correct portal URL based on role ──
  // Must be defined AFTER getBrandedDashboardUrl so it can call it
  const getPortalUrlForRole = (role: string): string => {
    if (role === 'SUPER_ADMIN') return '/admin/dashboard'
    if (role === 'RESTAURANTS_ADMIN') {
      const urlKey = payload?.propertySlug || payload?.propertyCode
      if (urlKey) return `/${urlKey}/operations`
      return '/operations'
    }
    if (role === 'HOTEL_ADMIN') {
      const urlKey = payload?.propertySlug || payload?.propertyCode
      if (urlKey) return `/${urlKey}/hoteladmin`
      return '/hoteladmin'
    }
    if (role === 'HOTEL_MANAGER' || role.startsWith('HOTEL_')) return '/hotel'
    const combined = `${role} ${(payload?.designation as string) || ''}`.toUpperCase()
    const propCode = (payload?.propertyCode as string | null)?.toLowerCase()
    if (combined.includes('DELIVERY') || combined.includes('RIDER')) return '/transport-portal/dashboard'
    if (combined.includes('SINGER') || combined.includes('ARTIST')) return '/singer-portal/dashboard'
    if (combined.includes('TABLET') || combined.includes('ROOM_PORTAL') || combined.includes('ROOM_DEVICE')) return '/room-portal'
    if (combined.includes('HOUSEKEEPER') || combined.includes('HOUSEKEEPING')) {
      return propCode ? `/housekeeper-portal/${propCode}` : '/housekeeper-portal'
    }
    if (combined.includes('KITCHEN') || combined.includes('CHEF') || combined.includes('COOK')) {
      return propCode ? `/kitchen-portal/${propCode}` : '/kitchen-portal'
    }
    if (combined.includes('SECURITY') || combined.includes('GUARD')) {
      return propCode ? `/security-portal/${propCode}` : '/security-portal'
    }
    if (role === 'B2B_SUPPLIER') {
      const urlKey = payload?.propertySlug || payload?.propertyCode
      return urlKey ? `/${urlKey}/b2b/supplier` : '/b2b/supplier'
    }
    if (role === 'POSSYSTEM' || combined.includes('RESTAURANT POS')) {
      const urlKey = payload?.propertySlug || payload?.propertyCode
      return urlKey ? `/${urlKey}/billing` : '/operations'
    }
    if (role === 'DISPLAY_USER') {
      return '/ordermint-display'
    }
    // Waiter, Captain, Staff, etc. → staff-portal
    return propCode ? `/staff-portal/${propCode}` : '/staff-portal'
  }

  // Paywall Lock for PENDING_PAYMENT / PENDING_APPROVAL
  if (payload) {
    // ── Internal rewrite for branded restaurantadmin routes ──
    // Only rewrite /restaurantadmin/{slug} (branded property dashboard URLs).
    // Do NOT rewrite bare /restaurantadmin — that's the F&B Manager Hub (root page).
    if (pathname.startsWith('/restaurantadmin/')) {
      // e.g. /restaurantadmin/kunals-kitchen → /{propertyCode}/restaurantadmin/kunals-kitchen
      const urlKey = payload.propertySlug || payload.propertyCode
      if (urlKey) {
        return NextResponse.rewrite(new URL(`/${urlKey}${pathname}`, request.url))
      }
    }

    const role = payload.role as string
    const status = payload.subscriptionStatus as string | null

    // DISPLAY_USER is strictly scoped to OrderMint Display & display screens only
    if (role === 'DISPLAY_USER') {
      const allowedDisplayPath =
        pathname.startsWith('/ordermint-display') ||
        pathname.startsWith('/hotel/pos/kitchen-display') ||
        pathname.startsWith('/hotel/pos/bar-display') ||
        pathname.startsWith('/hotel/pos/meal-display') ||
        pathname.startsWith('/kitchen-portal') ||
        pathname.startsWith('/master-order-display') ||
        pathname.startsWith('/order-display') ||
        pathname.endsWith('/delivery-display') ||
        pathname.startsWith('/api/');
      if (!allowedDisplayPath) {
        return NextResponse.redirect(new URL('/ordermint-display', request.url));
      }
    }

    // POSSYSTEM (Restaurant POS user) stays in dedicated POS terminal, never Hotel PMS
    if (role === 'POSSYSTEM' && pathname.startsWith('/hotel') && !pathname.startsWith('/hotel/pos')) {
      return NextResponse.redirect(new URL(getPortalUrlForRole(role), request.url));
    }

    // Hotel Admin or Hotel Property access to root dashboard/operations
    if (isHotelRole && (pathname === '/dashboard' || pathname === '/operations')) {
      // HOTEL_ADMIN (owner) → Owner Dashboard, all other hotel staff → /hotel PMS
      const pKey = payload.propertySlug || payload.propertyCode
      return NextResponse.redirect(new URL(userRole === 'HOTEL_ADMIN' ? (pKey ? `/${pKey}/hoteladmin` : '/hoteladmin') : '/hotel', request.url))
    }

    // Skip redirect for /b2b/* and /master-order-display — these are standalone portal routes (no propertyCode prefix needed)
    if (isDashboardRoute && !hasPropertyCode && payload.propertyCode && !pathname.startsWith('/b2b/') && !pathname.startsWith('/master-order-display') && !pathname.startsWith('/master-display')) {
      if (isHotelRole && (strippedPathname === '/dashboard' || strippedPathname === '/operations')) {
        const pKey = payload.propertySlug || payload.propertyCode
        return NextResponse.redirect(new URL(userRole === 'HOTEL_ADMIN' ? (pKey ? `/${pKey}/hoteladmin` : '/hoteladmin') : '/hotel', request.url))
      }
      const urlKey = payload.propertySlug || payload.propertyCode
      return NextResponse.redirect(new URL(`/${urlKey}${pathname}`, request.url))
    }

    if (role !== 'SUPER_ADMIN') {
      if (status === 'PENDING_PAYMENT' || status === 'PENDING_APPROVAL') {
        if (pathname !== '/payment-pending' && !pathname.startsWith('/api/')) {
          return NextResponse.redirect(new URL('/payment-pending', request.url))
        }
      } else {
        if (pathname === '/payment-pending') {
          if (role === 'HOTEL_ADMIN') {
            return NextResponse.redirect(new URL('/hoteladmin', request.url))
          }
          if (isHotelRole) {
            return NextResponse.redirect(new URL('/hotel', request.url))
          }
          if (role === 'RESTAURANTS_ADMIN') {
            return NextResponse.redirect(new URL(getBrandedDashboardUrl(), request.url))
          }
          return NextResponse.redirect(new URL(getOperationsUrl(), request.url))
        }
      }
    }
  }

  // 1. Subscription Expiry Check (Hard Enforcement)
  if (payload && isDashboardRoute && !isAdminRoute && !isExpiredPage) {
    const packageEndDate = payload.packageEndDate as string | null
    const role = payload.role as string

    if (role !== 'SUPER_ADMIN' && packageEndDate) {
      const expiryDate = new Date(packageEndDate)
      if (new Date() > expiryDate) {
        return NextResponse.redirect(new URL('/expired', request.url))
      }
    }
  }

  // Role based access control
  if (payload) {
    const role = payload.role as string

    // Onboarding is now disabled/skipped by default in the new provisioning model
    if (pathname === '/onboarding') {
      return NextResponse.redirect(new URL(getPortalUrlForRole(role), request.url))
    }

    // Redirection for Auth Routes (if logged in, bypass login page)
    // Uses role-aware redirect so staff/waiter go to /staff-portal, not /operations
    if (isAuthRoute) {
      if (role === 'HOTEL_ADMIN') {
        const urlKey = payload.propertySlug || payload.propertyCode
        return NextResponse.redirect(new URL(urlKey ? `/${urlKey}/hoteladmin` : '/hoteladmin', request.url))
      }
      if (isHotelRole) {
        return NextResponse.redirect(new URL('/hotel', request.url))
      }
      return NextResponse.redirect(new URL(getPortalUrlForRole(role), request.url))
    }

    // ── B2B Supplier: always redirect to their propertyCode-prefixed route ──
    if (role === 'B2B_SUPPLIER') {
      const urlKey = payload.propertySlug || payload.propertyCode
      if (urlKey && !hasPropertyCode && isDashboardRoute) {
        return NextResponse.redirect(new URL(`/${urlKey}${pathname}`, request.url))
      }
    }

    // ── Dynamic /dashboard → /restaurantadmin/[slug] redirect ──
    if ((pathname === '/dashboard' || pathname.startsWith('/dashboard/')) && role === 'RESTAURANTS_ADMIN') {
      const brandedUrl = getBrandedDashboardUrl()
      // Only redirect if we can build a proper slug URL to prevent infinite loop
      if (brandedUrl !== '/dashboard') {
        return NextResponse.redirect(new URL(brandedUrl, request.url))
      }
    }

    // Admin Route Access (SUPER_ADMIN or RESTAURANTS_ADMIN)
    if (isAdminRoute) {
      if (role !== 'SUPER_ADMIN' && role !== 'RESTAURANTS_ADMIN' && role !== 'HOTEL_ADMIN') {
        return NextResponse.redirect(new URL(getBrandedDashboardUrl(), request.url))
      }
    }

    // Redirect HOTEL_ADMIN away from restaurantadmin to hoteladmin
    if (role === 'HOTEL_ADMIN' && pathname.includes('/restaurantadmin')) {
      const redirectPath = pathname.replace('/restaurantadmin', '/hoteladmin')
      return NextResponse.redirect(new URL(redirectPath, request.url))
    }

    // Dashboard/Operations Route Access
    if (isDashboardRoute) {
      // Redirect pure hotel properties directly to hotel dashboard or owner hub
      if (isHotelRole && !hasPropertyCode && !pathname.startsWith('/b2b/') && !pathname.startsWith('/hotel') && !pathname.startsWith('/restaurantadmin') && !pathname.startsWith('/hoteladmin')) {
        if (role === 'HOTEL_ADMIN') {
          const urlKey = payload.propertySlug || payload.propertyCode
          return NextResponse.redirect(new URL(urlKey ? `/${urlKey}/hoteladmin` : '/hoteladmin', request.url))
        }
        return NextResponse.redirect(new URL('/hotel', request.url))
      }

      // Permissions-based Access Control for non-admins (applies to POS / restaurant routes)
      if (!pathname.startsWith('/hotel') && role !== 'SUPER_ADMIN' && role !== 'RESTAURANTS_ADMIN' && role !== 'HOTEL_ADMIN' && role !== 'HOTEL_MANAGER' && role !== 'HOTEL_RECEPTIONIST') {
        // Hard block for property management and restaurant admin path for non-admins
        if (pathname === '/manage-properties' || pathname.startsWith('/manage-properties/')) {
          return NextResponse.redirect(new URL(getOperationsUrl(), request.url))
        }
        if (pathname.startsWith('/restaurantadmin') || pathname.startsWith('/hoteladmin')) {
          return NextResponse.redirect(new URL(getOperationsUrl(), request.url))
        }
        if (pathname === '/all-bills' || pathname.startsWith('/all-bills/')) {
          return NextResponse.redirect(new URL(getOperationsUrl(), request.url))
        }

        const permissions = (payload.permissions as string[] || []).map((p: string) => p.toLowerCase())

        // Map of protected paths to their required module permissions
        const pathPermissionMap: Record<string, string> = {
          '/manage-properties': 'businesses',
          '/manage-users': 'pos access',
          '/manage-roles': 'role management',
          '/inventory': 'inventory',
          '/expenses': 'expenses',
          '/accounts': 'accounting',
          '/reports': 'reports',
          '/settings': 'settings',
          '/invoices': 'invoices',
          '/payments': 'payments',
          '/pos-staff': 'pos staff',
          '/billing': 'pos terminal',
          '/kots': 'kots',
          '/kitchen-display': 'kitchen display',
          '/bar-display': 'kitchen display',
          '/day-closing': 'day closing',
          '/operations/tables': 'table layout',
          '/operations/occupancy': 'live occupancy',
          '/table-reservations': 'table bookings',
          '/drivers': 'drivers',
          '/pos/gst-filing': 'gst filing',
          '/pos/gst-settings': 'gst filing',
        }

        const matchedPath = Object.keys(pathPermissionMap).find(
          p => strippedPathname === p || strippedPathname.startsWith(p + '/')
        )

        if (matchedPath) {
          const requiredPerm = pathPermissionMap[matchedPath]

          // Special bypass for POSSYSTEM role for standard POS modules
          const isStandardPosPath = [
            '/payments', '/invoices', '/billing', '/kots', '/inventory',
            '/products', '/categories', '/settings', '/pos/gst-filing', '/pos/gst-settings',
            '/operations/tables', '/operations/occupancy', '/day-closing',
            '/kitchen-display', '/bar-display', '/table-reservations', '/pos-staff',
            '/reports', '/drivers', '/expenses', '/accounts', '/manage-users', '/manage-roles',
          ].some(
            p => strippedPathname.startsWith(p)
          )
          const shouldBypass = role === 'POSSYSTEM' && isStandardPosPath

          if (!permissions.includes(requiredPerm) && !shouldBypass) {
            if (pathname !== '/operations') {
              return NextResponse.redirect(new URL(getOperationsUrl(), request.url))
            }
          }
        }
      }
    }
  }

  // Hard route enforcement for Package Features
  // Applies to ALL non-SUPER_ADMIN roles (including RESTAURANTS_ADMIN and POSSYSTEM)
  if (payload && !isAdminRoute && isDashboardRoute && !pathname.startsWith('/hotel')) {
    const role = payload.role as string
    const packageFeatures = (payload.packageFeatures as string[] || [])

    if (role !== 'SUPER_ADMIN') {
      const pathToFeatureMap: Record<string, string> = {
        // POS
        '/billing':           'POS',
        '/counter-payments':  'POS',
        '/all-bills':         'POS',
        '/products':          'POS',
        '/categories':        'POS',
        '/invoices':          'POS',
        '/payments':          'POS',
        '/orders':            'POS',
        '/kots':              'POS',
        '/kitchen-display':   'POS',
        '/bar-display':       'POS',
        '/day-closing':       'POS',
        // Inventory
        '/inventory':         'INVENTORY',
        // Accounting
        '/expenses':          'ACCOUNTING',
        '/accounts':          'ACCOUNTING',
        '/vouchers':          'ACCOUNTING',
        // Reports
        '/reports':           'REPORTS',
        // GST
        '/pos/gst-filing':    'GST',
        '/pos/gst-settings':  'GST',
        // Drivers
        '/drivers':           'DRIVERS',
        // Staff
        '/pos-staff':         'STAFF',
        // Tables
        '/operations/tables':  'TABLES',
        '/table-reservations': 'TABLES',
        // CRM & Memberships
        '/customers':          'CRM',
        '/memberships':        'CRM',
        // B2B
        '/b2b':                'B2B',
        // Hotel
        '/operations/occupancy': 'HMS',
        // Parking
        '/operations/parking': 'PARKING',
        // Waste Management
        '/operations/waste-management': 'WASTE',
        // Bar POS
        '/bar-pos':   'BARPOS',
        // Cafe POS
        '/cafe-pos':  'CAFEPOS',
        // Staff Geofencing / Location
        '/staff/location':            'GEOFENCING',
        '/staff/attendance-location': 'GEOFENCING',
        '/staff/attendance':          'GEOFENCING',
      }

      const matchedPath = Object.keys(pathToFeatureMap).find(
        p => strippedPathname === p || strippedPathname.startsWith(p + '/')
      )
      if (matchedPath) {
        const requiredFeature = pathToFeatureMap[matchedPath]
        // Only block if the org has a package assigned (packageFeatures.length > 0)
        // If no package is assigned, let them through (grace mode)
        if (packageFeatures.length > 0 && !packageFeatures.includes(requiredFeature)) {
          // Special bypass for CRM module for standard POS roles to prevent stale JWT cookie issues
          const isCrmBypass = requiredFeature === 'CRM' && (role === 'RESTAURANTS_ADMIN' || role === 'POSSYSTEM')
          if (!isCrmBypass) {
            const lockedUrl = new URL('/feature-locked', request.url)
            lockedUrl.searchParams.set('feature', requiredFeature)
            lockedUrl.searchParams.set('from', pathname)
            return NextResponse.redirect(lockedUrl)
          }
        }
      }
    }
  }

  // Forward package features in response headers for client-side soft gating
  const response = NextResponse.next()
  if (payload) {
    const packageFeatures = payload.packageFeatures as string[] | undefined
    const discountPercent = payload.discountPercent as number | undefined
    if (packageFeatures && packageFeatures.length > 0) {
      response.headers.set('x-package-features', packageFeatures.join(','))
    }
    if (discountPercent !== undefined) {
      response.headers.set('x-package-discount', String(discountPercent))
    }
  }

  if (pathname.startsWith('/api/')) {
    setCorsHeaders(response, request, pathname)
  }

  return response
}


// See "Matching Paths" below to learn more
export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - downloads (application downloads)
     * - icon-192.png, icon-512.png, manifest.json, etc.
     * - favicon.ico (favicon file)
     */
    '/((?!_next/static|_next/image|downloads|manifest.json|icon-.*\\.png|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|exe|dmg|zip)).*)',
  ],
}
