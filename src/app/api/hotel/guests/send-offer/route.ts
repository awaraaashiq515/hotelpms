import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError, resolveAdminProperty } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { sendMetaWhatsAppTemplate, sendWhatsAppMessage } from '@/lib/whatsapp';
import { sendPropertyMail } from '@/lib/mail';

export interface MetaTemplateSummary {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  bodyText: string;
  paramCount: number;
}

export interface HotelRoomOffer {
  id: string;
  title: string;
  roomTypeId: string;
  roomCategory: string;
  roomNumber: string;
  discountText: string;
  perks: string[];
  couponCode: string;
  validTill: string;
}

const DEFAULT_OFFERS: HotelRoomOffer[] = [
  {
    id: 'offer-weekend',
    title: 'Weekend Deluxe Getaway',
    roomTypeId: '',
    roomCategory: 'All Room Categories',
    roomNumber: 'Any Available Room',
    discountText: '20% OFF',
    perks: ['Free Breakfast', 'Free WiFi', 'Late Check-Out'],
    couponCode: 'WEEKEND20',
    validTill: '31 Dec 2026',
  },
];

function getOffersKey(propertyId: string) {
  return `HOTEL_ROOM_OFFERS_${propertyId}`;
}

function applyPlaceholders(
  text: string,
  vars: {
    guestName: string;
    hotelName: string;
    hotelPhone: string;
    offerTitle: string;
    roomCategory: string;
    roomNumber: string;
    perksText: string;
    couponCode: string;
    discountText: string;
    validTill: string;
  }
) {
  return text
    .replace(/{GUEST_NAME}/g, vars.guestName)
    .replace(/{HOTEL_NAME}/g, vars.hotelName)
    .replace(/{HOTEL_PHONE}/g, vars.hotelPhone || 'Front Desk')
    .replace(/{OFFER_TITLE}/g, vars.offerTitle || 'Special Stay Offer')
    .replace(/{ROOM_CATEGORY}/g, vars.roomCategory || 'All Room Categories')
    .replace(/{ROOM_NUMBER}/g, vars.roomNumber || 'Any Room')
    .replace(/{PERKS}/g, vars.perksText || 'Standard Amenities')
    .replace(/{COUPON_CODE}/g, vars.couponCode || 'DIRECT')
    .replace(/{DISCOUNT}/g, vars.discountText || 'Special Offer')
    .replace(/{VALID_TILL}/g, vars.validTill || 'Limited Time');
}

