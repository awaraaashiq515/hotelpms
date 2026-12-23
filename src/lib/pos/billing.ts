/**
 * Building a restaurant bill on the server.
 *
 * All the ways to close a bill (table, counter, credit, pay later) use these functions, so
 * prices, GST, invoice numbers and the account that receives the money follow one rule.
 */
import { effectiveItemTax, invoiceLineTax, lineTax } from '@/lib/hotel/fnb-tax';
import { specifiedPremisesFor } from '@/lib/hotel/fnb-tax-server';
import { getNextPosInvoiceNumber } from '@/lib/hotel/invoice-sequence';
import { MANAGER_ROLES } from '@/lib/api-guard';
import { BillInputError, cleanQty, MENU_PRICE_SELECT, menuPrices, menuPropertyIds, menuUnitPrice, priceGuestItems, sentPrice } from '@/lib/pos/menu-price';

export { BillInputError };

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const same = (a: number, b: number) => Math.abs(a - b) < 0.011;

/** Orders that can still be billed. */
export const OPEN_ORDER_STATUSES = ['OPEN', 'PENDING', 'PLACED', 'ACCEPTED', 'IN_KITCHEN', 'READY', 'SERVED', 'BILL_PRINTED', 'KOT_RUNNING', 'HOLD', 'PAYMENT_AWAITING_APPROVAL'];
/** Orders whose bill is finished: never bill, change or cancel items on them. */
export const FINAL_ORDER_STATUSES = ['SETTLED', 'PAID', 'COMPLETED', 'CANCELLED', 'CANCELED', 'VOID', 'VOIDED', 'REFUNDED'];

export interface BillLine {
  id: string;
  name: string;
  qty: number;
  unitPrice: number;
  /** Menu price when the line is given free of charge, else equal to unitPrice. */
  menuPrice: number;
  hsnCode: string | null;
  taxRate: number | null;
  taxType: string | null;
  variantId: string | null;
  variantName: string | null;
  portion: string | null;
}

/**
 * Turns the items sent by a screen into bill lines with prices taken from the menu.
 * `orderLines` are the lines already on the order: a dish ordered before a menu price
 * change keeps the price it was ordered at.
 */
export async function resolveBillLines(
  db: any,
  opts: { propertyId: string; items: any[]; orderLines?: any[]; role?: string | null },
): Promise<BillLine[]> {
  const { propertyId, orderLines = [], role } = opts;
  // Lines that were cancelled in full stay on the order with quantity 0: they are not billed
  const items = Array.isArray(opts.items) ? opts.items.filter((i) => Number(i?.quantity ?? i?.qty ?? 1) !== 0) : [];
  if (items.length === 0) throw new BillInputError('The bill has no items.');
  const isManager = MANAGER_ROLES.includes(String(role || ''));
  const allowed = await menuPropertyIds(db, propertyId);

  const comboIds = items.filter((i) => i.isCombo).map((i) => String(i.id));
  const combos = comboIds.length
    ? await db.combo.findMany({
        where: { id: { in: comboIds }, propertyId: { in: allowed } },
        include: { items: { include: { product: { select: MENU_PRICE_SELECT } } } },
      })
    : [];
  const ids = [...new Set(items.filter((i) => !i.isCombo).map((i) => String(i.productId || i.id || '')))];
  const products = ids.length
    ? await db.product.findMany({ where: { id: { in: ids }, propertyId: { in: allowed } }, select: MENU_PRICE_SELECT })
    : [];
  const byId = new Map<string, any>(products.map((p: any) => [p.id, p]));

  const lines: BillLine[] = [];
  const push = (product: any, item: any, qty: number, unitPrice: number, menuPrice: number, name?: string) => {
    lines.push({
      id: product.id, name: name || item.name || product.name, qty, unitPrice, menuPrice,
      hsnCode: product.hsnCode || null, taxRate: product.taxRate ?? null, taxType: product.taxType || null,
      variantId: item.variantId || null, variantName: item.variantName || null, portion: item.portion || null,
    });
  };

  for (const item of items) {
    const qty = cleanQty(item);
    const sent = sentPrice(item);
    if (sent !== null && sent < 0) throw new BillInputError('A price cannot be below zero.');
    const free = sent === 0;

    if (item.isCombo) {
      const combo = combos.find((c: any) => c.id === String(item.id));
      if (!combo || !combo.items.length) throw new BillInputError(`${item.name || 'This combo'} is not on the menu.`);
      const price = checkPrice(item.name || combo.name, sent, [Number(combo.price)], Number(combo.price), isManager);
      const base = combo.items.reduce((s: number, ci: any) => s + ci.product.sellingPrice * ci.quantity, 0);
      for (const ci of combo.items) {
        const ratio = base > 0 ? (ci.product.sellingPrice * ci.quantity) / base : 1 / combo.items.length;
        const unit = (price * ratio) / ci.quantity;
        push(ci.product, {}, ci.quantity * qty, free ? 0 : unit, free ? (Number(combo.price) * ratio) / ci.quantity : unit, `${ci.product.name} (from ${combo.name})`);
      }
      continue;
    }

    const product = byId.get(String(item.productId || item.id || ''));
    if (!product) throw new BillInputError(`${item.name || 'This item'} is not on the menu.`);
    const listed = menuUnitPrice(product, item);
    if (free && listed > 0) { push(product, item, qty, 0, listed); continue; }
    const onOrder = orderLines.filter((l) => l.productId === product.id).map((l) => Number(l.unitPrice) || 0);
    const hasSize = Boolean(item.variantId || item.variantName || item.portion);
    const accepted = [listed, ...onOrder, ...(hasSize ? [] : menuPrices(product))];
    const price = checkPrice(item.name || product.name, sent, accepted, listed, isManager);
    push(product, item, qty, price, price);
  }
  return lines;
}

