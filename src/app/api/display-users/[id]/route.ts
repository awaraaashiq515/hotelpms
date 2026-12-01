import { NextRequest } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { hashPassword } from '@/lib/auth';
import { apiError, apiResponse } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { parseAssignedDisplays, VALID_DISPLAY_KEYS } from '@/lib/displays';

export const dynamic = 'force-dynamic';

const BLOCKED_NON_ADMIN_ROLES = [
  'DISPLAY_USER',
  'GUEST',
  'DELIVERY_RIDER',
  'SINGER',
];

const updateDisplayUserSchema = z.object({
  name: z.string().min(2).optional(),
  username: z
    .string()
    .min(2)
    .regex(/^[a-zA-Z0-9._@-]+$/, 'Username can only contain letters, numbers, ., _, @, and -')
    .optional(),
  password: z.string().min(4).optional().or(z.literal('')),
  pin: z
    .string()
    .regex(/^\d{4,6}$/, 'PIN must be 4 to 6 digits')
    .optional()
    .nullable()
    .or(z.literal('')),
  propertyId: z.string().optional(),
  assignedDisplays: z
    .array(z.string())
    .min(1, 'Select at least one display')
    .refine(
      (arr) => arr.every((k) => VALID_DISPLAY_KEYS.includes(k as any)),
      'Invalid display key selected'
    )
    .optional(),
  defaultDisplay: z.string().optional().nullable(),
  autoOpen: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session || !session.organizationId) {
      return apiError(new Error('Unauthorized'), 401);
    }
    if (BLOCKED_NON_ADMIN_ROLES.includes(session.role)) {
      return apiError(new Error('Forbidden'), 403);
    }

    const { id } = await context.params;
    const existing = await prisma.displayUser.findUnique({ where: { id } });
    if (!existing) {
      return apiError(new Error('Display user not found'), 404);
    }
    if (session.role !== 'SUPER_ADMIN' && existing.organizationId !== session.organizationId) {
      return apiError(new Error('Forbidden'), 403);
    }

    const body = await request.json();
    const parsed = updateDisplayUserSchema.parse(body);

    const data: any = {};
    if (parsed.name !== undefined) data.name = parsed.name.trim();
    if (parsed.username !== undefined) {
      const normalized = parsed.username.toLowerCase().trim();
      if (normalized !== existing.username) {
        const conflict = await prisma.displayUser.findUnique({
          where: { username: normalized },
        });
        if (conflict) {
          return apiError(new Error('Username is already taken'), 409);
        }
      }
      data.username = normalized;
    }
    if (parsed.password && parsed.password.trim().length > 0) {
      data.passwordHash = await hashPassword(parsed.password);
    }
    if (parsed.pin !== undefined) {
      data.pin = parsed.pin ? parsed.pin.trim() : null;
    }
    if (parsed.propertyId !== undefined) {
      data.propertyId = parsed.propertyId;
    }
    if (parsed.assignedDisplays !== undefined) {
      data.assignedDisplays = JSON.stringify(parsed.assignedDisplays);
      const nextDefault =
        parsed.defaultDisplay && parsed.assignedDisplays.includes(parsed.defaultDisplay)
          ? parsed.defaultDisplay
          : existing.defaultDisplay && parsed.assignedDisplays.includes(existing.defaultDisplay)
          ? existing.defaultDisplay
          : parsed.assignedDisplays[0];
      data.defaultDisplay = nextDefault;
    } else if (parsed.defaultDisplay !== undefined) {
      data.defaultDisplay = parsed.defaultDisplay;
    }
    if (parsed.autoOpen !== undefined) data.autoOpen = parsed.autoOpen;
    if (parsed.isActive !== undefined) data.isActive = parsed.isActive;

    const updated = await prisma.displayUser.update({
      where: { id },
      data,
      include: {
        property: {
          select: { id: true, name: true, code: true, type: true },
        },
      },
    });

    const { passwordHash: _, ...safeUser } = updated;
    return apiResponse(
      { ...safeUser, assignedDisplays: parseAssignedDisplays(safeUser.assignedDisplays) },
      'Display user updated successfully'
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session || !session.organizationId) {
      return apiError(new Error('Unauthorized'), 401);
    }
    if (BLOCKED_NON_ADMIN_ROLES.includes(session.role)) {
      return apiError(new Error('Forbidden'), 403);
    }

    const { id } = await context.params;
    const existing = await prisma.displayUser.findUnique({ where: { id } });
    if (!existing) {
      return apiError(new Error('Display user not found'), 404);
    }
    if (session.role !== 'SUPER_ADMIN' && existing.organizationId !== session.organizationId) {
      return apiError(new Error('Forbidden'), 403);
    }

    await prisma.displayUser.delete({ where: { id } });
    return apiResponse({ id }, 'Display user deleted successfully');
  } catch (error) {
    return apiError(error);
  }
}
