import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { validateGstin } from '@/lib/hotel/gst-validation';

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
      specifiedPremises,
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
    if (normalizedGstin || legalName) {
      await prisma.organization.update({
        where: { id: property.organizationId },
        data: {
          ...(normalizedGstin && { gstNumber: normalizedGstin }),
          ...(legalName && { legalName }),
        }
      });
    }

    return apiResponse(null, 'GST settings updated successfully');
  } catch (error) {
    console.error('GST Settings PATCH Error:', error);
    return apiError(error);
  }
}