function checkPrice(name: string, sent: number | null, accepted: number[], listed: number, isManager: boolean): number {
  if (sent === null || sent === 0) return listed;
  if (isManager || accepted.some((p) => same(p, sent))) return sent;
  throw new BillInputError(`The price of ${name} is ₹${listed} on the menu, not ₹${sent}. Refresh the menu and try again, or ask a manager.`);
}

export interface TaxedLine extends BillLine {
  lineDiscount: number;
  lineNetAfterDiscount: number;
  lineTax: number;
  lineGrandTotal: number;
  taxRate: number;
  taxType: string;
}

/** Discount spread over the lines, GST per line, and totals that add up to the paisa. */
export function computeBill(lines: BillLine[], discount: number, specifiedPremises: boolean) {
  const raw = r2(lines.reduce((s, l) => s + l.unitPrice * l.qty, 0));
  const totalDiscount = r2(Math.min(Math.max(0, Number(discount) || 0), raw));
  let left = totalDiscount;
  const taxed: TaxedLine[] = lines.map((l, i) => {
    const gross = l.unitPrice * l.qty;
    const last = i === lines.length - 1;
    const lineDiscount = raw > 0 ? (last ? r2(left) : Math.min(r2((gross / raw) * totalDiscount), r2(left))) : 0;
    left = r2(left - lineDiscount);
    const net = Math.max(0, r2(gross - lineDiscount));
    const { rate, taxType } = effectiveItemTax(l, specifiedPremises);
    const t = lineTax(net, rate, taxType);
    const tax = r2(t.tax);
    const total = String(taxType).toUpperCase() === 'INCLUSIVE' ? net : r2(net + tax);
    return { ...l, lineDiscount, lineNetAfterDiscount: net, lineTax: tax, lineGrandTotal: total, taxRate: rate, taxType };
  });
  return {
    lines: taxed,
    subtotal: raw,
    discount: totalDiscount,
    taxAmount: r2(taxed.reduce((s, l) => s + l.lineTax, 0)),
    grandTotal: r2(taxed.reduce((s, l) => s + l.lineGrandTotal, 0)),
    /** What was given free of charge, at menu price. */
    freeValue: r2(lines.reduce((s, l) => s + Math.max(0, l.menuPrice - l.unitPrice) * l.qty, 0)),
  };
}

export const isCashMode = (mode: { name?: string | null; type?: string | null } | null | undefined) =>
  /cash/i.test(String(mode?.type || '')) || /cash/i.test(String(mode?.name || ''));

/** The hotel's payment mode and the account its money goes to: cash drawer for cash, bank for the rest. */
export async function resolvePaymentTarget(db: any, propertyId: string, paymentModeId: string) {
  const mode = await db.paymentMode.findFirst({ where: { id: paymentModeId, propertyId } });
  if (!mode) throw new BillInputError('Choose a payment method of this hotel.');
  return { mode, account: await accountForMode(db, propertyId, mode) };
}

export async function accountForMode(db: any, propertyId: string, mode: any) {
  const cash = isCashMode(mode);
  const account =
    (await db.account.findFirst({ where: { propertyId, accountType: cash ? 'CASH' : 'BANK' } })) ||
    // Small outlets often have only a cash account set up: never block a sale for that
    (await db.account.findFirst({ where: { propertyId, accountType: cash ? 'BANK' : 'CASH' } }));
  if (!account) throw new BillInputError('Cash account not found. Please ensure accounts are set up.');
  return account;
}

/**
 * An order placed by a guest or for a room: menu prices, and GST by the item's own rule
 * (premises rate, inclusive prices, no GST on liquor) instead of a flat 5%.
 */
