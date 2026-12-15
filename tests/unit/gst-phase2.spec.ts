import { describe, it, expect, vi } from 'vitest'
import { creditNoteDeadline, creditNoteLines, checkCreditNote } from '@/lib/hotel/credit-note'
import { buildGstr1, hotelInvoiceLines, ExportDoc } from '@/lib/hotel/gstr1-export'
import { computeItc, itcForPeriod, reversalRatio, matchGstr2b, parseGstr2b, monthsSince } from '@/lib/hotel/itc'
import { specifiedPremisesStatus, previousFyBounds } from '@/lib/hotel/specified-premises'
import { invoiceLineTax } from '@/lib/hotel/fnb-tax'
import { turnoverSplit } from '@/lib/hotel/gst-period'

const supplier = { gstin: '02ABCDE1234F1Z5', stateCode: '02', fp: '122026' }
const G_REG = '07AAACB1234C1ZV' // a registered recipient / supplier (valid format)

describe('G-14 credit notes', () => {
  it('deadline is 30 Nov after the FY of the invoice', () => {
    expect(creditNoteDeadline('2026-12-14T10:00:00+05:30').toISOString()).toBe('2027-11-30T18:29:59.999Z')
    expect(creditNoteDeadline('2026-03-31T22:00:00+05:30').toISOString()).toBe('2026-11-30T18:29:59.999Z')
  })
  it('lines are pro-rata at the invoice rates and add up to the amount', () => {
    const inv = [{ rate: 5, taxable: 5000, tax: 250, sac: '996311' }, { rate: 18, taxable: 10000, tax: 1800, sac: '996311' }]
    const l = creditNoteLines(inv, 17050, 1705)
    expect(l.map((x) => [x.rate, x.taxable, x.tax])).toEqual([[5, 500, 25], [18, 1000, 180]])
  })
  it('cannot exceed what is left, nor be issued after the time limit, nor on a void invoice', () => {
    const base = { invoiceTotal: 1000, invoiceDate: '2026-12-01', now: new Date('2026-12-14') }
    expect(checkCreditNote({ ...base, alreadyCredited: 600, amount: 500 }).ok).toBe(false)
    expect(checkCreditNote({ ...base, alreadyCredited: 600, amount: 400 }).ok).toBe(true)
    expect(checkCreditNote({ ...base, alreadyCredited: 0, amount: 100, now: new Date('2027-12-01') }).ok).toBe(false)
    expect(checkCreditNote({ ...base, alreadyCredited: 0, amount: 100, invoiceStatus: 'VOID' }).ok).toBe(false)
  })
  it('GSTR-1: a note to a GSTIN holder goes to CDNR; to a consumer it reduces B2CS', () => {
    const docs: ExportDoc[] = [
      { docNo: 'INV-1', date: '2026-12-01', source: 'HOTEL', recipientGstin: G_REG, total: 11800, lines: [{ rate: 18, taxable: 10000, tax: 1800, sac: '996311' }] },
      { docNo: 'INV-2', date: '2026-12-02', source: 'HOTEL', total: 10500, lines: [{ rate: 5, taxable: 10000, tax: 500, sac: '996311' }] },
      { docNo: 'CN/2026-27/0001', date: '2026-12-05', source: 'CREDIT_NOTE', recipientGstin: G_REG, total: 1180, lines: [{ rate: 18, taxable: 1000, tax: 180, sac: '996311' }], noteOf: { invoiceNo: 'INV-1', invoiceDate: '2026-12-01', invoiceTotal: 11800 } },
      { docNo: 'CN/2026-27/0002', date: '2026-12-06', source: 'CREDIT_NOTE', total: 1050, lines: [{ rate: 5, taxable: 1000, tax: 50, sac: '996311' }], noteOf: { invoiceNo: 'INV-2', invoiceDate: '2026-12-02', invoiceTotal: 10500 } },
    ]
    const { json, totals } = buildGstr1(docs, supplier) as any
    expect(json.cdnr[0]).toMatchObject({ ctin: G_REG })
    expect(json.cdnr[0].nt[0]).toMatchObject({ ntty: 'C', nt_num: 'CN/2026-27/0001', val: 1180 })
    expect(json.b2cs[0]).toMatchObject({ rt: 5, txval: 9000, camt: 225, samt: 225 })
    expect(totals.taxable).toBe(18000)
    expect(json.doc_issue.doc_det[1]).toMatchObject({ doc_num: 5, docs: [expect.objectContaining({ totnum: 2 })] })
  })
})

