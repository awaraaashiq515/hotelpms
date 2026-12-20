import { prisma } from '@/lib/prisma';

export type MessageCategory = 'ALL' | 'UTILITY' | 'MARKETING';

export interface MessageCategoryRates {
  utility: number;
  marketing: number;
}

export interface MessagePack {
  id: string;
  name: string;
  messages: number;
  price: number;
  category?: MessageCategory;
  badge?: string;
}

export interface MessageQuotaConfig {
  quotaEnabled: boolean;
  freeLimit: number;
  pricePerUnit: number;
  categoryRates: MessageCategoryRates;
  minRechargeCount: number;
  lowBalanceThreshold: number;
  packs: MessagePack[];
}

export interface OrganizationQuotaSummary {
  organizationId: string;
  quotaEnabled: boolean;
  freeLimit: number;
  isCustomLimit: boolean;
  freeUsed: number;
  freeRemaining: number;
  paidBalance: number;
  totalRemaining: number;
  totalSent: number;
  isExhausted: boolean;
  isLowBalance: boolean;
  pricePerUnit: number;
  lowBalanceThreshold: number;
}

export const DEFAULT_CATEGORY_RATES: MessageCategoryRates = {
  utility: 0.2,
  marketing: 1.0,
};

export const DEFAULT_MESSAGE_PACKS: MessagePack[] = [
  { id: 'utility-1000', name: 'Utility Pack (1,000)', messages: 1000, price: 199, category: 'UTILITY', badge: 'Utility' },
  { id: 'marketing-500', name: 'Marketing Pack (500)', messages: 500, price: 499, category: 'MARKETING', badge: 'Promo' },
  { id: 'starter-500', name: 'Starter Pack', messages: 500, price: 199, category: 'ALL', badge: 'Starter' },
  { id: 'growth-1500', name: 'Growth Pack', messages: 1500, price: 499, category: 'ALL', badge: 'Popular' },
  { id: 'pro-5000', name: 'Business Pack', messages: 5000, price: 1499, category: 'ALL', badge: 'Best Value' },
];

export const MESSAGE_SETTING_KEYS = [
  'MSG_QUOTA_ENABLED',
  'MSG_FREE_LIMIT',
  'MSG_PRICE_PER_UNIT',
  'MSG_RATE_UTILITY',
  'MSG_RATE_MARKETING',
  'MSG_MIN_RECHARGE_COUNT',
  'MSG_LOW_BALANCE_THRESHOLD',
  'MSG_PACKS_JSON',
] as const;

export function normalizeMessageCategory(raw?: string | null): MessageCategory {
  const upper = String(raw || '').trim().toUpperCase();
  if (upper === 'UTILITY' || upper === 'MARKETING') {
    return upper;
  }
  return 'ALL';
}

export function getRateForCategory(
  config: Pick<MessageQuotaConfig, 'pricePerUnit' | 'categoryRates'>,
  category?: string | null
): number {
  const cat = normalizeMessageCategory(category);
  if (cat === 'UTILITY') return config.categoryRates?.utility ?? DEFAULT_CATEGORY_RATES.utility;
  if (cat === 'MARKETING') return config.categoryRates?.marketing ?? DEFAULT_CATEGORY_RATES.marketing;
  return config.pricePerUnit;
}

export function getCategoryLabel(category?: string | null): string {
  const cat = normalizeMessageCategory(category);
  if (cat === 'UTILITY') return 'Utility';
  if (cat === 'MARKETING') return 'Marketing';
  return 'All-Purpose';
}

