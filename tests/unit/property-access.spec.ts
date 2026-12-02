import { describe, it, expect } from 'vitest'
import { resolveAuthorizedPropertyId, propertyScopeWhere } from '@/lib/property-access'
const props:any = { p1:{id:'p1',code:'AAA',organizationId:'o1'}, p2:{id:'p2',code:'BBB',organizationId:'o2'}, p3:{id:'p3',code:'CCC',organizationId:'o1'} }
const prisma:any = { property:{ findUnique: async ({where}:any)=> where.id? props[where.id]??null : Object.values(props).find((p:any)=>p.code===where.code)??null,
  findFirst: async ({where}:any)=> where.id? props[where.id]??null : Object.values(props).find((p:any)=>(where.code?.in||[where.code]).includes(p.code) || (where.OR||[]).some((o:any)=>o.code===p.code||o.code?.in?.includes(p.code)||o.id===p.id))??null } }
describe('property access', () => {
  const staff={role:'HOTEL_RECEPTIONIST',propertyId:'p1',organizationId:'o1'}
  it('staff own property ok', async()=>{ expect(await resolveAuthorizedPropertyId(staff,{propertyCode:'AAA'},prisma)).toBe('p1') })
  it('staff other org blocked', async()=>{ await expect(resolveAuthorizedPropertyId(staff,{propertyCode:'BBB'},prisma)).rejects.toThrow() })
  it('staff same org other hotel blocked', async()=>{ await expect(resolveAuthorizedPropertyId(staff,{propertyId:'p3'},prisma)).rejects.toThrow() })
  it('org admin same org ok', async()=>{ expect(await resolveAuthorizedPropertyId({role:'HOTEL_ADMIN',propertyId:'p1',organizationId:'o1'},{propertyId:'p3'},prisma)).toBe('p3') })
  it('org admin other org blocked', async()=>{ await expect(resolveAuthorizedPropertyId({role:'HOTEL_ADMIN',propertyId:'p1',organizationId:'o1'},{propertyId:'p2'},prisma)).rejects.toThrow() })
  it('no target -> own', async()=>{ expect(await resolveAuthorizedPropertyId(staff,{},prisma)).toBe('p1') })
  it('scope', ()=>{ expect(propertyScopeWhere(staff)).toEqual({propertyId:'p1'}) })
})
