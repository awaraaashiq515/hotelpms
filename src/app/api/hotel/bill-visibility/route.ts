import { NextRequest } from 'next/server';
import { sameOrganization } from '@/lib/staff-scope';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import {
  DEFAULT_BILL_VISIBILITY_CONFIG,
  allBillsDisabledConfig,
  getBillVisibilityConfig,
  isAllHidden,
  setBillVisibilityConfig,
} from '@/lib/bill-visibility';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession().catch(() => null);
    const { searchParams } = new URL(request.url);
    let propertyId = searchParams.get('propertyId') || (session as any)?.propertyId || null;

    if (!propertyId && session?.organizationId) {
      const firstProp = await prisma.property.findFirst({
        where: { organizationId: session.organizationId },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      });
      propertyId = firstProp?.id || null;
    }

    if (!propertyId) {
      return apiResponse({ hidden: false, config: { ...DEFAULT_BILL_VISIBILITY_CONFIG } });
    }

    const config = await getBillVisibilityConfig(propertyId);
    return apiResponse({ hidden: isAllHidden(config), config });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    if (session.role === 'HOTEL_RECEPTIONIST') {
      return apiError(new Error('Access Denied: Receptionist role cannot modify this setting.'), 403);
    }

    const body = await request.json();
    const propertyId = body.propertyId || (session as any).propertyId;
    if (propertyId && !(await sameOrganization(session, propertyId))) return apiError(new Error('Property not found'), 404);
    if (!propertyId) return apiError(new Error('propertyId is required'), 400);

    const patch =
      body.config && typeof body.config === 'object'
        ? body.config
        : typeof body.hidden === 'boolean'
        ? body.hidden
          ? allBillsDisabledConfig()
          : { ...DEFAULT_BILL_VISIBILITY_CONFIG }
        : {};

    const updated = await setBillVisibilityConfig(propertyId, patch);

    // Sync across all properties in the same organization so multi-branch hotels behave consistently
    const prop = await prisma.property.findUnique({
      where: { id: propertyId },
      select: { organizationId: true },
    });
    const orgId = prop?.organizationId || session.organizationId;
    if (orgId) {
      const siblingProps = await prisma.property.findMany({
        where: { organizationId: orgId },
        select: { id: true },
      });
      await Promise.all(
        siblingProps
          .filter((p) => p.id !== propertyId)
          .map((p) => setBillVisibilityConfig(p.id, updated))
      );
    }

    const hidden = isAllHidden(updated);
    return apiResponse(
      { hidden, config: updated },
      hidden ? 'All bills hidden everywhere' : 'Bill & receipt settings updated'
    );
  } catch (error) {
    return apiError(error);
  }
}
