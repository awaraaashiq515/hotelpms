import { GoogleGenerativeAI } from '@google/generative-ai';
import { withGeminiRetry } from '@/lib/gemini-retry';
import { getGeminiApiKey } from '@/lib/claude';
import {
  parseEmailBookingDetails,
  matchRoomTypeFromCategory,
  ParsedEmailDetails,
} from '@/lib/email-booking-parser';

export interface GeminiParsedEmailResult extends ParsedEmailDetails {
  usedAi: boolean;
  bookingRef: string | null;
  matchedRoomTypeId: string | null;
  checkInIso: string | null;
  checkOutIso: string | null;
  gstNumber: string | null;
  companyName: string | null;
  billingAddress: string | null;
}

async function resolveGeminiApiKey(): Promise<string | null> {
  return getGeminiApiKey();
}

function toYmd(d: Date | null | undefined): string | null {
  if (!d || isNaN(d.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseDateInput(raw: unknown): Date | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const s = raw.trim();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T12:00:00`) : new Date(s);
  if (isNaN(d.getTime()) || d.getFullYear() < 2020 || d.getFullYear() > 2035) return null;
  return d;
}

function toNum(v: unknown): number | null {
  if (typeof v === 'number' && isFinite(v) && v >= 0) return v;
  if (typeof v === 'string') {
    const cleaned = v.replace(/[^0-9.]/g, '');
    if (cleaned) {
      const n = Number(cleaned);
      if (isFinite(n) && n >= 0) return n;
    }
  }
  return null;
}

function sanitizeMealPlan(v: unknown): 'RO' | 'CP' | 'MAP' | 'AP' {
  const s = String(v || '').toUpperCase().trim();
  if (s === 'CP' || s === 'MAP' || s === 'AP' || s === 'RO') return s;
  return 'RO';
}

function buildFallbackResult(
  subject: string,
  body: string,
  roomTypes: Array<{ id: string; name: string }>,
  fallback?: { guestName?: string | null; guestEmail?: string | null; guestPhone?: string | null }
): GeminiParsedEmailResult {
  const parsed = parseEmailBookingDetails(
    subject,
    body,
    fallback?.guestName,
    fallback?.guestEmail,
    fallback?.guestPhone
  );
  const matched = matchRoomTypeFromCategory(parsed.roomCategory, roomTypes);
  const refMatch = `${subject} ${body}`.match(
    /(?:Booking\s+ID|Reservation\s+ID|Booking\s+Ref|Voucher\s+ID|#)\s*[:#]*\s*([A-Za-z0-9-]{5,25})/i
  );

  return {
    ...parsed,
    usedAi: false,
    bookingRef: refMatch?.[1] || null,
    matchedRoomTypeId: matched?.id || roomTypes[0]?.id || null,
    checkInIso: toYmd(parsed.checkIn),
    checkOutIso: toYmd(parsed.checkOut),
    gstNumber: null,
    companyName: null,
    billingAddress: null,
  };
}

/**
 * Uses Gemini AI to extract structured hotel reservation data from an OTA or guest email.
 * Automatically falls back to the deterministic regex parser if Gemini is unconfigured or fails.
 */
export async function parseEmailWithGemini(params: {
  subject: string;
  body: string;
  sender?: string | null;
  roomTypes?: Array<{ id: string; name: string }>;
  fallbackGuestName?: string | null;
  fallbackGuestEmail?: string | null;
  fallbackGuestPhone?: string | null;
}): Promise<GeminiParsedEmailResult> {
  const {
    subject,
    body,
    sender,
    roomTypes = [],
    fallbackGuestName,
    fallbackGuestEmail,
    fallbackGuestPhone,
  } = params;

  const fallbackResult = buildFallbackResult(subject, body, roomTypes, {
    guestName: fallbackGuestName,
    guestEmail: fallbackGuestEmail,
    guestPhone: fallbackGuestPhone,
  });

  const apiKey = await resolveGeminiApiKey();
  if (!apiKey) {
    return fallbackResult;
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: 'gemini-2.5-flash',
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1,
      },
    });

    const roomTypeList =
      roomTypes.length > 0
        ? roomTypes.map((rt) => `- id: "${rt.id}", name: "${rt.name}"`).join('\n')
        : 'None provided';

    const prompt = `You are a hotel PMS data-extraction engine. Read the following hotel booking email (from an OTA like Booking.com, MakeMyTrip, Goibibo, Agoda, Airbnb, Expedia, Yatra, EaseMyTrip, or a direct guest/corporate email) and extract ALL reservation details accurately into JSON.

Available Hotel Room Types:
${roomTypeList}

Email Metadata:
Sender: ${sender || 'Unknown'}
Subject: ${subject || '(no subject)'}

Email Body:
${(body || '').slice(0, 12000)}

Return a single JSON object with these exact keys:
{
  "source": string (e.g. "Booking.com", "MakeMyTrip", "Goibibo", "Agoda", "Airbnb", "Expedia", "Yatra", "EaseMyTrip", "Direct"),
  "bookingRef": string or null (OTA booking ID / voucher ID / confirmation number),
  "guestName": string or null (primary guest full name; never return "Unknown Guest" or "Guest Details"),
  "guestEmail": string or null (guest's email, NOT the OTA system noreply email),
  "guestPhone": string or null (guest's phone/mobile number),
  "checkIn": string or null (YYYY-MM-DD),
  "checkOut": string or null (YYYY-MM-DD),
  "roomCategory": string or null (room type name mentioned in email),
  "matchedRoomTypeId": string or null (best matching id from Available Hotel Room Types above, or null),
  "roomsCount": number (default 1),
  "adults": number (default 2),
  "children": number (default 0),
  "mealPlan": "RO" | "CP" | "MAP" | "AP" ("RO"=Room Only, "CP"=Breakfast included, "MAP"=Breakfast+Dinner/Half Board, "AP"=All Meals/Full Board),
  "amount": number or null (main booking total / payable amount in INR or currency number without symbols),
  "grossAmount": number or null (total guest paid amount if shown),
  "netPayout": number or null (hotel net payout / payable to hotel after commission if shown),
  "taxAmount": number or null,
  "commissionAmount": number or null,
  "isPrepaid": boolean (true if prepaid / paid online / hotel collect = false),
  "paymentMode": string or null (e.g. "Prepaid OTA", "Pay at Hotel", "Virtual Credit Card", "UPI"),
  "specialRequests": string or null (any guest notes, early check-in, pickup, extra bed, etc.),
  "gstNumber": string or null (corporate GSTIN if present),
  "companyName": string or null (corporate/company name if present),
  "billingAddress": string or null
}`;

    const result = await withGeminiRetry(() => model.generateContent(prompt), 2);
    const rawText = result.response.text();
    const parsedJson = JSON.parse(rawText);

    const checkInDate = parseDateInput(parsedJson.checkIn) || fallbackResult.checkIn;
    const checkOutDate = parseDateInput(parsedJson.checkOut) || fallbackResult.checkOut;

    const aiAmount = toNum(parsedJson.amount) ?? toNum(parsedJson.grossAmount) ?? fallbackResult.amount;
    const aiGross = toNum(parsedJson.grossAmount) ?? aiAmount ?? fallbackResult.grossAmount;
    const aiNet = toNum(parsedJson.netPayout) ?? fallbackResult.netPayout;
    const aiTax = toNum(parsedJson.taxAmount) ?? fallbackResult.taxAmount;
    const aiComm = toNum(parsedJson.commissionAmount) ?? fallbackResult.commissionAmount;

    const roomCategory =
      typeof parsedJson.roomCategory === 'string' && parsedJson.roomCategory.trim()
        ? parsedJson.roomCategory.trim()
        : fallbackResult.roomCategory;

    const validRoomTypeIds = new Set(roomTypes.map((r) => r.id));
    const matchedRoomTypeId =
      typeof parsedJson.matchedRoomTypeId === 'string' && validRoomTypeIds.has(parsedJson.matchedRoomTypeId)
        ? parsedJson.matchedRoomTypeId
        : matchRoomTypeFromCategory(roomCategory, roomTypes)?.id || fallbackResult.matchedRoomTypeId;

    const guestName =
      typeof parsedJson.guestName === 'string' &&
      parsedJson.guestName.trim() &&
      parsedJson.guestName.trim().toLowerCase() !== 'unknown guest'
        ? parsedJson.guestName.trim()
        : fallbackResult.guestName;

    return {
      usedAi: true,
      bookingRef:
        typeof parsedJson.bookingRef === 'string' && parsedJson.bookingRef.trim()
          ? parsedJson.bookingRef.trim()
          : fallbackResult.bookingRef,
      guestName,
      guestEmail:
        typeof parsedJson.guestEmail === 'string' && parsedJson.guestEmail.includes('@')
          ? parsedJson.guestEmail.trim()
          : fallbackResult.guestEmail,
      guestPhone:
        typeof parsedJson.guestPhone === 'string' && parsedJson.guestPhone.trim()
          ? parsedJson.guestPhone.trim()
          : fallbackResult.guestPhone,
      checkIn: checkInDate,
      checkOut: checkOutDate,
      checkInIso: toYmd(checkInDate),
      checkOutIso: toYmd(checkOutDate),
      amount: aiAmount,
      grossAmount: aiGross,
      netPayout: aiNet,
      roomCharges: toNum(parsedJson.roomCharges) ?? aiGross ?? fallbackResult.roomCharges,
      taxAmount: aiTax,
      commissionAmount: aiComm,
      paymentMode:
        typeof parsedJson.paymentMode === 'string' && parsedJson.paymentMode.trim()
          ? parsedJson.paymentMode.trim()
          : fallbackResult.paymentMode,
      isPrepaid: typeof parsedJson.isPrepaid === 'boolean' ? parsedJson.isPrepaid : fallbackResult.isPrepaid,
      source:
        typeof parsedJson.source === 'string' && parsedJson.source.trim()
          ? parsedJson.source.trim()
          : fallbackResult.source,
      roomCategory,
      matchedRoomTypeId,
      roomsCount: Math.max(1, Number(parsedJson.roomsCount) || fallbackResult.roomsCount || 1),
      adults: Math.max(1, Number(parsedJson.adults) || fallbackResult.adults || 2),
      children: Math.max(0, Number(parsedJson.children) || fallbackResult.children || 0),
      mealPlan: sanitizeMealPlan(parsedJson.mealPlan || fallbackResult.mealPlan),
      specialRequests:
        typeof parsedJson.specialRequests === 'string' && parsedJson.specialRequests.trim()
          ? parsedJson.specialRequests.trim()
          : fallbackResult.specialRequests,
      gstNumber:
        typeof parsedJson.gstNumber === 'string' && parsedJson.gstNumber.trim()
          ? parsedJson.gstNumber.trim().toUpperCase()
          : null,
      companyName:
        typeof parsedJson.companyName === 'string' && parsedJson.companyName.trim()
          ? parsedJson.companyName.trim()
          : null,
      billingAddress:
        typeof parsedJson.billingAddress === 'string' && parsedJson.billingAddress.trim()
          ? parsedJson.billingAddress.trim()
          : null,
    };
  } catch (err) {
    console.warn('[Gemini Email Parser] Falling back to regex parser:', err);
    return fallbackResult;
  }
}