export async function getMessageQuotaConfig(): Promise<MessageQuotaConfig> {
  const rows = await prisma.systemSetting.findMany({
    where: { key: { in: [...MESSAGE_SETTING_KEYS] } },
  });
  const map = rows.reduce((acc, r) => {
    acc[r.key] = r.value;
    return acc;
  }, {} as Record<string, string>);

  let packs: MessagePack[] = DEFAULT_MESSAGE_PACKS;
  if (map.MSG_PACKS_JSON) {
    try {
      const parsed = JSON.parse(map.MSG_PACKS_JSON);
      if (Array.isArray(parsed) && parsed.length > 0) {
        packs = parsed.map((p: any, idx: number) => ({
          id: String(p.id || `pack-${idx + 1}`),
          name: String(p.name || `Pack ${idx + 1}`),
          messages: Math.max(1, Number(p.messages) || 100),
          price: Math.max(1, Number(p.price) || 99),
          category: normalizeMessageCategory(p.category),
          badge: p.badge ? String(p.badge) : undefined,
        }));
      }
    } catch {
      packs = DEFAULT_MESSAGE_PACKS;
    }
  }

  return {
    quotaEnabled: map.MSG_QUOTA_ENABLED === undefined ? true : map.MSG_QUOTA_ENABLED !== 'false',
    freeLimit: Math.max(0, Number(map.MSG_FREE_LIMIT ?? 100) || 0),
    pricePerUnit: Math.max(0.05, Number(map.MSG_PRICE_PER_UNIT ?? 0.5) || 0.5),
    categoryRates: {
      utility: Math.max(0.05, Number(map.MSG_RATE_UTILITY ?? DEFAULT_CATEGORY_RATES.utility) || DEFAULT_CATEGORY_RATES.utility),
      marketing: Math.max(0.05, Number(map.MSG_RATE_MARKETING ?? DEFAULT_CATEGORY_RATES.marketing) || DEFAULT_CATEGORY_RATES.marketing),
    },
    minRechargeCount: Math.max(1, Number(map.MSG_MIN_RECHARGE_COUNT ?? 100) || 100),
    lowBalanceThreshold: Math.max(0, Number(map.MSG_LOW_BALANCE_THRESHOLD ?? 10) || 10),
    packs,
  };
}

export function computeQuotaSummary(
  org: {
    id: string;
    freeMessageLimit: number | null;
    freeMessagesUsed: number;
    paidMessageBalance: number;
    totalMessagesSent: number;
  },
  config: MessageQuotaConfig
): OrganizationQuotaSummary {
  const freeLimit = org.freeMessageLimit !== null && org.freeMessageLimit !== undefined
    ? Math.max(0, org.freeMessageLimit)
    : config.freeLimit;
  const freeUsed = Math.max(0, org.freeMessagesUsed || 0);
  const freeRemaining = Math.max(0, freeLimit - freeUsed);
  const paidBalance = Math.max(0, org.paidMessageBalance || 0);
  const totalRemaining = freeRemaining + paidBalance;
  const isExhausted = config.quotaEnabled && totalRemaining <= 0;
  const isLowBalance = config.quotaEnabled && totalRemaining > 0 && totalRemaining <= config.lowBalanceThreshold;

  return {
    organizationId: org.id,
    quotaEnabled: config.quotaEnabled,
    freeLimit,
    isCustomLimit: org.freeMessageLimit !== null && org.freeMessageLimit !== undefined,
    freeUsed,
    freeRemaining,
    paidBalance,
    totalRemaining,
    totalSent: org.totalMessagesSent || 0,
    isExhausted,
    isLowBalance,
    pricePerUnit: config.pricePerUnit,
    lowBalanceThreshold: config.lowBalanceThreshold,
  };
}

export async function getOrganizationMessageQuota(organizationId: string): Promise<OrganizationQuotaSummary | null> {
  const [org, config] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        id: true,
        freeMessageLimit: true,
        freeMessagesUsed: true,
        paidMessageBalance: true,
        totalMessagesSent: true,
      },
    }),
    getMessageQuotaConfig(),
  ]);

  if (!org) return null;
  return computeQuotaSummary(org, config);
}

