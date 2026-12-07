import { describe, it, expect } from 'vitest'
import {
  summarizeFolio, buildInvoiceLines, requiredAutoGst, lineKind, isComplimentaryStay, perNightRate,
  AUTO_GST_ROOM, AUTO_GST_FOOD, LedgerTxn,
} from '@/lib/hotel/folio-ledger'

const ctx = { roomRatePerNight: 3500, specifiedPremises: false, complimentary: false }
const debit = (o: Partial<LedgerTxn>): LedgerTxn => ({ txnType: 'DEBIT', debitAmount: 0, creditAmount: 0, taxAmount: 0, netAmount: o.debitAmount ?? 0, ...o })
const credit = (amt: number, sm = 'HMS'): LedgerTxn => ({ txnType: 'CREDIT', sourceModule: sm, debitAmount: 0, creditAmount: amt, taxAmount: 0, netAmount: -amt })

describe('retest case N9: ₹3,500 room + ₹300 paneer', () => {
  const txns = [
    debit({ sourceModule: 'ROOM_RENT', description: 'Room Rent (101) — planned stay', debitAmount: 3500 }),
    debit({ sourceModule: 'POS', description: 'Restaurant – Order #12', debitAmount: 300 }),
  ]
  it('adds 5% GST on room rent and 5% on food', () => {
    const s = summarizeFolio(txns, ctx)
    expect(s.autoGst.find((g) => g.kind === 'ROOM')?.tax).toBe(175)
    expect(s.autoGst.find((g) => g.kind === 'FOOD')?.tax).toBe(15)
    expect(s.charges).toBe(3990) // was ₹3,815 (no room GST)
    expect(s.balance).toBe(3990)
  })
  it('balance is 0 after full payment, due after part payment', () => {
    expect(summarizeFolio([...txns, credit(3990)], ctx).balance).toBe(0)
    expect(summarizeFolio([...txns, credit(1000)], ctx).balance).toBe(2990)
  })
  it('invoice total equals folio total, tax spread over lines', () => {
    const gst = requiredAutoGst(txns, ctx).map((g) => debit({ sourceModule: 'GST', sourceRefId: g.sourceRefId, debitAmount: g.tax, taxAmount: g.tax }))
    const inv = buildInvoiceLines([...txns, ...gst], ctx, 'Room 101')
    expect(inv.total).toBe(3990)
    expect(inv.tax).toBe(190)
    expect(inv.subtotal).toBe(3800)
    expect(inv.lines.find((l) => l.sacCode === '996311')?.taxAmount).toBe(175)
    expect(inv.lines.find((l) => l.sacCode === '996331')?.taxAmount).toBe(15)
  })
})

describe('GST slabs', () => {
  const room = (amt: number) => [debit({ sourceModule: 'ROOM_RENT', debitAmount: amt })]
  it('≤ ₹1,000/night is 5% (nil slab withdrawn)', () => {
    expect(summarizeFolio(room(2000), { ...ctx, roomRatePerNight: 1000, nights: 2 }).tax).toBe(100)
  })
  it('₹7,500 is 5%, ₹7,501 is 18% (per night, not stay total)', () => {
    expect(summarizeFolio(room(15000), { ...ctx, roomRatePerNight: 7500, nights: 2 }).tax).toBe(750)
    expect(summarizeFolio(room(7501), { ...ctx, roomRatePerNight: 7501, nights: 1 }).tax).toBe(1350.18)
  })
  it('F&B is 18% at specified premises', () => {
    const s = summarizeFolio([debit({ sourceModule: 'POS', debitAmount: 1000 })], { ...ctx, specifiedPremises: true })
    expect(s.tax).toBe(180)
  })
})

