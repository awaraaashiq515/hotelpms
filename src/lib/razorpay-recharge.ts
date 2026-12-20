/**
 * PAY-01 / PAY-02: what a paid Razorpay order is worth.
 *
 * Message credits must come from the order Razorpay holds (its amount, paid amount and the
 * notes written by /api/create-order), never from the pack or message count the browser
 * sends to /api/verify-payment. Otherwise a ₹1 order could be "verified" as the largest pack.
 */
export type RazorpayOrderLike = {
  id: string
  amount: number | string        // paise
  amount_paid?: number | string  // paise
  status?: string                // created | attempted | paid
  notes?: Record<string, unknown> | unknown[] | null
}

export type PaidRecharge =
  | { ok: true; messageCount: number; amountInr: number; packId: string | null; packName: string }
  | { ok: false; status: number; error: string }

export function rechargeFromPaidOrder(order: RazorpayOrderLike | null | undefined, organizationId: string | null | undefined): PaidRecharge {
  if (!order) return { ok: false, status: 400, error: 'Payment order not found at Razorpay.' }
  const notes = (order.notes && !Array.isArray(order.notes) ? order.notes : {}) as Record<string, unknown>
  const orderOrg = String(notes.organizationId ?? '')
  if (!organizationId || !orderOrg || orderOrg !== organizationId) {
    return { ok: false, status: 403, error: 'This payment was not made for your account.' }
  }
  const amount = Number(order.amount) || 0
  const paid = Number(order.amount_paid ?? 0) || 0
  if (order.status !== 'paid' && paid < amount) {
    return { ok: false, status: 400, error: 'Razorpay has not marked this order as paid yet.' }
  }
  const messageCount = Math.floor(Number(notes.messageCount) || 0)
  if (messageCount <= 0) return { ok: false, status: 400, error: 'This order is not a message recharge.' }
  return {
    ok: true,
    messageCount,
    amountInr: Math.round(amount) / 100,
    packId: notes.packId ? String(notes.packId) : null,
    packName: String(notes.packName || 'Razorpay Top-Up'),
  }
}
