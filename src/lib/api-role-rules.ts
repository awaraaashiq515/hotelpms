/**
 * Which roles may call which management APIs inside their own hotel.
 *
 * The menus already hide these pages from waiters, kitchen and housekeeping, but the API behind them
 * accepted any signed-in member of the hotel. The groups below follow the menus: the POS desk and the
 * front desk keep what their menus show, and a role that was given the module permission in
 * "Manage roles" keeps it too.
 */
const MANAGERS = ['SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'ADMIN', 'OWNER', 'HOTEL_MANAGER', 'MANAGER', 'GM'];
const POS_DESK = ['POSSYSTEM', 'POS_USER', 'POSUSER'];
const FRONT_DESK = ['HOTEL_RECEPTIONIST'];
const ACCOUNTS = ['ACCOUNTANT', 'NIGHT_AUDITOR'];

type Rule = {
  paths: string[];
  /** Methods the rule covers. Reading stays open unless GET is listed. */
  methods: string[];
  roles: string[];
  /** Module names from "Manage roles" that also open these APIs. */
  modules: string[];
};

const WRITE = ['POST', 'PUT', 'PATCH', 'DELETE'];
const CHANGE = ['PUT', 'PATCH', 'DELETE'];
const ALL = ['GET', ...WRITE];

const RULES: Rule[] = [
  { paths: ['/api/expenses', '/api/expense-categories', '/api/vouchers'], methods: ALL, roles: [...POS_DESK, ...ACCOUNTS], modules: ['Expenses', 'All Expenses', 'New Expense', 'Categories', 'Accounting', 'Voucher List'] },
  { paths: ['/api/products', '/api/categories', '/api/combos', '/api/inventory/stock-items', '/api/inventory/recipes', '/api/inventory/map-product'], methods: WRITE, roles: POS_DESK, modules: ['Inventory'] },
  { paths: ['/api/floors'], methods: WRITE, roles: POS_DESK, modules: ['Table Layout'] },
  { paths: ['/api/delivery-zones', '/api/drivers/offers'], methods: WRITE, roles: POS_DESK, modules: ['Drivers'] },
  { paths: ['/api/gst'], methods: WRITE, roles: [...POS_DESK, ...ACCOUNTS], modules: ['GST Filing'] },
  { paths: ['/api/day-closing'], methods: WRITE, roles: [...POS_DESK, ...FRONT_DESK, ...ACCOUNTS], modules: ['Day Closing'] },
  { paths: ['/api/memberships/plans', '/api/customers/loyalty-settings'], methods: WRITE, roles: POS_DESK, modules: ['Settings'] },
  { paths: ['/api/memberships/cards'], methods: CHANGE, roles: [...POS_DESK, ...FRONT_DESK], modules: ['Settings'] },
  { paths: ['/api/hotel/pool-passes'], methods: CHANGE, roles: FRONT_DESK, modules: [] },
  { paths: ['/api/hotel/queries'], methods: CHANGE, roles: FRONT_DESK, modules: [] },
  { paths: ['/api/waste'], methods: WRITE, roles: POS_DESK, modules: ['Inventory'] },
  { paths: ['/api/b2b/orders'], methods: WRITE, roles: [...POS_DESK, 'B2B_SUPPLIER'], modules: ['Inventory'] },
  // Staff ask for leave with POST; approving, refusing and deleting a request is for managers.
  { paths: ['/api/leave-requests'], methods: CHANGE, roles: [], modules: ['POS Staff'] },
  { paths: ['/api/hotel/revenue/pricing-rules', '/api/hotel/agents', '/api/hotel/bill-visibility', '/api/hotel/order-timings', '/api/admin/performances'], methods: CHANGE, roles: [], modules: [] },
  { paths: ['/api/hotel/bill-visibility', '/api/hotel/order-timings', '/api/admin/performances', '/api/hotel/revenue/pricing-rules'], methods: ['POST'], roles: [], modules: ['Settings'] },
  { paths: ['/api/hotel/reports/generate'], methods: ['POST'], roles: [...FRONT_DESK, ...ACCOUNTS], modules: ['Reports'] },
];

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** The loyalty points of one customer sit under a changing address, so they are matched on their own. */
const LOYALTY_POINTS = /^\/api\/customers\/[^/]+\/loyalty-logs$/;

export function mayCallApi(caller: { role?: string; permissions?: unknown }, method: string, path: string): boolean {
  const role = String(caller.role || '');
  if (MANAGERS.includes(role)) return true;
  if (LOYALTY_POINTS.test(path) && method === 'POST') return [...POS_DESK, ...FRONT_DESK].includes(role);
  const modules = Array.isArray(caller.permissions) ? caller.permissions.map((p) => String(p).toLowerCase()) : [];
  return RULES.filter((r) => r.methods.includes(method) && r.paths.some((p) => under(path, p))).every(
    (r) => r.roles.includes(role) || r.modules.some((m) => modules.includes(m.toLowerCase())),
  );
}