describe('no double tax', () => {
  it('POS bill that already contains GST gets no extra GST', () => {
    const s = summarizeFolio([debit({ sourceModule: 'POS', debitAmount: 315, taxAmount: 15, netAmount: 315 })], ctx)
    expect(s.autoGst).toHaveLength(0)
    expect(s.charges).toBe(315)
  })
  it('night-audit room line with tax inside (net = rate + tax) counts once', () => {
    const s = summarizeFolio([debit({ sourceModule: 'ROOM_RENT', debitAmount: 3500, taxAmount: 175, netAmount: 3675 })], ctx)
    expect(s.charges).toBe(3675)
    expect(s.autoGst).toHaveLength(0)
  })
  it('old manual GST lines are replaced, not added', () => {
    const txns = [debit({ sourceModule: 'ROOM_RENT', debitAmount: 3500 }), debit({ sourceModule: 'GST', debitAmount: 630, taxAmount: 630 })]
    expect(summarizeFolio(txns, ctx).charges).toBe(3675)
  })
})

describe('discounts, refunds, overpayment, complimentary', () => {
  it('discount lowers taxable value and GST', () => {
    const s = summarizeFolio([debit({ sourceModule: 'ROOM_RENT', debitAmount: 4000 }), credit(1000, 'DISCOUNT')], ctx)
    expect(s.autoGst[0].base).toBe(3000)
    expect(s.autoGst[0].tax).toBe(150)
    expect(s.balance).toBe(3150)
  })
  it('refund paid back adds to what is due', () => {
    const s = summarizeFolio([debit({ sourceModule: 'ROOM_RENT', debitAmount: 2000 }), credit(2200), debit({ sourceModule: 'HMS', description: 'Refund: ₹100 via CASH', debitAmount: 100 })], ctx)
    expect(s.balance).toBe(0)
    expect(s.overpaid).toBe(0)
    expect(s.charges).toBe(2100)
  })
  it('overpayment is reported, never a negative due', () => {
    const s = summarizeFolio([debit({ sourceModule: 'ROOM_RENT', debitAmount: 2000 }), credit(3000)], ctx)
    expect(s.balance).toBe(0)
    expect(s.overpaid).toBe(900)
  })
  it('complimentary stay: nothing due, no GST', () => {
    const s = summarizeFolio([debit({ sourceModule: 'ROOM_RENT', debitAmount: 5000 })], { ...ctx, complimentary: true })
    expect(s.balance).toBe(0)
    expect(s.tax).toBe(0)
  })
})

describe('helpers', () => {
  it('ownerBillingType default COMPLIMENTARY does not make normal guests free', () => {
    expect(isComplimentaryStay({ waiveBill: false, isOwnerGuest: false, ownerBillingType: 'COMPLIMENTARY' })).toBe(false)
    expect(isComplimentaryStay({ isOwnerGuest: true, ownerBillingType: 'COMPLIMENTARY' })).toBe(true)
    expect(isComplimentaryStay({ isOwnerGuest: true, ownerBillingType: 'CHARGED_TO_OWNER' })).toBe(false)
    expect(isComplimentaryStay({ waiveBill: true })).toBe(true)
  })
  it('line kinds', () => {
    expect(lineKind(debit({ sourceModule: 'HMS', description: 'Stay Extension — Additional Night(s)' }))).toBe('ROOM')
    expect(lineKind(debit({ sourceModule: 'HMS', description: 'Room Upgrade Surcharge' }))).toBe('ROOM')
    expect(lineKind(debit({ sourceModule: 'ROOM_SERVICE' }))).toBe('FOOD')
    expect(lineKind(debit({ sourceModule: 'HMS', description: 'Laundry' }))).toBe('OTHER')
  })
  it('per-night rate from booking, then total / nights', () => {
    expect(perNightRate({ rooms: [{ ratePerNight: 2500 }] })).toBe(2500)
    expect(perNightRate({ totalAmount: 9000, arrivalDate: '2026-12-01', departureDate: '2026-12-04' })).toBe(3000)
  })
  it('auto GST ids are stable', () => {
    expect(AUTO_GST_ROOM).toBe('auto-gst:ROOM'); expect(AUTO_GST_FOOD).toBe('auto-gst:FOOD')
  })
})
