export type TallySourceType = 'invoice' | 'receipt' | 'refund' | 'credit_note' | 'journal';
export type TallyVoucherType = 'Sales' | 'Receipt' | 'Payment' | 'Credit Note' | 'Journal';
export type TallyPostingStatus = 'pending' | 'sending' | 'posted' | 'failed' | 'skipped';

export interface TallyLedgerEntryInput {
  ledgerKey?: string;      // e.g. 'room_revenue', 'walkin', 'cgst' (resolved via ledgerMap)
  ledgerName?: string;     // explicit override (e.g. corporate guest name 'ABC Pvt Ltd')
  side: 'debit' | 'credit';
  amount: number;          // always positive; sign is applied by XML builder
  isPartyLedger?: boolean;
}

export interface TallyPostingPayload {
  voucherType: TallyVoucherType;
  voucherNumber: string;
  voucherDate: string;     // ISO string or YYYY-MM-DD
  partyLedgerKey?: string; // e.g. 'walkin'
  partyLedgerName?: string;
  narration: string;
  entries: TallyLedgerEntryInput[];
  partyMeta?: {
    state?: string;
    gstin?: string;
    gstRegistrationType?: 'Regular' | 'Unregistered/Consumer' | 'Composition';
  };
}

export interface DefaultLedgerPreset {
  guestflowKey: string;
  label: string;
  tallyLedgerName: string;
  tallyParentGroup: string;
  sacCode?: string;
  taxType?: 'CGST' | 'SGST' | 'IGST';
}

export const DEFAULT_TALLY_LEDGERS: DefaultLedgerPreset[] = [
  { guestflowKey: 'room_revenue', label: 'Room Revenue', tallyLedgerName: 'Room Revenue', tallyParentGroup: 'Sales Accounts', sacCode: '996311' },
  { guestflowKey: 'fnb_sales', label: 'Food & Beverage Sales', tallyLedgerName: 'Food & Beverage Sales', tallyParentGroup: 'Sales Accounts', sacCode: '996331' },
  { guestflowKey: 'banquet_services', label: 'Banquet & Other Services', tallyLedgerName: 'Banquet & Other Services', tallyParentGroup: 'Sales Accounts' },
  { guestflowKey: 'cgst', label: 'Output CGST', tallyLedgerName: 'Output CGST', tallyParentGroup: 'Duties & Taxes', taxType: 'CGST' },
  { guestflowKey: 'sgst', label: 'Output SGST', tallyLedgerName: 'Output SGST', tallyParentGroup: 'Duties & Taxes', taxType: 'SGST' },
  { guestflowKey: 'igst', label: 'Output IGST', tallyLedgerName: 'Output IGST', tallyParentGroup: 'Duties & Taxes', taxType: 'IGST' },
  { guestflowKey: 'cash', label: 'Cash', tallyLedgerName: 'Cash', tallyParentGroup: 'Cash-in-Hand' },
  { guestflowKey: 'bank', label: 'Bank Account', tallyLedgerName: 'HDFC Bank', tallyParentGroup: 'Bank Accounts' },
  { guestflowKey: 'upi', label: 'UPI Collections', tallyLedgerName: 'UPI Collections', tallyParentGroup: 'Bank Accounts' },
  { guestflowKey: 'card', label: 'Card Collections', tallyLedgerName: 'Card Collections', tallyParentGroup: 'Bank Accounts' },
  { guestflowKey: 'walkin', label: 'Walk-in Guests (B2C)', tallyLedgerName: 'Walk-in Guests', tallyParentGroup: 'Sundry Debtors' },
  { guestflowKey: 'ota_mmt', label: 'MakeMyTrip (OTA)', tallyLedgerName: 'MakeMyTrip', tallyParentGroup: 'Sundry Debtors' },
  { guestflowKey: 'ota_booking', label: 'Booking.com (OTA)', tallyLedgerName: 'Booking.com', tallyParentGroup: 'Sundry Debtors' },
  { guestflowKey: 'ota_commission', label: 'OTA Commission', tallyLedgerName: 'OTA Commission', tallyParentGroup: 'Indirect Expenses' },
  { guestflowKey: 'discount_allowed', label: 'Discount Allowed', tallyLedgerName: 'Discount Allowed', tallyParentGroup: 'Indirect Expenses' },
  { guestflowKey: 'guest_advances', label: 'Guest Advances', tallyLedgerName: 'Guest Advances', tallyParentGroup: 'Current Liabilities' },
  { guestflowKey: 'round_off', label: 'Round Off', tallyLedgerName: 'Round Off', tallyParentGroup: 'Indirect Expenses' },
];
