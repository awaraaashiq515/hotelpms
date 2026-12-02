import { describe, it, expect, vi } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@prisma/client', () => ({ Prisma: { dmmf: { datamodel: { models: [] } } } }))
import { buildBackupPlan, isValidBackupName, safeCode } from '@/lib/property-backup'

// Minimal schema.prisma → DMMF-like model list (enough for relation planning)
function parseSchema(file: string) {
  const src = fs.readFileSync(file, 'utf-8')
  const blocks = [...src.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)]
  const names = new Set(blocks.map((b) => b[1]))
  return blocks.map(([, name, body]) => ({
    name,
    fields: body.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//') && !l.startsWith('@@'))
      .map((l) => {
        const [fname, ftype = ''] = l.split(/\s+/)
        const base = ftype.replace(/[?[\]]/g, '')
        const rel = l.match(/@relation\([^)]*fields:\s*\[([^\]]*)\]/)
        return {
          name: fname, type: base, isList: ftype.endsWith('[]'),
          kind: names.has(base) ? 'object' : 'scalar',
          relationFromFields: rel ? rel[1].split(',').map((s) => s.trim()) : [],
        }
      }),
  }))
}

describe('backup plan', () => {
  const models = parseSchema(path.join(process.cwd(), 'prisma/schema.prisma'))
  const plan = buildBackupPlan(models as any, 'P1', 'O1')
  const byModel = Object.fromEntries(plan.map((p) => [p.model, p]))

  it('includes the property row and property tables', () => {
    expect(byModel.Property.where).toEqual({ id: 'P1' })
    expect(byModel.Reservation.where).toEqual({ propertyId: 'P1' })
  })
  it('includes org-level guests only for this organization', () => {
    expect(byModel.Guest.where).toEqual({ organizationId: 'O1' })
  })
  it('includes child tables through their parent', () => {
    for (const m of ['Folio', 'FolioTransaction', 'ReservationRoom', 'CheckIn', 'CheckOut', 'PosOrderItem', 'InvoiceItem', 'KotItem', 'GuestDocument', 'JournalLine', 'NightAuditStep']) {
      expect(byModel[m], m).toBeTruthy()
      expect(JSON.stringify(byModel[m].where), m).toMatch(/"(propertyId|id)":"P1"|"organizationId":"O1"/)
    }
  })
  it('never includes secrets or global tables', () => {
    for (const m of ['PasswordResetToken', 'Organization', 'Package', 'SystemSetting', 'BackupRun']) expect(byModel[m], m).toBeUndefined()
  })
  it('validates names and codes', () => {
    expect(isValidBackupName('backup-2026-12-02T10-00-00-auto')).toBe(true)
    expect(isValidBackupName('../etc')).toBe(false)
    expect(isValidBackupName('backup-../../x')).toBe(false)
    expect(safeCode('../HTL1')).toBe('HTL1')
  })
})
