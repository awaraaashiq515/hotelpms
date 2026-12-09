import crypto from 'crypto';
import { prisma as defaultPrisma } from '@/lib/prisma';
import {
  DEFAULT_TALLY_LEDGERS,
  type TallyLedgerEntryInput,
  type TallyPostingPayload,
  type TallySourceType,
} from './types';
import { round2 } from './xml';

export function generateAgentApiKey(): { rawKey: string; hash: string; prefix: string } {
  const rawKey = `gf_tally_${crypto.randomBytes(24).toString('hex')}`;
  return {
    rawKey,
    hash: hashAgentApiKey(rawKey),
    prefix: rawKey.slice(0, 16),
  };
}

export function hashAgentApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey.trim()).digest('hex');
}

export async function authenticateTallyAgent(request: Request, prisma: any = defaultPrisma) {
  const auth = request.headers.get('authorization') || '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const rawKey = match[1].trim();
  if (!rawKey) return null;

  const hash = hashAgentApiKey(rawKey);
  const setting = await prisma.tallySetting.findFirst({
    where: { agentApiKeyHash: hash },
    include: { property: { select: { id: true, name: true, code: true, state: true } } },
  });
  return setting || null;
}

export async function ensureDefaultLedgerMap(propertyId: string, prisma: any = defaultPrisma) {
  const existing = await prisma.tallyLedgerMap.findMany({
    where: { propertyId },
    select: { guestflowKey: true },
  });
  const existingKeys = new Set(existing.map((e: any) => e.guestflowKey));
  const missing = DEFAULT_TALLY_LEDGERS.filter((d) => !existingKeys.has(d.guestflowKey));

  for (const item of missing) {
    await prisma.tallyLedgerMap.create({
      data: {
        propertyId,
        guestflowKey: item.guestflowKey,
        tallyLedgerName: item.tallyLedgerName,
        tallyParentGroup: item.tallyParentGroup,
        sacCode: item.sacCode || null,
        taxType: item.taxType || null,
      },
    });
  }
}

export interface EnqueuePostingInput {
  propertyId: string;
  sourceType: TallySourceType;
  sourceId: string;
  voucherDate: Date;
  payload: TallyPostingPayload;
}

/**
 * Enqueues a Tally posting inside the caller's DB transaction (or standalone).
 * Respects `syncEnabled` and `syncStartDate`. Idempotent via (propertyId, sourceType, sourceId).
 */
export async function enqueueTallyPosting(tx: any, input: EnqueuePostingInput) {
  const setting = await tx.tallySetting.findUnique({
    where: { propertyId: input.propertyId },
    select: { syncEnabled: true, syncStartDate: true },
  });

  if (!setting || !setting.syncEnabled) return null;
  if (setting.syncStartDate && input.voucherDate < setting.syncStartDate) return null;

  const payloadJson = JSON.stringify(input.payload);

  return tx.tallyPosting.upsert({
    where: {
      propertyId_sourceType_sourceId: {
        propertyId: input.propertyId,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
      },
    },
    update: {}, // Never overwrite an existing posting once queued
    create: {
      propertyId: input.propertyId,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      voucherType: input.payload.voucherType,
      voucherNumber: input.payload.voucherNumber,
      voucherDate: input.voucherDate,
      payloadJson,
      status: 'pending',
    },
  });
}

export function mapPaymentLabelToLedgerKey(label: string): string {
  const l = String(label || '').toLowerCase();
  if (l.includes('upi') || l.includes('gpay') || l.includes('phonepe') || l.includes('paytm')) return 'upi';
  if (l.includes('card') || l.includes('pos') || l.includes('swipe')) return 'card';
  if (l.includes('bank') || l.includes('neft') || l.includes('rtgs') || l.includes('imps')) return 'bank';
  return 'cash';
}

export interface CheckoutTallyInput {
  propertyId: string;
  propertyState?: string | null;
  invoiceId: string;
  invoiceNo: string;
  invoiceDate: Date;
  guestName: string;
  guestGstin?: string | null;
  guestState?: string | null;
  roomLabel: string;
  folioNo?: string | null;
  lines: Array<{
    description: string;
    taxable: number;
    cgst: number;
    sgst: number;
    taxAmount: number;
    totalAmount: number;
    sacCode?: string | null;
  }>;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  payments: Array<{ amount: number; label: string }>;
}

/**
 * Enqueues the checkout Sales invoice (and any checkout Receipt vouchers) in TallyPosting.
 */