export async function buildRoomOrder(db: any, propertyId: string, items: any[]) {
  const priced = await priceGuestItems(db, propertyId, items);
  const lines: BillLine[] = priced.map((i: any) => ({
    id: i.productId, name: i.name, qty: i.qty, unitPrice: i.unitPrice, menuPrice: i.unitPrice,
    hsnCode: i.product.hsnCode || null, taxRate: i.product.taxRate ?? null, taxType: i.product.taxType || null,
    variantId: i.variantId || null, variantName: i.variantName || null, portion: i.portion || null,
  }));
  const bill = computeBill(lines, 0, await specifiedPremisesFor(propertyId, db));
  return {
    subtotal: bill.subtotal, taxAmount: bill.taxAmount, grandTotal: bill.grandTotal,
    items: bill.lines.map((l) => ({
      productId: l.id, name: l.name, quantity: l.qty, unitPrice: l.unitPrice, taxAmount: l.lineTax,
      totalAmount: r2(l.qty * l.unitPrice), variantId: l.variantId, variantName: l.variantName, portion: l.portion,
    })),
  };
}

/** A membership discount needs a valid card of this hotel and cannot exceed what the plan gives. */
export async function assertMembershipDiscount(db: any, propertyIds: string[], cardId: string | null | undefined, amount: number, base: number) {
  const card = cardId ? await db.membershipCard.findUnique({ where: { id: cardId }, include: { membershipPlan: true } }) : null;
  const plan = card?.membershipPlan;
  if (!card || !plan || !propertyIds.includes(plan.propertyId) || card.status !== 'ACTIVE' || new Date(card.expiresAt) < new Date()) {
    throw new BillInputError('This membership card is not valid here.');
  }
  const max = base < plan.minOrderValue ? 0 : plan.discountType === 'PERCENTAGE' ? (base * plan.discountValue) / 100 : plan.discountValue;
  if (amount > max + 1) throw new BillInputError(`This membership gives ₹${r2(max)} off on this bill, not ₹${r2(amount)}.`);
}

/**
 * Tax invoice for an order that is settled from its own saved lines (counter payment,
 * table settle). Returns the existing invoice when the order already has one.
 */
export async function invoiceSettledOrder(tx: any, order: any, opts: { paid: boolean }) {
  const existing = await tx.invoice.findFirst({ where: { deletedAt: null, posOrderId: order.id } });
  if (existing) return existing;
  const saved = await tx.posOrderItem.findMany({ where: { posOrderId: order.id, quantity: { gt: 0 } }, include: { product: true } });
  const lines: BillLine[] = saved.map((i: any) => ({
    id: i.productId, name: i.product?.name || 'Item', qty: i.quantity, unitPrice: Number(i.unitPrice) || 0, menuPrice: Number(i.unitPrice) || 0,
    hsnCode: i.product?.hsnCode || null, taxRate: i.product?.taxRate ?? null, taxType: i.product?.taxType || null,
    variantId: i.variantId, variantName: i.variantName, portion: i.portion,
  }));
  const bill = computeBill(lines, Number(order.discountAmount) || 0, await specifiedPremisesFor(order.propertyId, tx));
  const invoiceNo = await getNextPosInvoiceNumber(order.propertyId, tx);
  const total = r2(Number(order.grandTotal) || 0);
  const other = r2(total - bill.grandTotal);
  const invoice = await tx.invoice.create({
    data: {
      invoiceNo, propertyId: order.propertyId, guestId: order.guestId || null,
      subtotal: r2(bill.subtotal + Math.max(0, other)), discountAmount: bill.discount, taxAmount: bill.taxAmount, totalAmount: total,
      paymentStatus: opts.paid ? 'PAID' : 'UNPAID', invoiceStatus: opts.paid ? 'SETTLED' : 'PENDING',
      tableNo: order.tableNo || null, orderType: order.orderType || 'DINE_IN', posOrderId: order.id,
    },
  });
  await tx.invoiceItem.createMany({
    data: [
      ...bill.lines.map((l) => ({
        invoiceId: invoice.id, productId: l.id, hsnCode: l.hsnCode, qty: l.qty, unitPrice: l.unitPrice,
        taxAmount: l.lineTax, totalAmount: r2(l.qty * l.unitPrice), ...invoiceLineTax(l),
      })),
      // Anything else that was in the order total (delivery charge, packing)
      ...(other > 0.05 ? [{ invoiceId: invoice.id, description: 'Other charges', qty: 1, unitPrice: other, taxAmount: 0, totalAmount: other, taxable: other, status: 'NORMAL' }] : []),
    ],
  });
  return invoice;
}
