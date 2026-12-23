import { NextRequest } from 'next/server';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { askGemini, parseAiJson, AiNotConfiguredError } from '@/lib/gemini';
import { getGeminiErrorMessage } from '@/lib/gemini-retry';

/**
 * Reads a menu photo or PDF into categories and items for review before saving.
 *
 * Audit 24 Dec 2026: this needed a separate scanner program on localhost:8000, which exists only
 * on the developer's computer, so scanning never worked on the live site. It now uses Gemini.
 * Set MENU_SCANNER_URL to keep using the separate scanner.
 */
const MAX_BYTES = 12 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];

const PROMPT = `Read this restaurant menu and return JSON:
{"categories":[{"category_name":string,"items":[{"name":string,"price":number,"half_price":number|null,"description":string|null,"is_vegetarian":boolean|null,"is_spicy":boolean,"is_alcohol":boolean}]}]}
Rules:
- Copy names and prices exactly as printed. Never invent an item or a price; leave out items whose price cannot be read.
- "price" is the full portion. When half and full prices are printed, put the half price in "half_price".
- "is_alcohol" is true only for alcoholic drinks for human consumption.
- "is_vegetarian" is null when the menu does not make it clear.
- "description" only when it is printed on the menu.`;

async function scan(file: File, form: FormData): Promise<any> {
  const url = process.env.MENU_SCANNER_URL;
  if (url) {
    const fd = new FormData();
    fd.append('file', file);
    for (const k of ['scanMode', 'rawOcrText']) if (form.get(k)) fd.append(k, String(form.get(k)));
    const res = await fetch(`${url.replace(/\/$/, '')}/api/scan-menu`, { method: 'POST', body: fd });
    if (!res.ok) throw new Error('The menu scanner did not respond');
    return res.json();
  }
  const data = Buffer.from(await file.arrayBuffer()).toString('base64');
  return parseAiJson(await askGemini([{ inlineData: { data, mimeType: file.type } }, PROMPT], { json: true, temperature: 0, timeoutMs: 120_000 }));
}

const price = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
};
const letters = (s: string, n: number, fallback: string) => s.replace(/[^a-zA-Z]/g, '').slice(0, n).toUpperCase() || fallback;

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !session.propertyId) return apiError(new Error('Unauthorized or no property selected'), 401);

    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File)) return apiError(new Error('No image or PDF file uploaded'), 400);
    if (!TYPES.includes(file.type)) return apiError(new Error('Upload a photo (JPG, PNG, WebP, HEIC) or a PDF'), 400);
    if (file.size > MAX_BYTES) return apiError(new Error('The file is larger than 12 MB'), 400);

    const raw = await scan(file, form);
    let serial = Date.now() % 1_000_000;
    const categories = (Array.isArray(raw?.categories) ? raw.categories : []).map((c: any) => {
      const name = String(c?.category_name || 'Menu').trim();
      const items = (Array.isArray(c?.items) ? c.items : []).filter((i: any) => String(i?.name || '').trim()).map((i: any) => {
        const itemName = String(i.name).trim();
        const sellingPrice = price(i.price);
        const alcohol = i.is_alcohol === true;
        serial += 1;
        return {
          name: itemName, sellingPrice, halfPrice: price(i.half_price) || null,
          costPrice: 0, // not on a menu; the hotel enters it
          // Food and soft drinks served here are restaurant service (SAC 9963); liquor is outside GST
          hsnCode: alcohol ? '' : '9963', taxRate: alcohol ? 0 : 5, taxType: alcohol ? 'NON_GST' : 'EXCLUSIVE',
          sku: `${letters(name, 3, 'GEN')}-${letters(itemName, 8, 'ITEM')}-${serial}`,
          barcode: String(10_000_000 + Math.floor(Math.random() * 89_999_999)),
          productType: 'REVENUE_ITEM', trackInventory: false, isActive: true, showInMenu: true,
          description: String(i.description || '').trim(), isVeg: i.is_vegetarian !== false, isSpicy: i.is_spicy === true,
        };
      });
      return { name, items };
    }).filter((c: any) => c.items.length);

    if (!categories.length) return apiError(new Error('No menu items could be read. Try a clearer, straight photo.'), 422);
    return apiResponse({ categories }, 'Menu scanned. Check the items before saving.');
  } catch (error: any) {
    console.error('AI menu scan error:', error);
    if (error instanceof AiNotConfiguredError) return apiError(error.message, 400);
    return apiError(new Error(getGeminiErrorMessage(error)), 502);
  }
}