export async function resolveOrganizationIdFromContext({
  organizationId,
  propertyId,
}: {
  organizationId?: string;
  propertyId?: string;
}): Promise<string | null> {
  if (organizationId) return organizationId;
  if (!propertyId) return null;

  const prop = await prisma.property.findUnique({
    where: { id: propertyId },
    select: { organizationId: true },
  });
  return prop?.organizationId || null;
}

export interface ConsumeQuotaResult {
  allowed: boolean;
  code?: 'QUOTA_EXHAUSTED';
  creditType?: 'FREE' | 'PAID' | 'UNLIMITED';
  remaining?: number;
  message?: string;
}

/**
 * Atomically checks if an organization has message quota remaining (free or paid)
 * and consumes 1 credit. If exhausted, logs a blocked attempt, triggers an in-app
 * notification (once until recharged), and returns allowed: false.
 */
export async function checkAndConsumeMessageQuota({
  organizationId,
  propertyId,
  channel,
  recipient,
}: {
  organizationId?: string;
  propertyId?: string;
  channel: 'WHATSAPP' | 'SMS';
  recipient: string;
}): Promise<ConsumeQuotaResult> {
  try {
    const config = await getMessageQuotaConfig();
    const resolvedOrgId = await resolveOrganizationIdFromContext({ organizationId, propertyId });

    // If no org context (e.g. Super Admin system test), allow without deducting
    if (!resolvedOrgId) {
      return { allowed: true, creditType: 'UNLIMITED' };
    }

    if (!config.quotaEnabled) {
      await prisma.organization.update({
        where: { id: resolvedOrgId },
        data: { totalMessagesSent: { increment: 1 } },
      });
      await prisma.messageLog.create({
        data: {
          organizationId: resolvedOrgId,
          propertyId: propertyId || null,
          channel,
          recipient,
          status: 'SENT',
          creditType: 'UNLIMITED',
        },
      });
      return { allowed: true, creditType: 'UNLIMITED' };
    }

    const result = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.findUnique({
        where: { id: resolvedOrgId },
        select: {
          id: true,
          freeMessageLimit: true,
          freeMessagesUsed: true,
          paidMessageBalance: true,
          messageQuotaAlertSent: true,
        },
      });

      if (!org) {
        return { allowed: true as const, creditType: 'UNLIMITED' as const };
      }

      const effectiveFreeLimit =
        org.freeMessageLimit !== null && org.freeMessageLimit !== undefined
          ? Math.max(0, org.freeMessageLimit)
          : config.freeLimit;

      const freeRemaining = Math.max(0, effectiveFreeLimit - (org.freeMessagesUsed || 0));
      const paidBalance = Math.max(0, org.paidMessageBalance || 0);

      // PERF/QA-14: conditional updates, so two messages sent at the same moment cannot both
      // spend the last credit (a read-then-decrement let the balance go below zero).
      const tookFree = freeRemaining > 0 && (await tx.organization.updateMany({
        where: { id: resolvedOrgId, freeMessagesUsed: { lt: effectiveFreeLimit } },
        data: { freeMessagesUsed: { increment: 1 }, totalMessagesSent: { increment: 1 } },
      })).count === 1;
      if (tookFree) {
        const newTotalRemaining = freeRemaining - 1 + paidBalance;
        await tx.messageLog.create({
          data: {
            organizationId: resolvedOrgId,
            propertyId: propertyId || null,
            channel,
            recipient,
            status: 'SENT',
            creditType: 'FREE',
          },
        });

        if (newTotalRemaining === 0 && !org.messageQuotaAlertSent && propertyId) {
          await tx.organization.update({
            where: { id: resolvedOrgId },
            data: { messageQuotaAlertSent: true },
          });
          await tx.notification.create({
            data: {
              propertyId,
              title: 'Message Limit Exhausted',
              message:
                'Your free message limit has been reached (0 remaining). Please pay and recharge message credits in Messages & Credits to continue sending WhatsApp/SMS.',
              type: 'MESSAGE_QUOTA_EXHAUSTED',
              priority: 'URGENT',
            },
          });
        }

        return {
          allowed: true as const,
          creditType: 'FREE' as const,
          remaining: newTotalRemaining,
        };
      }

      const tookPaid = paidBalance > 0 && (await tx.organization.updateMany({
        where: { id: resolvedOrgId, paidMessageBalance: { gt: 0 } },
        data: { paidMessageBalance: { decrement: 1 }, totalMessagesSent: { increment: 1 } },
      })).count === 1;
      if (tookPaid) {
        const newTotalRemaining = paidBalance - 1;
        await tx.messageLog.create({
          data: {
            organizationId: resolvedOrgId,
            propertyId: propertyId || null,
            channel,
            recipient,
            status: 'SENT',
            creditType: 'PAID',
          },
        });

        if (newTotalRemaining === 0 && !org.messageQuotaAlertSent && propertyId) {
          await tx.organization.update({
            where: { id: resolvedOrgId },
            data: { messageQuotaAlertSent: true },
          });
          await tx.notification.create({
            data: {
              propertyId,
              title: 'Message Credits Exhausted',
              message:
                'All paid message credits have been used (0 remaining). Please recharge in Messages & Credits to resume sending WhatsApp/SMS.',
              type: 'MESSAGE_QUOTA_EXHAUSTED',
              priority: 'URGENT',
            },
          });
        }

        return {
          allowed: true as const,
          creditType: 'PAID' as const,
          remaining: newTotalRemaining,
        };
      }

      // Quota exhausted -> block sending
      const blockMessage =
        'Message limit exhausted (0 free & 0 paid messages remaining). Please pay and recharge message credits to continue sending.';

      await tx.messageLog.create({
        data: {
          organizationId: resolvedOrgId,
          propertyId: propertyId || null,
          channel,
          recipient,
          status: 'BLOCKED_QUOTA',
          creditType: 'NONE',
          errorMessage: blockMessage,
        },
      });

      if (!org.messageQuotaAlertSent) {
        await tx.organization.update({
          where: { id: resolvedOrgId },
          data: { messageQuotaAlertSent: true },
        });
        if (propertyId) {
          await tx.notification.create({
            data: {
              propertyId,
              title: 'Message Limit Exhausted — Recharge Required',
              message: blockMessage,
              type: 'MESSAGE_QUOTA_EXHAUSTED',
              priority: 'URGENT',
            },
          });
        }
      }

      return {
        allowed: false as const,
        code: 'QUOTA_EXHAUSTED' as const,
        remaining: 0,
        message: blockMessage,
      };
    });

    return result;
  } catch (error) {
    console.error('[MessageQuota] Error checking quota:', error);
    // Fail open only on unexpected DB error? No, fail safe or log error — actually let's log and allow so DB hiccup doesn't break core check-in.
    return { allowed: true, creditType: 'UNLIMITED' };
  }
}