describe('G-27 exempt vs non-GST recorded at sale time', () => {
  it('invoice line fields', () => {
    expect(invoiceLineTax({ lineTax: 5, lineNetAfterDiscount: 100, taxRate: 5, taxType: 'EXCLUSIVE' })).toMatchObject({ taxable: 100, cgst: 2.5, sgst: 2.5, status: 'NORMAL', sacCode: '996331' })
    expect(invoiceLineTax({ lineTax: 0, lineNetAfterDiscount: 900, taxRate: 0, taxType: 'NON_GST' })).toMatchObject({ taxable: 900, status: 'NON_GST' })
    expect(invoiceLineTax({ lineTax: 0, lineNetAfterDiscount: 50, taxRate: 0, taxType: 'EXEMPT' })).toMatchObject({ status: 'EXEMPT' })
  })
  it('GSTR-1 puts exempt in expt_amt and liquor in ngsup_amt', () => {
    const lines = hotelInvoiceLines([
      { taxable: 100, cgst: 2.5, sgst: 2.5, sacCode: '996331', status: 'NORMAL' },
      { taxable: 900, sacCode: '996331', status: 'NON_GST' },
      { taxable: 50, sacCode: '996331', status: 'EXEMPT' },
    ])
    const { json } = buildGstr1([{ docNo: 'P1', date: '2026-12-03', source: 'POS', total: 1055, lines }], supplier) as any
    expect(json.nil.inv).toEqual([{ sply_ty: 'INTRAB2C', nil_amt: 0, expt_amt: 50, ngsup_amt: 900 }])
  })
})

describe('Hotel invoice discount line is spread, not reported as negative nil', () => {
  it('₹8,000 room, ₹1,000 discount, 5% on ₹7,000 → one 5% line of ₹7,000', () => {
    const lines = hotelInvoiceLines([
      { taxable: 8000, cgst: 175, sgst: 175, sacCode: '996311', status: 'NORMAL' },
      { taxable: -1000, sacCode: '996311', status: 'DISCOUNT' },
    ])
    expect(lines).toEqual([expect.objectContaining({ rate: 5, taxable: 7000, tax: 350 })])
  })
})

describe('G-05 specified premises', () => {
  it('previous FY bounds', () => {
    const b = previousFyBounds('2026-27')
    expect(b.start.toISOString()).toBe('2025-03-31T18:30:00.000Z')
    expect(b.end.toISOString()).toBe('2026-03-31T18:29:59.999Z')
  })
  it('automatic from last year, or declaration; stale cache ignored', () => {
    const d = new Date('2026-12-14T10:00:00+05:30')
    const auto = (v: boolean, fy = '2026-27') => JSON.stringify({ specifiedPremisesAuto: { fy, value: v, maxRate: v ? 9000 : 6000, computedAt: '' } })
    expect(specifiedPremisesStatus(auto(true), d)).toMatchObject({ specified: true, reason: 'AUTO_PRIOR_YEAR' })
    expect(specifiedPremisesStatus(auto(false), d)).toMatchObject({ specified: false, reason: 'NONE' })
    expect(specifiedPremisesStatus(auto(true, '2025-26'), d).specified).toBe(false)
    expect(specifiedPremisesStatus(JSON.stringify({ specifiedPremises: true }), d)).toMatchObject({ specified: true, reason: 'DECLARATION' })
  })
})

