export type DisplayKey =
  | 'KITCHEN_DISPLAY'
  | 'BAR_DISPLAY'
  | 'KITCHEN_PORTAL'
  | 'MASTER_ORDER_DISPLAY'
  | 'ORDER_DISPLAY'
  | 'MEAL_DISPLAY'
  | 'DELIVERY_DISPLAY';

export interface DisplayDefinition {
  key: DisplayKey;
  label: string;
  shortLabel: string;
  description: string;
  category: 'KITCHEN' | 'BAR' | 'CUSTOMER' | 'OPERATIONS';
  accentColor: string;
  badgeText: string;
  getPath: (propertyCode?: string | null) => string;
}

export const DISPLAY_REGISTRY: DisplayDefinition[] = [
  {
    key: 'KITCHEN_DISPLAY',
    label: 'Kitchen Display (KDS)',
    shortLabel: 'Kitchen KDS',
    description: 'Live KOT kitchen screen with New, Preparing & Ready columns.',
    category: 'KITCHEN',
    accentColor: '#f97316',
    badgeText: 'KDS',
    getPath: () => '/hotel/pos/kitchen-display',
  },
  {
    key: 'BAR_DISPLAY',
    label: 'Bar Display (BDS)',
    shortLabel: 'Bar Display',
    description: 'Dedicated bar & beverage KOT preparation screen.',
    category: 'BAR',
    accentColor: '#a855f7',
    badgeText: 'BAR',
    getPath: () => '/hotel/pos/bar-display',
  },
  {
    key: 'KITCHEN_PORTAL',
    label: 'Kitchen Staff Portal',
    shortLabel: 'Kitchen Staff',
    description: 'Chef & kitchen staff portal for orders, stock requests & prep.',
    category: 'KITCHEN',
    accentColor: '#fb923c',
    badgeText: 'STAFF',
    getPath: (propertyCode) =>
      propertyCode ? `/kitchen-portal/${propertyCode.toLowerCase()}` : '/kitchen-portal',
  },
  {
    key: 'MASTER_ORDER_DISPLAY',
    label: 'Master Order Display',
    shortLabel: 'Master Display',
    description: 'All-in-one dual split screen for Room Service, Restaurant, Bar & Staff.',
    category: 'OPERATIONS',
    accentColor: '#10b981',
    badgeText: 'ALL-IN-1',
    getPath: (propertyCode) =>
      propertyCode ? `/master-order-display/${propertyCode.toLowerCase()}` : '/master-order-display',
  },
  {
    key: 'ORDER_DISPLAY',
    label: 'Customer Order Display',
    shortLabel: 'Order Ready TV',
    description: 'Customer-facing lobby TV showing Preparing & Ready order numbers with voice.',
    category: 'CUSTOMER',
    accentColor: '#3b82f6',
    badgeText: 'TV',
    getPath: () => '/order-display',
  },
  {
    key: 'MEAL_DISPLAY',
    label: 'Meal Plan Display',
    shortLabel: 'Meal Display',
    description: 'Room-wise breakfast, lunch & dinner meal plan tracking screen.',
    category: 'OPERATIONS',
    accentColor: '#eab308',
    badgeText: 'MEALS',
    getPath: () => '/hotel/pos/meal-display',
  },
  {
    key: 'DELIVERY_DISPLAY',
    label: 'Delivery Dispatch Display',
    shortLabel: 'Delivery TV',
    description: 'Live takeaway & delivery rider dispatch status board.',
    category: 'OPERATIONS',
    accentColor: '#06b6d4',
    badgeText: 'DELIVERY',
    getPath: (propertyCode) =>
      propertyCode ? `/${propertyCode.toLowerCase()}/delivery-display` : '/order-display',
  },
];

export const DISPLAY_MAP: Record<DisplayKey, DisplayDefinition> = DISPLAY_REGISTRY.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<DisplayKey, DisplayDefinition>
);

export const VALID_DISPLAY_KEYS = DISPLAY_REGISTRY.map((d) => d.key);

export function getDisplayByKey(key: string): DisplayDefinition | undefined {
  return DISPLAY_MAP[key as DisplayKey];
}

export function parseAssignedDisplays(value: unknown): DisplayKey[] {
  if (Array.isArray(value)) {
    return value.filter((v): v is DisplayKey => VALID_DISPLAY_KEYS.includes(v as DisplayKey));
  }
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return parsed.filter((v): v is DisplayKey => VALID_DISPLAY_KEYS.includes(v as DisplayKey));
      }
    } catch {
      return [];
    }
  }
  return [];
}