export type MessageTriggerKey =
  | 'bookingConfirmation'
  | 'orderBillReceipt'
  | 'orderStatusUpdates'
  | 'agentInvoice'
  | 'purchaseOrderVendor'
  | 'marketingOffers'
  | 'birthdayWishes';

export type HotelMessageTriggers = Record<MessageTriggerKey, boolean>;

export const DEFAULT_MESSAGE_TRIGGERS: HotelMessageTriggers = {
  bookingConfirmation: true,
  orderBillReceipt: true,
  orderStatusUpdates: true,
  agentInvoice: true,
  purchaseOrderVendor: true,
  marketingOffers: true,
  birthdayWishes: true,
};

export const MESSAGE_TRIGGER_DEFINITIONS: Array<{
  key: MessageTriggerKey;
  label: string;
  description: string;
  category: 'UTILITY' | 'MARKETING';
}> = [
  {
    key: 'bookingConfirmation',
    label: 'Room Booking Confirmation',
    description: 'Send WhatsApp/SMS confirmation & guest portal link when a booking is created.',
    category: 'UTILITY',
  },
  {
    key: 'orderBillReceipt',
    label: 'POS / Restaurant Bill Receipt',
    description: 'Send digital bill receipt on WhatsApp when a restaurant/room order is checked out.',
    category: 'UTILITY',
  },
  {
    key: 'orderStatusUpdates',
    label: 'Order Status Updates',
    description: 'Send WhatsApp/SMS alerts when an order status changes (Preparing / Ready / Delivered).',
    category: 'UTILITY',
  },
  {
    key: 'agentInvoice',
    label: 'Travel Agent Invoice',
    description: 'Allow sending booking invoices directly to travel agents on WhatsApp.',
    category: 'UTILITY',
  },
  {
    key: 'purchaseOrderVendor',
    label: 'Purchase Order to Vendor',
    description: 'Send WhatsApp Purchase Order (hotel_purchase_order template) to vendors with hotel address and items.',
    category: 'UTILITY',
  },
  {
    key: 'marketingOffers',
    label: 'Marketing Offers & Bulk Campaigns',
    description: 'Send promotional offers, discount messages, and marketing broadcasts to guests.',
    category: 'MARKETING',
  },
  {
    key: 'birthdayWishes',
    label: 'Birthday & Anniversary Wishes',
    description: 'Send automated birthday and anniversary greeting messages to guests.',
    category: 'MARKETING',
  },
];