describe('G-15 ITC rules', () => {
  const bill = (o: any) => ({ billDate: '2026-12-10T12:00:00+05:30', supplierGstin: G_REG, taxable: 10000, cgst: 900, sgst: 900, igst: 0, category: 'GOODS', usage: 'ROOMS_18', ...o })
  it('18% rooms: full credit', () => expect(computeItc(bill({}))).toMatchObject({ status: 'ELIGIBLE', cgst: 900, sgst: 900 }))
  it('5% rooms: no credit after 22 Sep 2025, full before', () => {
    expect(computeItc(bill({ usage: 'ROOMS_5' }))).toMatchObject({ status: 'NO_ITC_SUPPLY', cgst: 0, ineligible: 1800 })
    expect(computeItc(bill({ usage: 'ROOMS_5', billDate: '2025-08-01' })).status).toBe('ELIGIBLE')
  })
  it('06/2026 same-line: 18% hotel bill for a 5% hotel → credit capped at 2.5% + 2.5% from 1 Nov 2026', () => {
    expect(computeItc(bill({ usage: 'ROOMS_5', sameLine: true, category: 'SERVICES' }))).toMatchObject({ status: 'CAPPED_SAME_LINE', cgst: 250, sgst: 250, ineligible: 1300 })
    expect(computeItc(bill({ usage: 'ROOMS_5', sameLine: true, billDate: '2026-10-20' })).status).toBe('NO_ITC_SUPPLY')
  })
  it('blocked, non-business and no-GSTIN give nothing', () => {
    expect(computeItc(bill({ blockedReason: 'MOTOR_VEHICLE' })).status).toBe('BLOCKED')
    expect(computeItc(bill({ usage: 'NON_BUSINESS' })).status).toBe('NON_BUSINESS')
    expect(computeItc(bill({ supplierGstin: '' })).status).toBe('NO_GSTIN')
  })
  it('Rule 42: common credit reversed by (no-ITC + exempt) ÷ total turnover', () => {
    expect(reversalRatio({ withItc: 60000, noItc: 30000, exempt: 10000 })).toBe(0.4)
    const r = itcForPeriod([bill({ usage: 'COMMON' })], { start: new Date('2026-11-30T18:30:00Z'), end: new Date('2026-12-31T18:29:59Z') }, { withItc: 60000, noItc: 30000, exempt: 10000 })
    expect(r).toMatchObject({ available: 1800, reversal42: 720, net: 1080 })
  })
  it('Rule 43: common capital goods give 1/60 a month, less the ratio', () => {
    expect(monthsSince('2026-10-15', new Date('2026-11-30T18:30:00Z'))).toBe(3)
    const cg = bill({ usage: 'COMMON', category: 'CAPITAL_GOODS', billDate: '2026-10-15', taxable: 100000, cgst: 9000, sgst: 9000 })
    const r = itcForPeriod([cg], { start: new Date('2026-11-30T18:30:00Z'), end: new Date('2026-12-31T18:29:59Z') }, { withItc: 50, noItc: 50, exempt: 0 })
    expect(r).toMatchObject({ available: 300, reversal43: 150, net: 150 })
  })
})

describe('GSTR-2B matching', () => {
  const json = { data: { rtnprd: '122026', docdata: { b2b: [{ ctin: G_REG, trdnm: 'Linen Co', inv: [
    { inum: 'LC/0045', dt: '05-12-2026', val: 11800, items: [{ txval: 10000, cgst: 900, sgst: 900, igst: 0, cess: 0 }] },
    { inum: 'LC/0046', dt: '06-12-2026', val: 1180, items: [{ txval: 1000, cgst: 90, sgst: 90, igst: 0, cess: 0 }] },
  ] }] } } }
  it('parses the portal JSON', () => expect(parseGstr2b(json)).toHaveLength(2))
  it('matches ignoring slashes and leading zeros; flags differences and missing bills', () => {
    const rows = matchGstr2b([
      { supplierGstin: G_REG, billNo: 'LC-45', billDate: '2026-12-05', taxable: 10000, cgst: 900, sgst: 900, igst: 0, category: 'GOODS', usage: 'COMMON' },
      { supplierGstin: G_REG, billNo: 'LC/0099', billDate: '2026-12-07', taxable: 500, cgst: 45, sgst: 45, igst: 0, category: 'GOODS', usage: 'COMMON' },
    ] as any, parseGstr2b(json))
    expect(rows.map((r) => r.status).sort()).toEqual(['IN_2B_ONLY', 'IN_BOOKS_ONLY', 'MATCHED'])
  })
})

describe('Turnover split for Rule 42 and GSTR-3B', () => {
  it('5% under 9963 is without ITC; 0% is exempt / non-GST; credit notes reduce', () => {
    const t = turnoverSplit([
      { docNo: 'A', date: '2026-12-01', source: 'HOTEL', total: 0, lines: [{ rate: 5, taxable: 3000, tax: 150, sac: '996311' }, { rate: 18, taxable: 10000, tax: 1800, sac: '996311' }] },
      { docNo: 'B', date: '2026-12-02', source: 'POS', total: 0, lines: [{ rate: 0, taxable: 900, tax: 0, sac: '996331', nilKind: 'NON_GST' }] },
      { docNo: 'CN', date: '2026-12-03', source: 'CREDIT_NOTE', total: 0, lines: [{ rate: 5, taxable: 1000, tax: 50, sac: '996311' }], noteOf: { invoiceNo: 'A', invoiceDate: '2026-12-01', invoiceTotal: 0 } },
    ])
    expect(t).toMatchObject({ withItc: 10000, noItc: 2000, exempt: 900, nonGst: 900 })
    expect(t.taxableWithTax).toMatchObject({ taxable: 12000, cgst: 950, sgst: 950 })
  })
})