export async function enqueueCheckoutPostings(tx: any, params: CheckoutTallyInput) {
  const total = round2(params.totalAmount);
  if (total <= 0) return;

  const isB2B = Boolean(params.guestGstin && params.guestGstin.trim().length >= 15);
  const sameState =
    !isB2B ||
    !params.propertyState ||
    !params.guestState ||
    params.propertyState.trim().toLowerCase() === params.guestState.trim().toLowerCase();

  let roomTaxable = 0;
  let fnbTaxable = 0;
  let otherTaxable = 0;
  let totalCgst = 0;
  let totalSgst = 0;

  for (const line of params.lines) {
    const desc = (line.description || '').toLowerCase();
    const sac = String(line.sacCode || '');
    const taxable = round2(line.taxable || line.totalAmount - line.taxAmount);
    totalCgst = round2(totalCgst + (line.cgst || 0));
    totalSgst = round2(totalSgst + (line.sgst || 0));

    if (sac === '996331' || /f&b|food|restaurant|room service|bar|cafe|meal/i.test(desc)) {
      fnbTaxable = round2(fnbTaxable + taxable);
    } else if (sac === '996311' || /room|tariff|night|bed|stay/i.test(desc)) {
      roomTaxable = round2(roomTaxable + taxable);
    } else {
      otherTaxable = round2(otherTaxable + taxable);
    }
  }

  // Fallback if line breakdown doesn't sum to subtotal
  const sumTaxable = round2(roomTaxable + fnbTaxable + otherTaxable);
  if (sumTaxable <= 0 && params.subtotal > 0) {
    roomTaxable = round2(params.subtotal);
  }

  const entries: TallyLedgerEntryInput[] = [];
  if (isB2B) {
    entries.push({
      ledgerName: params.guestName,
      side: 'debit',
      amount: total,
      isPartyLedger: true,
    });
  } else {
    entries.push({
      ledgerKey: 'walkin',
      side: 'debit',
      amount: total,
      isPartyLedger: true,
    });
  }

  if (roomTaxable > 0) entries.push({ ledgerKey: 'room_revenue', side: 'credit', amount: roomTaxable });
  if (fnbTaxable > 0) entries.push({ ledgerKey: 'fnb_sales', side: 'credit', amount: fnbTaxable });
  if (otherTaxable > 0) entries.push({ ledgerKey: 'banquet_services', side: 'credit', amount: otherTaxable });

  const totalTax = round2(params.taxAmount || totalCgst + totalSgst);
  if (totalTax > 0) {
    if (sameState) {
      const half = round2(totalTax / 2);
      const cgst = totalCgst > 0 ? totalCgst : half;
      const sgst = totalSgst > 0 ? totalSgst : round2(totalTax - cgst);
      if (cgst > 0) entries.push({ ledgerKey: 'cgst', side: 'credit', amount: cgst });
      if (sgst > 0) entries.push({ ledgerKey: 'sgst', side: 'credit', amount: sgst });
    } else {
      entries.push({ ledgerKey: 'igst', side: 'credit', amount: totalTax });
    }
  }

  await enqueueTallyPosting(tx, {
    propertyId: params.propertyId,
    sourceType: 'invoice',
    sourceId: params.invoiceId,
    voucherDate: params.invoiceDate,
    payload: {
      voucherType: 'Sales',
      voucherNumber: params.invoiceNo,
      voucherDate: params.invoiceDate.toISOString(),
      partyLedgerKey: isB2B ? undefined : 'walkin',
      partyLedgerName: isB2B ? params.guestName : undefined,
      narration: `${params.folioNo ? `Folio ${params.folioNo}, ` : ''}${params.roomLabel}, Guest ${params.guestName}`,
      entries,
      partyMeta: isB2B
        ? { state: params.guestState || undefined, gstin: params.guestGstin || undefined, gstRegistrationType: 'Regular' }
        : undefined,
    },
  });

  // Queue Receipt vouchers for each payment collected at checkout
  for (let i = 0; i < params.payments.length; i++) {
    const p = params.payments[i];
    const amt = round2(p.amount);
    if (amt <= 0) continue;

    const payLedgerKey = mapPaymentLabelToLedgerKey(p.label);
    await enqueueTallyPosting(tx, {
      propertyId: params.propertyId,
      sourceType: 'receipt',
      sourceId: `${params.invoiceId}-pay-${i + 1}`,
      voucherDate: params.invoiceDate,
      payload: {
        voucherType: 'Receipt',
        voucherNumber: `RCPT-${params.invoiceNo}-${i + 1}`,
        voucherDate: params.invoiceDate.toISOString(),
        partyLedgerKey: isB2B ? undefined : 'walkin',
        partyLedgerName: isB2B ? params.guestName : undefined,
        narration: `${p.label} settlement against ${params.invoiceNo} (${params.guestName})`,
        entries: [
          { ledgerKey: payLedgerKey, side: 'debit', amount: amt },
          isB2B
            ? { ledgerName: params.guestName, side: 'credit', amount: amt, isPartyLedger: true }
            : { ledgerKey: 'walkin', side: 'credit', amount: amt, isPartyLedger: true },
        ],
      },
    });
  }
}
