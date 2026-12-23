import { NextRequest } from 'next/server';
import { z } from 'zod';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { comparePassword } from '@/lib/auth';
import { apiError, apiResponse } from '@/lib/api-utils';
import { encrypt, getSession, SessionPayload, slugify } from '@/lib/session';
import { limitLogin } from '@/lib/login-limit';

export const dynamic = 'force-dynamic';

const staffLoginSchema = z.object({
  identifier: z.string().optional(),
  password: z.string().optional(),
  pin: z.string().optional(),
});

const NON_STAFF_ADMIN_ROLES = [
  'SUPER_ADMIN',
  'HOTEL_ADMIN',
  'RESTAURANTS_ADMIN',
  'DISPLAY_USER',
];

function resolveStaffPortalUrl(
  roleName: string,
  designation: string | null | undefined,
  propertyCode: string | null | undefined
): string {
  const roleUpper = (roleName || '').toUpperCase();
  const desigUpper = (designation || '').toUpperCase();
  const combined = `${roleUpper} ${desigUpper}`;
  const propCode = (propertyCode || '').toLowerCase();

  if (
    combined.includes('TABLET') ||
    combined.includes('ROOM_PORTAL') ||
    combined.includes('ROOM_DEVICE')
  ) {
    return '/room-portal';
  }
  if (
    combined.includes('HOUSEKEEPER') ||
    combined.includes('HOUSEKEEPING')
  ) {
    return propCode ? `/housekeeper-portal/${propCode}` : '/housekeeper-portal';
  }
  if (
    combined.includes('KITCHEN') ||
    combined.includes('CHEF') ||
    combined.includes('COOK')
  ) {
    return propCode ? `/kitchen-portal/${propCode}` : '/kitchen-portal';
  }
  if (combined.includes('SECURITY') || combined.includes('GUARD')) {
    return propCode ? `/security-portal/${propCode}` : '/security-portal';
  }
  if (combined.includes('DELIVERY') || combined.includes('RIDER')) {
    return '/transport-portal/dashboard';
  }
  if (combined.includes('SINGER') || combined.includes('ARTIST')) {
    return '/singer-portal/dashboard';
  }
  if (combined.includes('CAPTAIN')) {
    return propCode ? `/captain-portal/${propCode}` : '/captain-portal';
  }
  if (
    roleUpper === 'POSSYSTEM' ||
    roleUpper === 'POSUSER' ||
    roleUpper === 'POS_USER' ||
    combined.includes('POSSYSTEM') ||
    combined.includes('RESTAURANT POS')
  ) {
    return propertyCode ? `/${propertyCode}/operations` : '/operations';
  }
  // Waiter, Steward, Staff, etc. → staff-portal
  return propCode ? `/staff-portal/${propCode}` : '/staff-portal';
}

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !session.id) {
      return apiResponse({ authenticated: false, user: null });
    }

    if (NON_STAFF_ADMIN_ROLES.includes(session.role)) {
      return apiResponse({
        authenticated: false,
        nonStaffRole: session.role,
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.id },
      include: {
        role: true,
        property: { select: { id: true, name: true, code: true, type: true } },
        staffMember: { select: { designation: true } },
      },
    });

    if (!user || !user.isActive) {
      return apiResponse({ authenticated: false, user: null });
    }

    const designation = user.staffMember?.designation || user.designation || null;
    const redirectUrl = resolveStaffPortalUrl(
      user.role?.name || session.role,
      designation,
      user.property?.code || session.propertyCode
    );

    return apiResponse({
      authenticated: true,
      redirectUrl,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role?.name || session.role,
        designation,
        propertyCode: user.property?.code || session.propertyCode || null,
        propertyName: user.property?.name || null,
      },
    });
  } catch (error) {
    return apiError(error);
  }
}

