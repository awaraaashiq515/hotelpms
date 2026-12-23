import { NextRequest } from 'next/server';
import { z } from 'zod';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { comparePassword } from '@/lib/auth';
import { apiError, apiResponse } from '@/lib/api-utils';
import { encrypt, getSession, SessionPayload, slugify } from '@/lib/session';
import { parseAssignedDisplays } from '@/lib/displays';
import { limitLogin } from '@/lib/login-limit';

export const dynamic = 'force-dynamic';

const displayLoginSchema = z.object({
  username: z.string().optional(),
  password: z.string().optional(),
  pin: z.string().optional(),
});

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return apiResponse({ authenticated: false, user: null });
    }

    if (session.role === 'DISPLAY_USER' && session.displayUserId) {
      const displayUser = await prisma.displayUser.findUnique({
        where: { id: session.displayUserId },
        include: {
          property: { select: { id: true, name: true, code: true, type: true } },
          organization: { select: { id: true, name: true, subscriptionStatus: true } },
        },
      });

      if (!displayUser || !displayUser.isActive) {
        return apiResponse({ authenticated: false, user: null });
      }

      return apiResponse({
        authenticated: true,
        user: {
          id: displayUser.id,
          name: displayUser.name,
          username: displayUser.username,
          role: 'DISPLAY_USER',
          organizationId: displayUser.organizationId,
          organizationName: displayUser.organization?.name || null,
          propertyId: displayUser.propertyId,
          propertyCode: displayUser.property?.code || null,
          propertyName: displayUser.property?.name || null,
          assignedDisplays: parseAssignedDisplays(displayUser.assignedDisplays),
          defaultDisplay: displayUser.defaultDisplay,
          autoOpen: displayUser.autoOpen,
        },
      });
    }

    // If an admin is already logged in on this browser, let the client know
    return apiResponse({
      authenticated: false,
      pmsSessionRole: session.role,
    });
  } catch (error) {
    return apiError(error);
  }
}

async function signIn(request: NextRequest) {
  try {
    const body = await request.json();
    const { username, password, pin } = displayLoginSchema.parse(body);

    const cleanUsername = username?.toLowerCase().trim();
    const cleanPin = pin?.trim();

    if (!cleanUsername && !cleanPin) {
      return apiError(new Error('Please enter your Username & Password or Quick PIN'), 400);
    }

    let displayUser = null;

    if (cleanUsername) {
      displayUser = await prisma.displayUser.findUnique({
        where: { username: cleanUsername },
        include: {
          property: { select: { id: true, name: true, code: true, type: true } },
          organization: {
            select: {
              id: true,
              name: true,
              businessType: true,
              subscriptionStatus: true,
              packageEndDate: true,
            },
          },
        },
      });

      if (!displayUser || !displayUser.isActive) {
        return apiError(new Error('Invalid username or display account is disabled'), 401);
      }

      if (password) {
        const valid = await comparePassword(password, displayUser.passwordHash);
        if (!valid) {
          return apiError(new Error('Incorrect password'), 401);
        }
      } else if (cleanPin) {
        if (!displayUser.pin || displayUser.pin !== cleanPin) {
          return apiError(new Error('Incorrect PIN'), 401);
        }
      } else {
        return apiError(new Error('Password or PIN is required'), 400);
      }
    } else if (cleanPin) {
      const matches = await prisma.displayUser.findMany({
        where: { pin: cleanPin, isActive: true },
        include: {
          property: { select: { id: true, name: true, code: true, type: true } },
          organization: {
            select: {
              id: true,
              name: true,
              businessType: true,
              subscriptionStatus: true,
              packageEndDate: true,
            },
          },
        },
        take: 2,
      });

      if (matches.length === 0) {
        return apiError(new Error('Invalid Quick PIN'), 401);
      }
      if (matches.length > 1) {
        return apiError(
          new Error('Multiple displays share this PIN. Please enter your Username + PIN.'),
          400
        );
      }
      displayUser = matches[0];
    }

    if (!displayUser) {
      return apiError(new Error('Invalid credentials'), 401);
    }

    await prisma.displayUser.update({
      where: { id: displayUser.id },
      data: { lastLoginAt: new Date() },
    });

    const sessionPayload: SessionPayload = {
      id: displayUser.id,
      email: displayUser.username,
      roleId: 'DISPLAY_USER',
      role: 'DISPLAY_USER',
      organizationId: displayUser.organizationId,
      organizationName: displayUser.organization?.name ?? null,
      organizationSlug: displayUser.organization?.name
        ? slugify(displayUser.organization.name)
        : null,
      propertyId: displayUser.propertyId,
      propertyCode: displayUser.property?.code ?? null,
      propertySlug: displayUser.property?.name
        ? slugify(displayUser.property.name)
        : null,
      propertyType: displayUser.property?.type ?? null,
      businessType: displayUser.organization?.businessType ?? null,
      onboardingCompleted: true,
      packageEndDate: displayUser.organization?.packageEndDate?.toISOString() ?? null,
      subscriptionStatus: displayUser.organization?.subscriptionStatus ?? 'ACTIVE',
      displayUserId: displayUser.id,
      displayUserName: displayUser.name,
      assignedDisplays: parseAssignedDisplays(displayUser.assignedDisplays),
      defaultDisplay: displayUser.defaultDisplay,
      autoOpen: displayUser.autoOpen,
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

    return apiResponse(
      {
        user: {
          id: displayUser.id,
          name: displayUser.name,
          username: displayUser.username,
          role: 'DISPLAY_USER',
          organizationId: displayUser.organizationId,
          organizationName: displayUser.organization?.name || null,
          propertyId: displayUser.propertyId,
          propertyCode: displayUser.property?.code || null,
          propertyName: displayUser.property?.name || null,
          assignedDisplays: parseAssignedDisplays(displayUser.assignedDisplays),
          defaultDisplay: displayUser.defaultDisplay,
          autoOpen: displayUser.autoOpen,
        },
      },
      'Logged in to OrderMint Display'
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE() {
  try {
    const cookieStore = await cookies();
    cookieStore.delete('session');
    return apiResponse({ loggedOut: true }, 'Logged out of OrderMint Display');
  } catch (error) {
    return apiError(error);
  }
}

export const POST = limitLogin('ordermint-display/auth', (b) => b.username, signIn)
