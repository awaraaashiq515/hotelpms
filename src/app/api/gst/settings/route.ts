import { NextRequest, NextResponse } from 'next/server';
import { effectiveItemTax } from '@/lib/hotel/fnb-tax';
import { forgetSpecifiedPremises, specifiedPremisesInfo } from '@/lib/hotel/fnb-tax-server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { validateGstin } from '@/lib/hotel/gst-validation';

const GST_ADMIN_ROLES = ['SUPER_ADMIN', 'OWNER', 'ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'HOTEL_MANAGER'];

// GET — Fetch current GST settings for property
export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const propertyId = await resolveAdminProperty(session, prisma);
    if (!propertyId) return apiError(new Error('No property found for this account'), 404);

    const property = await prisma.property.findFirst({
      where: { id: propertyId },
      select: {
        id: true,
        name: true,
        brandName: true,
        stateCode: true,
        taxDetails: true,
        organization: {
          select: {
            gstNumber: true,
            legalName: true,
            name: true,
          }
        }
      }
    });

    if (!property) return apiError(new Error('Property not found'), 404);

    // Parse taxDetails JSON for HSN defaults & specifiedPremises
    let hsnDefaults: Record<string, any> = {};
    let specifiedPremises = false;
    let propertyGstin = '';
    try {
      const td = JSON.parse(property.taxDetails || '{}');
      hsnDefaults = td.hsnDefaults || {};
      specifiedPremises = Boolean(td.specifiedPremises);
      propertyGstin = td.gstin || '';
    } catch {
      propertyGstin = property.taxDetails || '';
    }

    return apiResponse({
      propertyId: property.id,
      propertyName: property.brandName || property.name,
      gstin: propertyGstin || property.organization?.gstNumber || '',
      legalName: property.organization?.legalName || property.organization?.name || '',
      stateCode: property.stateCode || '',
      hsnDefaults,
      specifiedPremises, // opt-in declaration filed
      // G-05: status this FY = prior-year test (any room > ₹7,500/day) or declaration
      premises: await specifiedPremisesInfo(property.id),
    }, 'GST settings fetched successfully');

  } catch (error) {
    console.error('GST Settings GET Error:', error);
    return apiError(error);
  }
}

// PATCH — Update GST settings
export async function PATCH(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);
    // G-16: only owners / admins / managers may change the GSTIN or the premises status
    if (!GST_ADMIN_ROLES.includes(String((session as any).role || ''))) {
      return apiError(new Error('Only the hotel owner, admin or manager can change GST settings.'), 403);
    }

    const body = await request.json();
    const { gstin, legalName, stateCode, hsnDefaults, specifiedPremises } = body;

    let normalizedGstin = '';
    if (gstin !== undefined && String(gstin).trim() !== '') {
      const check = validateGstin(gstin);
      if (!check.valid) {
        return apiError(new Error(check.error || 'Invalid GSTIN'), 400);
      }
      normalizedGstin = check.normalized;
    }

    const propertyId = await resolveAdminProperty(session, prisma);
    if (!propertyId) return apiError(new Error('No property found'), 404);

    const property = await prisma.property.findFirst({
      where: { id: propertyId },
      select: { id: true, taxDetails: true, organizationId: true }
    });
    if (!property) return apiError(new Error('Property not found'), 404);

    let existingTaxDetails: Record<string, any> = {};
    try {
      existingTaxDetails = JSON.parse(property.taxDetails || '{}');
    } catch {
      if (property.taxDetails && !property.taxDetails.trim().startsWith('{')) {
        existingTaxDetails = { gstin: property.taxDetails.trim() };
      }
    }

    const updatedTaxDetails = {
      ...existingTaxDetails,
      ...(normalizedGstin ? { gstin: normalizedGstin } : {}),
      ...(specifiedPremises !== undefined ? { specifiedPremises: Boolean(specifiedPremises) } : {}),
      hsnDefaults: hsnDefaults || existingTaxDetails.hsnDefaults || {},
    };

    // Update property
    await prisma.property.update({
      where: { id: property.id },
      data: {
        stateCode: stateCode || undefined,
        taxDetails: JSON.stringify(updatedTaxDetails),
      }
    });

    // Update Organization: gstin + legalName
    // G-16: the organisation GSTIN is only a fallback. With several properties (often several
    // GSTINs) saving one property must not overwrite the others' GSTIN.
    const siblingCount = await prisma.property.count({ where: { organizationId: property.organizationId } });
    if (siblingCount <= 1 && (normalizedGstin || legalName)) {
      await prisma.organization.update({
        where: { id: property.organizationId },
        data: {
          ...(normalizedGstin && { gstNumber: normalizedGstin }),
          ...(legalName && { legalName }),
        }
      });
    }

    // G-04: keep each restaurant-service product's stored rate equal to what the POS charges
    forgetSpecifiedPremises(property.id);
    const premises = await specifiedPremisesInfo(property.id);
    const sp = Boolean(premises?.specified);
    const products = await prisma.product.findMany({
      where: { propertyId: property.id },
      select: { id: true, taxRate: true, taxType: true, hsnCode: true },
    });
    const updates = products
      .map((p: any) => ({ id: p.id, from: p.taxRate, to: effectiveItemTax(p, sp).rate }))
      .filter((u: any) => u.from !== u.to);
    for (const u of updates) await prisma.product.update({ where: { id: u.id }, data: { taxRate: u.to } });

    return apiResponse({ productsRateUpdated: updates.length, premises }, 'GST settings updated successfully');
  } catch (error) {
    console.error('GST Settings PATCH Error:', error);
    return apiError(error);
  }
}
