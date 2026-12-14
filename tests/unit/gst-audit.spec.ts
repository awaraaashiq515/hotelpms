import { describe, it, expect } from 'vitest'
import { summarizeFolio, buildInvoiceLines, requiredAutoGst, LedgerTxn, autoGstRoomRef } from '@/lib/hotel/folio-ledger'
import { accommodationGstRate, computeRoomGst } from '@/lib/hotel/gst-service'
import { effectiveItemTax, lineTax } from '@/lib/hotel/fnb-tax'

const debit = (o: Partial<LedgerTxn>): LedgerTxn => ({ txnType: 'DEBIT', debitAmount: 0, creditAmount: 0, taxAmount: 0, netAmount: o.debitAmount ?? 0, ...o })
const rent = (amt: number) => debit({ sourceModule: 'ROOM_RENT', description: 'Room Rent — planned stay', debitAmount: amt })
const base = { roomRatePerNight: 0, specifiedPremises: false, complimentary: false, supplyDate: '2026-12-14' }

describe('Phase 3: accommodation slab per unit per day (22 Sep 2025 onwards)', () => {
  const cases: [number, number][] = [[1000, 5], [2500, 5], [5000, 5], [7500, 5], [7501, 18], [8000, 18], [10000, 18], [15000, 18]]
  for (const [value, rate] of cases) {
    it(`₹${value} → ${rate}%`, () => {
      expect(accommodationGstRate(value, '2026-12-14')).toBe(rate)
      const s = summarizeFolio([rent(value)], { ...base, nights: 1, roomRates: [value] })
      expect(s.tax).toBe(Math.round(value * rate) / 100)
    })
  }
  it('₹7,500 and ₹7,501 for 3 nights: slab is per day, not on the stay total', () => {
    expect(summarizeFolio([rent(22500)], { ...base, nights: 3, roomRates: [7500] }).tax).toBe(1125)
    expect(summarizeFolio([rent(22503)], { ...base, nights: 3, roomRates: [7501] }).tax).toBe(4050.54)
  })
})

describe('G-02: rate on the date of supply', () => {
  it('before 22 Sep 2025 the ≤₹7,500 slab was 12%', () => {
    expect(accommodationGstRate(5000, '2025-09-21T12:00:00+05:30')).toBe(12)
    expect(accommodationGstRate(5000, '2025-09-22T00:00:00+05:30')).toBe(5)
    expect(computeRoomGst(5000, 1, false, '2025-08-01').totalTax).toBe(600)
  })
})

describe('G-01: mixed rooms and discounts', () => {
  it('₹10,000 + ₹5,000 rooms on one bill: 18% and 5%, not 5% on both (old average ₹7,500)', () => {
    const ctx = { ...base, nights: 1, roomCount: 2, roomRates: [10000, 5000] }
    const g = requiredAutoGst([rent(15000)], ctx)
    expect(g.map((x) => [x.rate, x.base, x.tax])).toEqual([[5, 5000, 250], [18, 10000, 1800]])
    expect(g.map((x) => x.sourceRefId)).toEqual([autoGstRoomRef(5), autoGstRoomRef(18)])
  })
  it('₹8,000 room with ₹1,000 discount is a ₹7,000 supply → 5% on ₹7,000', () => {
    const disc: LedgerTxn = { txnType: 'CREDIT', sourceModule: 'DISCOUNT', creditAmount: 1000, debitAmount: 0, netAmount: -1000 }
    const s = summarizeFolio([rent(8000), disc], { ...base, nights: 1, roomRates: [8000] })
    expect(s.autoGst[0]).toMatchObject({ rate: 5, base: 7000, tax: 350 })
    expect(s.balance).toBe(7350)
  })
  it('invoice shows one line per rate and still totals the folio', () => {
    const ctx = { ...base, nights: 1, roomCount: 2, roomRates: [10000, 5000] }
    const txns = [rent(15000)]
    const gst = requiredAutoGst(txns, ctx).map((g) => debit({ sourceModule: 'GST', sourceRefId: g.sourceRefId, debitAmount: g.tax, taxAmount: g.tax }))
    const inv = buildInvoiceLines([...txns, ...gst], ctx, 'Rooms 101, 102')
    const room = inv.lines.filter((l) => l.sacCode === '996311' && l.taxable > 0)
    expect(room.map((l) => [l.taxable, l.taxAmount])).toEqual([[5000, 250], [10000, 1800]])
    expect(inv.total).toBe(17050)
  })
})

describe('Phase 4: restaurant service rate (G-04) and liquor (G-06)', () => {
  it('restaurant food follows premises: 5% normally, 18% at specified premises, whatever the product says', () => {
    expect(effectiveItemTax({ taxRate: 5, hsnCode: '996331' }, true).rate).toBe(18)
    expect(effectiveItemTax({ taxRate: 18, hsnCode: '' }, false).rate).toBe(5)
    expect(effectiveItemTax({ taxRate: null }, false).rate).toBe(5)
  })
  it('goods with their own HSN keep their rate; 0%, EXEMPT and NON_GST stay untaxed', () => {
    expect(effectiveItemTax({ taxRate: 18, hsnCode: '2201' }, false).rate).toBe(18)
    expect(effectiveItemTax({ taxRate: 0, hsnCode: '' }, true).rate).toBe(0)
    expect(effectiveItemTax({ taxRate: 5, taxType: 'NON_GST' }, true).rate).toBe(0)
  })
  it('Phase 5 reference sums: ₹10,000 at 5% and 18%', () => {
    expect(lineTax(10000, 5, 'EXCLUSIVE')).toEqual({ tax: 500, taxable: 10000, total: 10500 })
    expect(lineTax(10000, 18, 'EXCLUSIVE')).toEqual({ tax: 1800, taxable: 10000, total: 11800 })
    expect(lineTax(11800, 18, 'INCLUSIVE').taxable).toBeCloseTo(10000, 6)
  })
  it('a liquor order posted to the room (no GST at the bar) gets no GST added on the folio', () => {
    const liquor = debit({ sourceModule: 'POS', sourceRefId: 'order-1', description: 'Bar – Order #9', debitAmount: 1200, taxAmount: 0 })
    expect(requiredAutoGst([liquor], { ...base, nights: 1 })).toEqual([])
  })
  it('a manual F&B line with no GST still gets restaurant GST', () => {
    const manual = debit({ sourceModule: 'POS', description: 'Minibar', debitAmount: 200 })
    expect(requiredAutoGst([manual], { ...base, nights: 1 })[0]).toMatchObject({ rate: 5, tax: 10 })
  })
})
