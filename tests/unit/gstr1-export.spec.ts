import { describe, it, expect } from 'vitest'
import { buildGstr1, posOrderLines, hotelInvoiceLines, istPeriod, splitIntraState, impliedRate, documentSeries, ExportDoc } from '@/lib/hotel/gstr1-export'

const supplier = { gstin: '02ABCDE1234F1Z5', stateCode: '02', fp: '122026' }

describe('G-22: POS taxable value', () => {
  it('₹100 tea + 5% exclusive is ₹100 taxable (was reported as ₹95)', () => {
    const lines = posOrderLines({ grandTotal: 105, items: [{ quantity: 1, totalAmount: 100, taxAmount: 5, product: { taxType: 'EXCLUSIVE' } }] })
    expect(lines).toEqual([expect.objectContaining({ rate: 5, taxable: 100, tax: 5 })])
  })
  it('inclusive pricing: ₹118 at 18% is ₹100 taxable', () => {
    const lines = posOrderLines({ grandTotal: 118, items: [{ quantity: 1, totalAmount: 118, taxAmount: 18, product: { taxType: 'INCLUSIVE' } }] })
    expect(lines[0]).toMatchObject({ rate: 18, taxable: 100, tax: 18 })
  })
  it('bill discount: ₹1,000 food, ₹100 off, 5% → ₹900 taxable, ₹45 tax', () => {
    const lines = posOrderLines({ grandTotal: 945, items: [{ quantity: 2, totalAmount: 1000, taxAmount: 45, product: {} }] })
    expect(lines[0]).toMatchObject({ rate: 5, taxable: 900, tax: 45 })
  })
  it('liquor on the same bill is non-GST, not taxable value', () => {
    const lines = posOrderLines({ grandTotal: 1305, items: [
      { quantity: 1, totalAmount: 300, taxAmount: 15, product: {} },
      { quantity: 2, totalAmount: 990, taxAmount: 0, product: { taxType: 'NON_GST' } },
    ] })
    expect(lines.find((l) => l.rate === 5)).toMatchObject({ taxable: 300, tax: 15 })
    expect(lines.find((l) => l.rate === 0)).toMatchObject({ taxable: 990 })
  })
})

describe('G-08: rate from the tax charged, not the product today', () => {
  it('snaps to notified slabs', () => {
    expect(impliedRate(5.01, 100)).toBe(5)
    expect(impliedRate(1800, 10000)).toBe(18)
    expect(impliedRate(40, 100)).toBe(40)
  })
})

describe('G-12: CGST + SGST always equal the tax', () => {
  it('odd paise go to SGST', () => {
    expect(splitIntraState(10.05)).toEqual({ camt: 5.03, samt: 5.02 })
    expect(splitIntraState(1800)).toEqual({ camt: 900, samt: 900 })
  })
})

describe('G-09 / B2CL / nil: sections', () => {
  const docs: ExportDoc[] = [
    { docNo: 'INV-1', date: '2026-12-01T10:00:00+05:30', source: 'HOTEL', recipientGstin: '07AAACB1234C1ZV', total: 11800,
      lines: hotelInvoiceLines([{ taxable: 10000, cgst: 900, sgst: 900, sacCode: '996311' }]) },
    { docNo: 'INV-2', date: '2026-12-02T10:00:00+05:30', source: 'HOTEL', recipientGstin: null, total: 10500,
      lines: hotelInvoiceLines([{ taxable: 10000, cgst: 250, sgst: 250, sacCode: '996311' }]) },
    { docNo: 'POS-9', date: '2026-12-03T22:00:00+05:30', source: 'POS', total: 1305,
      lines: [{ rate: 5, taxable: 300, tax: 15, sac: '996331' }, { rate: 0, taxable: 990, tax: 0, sac: '996331' }] },
  ]
  const { json, totals } = buildGstr1(docs, supplier) as any
  it('a guest with a GSTIN goes to B2B invoice-wise (was B2CS)', () => {
    expect(json.b2b).toHaveLength(1)
    expect(json.b2b[0].ctin).toBe('07AAACB1234C1ZV')
    expect(json.b2b[0].inv[0].itms[0].itm_det).toMatchObject({ rt: 18, txval: 10000, camt: 900, samt: 900, iamt: 0 })
  })
  it('consumers go to B2CS by rate', () => {
    expect(json.b2cs.map((x: any) => [x.rt, x.txval, x.camt, x.samt])).toEqual([[5, 10300, 257.5, 257.5]])
  })
  it('liquor goes to nil / non-GST, not to taxable value', () => {
    expect(json.nil.inv).toEqual([{ sply_ty: 'INTRAB2C', nil_amt: 0, expt_amt: 0, ngsup_amt: 990 }])
    expect(totals.taxable).toBe(20300)
  })
  it('Phase 5 reference: 18% on ₹10,000 = 900 + 900; 5% = 250 + 250', () => {
    expect(totals.cgst).toBe(1157.5)
    expect(totals.sgst).toBe(1157.5)
  })
  it('B2CL: inter-State to a consumer above ₹1 lakh is invoice-wise', () => {
    const r = buildGstr1([{ docNo: 'X', date: '2026-12-05', source: 'HOTEL', total: 118000, interState: true, pos: '07',
      lines: [{ rate: 18, taxable: 100000, tax: 18000, sac: '998596' }] }], supplier).json as any
    expect(r.b2cl[0].inv[0].itms[0].itm_det).toMatchObject({ iamt: 18000, camt: 0 })
    expect(r.b2cs).toBeUndefined()
  })
})

describe('G-11: IST periods', () => {
  it('December 2026 starts at 1 Dec 00:00 IST = 30 Nov 18:30 UTC', () => {
    const p = istPeriod({ month: '12', year: '2026' })
    expect(p.start.toISOString()).toBe('2026-11-30T18:30:00.000Z')
    expect(p.end.toISOString()).toBe('2026-12-31T18:29:59.999Z')
    expect(p.fp).toBe('122026')
  })
  it('a sale at 01:00 IST on 1 Dec falls in December', () => {
    const p = istPeriod({ month: 12, year: 2026 })
    const sale = new Date('2026-12-01T01:00:00+05:30')
    expect(sale >= p.start && sale <= p.end).toBe(true)
  })
})

describe('Audit 24 Dec 2026', () => {
  it('[GST-D3] tax rounded to the rupee stays at its slab', () => {
    expect(impliedRate(4, 70)).toBe(5) // 5.71% is not a GST rate and the portal rejects it
    expect(impliedRate(13, 70)).toBe(18)
    expect(impliedRate(200, 2000)).toBe(10) // a really wrong rate is still shown as it is
  })
  it('[GST-D4] Table 13 has one row per number series, with cancelled bills counted', () => {
    expect(documentSeries(['INV/2026-27/0002', 'PJ/26-27/00009', 'INV/2026-27/0010', 'PJ/26-27/00010'], ['INV/2026-27/0003'])).toEqual([
      { num: 1, from: 'INV/2026-27/0002', to: 'INV/2026-27/0010', totnum: 3, cancel: 1, net_issue: 2 },
      { num: 2, from: 'PJ/26-27/00009', to: 'PJ/26-27/00010', totnum: 2, cancel: 0, net_issue: 2 },
    ])
  })
})
