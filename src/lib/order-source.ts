export type OrderSourceCategory =
  | 'ROOM_SERVICE'
  | 'DINE_IN'
  | 'TAKEAWAY'
  | 'DELIVERY'
  | 'PARKING';

export interface OrderSourceInput {
  orderType?: string | null;
  tableNo?: string | null;
  roomId?: string | null;
  roomNumber?: string | null;
  room?: { roomNumber?: string | null; floor?: string | null } | null;
  table?: { name?: string | null; floor?: { name?: string | null } | null } | null;
  parkingSlotId?: string | null;
  parkingSlot?: { name?: string | null } | null;
  deliveryCustomerName?: string | null;
  guestName?: string | null;
}

export interface ResolvedOrderSource {
  category: OrderSourceCategory;
  /** e.g. "Room 101", "Table T1", "Takeaway", "Home Delivery", "Parking P1" */
  label: string;
  /** e.g. "Room Service", "Dine-In", "Takeaway", "Delivery", "Parking" */
  shortType: string;
  /** Cleaned identifier without prefix, e.g. "101", "T1", "P1" */
  identifier: string;
}

export function resolveOrderSource(input: OrderSourceInput): ResolvedOrderSource {
  const orderType = String(input.orderType || '').trim().toUpperCase();
  const rawTable = String(input.table?.name || input.tableNo || '').trim();
  const upperTable = rawTable.toUpperCase();
  const rawRoom = String(
    input.room?.roomNumber || input.roomNumber || input.roomId || ''
  ).trim();

  // 1. Room Service
  if (
    orderType === 'ROOM_SERVICE' ||
    Boolean(rawRoom) ||
    upperTable.startsWith('ROOM')
  ) {
    let roomNum = String(input.room?.roomNumber || input.roomNumber || '').trim();
    if (!roomNum && upperTable.startsWith('ROOM')) {
      roomNum = rawTable.replace(/^room\s*/i, '').trim();
    }
    if (!roomNum && rawTable && !upperTable.includes('TABLE') && !upperTable.includes('TAKEAWAY') && !upperTable.includes('DELIVERY')) {
      roomNum = rawTable;
    }
    if (!roomNum && input.roomId) {
      roomNum = input.roomId;
    }
    const cleanRoom = roomNum.replace(/^room\s+/i, '').trim();
    return {
      category: 'ROOM_SERVICE',
      label: cleanRoom ? `Room ${cleanRoom}` : 'Room Service',
      shortType: 'Room Service',
      identifier: cleanRoom || 'Room Service',
    };
  }

  // 2. Parking
  if (
    orderType === 'PARKING' ||
    Boolean(input.parkingSlotId) ||
    Boolean(input.parkingSlot?.name) ||
    upperTable.startsWith('PARK')
  ) {
    const slotName = (input.parkingSlot?.name || rawTable.replace(/^park(?:ing)?\s*:?\s*/i, '')).trim();
    return {
      category: 'PARKING',
      label: slotName ? `Parking ${slotName}` : 'Parking Order',
      shortType: 'Parking',
      identifier: slotName || 'Parking',
    };
  }

  // 3. Home Delivery
  if (
    orderType === 'DELIVERY' ||
    upperTable === 'DELIVERY' ||
    upperTable === 'HOME DELIVERY'
  ) {
    return {
      category: 'DELIVERY',
      label: 'Home Delivery',
      shortType: 'Delivery',
      identifier: input.deliveryCustomerName || input.guestName || 'Delivery',
    };
  }

  // 4. Takeaway / Pickup
  if (
    orderType === 'TAKEAWAY' ||
    orderType === 'PICKUP' ||
    upperTable.includes('TAKEAWAY') ||
    upperTable.includes('TAKE AWAY') ||
    upperTable === 'PICKUP'
  ) {
    return {
      category: 'TAKEAWAY',
      label: 'Takeaway',
      shortType: 'Takeaway',
      identifier: input.deliveryCustomerName || input.guestName || 'Takeaway',
    };
  }

  // 5. Dine-In Table
  const cleanTable = rawTable.replace(/^table\s+/i, '').trim();
  if (cleanTable) {
    return {
      category: 'DINE_IN',
      label: `Table ${cleanTable}`,
      shortType: 'Dine-In',
      identifier: cleanTable,
    };
  }

  return {
    category: 'DINE_IN',
    label: 'POS Order',
    shortType: 'Dine-In',
    identifier: 'POS',
  };
}
