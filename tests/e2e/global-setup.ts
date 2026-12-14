/**
 * Signs a session for the seeded test admin and saves it as Playwright
 * storage state, so every spec starts logged in.
 *
 * Why not drive the login form? The login route requires a captcha whose
 * answer only exists inside a server-encrypted cookie, so it cannot be solved
 * from a test. The alternative would be a captcha bypass flag in the login
 * route — a hole in an auth control, shipped to production, to make tests
 * convenient. Minting the cookie here keeps that hole out of the codebase
 * entirely: this file is test-only and the production auth path is untouched.
 *
 * The login screen itself is still covered, in tests/e2e/login.spec.ts, from a
 * clean context with no stored session.
 *
 * The JWT is signed with the same algorithm, secret and cookie name the app
 * uses (see src/lib/session.ts and src/lib/jwt-secret.ts). It is signed here
 * with `jose` rather than imported from src/lib/session, because that module
 * imports `next/headers`, which cannot load outside a Next.js request.
 */
import { PrismaClient } from '@prisma/client';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { SignJWT } from 'jose';
import { STORAGE_STATE } from './storage-state';

export { STORAGE_STATE } from './storage-state';

/** Mirrors src/lib/jwt-secret.ts, including its development fallback. */
function jwtKey(): Uint8Array {
  const DEV_FALLBACK = 'super-secret-default-key-change-it-in-prod';
  const secret = process.env.JWT_SECRET || DEV_FALLBACK;
  return new TextEncoder().encode(secret);
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export default async function globalSetup() {
  const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
  const prisma = new PrismaClient();

  try {
    const user = await prisma.user.findUnique({
      where: { email: 'admin@example.com' },
      include: { role: true, organization: true },
    });

    if (!user) {
      throw new Error(
        'Seeded user admin@example.com not found. Run "npm run db:seed" and "npm run db:seed:e2e" first.',
      );
    }

    const property = await prisma.property.findUnique({
      where: { code: 'MB01' },
    });

    if (!property) {
      throw new Error('Seeded property MB01 not found. Run "npm run db:seed".');
    }

    const token = await new SignJWT({
      id: user.id,
      email: user.email,
      roleId: user.roleId,
      role: user.role?.name ?? 'SUPER_ADMIN',
      organizationId: user.organizationId,
      organizationName: user.organization?.name ?? null,
      organizationSlug: slugify(user.organization?.name ?? 'test-org'),
      propertyId: property.id,
      propertyCode: property.code,
      propertySlug: slugify(property.name),
      onboardingCompleted: true,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('8h')
      .sign(jwtKey());

    const { hostname } = new URL(baseURL);

    const state = {
      cookies: [
        {
          name: 'session',
          value: token,
          domain: hostname,
          path: '/',
          // 8 hours, matching the app's own session lifetime.
          expires: Math.floor(Date.now() / 1000) + 8 * 60 * 60,
          httpOnly: true,
          secure: baseURL.startsWith('https://'),
          sameSite: 'Lax' as const,
        },
      ],
      origins: [],
    };

    await mkdir(path.dirname(STORAGE_STATE), { recursive: true });
    await writeFile(STORAGE_STATE, JSON.stringify(state, null, 2));

    console.log(
      `[e2e] signed a session for ${user.email} on property ${property.code}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}
