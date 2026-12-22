import { prisma } from '@/lib/prisma'
import { secureJson } from '@/lib/secure-json'
import { signWTToken } from '@/lib/walkie-talkie-auth'
import { encrypt, getSession, slugify } from '@/lib/session'
import { cookies } from 'next/headers'
import bcrypt from 'bcryptjs'
import { limitLogin } from '@/lib/login-limit'

async function signIn(request: Request) {
  try {
    const body = await request.json()
    const { username, password, propertyCode, userId, fromMainSession } = body

    // ── Auto-login from main session (no password needed) ──────────────────
    // When staff logs in from /login page, staff-portal auto-calls this with userId
    if (fromMainSession && userId) {
      // The caller must already be signed in as this same user. The user id alone is not a
      // credential: it appears in many responses, and this branch hands out a 30-day token.
      const current = await getSession()
      if (!current?.id || current.id !== userId) {
        return secureJson({ message: 'Please sign in again.' }, { status: 401 })
      }
      let posUser = await prisma.user.findUnique({
        where: { id: userId },
        include: {
          role: true,
          property: true,
          organization: true,
          staffMember: { select: { designation: true, salary: true, shiftHours: true } }
        }
      })

      if (!posUser || !posUser.isActive) {
        return secureJson({ message: 'Staff account not found or inactive.' }, { status: 404 })
      }

      // Update WT status to online
      posUser = await prisma.user.update({
        where: { id: posUser.id },
        data: { wtStatus: 'online' },
        include: {
          role: true,
          property: true,
          organization: true,
          staffMember: { select: { designation: true, salary: true, shiftHours: true } }
        }
      })

      const wtToken = await signWTToken(posUser.id, posUser.phone || '')
      const staffDesignation = (posUser as any).staffMember?.designation || (posUser as any).designation || ''
      const userPropCode = (posUser.property?.code || '').toLowerCase()
      const roleUpper = (posUser.role?.name || '').toUpperCase()
      let portalRedirect: string | null = null
      if (staffDesignation.toLowerCase().includes('housekeeper') || staffDesignation.toLowerCase().includes('housekeeping')) {
        portalRedirect = `/housekeeper-portal/${userPropCode}`
      } else if (staffDesignation.toLowerCase().includes('security')) {
        portalRedirect = `/security-portal/${userPropCode}`
      } else if (
        roleUpper === 'POSSYSTEM' ||
        roleUpper === 'POSUSER' ||
        roleUpper === 'POS_USER' ||
        staffDesignation.toLowerCase().includes('restaurant pos')
      ) {
        portalRedirect = posUser.property?.code ? `/${posUser.property.code}/operations` : '/operations'
      }

      const { passwordHash, twoFactorSecret, twoFactorBackupCodes, posPin, fcmToken, ...safeUser } = posUser as any
      return secureJson({
        wtToken,
        portalRedirect,
        user: { ...safeUser, designation: staffDesignation || posUser.role?.name || 'Staff' },
      })
    }

    // ── Standard login with username/password ──────────────────────────────
    if (!username || !password) {
      return secureJson({ message: 'Username/Email and password are required.' }, { status: 400 })
    }

    // ── Support both Username AND real Email ──
    // If input contains '@', treat as a real email address
    // Otherwise append @pos-staff.local (legacy username format)
    const inputTrimmed = username.toLowerCase().trim()
    const email = inputTrimmed.includes('@') ? inputTrimmed : `${inputTrimmed}@pos-staff.local`

    // Find the corresponding User in POS User table
    let posUser = await prisma.user.findFirst({
      where: { email },
      include: {
        role: true,
        property: true,
        organization: true,
        staffMember: { select: { id: true, name: true, designation: true, salary: true, shiftHours: true, avatarUrl: true, upiId: true, upiName: true } }
      }
    })

    if (!posUser) {
      return secureJson(
        { message: `Staff member not found. Check your username/email or contact your manager.` },
        { status: 404 }
      )
    }

    // If propertyCode is provided, verify staff belongs to that property
    // We log a warning on mismatch instead of blocking with a 403, allowing the client-side to self-correct/redirect
    if (propertyCode && posUser.property) {
      const propCode = posUser.property.code?.toLowerCase()
      const propName = posUser.property.name?.toLowerCase()
      const slug = slugify(posUser.property.name || '')
      const reqCode = propertyCode.toLowerCase()
      if (propCode !== reqCode && propName !== reqCode && slug !== reqCode) {
        console.warn(`[WT Staff Login] Property code mismatch: User belongs to "${propCode}" but requested "${reqCode}". Allowing login for client-side redirection.`);
      }
    }

    // Verify password hash
    const isMatch = await bcrypt.compare(password, posUser.passwordHash)
    if (!isMatch) {
      return secureJson({ message: 'Invalid username or password.' }, { status: 401 })
    }

    // Update WT status to online
    posUser = await prisma.user.update({
      where: { id: posUser.id },
      data: { wtStatus: 'online' },
      include: {
        role: true,
        property: true,
        organization: true,
        staffMember: { select: { id: true, name: true, designation: true, salary: true, shiftHours: true, avatarUrl: true, upiId: true, upiName: true } }
      }
    })

    // Sign Walkie-Talkie JWT token (for Socket.IO)
    const wtToken = await signWTToken(posUser.id, posUser.phone || '')

    // Build a standard session payload (same format as restaurant login)
    // so the portal can make normal API requests
    const propCode2 = posUser.property?.code || null
    const propSlug = posUser.property?.name ? slugify(posUser.property.name) : null

    const sessionData = {
      id: posUser.id,
      email: posUser.email,
      roleId: posUser.roleId,
      role: posUser.role.name,
      organizationId: posUser.organizationId,
      organizationName: (posUser as any).organization?.name ?? null,
      organizationSlug: (posUser as any).organization?.name ? slugify((posUser as any).organization.name) : null,
      propertyId: posUser.propertyId,
      propertyCode: propCode2,
      propertySlug: propSlug,
      supplierId: null,
      onboardingCompleted: posUser.onboardingCompleted,
      permissions: [],
      packageFeatures: [],
      discountPercent: 0,
      packageEndDate: null,
      subscriptionStatus: 'ACTIVE',
      isStaffPortal: true, // flag to identify staff portal sessions
    }

    const sessionToken = await encrypt(sessionData)

    // Determine cookie security
    const url = new URL(request.url)
    const isLocal = ['localhost', '127.0.0.1'].includes(url.hostname) || url.hostname.startsWith('192.168.')
    const isSecure = process.env.NODE_ENV === 'production' && !isLocal

    // Set session cookie (staff_session to prevent colliding with manager login — 8h)
    const cookieStore = await cookies()
    cookieStore.set('staff_session', sessionToken, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 8,
    })

    // Return token and user details (omitting sensitive password hashes)
    const { passwordHash, twoFactorSecret, twoFactorBackupCodes, posPin, fcmToken, ...safeUser } = posUser as any
    safeUser.avatarUrl = (posUser as any).avatarUrl || (posUser as any).staffMember?.avatarUrl || null

    // ─── Determine which portal this staff member belongs to ───────────────
    const staffDesignation = (posUser as any).staffMember?.designation || (posUser as any).designation || ''
    const designation = (staffDesignation || posUser.role?.name || '').toLowerCase()
    const userPropCode = (posUser.property?.code || '').toLowerCase()
    const roleUpper = (posUser.role?.name || '').toUpperCase()
    let portalRedirect: string | null = null

    // Only redirect if designation is specifically housekeeper/housekeeping (and role is not waiter/staff)
    if (staffDesignation.toLowerCase().includes('housekeeper') || staffDesignation.toLowerCase().includes('housekeeping')) {
      portalRedirect = `/housekeeper-portal/${userPropCode}`
    } else if (staffDesignation.toLowerCase().includes('security')) {
      portalRedirect = `/security-portal/${userPropCode}`
    } else if (
      roleUpper === 'POSSYSTEM' ||
      roleUpper === 'POSUSER' ||
      roleUpper === 'POS_USER' ||
      designation.includes('restaurant pos')
    ) {
      portalRedirect = posUser.property?.code ? `/${posUser.property.code}/operations` : '/operations'
    }

    return secureJson({
      wtToken,      // for Socket.IO
      portalRedirect,   // null = stay on staff-portal, string = go to that URL
      user: {
        ...safeUser,
        designation: staffDesignation || posUser.role?.name || 'Staff',
        staffMember: posUser.staffMember ? {
          id: posUser.staffMember.id,
          name: posUser.staffMember.name,
          designation: posUser.staffMember.designation,
          avatarUrl: posUser.staffMember.avatarUrl,
          upiId: posUser.staffMember.upiId,
          upiName: posUser.staffMember.upiName,
        } : null,
      },
    })
  } catch (error: any) {
    console.error('[WT Staff Login Route] Error:', error)
    return secureJson({ message: 'Internal server error.', error: error.message }, { status: 500 })
  }
}

export const POST = limitLogin('walkie-talkie/staff-login', (b) => b.username || (b.fromMainSession && b.userId), signIn)
