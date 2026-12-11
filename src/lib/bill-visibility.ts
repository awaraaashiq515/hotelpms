import { prisma } from '@/lib/prisma';

export const BILL_VISIBILITY_KEY_PREFIX = 'HIDE_BILLS_EVERYWHERE_';
export const BILL_CONTROL_CONFIG_PREFIX = 'BILL_CONTROL_CONFIG_';

export interface BillVisibilityConfig {
  emailBills: boolean;
  whatsappBills: boolean;
  roomPortalBill: boolean;
  guestPortalBill: boolean;
  agentPortalBill: boolean;
  publicBillLinks: boolean;
}

export const DEFAULT_BILL_VISIBILITY_CONFIG: BillVisibilityConfig = {
  emailBills: true,
  whatsappBills: true,
  roomPortalBill: true,
  guestPortalBill: true,
  agentPortalBill: true,
  publicBillLinks: true,
};

export function allBillsDisabledConfig(): BillVisibilityConfig {
  return {
    emailBills: false,
    whatsappBills: false,
    roomPortalBill: false,
    guestPortalBill: false,
    agentPortalBill: false,
    publicBillLinks: false,
  };
}

export function isAllHidden(cfg: BillVisibilityConfig): boolean {
  return (
    !cfg.emailBills &&
    !cfg.whatsappBills &&
    !cfg.roomPortalBill &&
    !cfg.guestPortalBill &&
    !cfg.agentPortalBill &&
    !cfg.publicBillLinks
  );
}

function parseConfigValue(raw?: string | null, legacyHidden?: boolean): BillVisibilityConfig {
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      return {
        emailBills: parsed.emailBills !== false,
        whatsappBills: parsed.whatsappBills !== false,
        roomPortalBill: parsed.roomPortalBill !== false,
        guestPortalBill: parsed.guestPortalBill !== false,
        agentPortalBill: parsed.agentPortalBill !== false,
        publicBillLinks: parsed.publicBillLinks !== false,
      };
    } catch {
      // fall through to legacy check
    }
  }
  return legacyHidden ? allBillsDisabledConfig() : { ...DEFAULT_BILL_VISIBILITY_CONFIG };
}

export async function getBillVisibilityConfig(propertyId?: string | null): Promise<BillVisibilityConfig> {
  if (!propertyId) return { ...DEFAULT_BILL_VISIBILITY_CONFIG };
  try {
    const [configRow, legacyRow] = await Promise.all([
      prisma.systemSetting.findUnique({ where: { key: `${BILL_CONTROL_CONFIG_PREFIX}${propertyId}` } }),
      prisma.systemSetting.findUnique({ where: { key: `${BILL_VISIBILITY_KEY_PREFIX}${propertyId}` } }),
    ]);
    return parseConfigValue(configRow?.value, legacyRow?.value === 'true');
  } catch (error) {
    console.error('[getBillVisibilityConfig] Error:', error);
    return { ...DEFAULT_BILL_VISIBILITY_CONFIG };
  }
}

export async function setBillVisibilityConfig(
  propertyId: string,
  config: Partial<BillVisibilityConfig>
): Promise<BillVisibilityConfig> {
  const current = await getBillVisibilityConfig(propertyId);
  const next: BillVisibilityConfig = {
    emailBills: config.emailBills !== undefined ? Boolean(config.emailBills) : current.emailBills,
    whatsappBills: config.whatsappBills !== undefined ? Boolean(config.whatsappBills) : current.whatsappBills,
    roomPortalBill: config.roomPortalBill !== undefined ? Boolean(config.roomPortalBill) : current.roomPortalBill,
    guestPortalBill: config.guestPortalBill !== undefined ? Boolean(config.guestPortalBill) : current.guestPortalBill,
    agentPortalBill: config.agentPortalBill !== undefined ? Boolean(config.agentPortalBill) : current.agentPortalBill,
    publicBillLinks: config.publicBillLinks !== undefined ? Boolean(config.publicBillLinks) : current.publicBillLinks,
  };

  const cfgKey = `${BILL_CONTROL_CONFIG_PREFIX}${propertyId}`;
  const legacyKey = `${BILL_VISIBILITY_KEY_PREFIX}${propertyId}`;
  const allHidden = isAllHidden(next);

  await Promise.all([
    prisma.systemSetting.upsert({
      where: { key: cfgKey },
      update: { value: JSON.stringify(next) },
      create: { key: cfgKey, value: JSON.stringify(next) },
    }),
    prisma.systemSetting.upsert({
      where: { key: legacyKey },
      update: { value: allHidden ? 'true' : 'false' },
      create: { key: legacyKey, value: allHidden ? 'true' : 'false' },
    }),
  ]);

  return next;
}

