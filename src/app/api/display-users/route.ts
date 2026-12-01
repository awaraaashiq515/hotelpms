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

async function ensureDisplayUserTable() {
  try {
    const dbUrl = process.env.DATABASE_URL || '';
    const isSqlite = dbUrl.startsWith('file:') || !dbUrl.startsWith('postgres');

    if (isSqlite) {
      // If table was previously created with TIMESTAMP(3) on SQLite and has no rows, recreate with DATETIME
      try {
        const cols: any[] = await prisma.$queryRawUnsafe(`PRAGMA table_info("DisplayUser")`);
        const badCol = cols.find((c) => String(c.type || '').toUpperCase().includes('TIMESTAMP'));
        if (badCol) {
          const countRes: any[] = await prisma.$queryRawUnsafe(`SELECT COUNT(*) as cnt FROM "DisplayUser"`);
          const cnt = Number(countRes?.[0]?.cnt || 0);
          if (cnt === 0) {
            await prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS "DisplayUser"`);
          }
        }
      } catch {
        // ignore
      }

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "DisplayUser" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "organizationId" TEXT NOT NULL,
          "propertyId" TEXT NOT NULL,
          "name" TEXT NOT NULL,
          "username" TEXT NOT NULL,
          "passwordHash" TEXT NOT NULL,
          "pin" TEXT,
          "assignedDisplays" TEXT NOT NULL DEFAULT '[]',
          "defaultDisplay" TEXT,
          "autoOpen" BOOLEAN NOT NULL DEFAULT true,
          "isActive" BOOLEAN NOT NULL DEFAULT true,
          "lastLoginAt" DATETIME,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);
    } else {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "DisplayUser" (
          "id" TEXT NOT NULL,
          "organizationId" TEXT NOT NULL,
          "propertyId" TEXT NOT NULL,
          "name" TEXT NOT NULL,
          "username" TEXT NOT NULL,
          "passwordHash" TEXT NOT NULL,
          "pin" TEXT,
          "assignedDisplays" TEXT NOT NULL DEFAULT '[]',
          "defaultDisplay" TEXT,
          "autoOpen" BOOLEAN NOT NULL DEFAULT true,
          "isActive" BOOLEAN NOT NULL DEFAULT true,
          "lastLoginAt" TIMESTAMP(3),
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "DisplayUser_pkey" PRIMARY KEY ("id")
        );
      `);
    }

    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "DisplayUser_username_key" ON "DisplayUser"("username");
    `);
  } catch {
    // Ignore if already exists
  }
}

const createDisplayUserSchema = z.object({
  name: z.string().min(2, 'Display name must be at least 2 characters'),
  username: z
    .string()
    .min(2, 'Username must be at least 2 characters')
    .regex(/^[a-zA-Z0-9._@-]+$/, 'Username can only contain letters, numbers, ., _, @, and -'),
  password: z.string().min(4, 'Password must be at least 4 characters'),
  pin: z
    .string()
    .regex(/^\d{4,6}$/, 'PIN must be 4 to 6 digits')
    .optional()
    .nullable()
    .or(z.literal('')),
  propertyId: z.string().optional().nullable(),
  assignedDisplays: z
    .array(z.string())
    .min(1, 'Select at least one display')
    .refine(
      (arr) => arr.every((k) => VALID_DISPLAY_KEYS.includes(k as any)),
      'Invalid display key selected'
    ),
  defaultDisplay: z.string().optional().nullable(),
  autoOpen: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
});

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !session.organizationId) {
      return apiError(new Error('Unauthorized'), 401);
    }
    if (BLOCKED_NON_ADMIN_ROLES.includes(session.role)) {
      return apiError(new Error('Forbidden: Admin access required'), 403);
    }

    const whereOrg =
      session.role === 'SUPER_ADMIN' ? {} : { organizationId: session.organizationId };

    let displayUsers: any[] = [];
    try {
      displayUsers = await prisma.displayUser.findMany({
        where: whereOrg,
        include: {
          property: {
            select: { id: true, name: true, code: true, type: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      });
    } catch (err: any) {
      if (err?.code === 'P2021') {
        await ensureDisplayUserTable();
        displayUsers = [];
      } else {
        throw err;
      }
    }

    const properties = await prisma.property.findMany({
      where: whereOrg,
      select: { id: true, name: true, code: true, type: true },
      orderBy: { name: 'asc' },
    });

    const safeUsers = displayUsers.map(({ passwordHash, ...rest }) => ({
      ...rest,
      assignedDisplays: parseAssignedDisplays(rest.assignedDisplays),
    }));

    return apiResponse(
      {
        displayUsers: safeUsers,
        properties,
      },
      'Display users fetched successfully'
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !session.organizationId) {
      return apiError(new Error('Unauthorized'), 401);
    }
    if (BLOCKED_NON_ADMIN_ROLES.includes(session.role)) {
      return apiError(new Error('Forbidden: Admin access required'), 403);
    }

    await ensureDisplayUserTable();

    const body = await request.json();
    const parsed = createDisplayUserSchema.parse(body);

    const normalizedUsername = parsed.username.toLowerCase().trim();

    const existing = await prisma.displayUser.findUnique({
      where: { username: normalizedUsername },
    });
    if (existing) {
      return apiError(new Error('Username is already taken. Please choose another.'), 409);
    }

    let targetPropertyId = parsed.propertyId || session.propertyId;
    if (!targetPropertyId) {
      const firstProp = await prisma.property.findFirst({
        where: { organizationId: session.organizationId },
        select: { id: true },
      });
      targetPropertyId = firstProp?.id || null;
    }

    if (!targetPropertyId) {
      return apiError(new Error('No property found for this organization'), 400);
    }

    // Verify property belongs to organization (unless SUPER_ADMIN)
    if (session.role !== 'SUPER_ADMIN') {
      const prop = await prisma.property.findFirst({
        where: { id: targetPropertyId, organizationId: session.organizationId },
        select: { id: true },
      });
      if (!prop) {
        return apiError(new Error('Invalid property selected'), 403);
      }
    }

    const passwordHash = await hashPassword(parsed.password);
    const defaultDisplay =
      parsed.defaultDisplay && parsed.assignedDisplays.includes(parsed.defaultDisplay)
        ? parsed.defaultDisplay
        : parsed.assignedDisplays[0];

    const created = await prisma.displayUser.create({
      data: {
        organizationId: session.organizationId,
        propertyId: targetPropertyId,
        name: parsed.name.trim(),
        username: normalizedUsername,
        passwordHash,
        pin: parsed.pin ? parsed.pin.trim() : null,
        assignedDisplays: JSON.stringify(parsed.assignedDisplays),
        defaultDisplay,
        autoOpen: parsed.autoOpen ?? true,
        isActive: parsed.isActive ?? true,
      },
      include: {
        property: {
          select: { id: true, name: true, code: true, type: true },
        },
      },
    });

    const { passwordHash: _, ...safeUser } = created;
    return apiResponse(
      { ...safeUser, assignedDisplays: parseAssignedDisplays(safeUser.assignedDisplays) },
      'Display user created successfully',
      201
    );
  } catch (error) {
    return apiError(error);
  }
}
