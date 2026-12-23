import { scrubPropertySecrets } from '@/lib/property-secrets';
import { NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { PropertyAccessError, resolveAuthorizedPropertyId } from '@/lib/property-access'

export type ApiResponse<T = any> = {
  success: boolean
  message?: string
  data?: T
  error?: any
}

// Helper for standardizing successful API JSON responses
/**
 * Standard success response. Hotel credential columns (see PROPERTY_SECRET_FIELDS) are
 * removed wherever a property record is nested in `data`, so a route that includes
 * `property: true` cannot leak tokens or PINs to the browser.
 */
export function apiResponse<T>(data: T, message: string = 'Success', status: number = 200) {
  return NextResponse.json(
    {
      success: true,
      message,
      data: scrubPropertySecrets(data),
    },
    { status }
  )
}

/**
 * Same as apiResponse but keeps credential columns. Only for the admin settings
 * routes that edit those credentials and already check the caller's role.
 */
export function apiResponseWithSecrets<T>(data: T, message: string = 'Success', status: number = 200) {
  return NextResponse.json({ success: true, message, data }, { status })
}

// Centralized error handler for API Routes
export function apiError(error: any, status: number = 500, message: string = 'Internal Server Error') {
  // An access error carries its own status (401/403/404); never report it as a server fault.
  // So does a business rule that refuses the request (4xx).
  const ownStatus = error instanceof Error ? Number((error as any).status) : 0;
  if (Number.isInteger(ownStatus) && ownStatus >= 400 && ownStatus < 500) status = ownStatus;
  // A request whose body is missing or broken is the sender's mistake, not a server fault
  const badBody = error instanceof SyntaxError && /JSON/i.test(error.message);
  if (badBody) status = 400;
  const finalMessage = badBody ? 'The request is empty or not valid JSON.' : error instanceof Error ? error.message : message;
  
  // Don't flood server logs with expected user-side errors (400, 401, 404)
  const silentStatuses = [400, 401, 403, 404, 409];
  const isSilentMessage = ['Unauthorized', 'Captcha expired', 'Invalid captcha'].some(m => finalMessage.includes(m));

  if (!silentStatuses.includes(status) && !isSilentMessage) {
    console.error('[API Error]:', error);
  }

  // Handle Zod Validation Errors
  if (error instanceof ZodError) {
    // Extract first human-readable message from issues
    const firstMsg = error.issues?.[0]?.message || 'Validation failed';
    return NextResponse.json(
      {
        success: false,
        message: firstMsg,
        error: firstMsg,
      },
      { status: 400 }
    )
  }

  // Handle Prisma Errors
  if (error?.code) {
    // Example: Unique constraint violation
    if (error.code === 'P2002') {
      return NextResponse.json(
        {
          success: false,
          message: 'A record with this value already exists.',
        },
        { status: 409 }
      )
    }
  }

  // Never show raw database / Prisma internals (SQL, table names, codes) to users.
  // The full error is logged above for debugging.
  const isDbInternal =
    /prisma|Raw query failed|\$executeRaw|\$queryRaw|ERROR: |relation ".*" does not exist|column ".*" does not exist/i.test(finalMessage) ||
    String(error?.name || '').startsWith('PrismaClient');
  const safeMessage = isDbInternal ? 'Something went wrong while saving. Please try again or contact support.' : finalMessage;
  if (isDbInternal && (silentStatuses.includes(status) || isSilentMessage)) {
    console.error('[API Error]:', error);
  }

  return NextResponse.json(
    {
      success: false,
      message: safeMessage,
      error: safeMessage,
    },
    { status }
  )
}

/**
 * Standardized Multi-Tenant Filter Generator
 * 
 * - SUPER_ADMIN: Can see everything, or filter by propertyId if provided.
 * - ADMIN: Restricted to their organization, can optionally filter by propertyId.
 * - POSSYSTEM / Others: Strictly restricted to their home property.
 */
export function getMultiTenantWhere(session: any, propertyIdParam?: string | null) {
  const { role, organizationId, propertyId: sessionPropId } = session;

  // 1. SUPER_ADMIN: Global visibility, but can filter by property if requested
  if (role === 'SUPER_ADMIN') {
    if (propertyIdParam && propertyIdParam !== 'all' && propertyIdParam !== 'null' && propertyIdParam !== 'undefined') {
      return { propertyId: propertyIdParam };
    }
    return {};
  }

  // 2. ADMIN / HOTEL: Organization-wide visibility by default
  const isOrgAdmin = [
    'RESTAURANTS_ADMIN',
    'HOTEL_ADMIN',
    'SUPER_ADMIN',
    'ADMIN',
    'HOTEL_MANAGER',
    'HOTEL_RECEPTIONIST',
    'OWNER'
  ].includes(role);

  if (isOrgAdmin) {
    if (!organizationId) {
      console.warn('[Security] Admin session missing organizationId. Restricted to home property.');
      // Security: without an organization we cannot verify a requested property — use the home property only.
      return { propertyId: sessionPropId || 'none' };
    }
    
    // Explicit property selection takes priority
    if (propertyIdParam && propertyIdParam !== 'all' && propertyIdParam !== 'null' && propertyIdParam !== 'undefined') {
      return { propertyId: propertyIdParam, property: { organizationId } };
    }
    
    // Fallback to searching all properties in the organization
    return { property: { organizationId } };
  }

  // 3. POSSYSTEM / STAFF: Strictly restricted to their home property.
  // Security: a propertyId from the request is ignored for staff (it used to override the session).
  return { propertyId: sessionPropId || 'none' };
}

/**
 * Standardized Property Resolver for APIs that work with a single property context.
 * Useful for GST Filing, Settings, and other non-list APIs.
 */
export async function resolveAdminProperty(session: any, prisma: any): Promise<string | null> {
  const { role, organizationId, propertyId: sessionPropId } = session;

  // 1. If session has a fixed propertyId (POS systems), use it
  if (sessionPropId) return sessionPropId;

  // 2. For Admins/Super Admins, if they don't have a specific property selected in session,
  // pick the first one from their organization to provide a default context.
  if (organizationId && (role === 'RESTAURANTS_ADMIN' || role === 'SUPER_ADMIN')) {
    const prop = await prisma.property.findFirst({
      where: { organizationId },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    return prop?.id ?? null;
  }

  return null;
}

/**
 * Resolves any property identifier (CUID id, property code, name, or URL slug like 'main-hotel')
 * to the actual Property record from the database.
 *
 * With a session, the matched property must be one the signed-in user may use, otherwise a
 * PropertyAccessError (403) is thrown. Falls back to the session's own property only when
 * no property was named. It never falls back to another hotel's property.
 */
export async function resolvePropertyIdentifier(
  identifier?: string | null,
  session?: any,
  prismaClient?: any
): Promise<{ id: string; name: string; code: string } | null> {
  const p = prismaClient || (await import('@/lib/prisma')).prisma;
  const clean = identifier?.trim();
  const authorize = async (prop: { id: string; name: string; code: string }) => {
    if (session) await resolveAuthorizedPropertyId(session, { propertyId: prop.id }, p);
    return prop;
  };

  if (clean && clean !== 'all' && clean !== 'null' && clean !== 'undefined') {
    const spaced = clean.replace(/[-_]+/g, ' ');

    // 1. Direct Prisma match on id, code, uppercase code, or exact name
    let prop = await p.property.findFirst({
      where: {
        OR: [
          { id: clean },
          { code: clean },
          { code: clean.toUpperCase() },
          { name: clean },
          { name: spaced },
        ],
      },
      select: { id: true, name: true, code: true },
    });

    if (prop) return authorize(prop);

    // 2. In-memory comparison for case-insensitivity and slug match
    const all = await p.property.findMany({
      select: { id: true, name: true, code: true },
    });

    const targetLower = clean.toLowerCase();
    const targetSpaced = targetLower.replace(/[-_]+/g, ' ');

    const slugifyInline = (text: string) =>
      text
        .toString()
        .toLowerCase()
        .trim()
        .replace(/\s+/g, '-')
        .replace(/[^\w\-]+/g, '')
        .replace(/\-\-+/g, '-');

    prop = all.find((item: any) => {
      const nameLower = (item.name || '').toLowerCase();
      const codeLower = (item.code || '').toLowerCase();
      const slugName = slugifyInline(item.name || '');
      const slugCode = slugifyInline(item.code || '');
      return (
        item.id === clean ||
        codeLower === targetLower ||
        nameLower === targetLower ||
        nameLower === targetSpaced ||
        slugName === targetLower ||
        slugCode === targetLower
      );
    });

    if (prop) return authorize(prop);

    // A property was named but does not exist: do not quietly use a different one.
    return null;
  }

  // 3. Fallback to session propertyId
  if (session?.propertyId) {
    const prop = await p.property.findUnique({
      where: { id: session.propertyId },
      select: { id: true, name: true, code: true },
    });
    if (prop) return prop;
  }

  // 4. Fallback to admin property in user's organization
  if (session) {
    const adminPropId = await resolveAdminProperty(session, p);
    if (adminPropId) {
      const prop = await p.property.findUnique({
        where: { id: adminPropId },
        select: { id: true, name: true, code: true },
      });
      if (prop) return prop;
    }
  }

  return null;
}