function getTriggersSettingKey(organizationId: string): string {
  return `HOTEL_MSG_TRIGGERS_${organizationId}`;
}

export async function getHotelMessageTriggers(organizationId: string): Promise<HotelMessageTriggers> {
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: getTriggersSettingKey(organizationId) },
    });
    if (!row?.value) return { ...DEFAULT_MESSAGE_TRIGGERS };
    const parsed = JSON.parse(row.value);
    return {
      bookingConfirmation: parsed.bookingConfirmation !== false,
      orderBillReceipt: parsed.orderBillReceipt !== false,
      orderStatusUpdates: parsed.orderStatusUpdates !== false,
      agentInvoice: parsed.agentInvoice !== false,
      purchaseOrderVendor: parsed.purchaseOrderVendor !== false,
      marketingOffers: parsed.marketingOffers !== false,
      birthdayWishes: parsed.birthdayWishes !== false,
    };
  } catch {
    return { ...DEFAULT_MESSAGE_TRIGGERS };
  }
}

export async function saveHotelMessageTriggers(
  organizationId: string,
  triggers: Partial<HotelMessageTriggers>
): Promise<HotelMessageTriggers> {
  const current = await getHotelMessageTriggers(organizationId);
  const next: HotelMessageTriggers = {
    bookingConfirmation: triggers.bookingConfirmation ?? current.bookingConfirmation,
    orderBillReceipt: triggers.orderBillReceipt ?? current.orderBillReceipt,
    orderStatusUpdates: triggers.orderStatusUpdates ?? current.orderStatusUpdates,
    agentInvoice: triggers.agentInvoice ?? current.agentInvoice,
    purchaseOrderVendor: triggers.purchaseOrderVendor ?? current.purchaseOrderVendor,
    marketingOffers: triggers.marketingOffers ?? current.marketingOffers,
    birthdayWishes: triggers.birthdayWishes ?? current.birthdayWishes,
  };
  const key = getTriggersSettingKey(organizationId);
  await prisma.systemSetting.upsert({
    where: { key },
    update: { value: JSON.stringify(next) },
    create: { key, value: JSON.stringify(next) },
  });
  return next;
}

export async function isMessageTriggerEnabled({
  organizationId,
  propertyId,
  trigger,
}: {
  organizationId?: string;
  propertyId?: string;
  trigger?: MessageTriggerKey;
}): Promise<boolean> {
  if (!trigger) return true;
  const resolvedOrgId = await resolveOrganizationIdFromContext({ organizationId, propertyId });
  if (!resolvedOrgId) return true;
  const triggers = await getHotelMessageTriggers(resolvedOrgId);
  return triggers[trigger] !== false;
}