export async function isBillHiddenForProperty(propertyId?: string | null): Promise<boolean> {
  if (!propertyId) return false;
  const cfg = await getBillVisibilityConfig(propertyId);
  return isAllHidden(cfg);
}

export async function isEmailBillHidden(propertyId?: string | null): Promise<boolean> {
  if (!propertyId) return false;
  return !(await getBillVisibilityConfig(propertyId)).emailBills;
}

export async function isWhatsAppBillHidden(propertyId?: string | null): Promise<boolean> {
  if (!propertyId) return false;
  return !(await getBillVisibilityConfig(propertyId)).whatsappBills;
}

export async function isRoomPortalBillHidden(propertyId?: string | null): Promise<boolean> {
  if (!propertyId) return false;
  return !(await getBillVisibilityConfig(propertyId)).roomPortalBill;
}

export async function isGuestPortalBillHidden(propertyId?: string | null): Promise<boolean> {
  if (!propertyId) return false;
  return !(await getBillVisibilityConfig(propertyId)).guestPortalBill;
}

export async function isAgentPortalBillHidden(propertyId?: string | null): Promise<boolean> {
  if (!propertyId) return false;
  return !(await getBillVisibilityConfig(propertyId)).agentPortalBill;
}

export async function isPublicBillLinkHidden(propertyId?: string | null): Promise<boolean> {
  if (!propertyId) return false;
  return !(await getBillVisibilityConfig(propertyId)).publicBillLinks;
}

/**
 * Batch-checks which property IDs have Guest Portal bills hidden.
 */
export async function getBillHiddenPropertyIds(propertyIds: Array<string | null | undefined>): Promise<Set<string>> {
  const uniqueIds = Array.from(new Set(propertyIds.filter((id): id is string => Boolean(id))));
  const hiddenSet = new Set<string>();
  if (uniqueIds.length === 0) return hiddenSet;

  try {
    const keys = [
      ...uniqueIds.map((id) => `${BILL_CONTROL_CONFIG_PREFIX}${id}`),
      ...uniqueIds.map((id) => `${BILL_VISIBILITY_KEY_PREFIX}${id}`),
    ];
    const settings = await prisma.systemSetting.findMany({
      where: { key: { in: keys } },
    });
    const map = new Map(settings.map((s) => [s.key, s.value]));

    for (const id of uniqueIds) {
      const cfg = parseConfigValue(
        map.get(`${BILL_CONTROL_CONFIG_PREFIX}${id}`),
        map.get(`${BILL_VISIBILITY_KEY_PREFIX}${id}`) === 'true'
      );
      if (!cfg.guestPortalBill) {
        hiddenSet.add(id);
      }
    }
  } catch (error) {
    console.error('[getBillHiddenPropertyIds] Error:', error);
  }
  return hiddenSet;
}

export async function setBillHiddenForProperty(propertyId: string, hidden: boolean): Promise<boolean> {
  await setBillVisibilityConfig(
    propertyId,
    hidden ? allBillsDisabledConfig() : { ...DEFAULT_BILL_VISIBILITY_CONFIG }
  );
  return hidden;
}