function countTemplateParams(bodyText: string): number {
  const matches = bodyText.match(/\{\{\d+\}\}/g);
  if (!matches) return 0;
  const nums = matches.map((m) => Number(m.replace(/[{}]/g, ''))).filter((n) => !isNaN(n));
  return nums.length > 0 ? Math.max(...nums) : 0;
}

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const propertyId = await resolveAdminProperty(session, prisma);
    if (!propertyId) return apiError(new Error('No property context found.'), 400);

    const [property, masterSettings, offersSetting, roomTypes, rooms] = await Promise.all([
      prisma.property.findUnique({
        where: { id: propertyId },
        select: { name: true, phone: true, metaAccessToken: true },
      }),
      prisma.systemSetting.findMany({
        where: { key: { in: ['META_ACCESS_TOKEN', 'META_WABA_ID'] } },
      }),
      prisma.systemSetting.findUnique({ where: { key: getOffersKey(propertyId) } }),
      prisma.roomType.findMany({
        where: { propertyId },
        select: { id: true, name: true, baseRate: true },
        orderBy: { name: 'asc' },
      }),
      prisma.room.findMany({
        where: { propertyId },
        select: { id: true, roomNumber: true, roomTypeId: true },
        orderBy: { roomNumber: 'asc' },
      }),
    ]);

    const masterMap = masterSettings.reduce((acc, s) => {
      acc[s.key] = s.value;
      return acc;
    }, {} as Record<string, string>);

    const metaToken = property?.metaAccessToken || masterMap['META_ACCESS_TOKEN'] || process.env.META_ACCESS_TOKEN || '';
    const wabaId = masterMap['META_WABA_ID'] || process.env.META_WABA_ID || '';

    let metaTemplates: MetaTemplateSummary[] = [];
    let metaFetchError: string | null = null;

    if (metaToken && wabaId) {
      try {
        const url = `https://graph.facebook.com/v20.0/${wabaId}/message_templates?status=APPROVED&limit=50`;
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${metaToken}` },
          cache: 'no-store',
        });
        const data = await res.json();
        if (res.ok && Array.isArray(data?.data)) {
          metaTemplates = data.data.map((t: any) => {
            const bodyComp = (t.components || []).find((c: any) => c.type === 'BODY');
            const bodyText = bodyComp?.text || '';
            return {
              id: String(t.id || t.name),
              name: String(t.name),
              language: String(t.language || 'en'),
              category: String(t.category || 'MARKETING'),
              status: String(t.status || 'APPROVED'),
              bodyText,
              paramCount: countTemplateParams(bodyText),
            };
          });
        } else {
          metaFetchError = data?.error?.message || 'Could not fetch templates from Meta';
        }
      } catch (err: any) {
        metaFetchError = err?.message || 'Failed to connect to Meta Graph API';
      }
    }

    let offers: HotelRoomOffer[] = DEFAULT_OFFERS;
    if (offersSetting?.value) {
      try {
        const parsed = JSON.parse(offersSetting.value);
        if (Array.isArray(parsed)) {
          offers = parsed;
        }
      } catch {
        offers = DEFAULT_OFFERS;
      }
    }

    return apiResponse({
      hotelName: property?.name || 'Our Hotel',
      hotelPhone: property?.phone || '',
      metaConfigured: Boolean(metaToken && wabaId),
      metaTemplates,
      metaFetchError,
      offers,
      roomTypes,
      rooms,
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);

    const propertyId = await resolveAdminProperty(session, prisma);
    if (!propertyId) return apiError(new Error('No property context found.'), 400);

    const body = await request.json();
    const { offers } = body;

    if (!Array.isArray(offers)) {
      return apiError(new Error('offers array is required'), 400);
    }

    const sanitized: HotelRoomOffer[] = offers.map((o: any, idx: number) => ({
      id: String(o.id || `offer-${Date.now()}-${idx}`),
      title: String(o.title || `Offer ${idx + 1}`).trim(),
      roomTypeId: String(o.roomTypeId || ''),
      roomCategory: String(o.roomCategory || 'All Room Categories').trim(),
      roomNumber: String(o.roomNumber || 'Any Available Room').trim(),
      discountText: String(o.discountText || 'Special Offer').trim(),
      perks: Array.isArray(o.perks) ? o.perks.map((p: any) => String(p).trim()).filter(Boolean) : [],
      couponCode: String(o.couponCode || '').trim(),
      validTill: String(o.validTill || '').trim(),
    }));

    await prisma.systemSetting.upsert({
      where: { key: getOffersKey(propertyId) },
      update: { value: JSON.stringify(sanitized) },
      create: { key: getOffersKey(propertyId), value: JSON.stringify(sanitized) },
    });

    return apiResponse({ offers: sanitized }, 'Hotel offers saved successfully');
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

    const propertyId = await resolveAdminProperty(session, prisma);
    if (!propertyId) return apiError(new Error('No property context found.'), 400);

    const body = await request.json();
    const {
      guestIds,
      targetGroup,
      channel = 'BOTH',
      metaTemplateName = '',
      metaLanguageCode = 'en',
      metaParameters = [],
      offerTitle = '',
      roomCategory = '',
      roomNumber = '',
      perksText = '',
      subject = '',
      message = '',
      couponCode = '',
      discountText = '',
      validTill = '',
    } = body;

    const cleanTemplateName = String(metaTemplateName || '').trim();
    const cleanMessage = String(message || '').trim();

    if ((channel === 'WHATSAPP' || channel === 'BOTH') && !cleanTemplateName && !cleanMessage) {
      return apiError(new Error('Enter a Meta Approved Template Name or a message.'), 400);
    }
    if (channel === 'EMAIL' && !cleanMessage) {
      return apiError(new Error('Email message text is required.'), 400);
    }

    const property = await prisma.property.findUnique({
      where: { id: propertyId },
      select: { id: true, name: true, phone: true },
    });
    const hotelName = property?.name || 'Our Hotel';
    const hotelPhone = property?.phone || '';

    let targetGuests: any[] = [];
    if (Array.isArray(guestIds) && guestIds.length > 0) {
      targetGuests = await prisma.guest.findMany({
        where: {
          organizationId: session.organizationId,
          id: { in: guestIds },
        },
        select: { id: true, firstName: true, lastName: true, mobile: true, email: true, segment: true },
      });
    } else if (targetGroup) {
      targetGuests = await prisma.guest.findMany({
        where: {
          organizationId: session.organizationId,
          ...(targetGroup !== 'ALL' ? { segment: targetGroup } : {}),
        },
        select: { id: true, firstName: true, lastName: true, mobile: true, email: true, segment: true },
      });
    } else {
      return apiError(new Error('Select at least one guest or target segment.'), 400);
    }

    if (targetGuests.length === 0) {
      return apiError(new Error('No matching guests found to send this offer.'), 404);
    }

    let sentWhatsApp = 0;
    let sentEmail = 0;
    let failed = 0;
    let quotaExhausted = false;
    let lastError = '';

    for (const guest of targetGuests) {
      const guestName = `${guest.firstName || ''} ${guest.lastName || ''}`.trim() || 'Guest';
      const vars = {
        guestName,
        hotelName,
        hotelPhone,
        offerTitle: String(offerTitle || '').trim(),
        roomCategory: String(roomCategory || '').trim(),
        roomNumber: String(roomNumber || '').trim(),
        perksText: String(perksText || '').trim(),
        couponCode: String(couponCode || '').trim(),
        discountText: String(discountText || '').trim(),
        validTill: String(validTill || '').trim(),
      };

      const resolvedParams = Array.isArray(metaParameters)
        ? metaParameters.map((p: any) => applyPlaceholders(String(p ?? ''), vars))
        : [];

      const finalMessage = applyPlaceholders(
        cleanMessage ||
          `Hello {GUEST_NAME}! Enjoy {OFFER_TITLE} ({DISCOUNT}) on {ROOM_CATEGORY} at {HOTEL_NAME}. Included: {PERKS}. Use code {COUPON_CODE} (Valid till {VALID_TILL}).`,
        vars
      );
      const finalSubject = applyPlaceholders(
        String(subject || `{OFFER_TITLE} — {DISCOUNT} at {HOTEL_NAME}`),
        vars
      );

      if ((channel === 'WHATSAPP' || channel === 'BOTH') && guest.mobile && !quotaExhausted) {
        let waRes: any;
        if (cleanTemplateName) {
          waRes = await sendMetaWhatsAppTemplate({
            mobile: guest.mobile,
            templateName: cleanTemplateName,
            parameters: resolvedParams,
            propertyId,
            languageCode: String(metaLanguageCode || 'en').trim() || 'en',
            trigger: 'marketingOffers',
          });
        } else {
          waRes = await sendWhatsAppMessage({
            mobile: guest.mobile,
            message: finalMessage,
            propertyId,
            trigger: 'marketingOffers',
          });
        }

        if (waRes?.quotaExhausted || waRes?.code === 'QUOTA_EXHAUSTED') {
          quotaExhausted = true;
          lastError = waRes?.error || 'Message quota exhausted';
          failed++;
        } else if (waRes?.success) {
          sentWhatsApp++;
        } else {
          lastError = waRes?.error || 'WhatsApp dispatch failed';
          failed++;
        }
      }

      if ((channel === 'EMAIL' || channel === 'BOTH') && guest.email && guest.email.includes('@')) {
        const html = `
          <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #0f172a; color: #e2e8f0; border-radius: 16px; overflow: hidden; border: 1px solid #1e293b;">
            <div style="background: linear-gradient(135deg, #4f46e5, #0891b2); padding: 24px 28px;">
              <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #cffafe; font-weight: 700;">${vars.offerTitle || 'Special Offer'}</div>
              <h1 style="margin: 6px 0 0; font-size: 20px; color: #ffffff;">${hotelName}</h1>
            </div>
            <div style="padding: 24px 28px; font-size: 14px; line-height: 1.6; color: #e2e8f0;">
              ${finalMessage.replace(/\n/g, '<br/>')}
              <div style="margin-top: 16px; padding: 14px; background: #1e293b; border-radius: 12px; font-size: 13px;">
                <div><strong style="color: #94a3b8;">Room Category:</strong> <span style="color: #38bdf8;">${vars.roomCategory || 'All Categories'}</span></div>
                ${vars.roomNumber && vars.roomNumber !== 'Any Available Room' ? `<div style="margin-top: 4px;"><strong style="color: #94a3b8;">Room:</strong> ${vars.roomNumber}</div>` : ''}
                ${vars.perksText ? `<div style="margin-top: 4px;"><strong style="color: #94a3b8;">Included Perks:</strong> <span style="color: #34d399;">${vars.perksText}</span></div>` : ''}
                ${vars.hotelPhone ? `<div style="margin-top: 4px;"><strong style="color: #94a3b8;">Contact / Booking Desk:</strong> <span style="color: #ffffff;">${vars.hotelPhone}</span></div>` : ''}
              </div>
              ${
                vars.couponCode
                  ? `<div style="margin-top: 16px; padding: 14px; background: #1e293b; border: 1px dashed #38bdf8; border-radius: 12px; text-align: center;">
                      <div style="font-size: 11px; color: #94a3b8; text-transform: uppercase;">Use Offer Code</div>
                      <div style="font-size: 20px; font-weight: 800; color: #38bdf8; letter-spacing: 2px; margin-top: 4px;">${vars.couponCode}</div>
                    </div>`
                  : ''
              }
            </div>
          </div>
        `;
        const emailOk = await sendPropertyMail({
          propertyId,
          to: guest.email,
          subject: finalSubject,
          html,
        }).catch(() => false);
        if (emailOk) sentEmail++;
        else failed++;
      }
    }

    return apiResponse(
      {
        totalTargeted: targetGuests.length,
        sentWhatsApp,
        sentEmail,
        failed,
        quotaExhausted,
        lastError,
      },
      quotaExhausted
        ? `Offer partially sent (${sentWhatsApp} WhatsApp, ${sentEmail} Email). WhatsApp paused: Message quota exhausted.`
        : sentWhatsApp === 0 && sentEmail === 0 && lastError
        ? `Failed to send: ${lastError}`
        : `Offer dispatched! (${sentWhatsApp} WhatsApp, ${sentEmail} Email)`
    );
  } catch (error) {
    return apiError(error);
  }
}
