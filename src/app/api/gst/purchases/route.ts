import { NextRequest } from 'next/server';
import { GST_ACCOUNTS_ROLES } from '@/lib/hotel/gst-roles';
import { prisma } from '@/lib/prisma';
import { guardSession } from '@/lib/api-guard';
import { apiResponse, apiError } from '@/lib/api-utils';
import { computeItc, BLOCKED_REASONS } from '@/lib/hotel/itc';
import { createBill, deleteBill, listBills, normaliseBill, updateBill } from '@/lib/hotel/purchase-gst-store';


const istStart = (d: string) => new Date(`${d}T00:00:00+05:30`);
const istEnd = (d: string) => new Date(`${d}T23:59:59.999+05:30`);

async function hotelState(propertyId: string) {
  const p = await prisma.property.findFirst({ where: { id: propertyId }, select: { stateCode: true, taxDetails: true } });
  let g = '';
  try { g = String(JSON.parse(p?.taxDetails || '{}').gstin || ''); } catch {}
  return (/^[0-9]{2}/.test(g) ? g.slice(0, 2) : p?.stateCode) || null;
}

/** GET /api/gst/purchases?from=YYYY-MM-DD&to=YYYY-MM-DD — bills with their ITC treatment. */
export async function GET(request: NextRequest) {
  try {
    const sp = new URL(request.url).searchParams;
    const g = await guardSession({ propertyId: sp.get('propertyId'), roles: GST_ACCOUNTS_ROLES });
    if (g.denied) return g.denied;
    const from = sp.get('from'), to = sp.get('to');
    const bills = await listBills(g.propertyId!, from ? istStart(from) : undefined, to ? istEnd(to) : undefined);
    return apiResponse({ bills: bills.map((b) => ({ ...b, itc: computeItc(b) })), blockedReasons: BLOCKED_REASONS });
  } catch (error) {
    return apiError(error);
  }
}

/** POST — add a supplier bill. Returns warnings that did not stop saving. */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const g = await guardSession({ propertyId: body.propertyId, roles: GST_ACCOUNTS_ROLES });
    if (g.denied) return g.denied;
    const { bill, error, warnings } = normaliseBill(body, await hotelState(g.propertyId!));
    if (error) return apiError(new Error(error), 400);
    const id = await createBill(g.propertyId!, bill, (g.session as any)?.email || null);
    return apiResponse({ id, itc: computeItc(bill), warnings }, 'Purchase bill saved', 201);
  } catch (error: any) {
    return apiError(error, /already entered/.test(String(error?.message)) ? 409 : 500);
  }
}

/** PATCH ?id= — correct a bill. */
export async function PATCH(request: NextRequest) {
  try {
    const id = new URL(request.url).searchParams.get('id');
    const body = await request.json();
    const g = await guardSession({ propertyId: body.propertyId, roles: GST_ACCOUNTS_ROLES });
    if (g.denied) return g.denied;
    if (!id) return apiError(new Error('id is required'), 400);
    const { bill, error, warnings } = normaliseBill(body, await hotelState(g.propertyId!));
    if (error) return apiError(new Error(error), 400);
    const n = await updateBill(g.propertyId!, id, bill);
    if (!n) return apiError(new Error('Bill not found'), 404);
    return apiResponse({ id, itc: computeItc(bill), warnings }, 'Purchase bill updated');
  } catch (error: any) {
    return apiError(error, /already entered/.test(String(error?.message)) ? 409 : 500);
  }
}

/** DELETE ?id= — removes a bill from the register (kept for the audit trail). */
export async function DELETE(request: NextRequest) {
  try {
    const sp = new URL(request.url).searchParams;
    const g = await guardSession({ propertyId: sp.get('propertyId'), roles: GST_ACCOUNTS_ROLES });
    if (g.denied) return g.denied;
    const id = sp.get('id');
    if (!id) return apiError(new Error('id is required'), 400);
    const n = await deleteBill(g.propertyId!, id);
    if (!n) return apiError(new Error('Bill not found'), 404);
    return apiResponse(null, 'Purchase bill removed');
  } catch (error) {
    return apiError(error);
  }
}