describe('G-32 purchase bill dated today', () => {
  it('is accepted at any time of day; tomorrow is refused', async () => {
    const { normaliseBill } = await import('@/lib/hotel/purchase-gst-store')
    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)
    const tomorrow = new Date(Date.now() + 330 * 60_000 + 86_400_000).toISOString().slice(0, 10)
    const b = { supplierName: 'S', billNo: '1', taxable: 100, cgst: 9, sgst: 9 }
    expect(normaliseBill({ ...b, billDate: today } as any).error).toBeUndefined()
    expect(normaliseBill({ ...b, billDate: tomorrow } as any).error).toMatch(/future/)
  })
})

describe('G-33 duplicate purchase bill message', () => {
  it('a Postgres unique violation (23505) on INSERT becomes "already entered"', async () => {
    const pg = await import('@/lib/pg-raw')
    const spy = vi.spyOn(pg, 'pgExecute').mockImplementation(async (sql: string) => {
      if (/INSERT INTO "GstPurchaseBill"/.test(sql)) throw Object.assign(new Error('Raw query failed. Code: `23505`. Message: `Key (...) already exists.`'), { meta: { code: '23505' } })
      return 0
    })
    const mod = await import('@/lib/hotel/purchase-gst-store')
    await expect(mod.createBill('p', { billNo: 'LC-0045', fy: '2026-27' }, null)).rejects.toThrow(/already entered for FY 2026-27/)
    spy.mockRestore()
  })
})

describe('G-34 GSTR-3B Table 4 follows Circular 170/02/2022', () => {
  it('blocked credit sits in 4(A)(5) gross and 4(B)(1), never 4(D)', async () => {
    const { itcForPeriod, gstr3bTable4 } = await import('@/lib/hotel/itc')
    const period = { start: new Date('2026-11-30T18:30:00Z'), end: new Date('2026-12-31T18:29:59Z') }
    const bills: any[] = [
      { billNo: 'LC/0045', billDate: '2026-12-14T06:30:00Z', taxable: 10000, cgst: 900, sgst: 900, igst: 0, cess: 0, category: 'GOODS', usage: 'COMMON', sameLine: false, blockedReason: null },
      { billNo: 'QA-MV-01', billDate: '2026-12-14T06:30:00Z', taxable: 2000, cgst: 180, sgst: 180, igst: 0, cess: 0, category: 'SERVICES', usage: 'COMMON', sameLine: false, blockedReason: 'MOTOR_VEHICLE' },
    ]
    const turnover: any = { withItc: 0, noItc: 7700, exempt: 0, nilExempt: 0, nonGst: 0, taxableWithTax: { taxable: 7700, cgst: 192.5, sgst: 192.5, igst: 0 } }
    const reg = itcForPeriod(bills, period, turnover)
    const t = gstr3bTable4(reg, turnover, period) as any
    expect(t['4(A)(5) All other ITC']).toEqual({ cgst: 1080, sgst: 1080, igst: 0 })
    expect(t['4(B)(1) Reversal — Rules 38, 42, 43 & s.17(5)']).toBe(2160)
    expect(t['4(C) Net ITC available']).toBe(reg.net)
    expect(Object.keys(t).some((k) => k.startsWith('4(D)'))).toBe(false)
  })
})

describe('G-37 GSTR-1 Table 12 split into B2B and B2C', () => {
  it('a registered guest goes to hsn_b2b, a walk-in to hsn_b2c, each numbered from 1', async () => {
    const { buildGstr1 } = await import('@/lib/hotel/gstr1-export')
    const line = (taxable: number) => ({ rate: 5, taxable, tax: taxable * 0.05, sac: '996311', desc: 'Room Rent (102)', qty: 1 })
    const docs: any[] = [
      { docNo: 'INV/1', date: '2026-12-10', total: 1050, recipientGstin: '07AAACB1234C1ZH', pos: '02', lines: [line(1000)] },
      { docNo: 'INV/2', date: '2026-12-11', total: 2100, recipientGstin: '', lines: [line(2000)] },
    ]
    const { json } = buildGstr1(docs, { gstin: '02AAACH7409R1ZD', stateCode: '02', fp: '122026' }) as any
    expect(json.hsn.data).toBeUndefined()
    expect(json.hsn.hsn_b2b).toHaveLength(1)
    expect(json.hsn.hsn_b2c).toHaveLength(1)
    expect(json.hsn.hsn_b2b[0]).toMatchObject({ num: 1, hsn_sc: '996311', txval: 1000, desc: 'Room or unit accommodation services' })
    expect(json.hsn.hsn_b2c[0]).toMatchObject({ num: 1, txval: 2000 })
  })
})
