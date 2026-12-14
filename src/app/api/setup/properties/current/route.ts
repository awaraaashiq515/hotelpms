import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiResponseWithSecrets, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();

    if (!session) {
      return apiError(new Error('Unauthorized'), 401);
    }

    const propertyId = (session.propertyId as string | null) || (await (async () => {
      const first: any[] = await (prisma as any).$queryRawUnsafe(
        'SELECT id FROM "Property" WHERE "organizationId" = $1 ORDER BY "createdAt" ASC LIMIT 1',
        session.organizationId
      );
      return first.length > 0 ? first[0].id : null;
    })());

    if (!propertyId) {
      return apiError(new Error('Unauthorized or no property selected'), 401);
    }

    // Using Raw SQL to fetch the full property record
    const properties: any[] = await (prisma as any).$queryRawUnsafe(
      'SELECT * FROM "Property" WHERE "id" = $1 LIMIT 1',
      propertyId
    );

    if (properties.length === 0) {
      return apiError(new Error('Property not found'), 404);
    }

    const property = { ...properties[0] };

    // Security fix (H10): Never send sensitive secrets, tokens or plain passwords to the browser
    property.hasGmailPassword = Boolean(property.gmailAppPassword);
    property.gmailAppPassword = property.gmailAppPassword ? '••••••••••••••••' : '';
    if (property.posTerminalPin) {
      property.hasPosPin = true;
      property.posTerminalPin = '••••';
    }
    if (property.metaAccessToken) property.metaAccessToken = '••••••••';
    if (property.twilioAuthToken) property.twilioAuthToken = '••••••••';
    if (property.whatsAppApiKey) property.whatsAppApiKey = '••••••••';
    if (property.metaVerifyToken) property.metaVerifyToken = '••••••••';
    if (property.whatsAppInstanceId) property.whatsAppInstanceId = '••••••••';
    if (property.youtubeApiKey) property.youtubeApiKey = '••••••••';
    if (property.bookingEmailParserApiKey) property.bookingEmailParserApiKey = '••••••••';
    if (property.managerDiscountPin) { property.hasManagerPin = true; property.managerDiscountPin = '••••'; }

    // Every credential above is masked, so the masks can go to the settings forms as they are
    return apiResponseWithSecrets(property);
  } catch (error) {
    console.error('[API Error]:', error);
    return apiError(error);
  }
}
