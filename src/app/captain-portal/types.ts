export type CaptainTab =
  | 'tables'
  | 'room-orders'
  | 'occupied-rooms'
  | 'kots'
  | 'team'
  | 'chat'
  | 'profile';

export interface MenuVariant {
  id: string;
  name: string;
  price: number;
}

export interface MenuItemProduct {
  id: string;
  name: string;
  sellingPrice: number;
  halfPrice?: number | null;
  isVeg: boolean;
  taxRate?: number;
  variants: MenuVariant[];
}

export interface MenuCategory {
  id: string;
  name: string;
  products: MenuItemProduct[];
}

export interface CartLine {
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  variantId?: string | null;
  variantName?: string | null;
  isVeg: boolean;
}

export interface CaptainFloor {
  id: string;
  name: string;
}

export interface CaptainOrderItem {
  id: string;
  productId?: string;
  name: string;
  isVeg: boolean;
  quantity: number;
  unitPrice?: number;
  variantName?: string | null;
  portion?: string | null;
}

export interface CaptainTable {
  id: string;
  name: string;
  capacity: number;
  status: string;
  floorId: string;
  assignedWaiters: { id: string; fullName: string }[];
  activeOrder: {
    id: string;
    orderNo: string;
    status: string;
    guestCount: number;
    grandTotal: number;
    paymentRequested: boolean;
    createdAt: string;
    servedByName: string | null;
    latestKotStatus: string | null;
    items: CaptainOrderItem[];
  } | null;
}

export interface CaptainRoomOrder {
  id: string;
  orderNo: string;
  status: string;
  roomId: string | null;
  roomNumber: string;
  guestName: string;
  guestMobile: string | null;
  grandTotal: number;
  createdAt: string;
  deliveryInstructions: string | null;
  assignedRunnerId: string | null;
  assignedRunnerName: string | null;
  latestKotStatus: string | null;
  items: CaptainOrderItem[];
}

export interface CaptainOccupiedRoom {
  checkInId: string;
  roomId: string;
  roomNumber: string;
  floor: number;
  housekeepingStatus: string;
  guestId: string | null;
  guestName: string;
  guestMobile: string | null;
  bookingNo: string | null;
  mealPlan: string;
  isVip: boolean;
  folioId: string | null;
}

export interface CaptainKot {
  id: string;
  kotNo: string;
  status: string;
  kitchenStation: string;
  orderId: string;
  orderNo: string;
  orderType: string;
  tableNo: string;
  createdAt: string;
  items: {
    id: string;
    name: string;
    isVeg: boolean;
    quantity: number;
    variantName?: string | null;
    portion?: string | null;
    notes?: string | null;
  }[];
}

export interface CaptainWaiter {
  id: string;
  name: string;
  role: string;
  phone?: string | null;
  email?: string | null;
  propertyName?: string | null;
  type: 'USER' | 'STAFF';
  isOnDuty: boolean;
  clockInTime: string | null;
  clockOutTime: string | null;
}

export interface CaptainNotification {
  id: string;
  title: string;
  message: string;
  type: string;
  priority: string;
  createdAt: string;
}

export interface CaptainOverviewData {
  property: {
    id: string;
    name: string;
    code: string;
    restaurantRoomChargingEnabled: boolean;
  };
  user: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    avatarUrl: string | null;
    role: string;
    designation: string;
    defaultMode: 'ROOM_SERVICE' | 'RESTAURANT';
    captainScope: 'RESTAURANT' | 'ROOM_SERVICE' | 'BOTH';
  };
  floors: CaptainFloor[];
  tables: CaptainTable[];
  roomOrders: CaptainRoomOrder[];
  occupiedRooms: CaptainOccupiedRoom[];
  kots: CaptainKot[];
  waiters: CaptainWaiter[];
  notifications: CaptainNotification[];
  categories: MenuCategory[];
  showRoomBillAmount: boolean;
}

export interface OrderTarget {
  mode: 'DINE_IN' | 'ROOM_SERVICE';
  table?: CaptainTable;
  room?: CaptainOccupiedRoom;
  existingOrderId?: string;
  title: string;
  subtitle: string;
}

export function formatTimeAgo(iso: string): string {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}