async function signIn(request: NextRequest) {
  try {
    const body = await request.json();
    const { identifier, password, pin } = staffLoginSchema.parse(body);

    const cleanId = identifier?.trim() || '';
    const cleanPin = pin?.trim() || '';

    if (!cleanId && !cleanPin) {
      return apiError(new Error('Enter your Email / Phone & Password, or Staff PIN'), 400);
    }

    const userInclude = {
      role: {
        include: {
          rolePermissions: {
            include: { permission: true },
          },
        },
      },
      organization: {
        include: {
          package: {
            include: { features: true },
          },
        },
      },
      property: {
        select: { id: true, code: true, name: true, type: true },
      },
      staffMember: {
        select: { designation: true },
      },
    };

    let user: any = null;

    if (cleanId) {
      if (cleanId.includes('@')) {
        user = await prisma.user.findUnique({
          where: { email: cleanId.toLowerCase() },
          include: userInclude,
        });
      } else {
        const cleanPhone = cleanId.replace(/[^0-9+]/g, '');
        if (cleanPhone.length >= 6) {
          user = await prisma.user.findFirst({
            where: {
              OR: [
                { phone: cleanId },
                { phone: { contains: cleanPhone.slice(-10) } },
              ],
            },
            include: userInclude,
          });
        }
      }

      if (!user || !user.isActive) {
        return apiError(new Error('Staff account not found or inactive'), 401);
      }

      if (password) {
        const valid = await comparePassword(password, user.passwordHash);
        if (!valid) {
          return apiError(new Error('Incorrect password'), 401);
        }
      } else if (cleanPin) {
        if (!user.posPin || user.posPin !== cleanPin) {
          return apiError(new Error('Incorrect Staff PIN'), 401);
        }
      } else {
        return apiError(new Error('Password or PIN is required'), 400);
      }
    } else if (cleanPin) {
      const matches = await prisma.user.findMany({
        where: { posPin: cleanPin, isActive: true },
        include: userInclude,
        take: 2,
      });

      if (matches.length === 0) {
        return apiError(new Error('Invalid Staff PIN'), 401);
      }
      if (matches.length > 1) {
        return apiError(
          new Error('Multiple staff share this PIN. Enter your Email / Phone + PIN.'),
          400
        );
      }
      user = matches[0];
    }

    if (!user) {
      return apiError(new Error('Invalid credentials'), 401);
    }

    const roleName = user.role?.name || 'Staff';
    if (NON_STAFF_ADMIN_ROLES.includes(roleName)) {
      return apiError(
        new Error('Admin accounts must sign in on the main PMS app (/login).'),
        403
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    let property = user.property;
    if (!property && user.organizationId) {
      property = await prisma.property.findFirst({
        where: { organizationId: user.organizationId },
        select: { id: true, code: true, name: true, type: true },
      });
    }

    const permissions = (user.role?.rolePermissions || []).map(
      (rp: any) => rp.permission.module
    );
    const orgPackage = user.organization?.package;
    const packageFeatures = orgPackage?.features.map((f: any) => f.feature) ?? [];
    const discountPercent = orgPackage?.discountPercent ?? 0;

    const sessionPayload: SessionPayload = {
      id: user.id,
      email: user.email,
      roleId: user.roleId,
      role: roleName,
      organizationId: user.organizationId,
      organizationName: user.organization?.name ?? null,
      organizationSlug: user.organization?.name
        ? slugify(user.organization.name)
        : null,
      propertyId: property?.id ?? user.propertyId ?? null,
      propertyCode: property?.code ?? null,
      propertySlug: property?.name ? slugify(property.name) : null,
      propertyType: property?.type ?? null,
      businessType: user.organization?.businessType ?? null,
      onboardingCompleted: true,
      permissions,
      packageFeatures,
      discountPercent,
      packageEndDate: user.organization?.packageEndDate?.toISOString() ?? null,
      subscriptionStatus: user.organization?.subscriptionStatus ?? 'ACTIVE',
    };

    const token = await encrypt(sessionPayload);
    const cookieStore = await cookies();

    const url = new URL(request.url);
    const isLocal =
      url.hostname === 'localhost' ||
      url.hostname === '127.0.0.1' ||
      url.hostname.startsWith('192.168.') ||
      url.hostname.startsWith('10.') ||
      url.hostname.startsWith('172.');
    const isSecure = process.env.NODE_ENV === 'production' && !isLocal;

    cookieStore.set('session', token, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 8,
    });

    cookieStore.set('ordermint_staff_app', '1', {
      httpOnly: false,
      secure: isSecure,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    });

    const designation = user.staffMember?.designation || user.designation || null;
    const redirectUrl = resolveStaffPortalUrl(roleName, designation, property?.code);

    return apiResponse(
      {
        redirectUrl,
        user: {
          id: user.id,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          role: roleName,
          designation,
          propertyCode: property?.code || null,
          propertyName: property?.name || null,
        },
      },
      'Signed in to OrderMint Staff'
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE() {
  try {
    const cookieStore = await cookies();
    cookieStore.delete('session');
    cookieStore.delete('ordermint_staff_app');
    return apiResponse({ loggedOut: true }, 'Logged out of OrderMint Staff');
  } catch (error) {
    return apiError(error);
  }
}

export const POST = limitLogin('staff-app/auth', (b) => b.identifier, signIn)
