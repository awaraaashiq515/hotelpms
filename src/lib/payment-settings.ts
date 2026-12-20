/**
 * PAY-03: OrderMint's own "pay us" details (UPI / bank) shown to hotels for subscription and
 * message-credit payments. The code used to create and show made-up values (a UPI ID, an
 * "OrderMint Global Bank" account and an IFSC that does not exist) whenever none were set, so a
 * hotel could send money to an account that is not OrderMint's. Those values now count as "not set".
 */
export const PLACEHOLDER_PAYMENT_VALUES = new Set([
  'pay@ordermint', 'OrderMint Global Bank', '1200384819283', 'ORDM0001092', 'ORDMININBB',
]);

export type PublicPaymentSettings = {
  upiId: string | null; upiName: string | null; bankName: string | null;
  bankAccount: string | null; bankIfsc: string | null; bankSwift: string | null; configured: boolean;
};

const clean = (v: unknown) => {
  const s = String(v ?? '').trim();
  return s && !PLACEHOLDER_PAYMENT_VALUES.has(s) ? s : null;
};

export function publicPaymentSettings(row: any): PublicPaymentSettings {
  const out = {
    upiId: clean(row?.upiId),
    upiName: clean(row?.upiName) ?? (clean(row?.upiId) ? 'OrderMint' : null),
    bankName: clean(row?.bankName),
    bankAccount: clean(row?.bankAccount),
    bankIfsc: /^[A-Z]{4}0[A-Z0-9]{6}$/.test(String(row?.bankIfsc || '')) ? clean(row?.bankIfsc) : null,
    bankSwift: clean(row?.bankSwift),
  };
  const bankOk = Boolean(out.bankName && out.bankAccount && out.bankIfsc);
  if (!bankOk) { out.bankName = null; out.bankAccount = null; out.bankIfsc = null; out.bankSwift = null; }
  return { ...out, configured: Boolean(out.upiId || bankOk) };
}

export function hasPlaceholderPaymentValues(row: any): boolean {
  return ['upiId', 'bankName', 'bankAccount', 'bankIfsc', 'bankSwift'].some((k) => PLACEHOLDER_PAYMENT_VALUES.has(String(row?.[k] ?? '').trim()));
}
