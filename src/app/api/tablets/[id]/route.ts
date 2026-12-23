import { NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { apiError, apiResponse } from '@/lib/api-utils'
import { scrubPropertySecrets } from '@/lib/property-secrets'
import { guardRecord } from '@/lib/api-guard'

const tabletUpdateSchema = z.object({
  name: z.string().optional(),
  mode: z.enum(['WAITER', 'TABLE']).optional(),
  tableId: z.string().optional().nullable(),
  assignedTableIds: z.string().optional().nullable(),
  waiterId: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
  floorId: z.string().optional().nullable(),
  showBar: z.boolean().optional(),
  showCafe: z.boolean().optional(),
})

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const tablet = await prisma.tablet.findUnique({
      where: { id: id },
      include: { 
        property: true,
        table: true,
        floor: true
      }
    })

    if (!tablet) return apiError(new Error('Tablet not found'), 404)

    return apiResponse(scrubPropertySecrets(tablet), 'Tablet fetched successfully')
  } catch (error) {
    return apiError(error)
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const target = await prisma.tablet.findUnique({ where: { id }, select: { propertyId: true } })
    const guard = await guardRecord(target, { notFound: 'Tablet not found' })
    if (guard.denied) return guard.denied

    const body = await request.json()
    const data = tabletUpdateSchema.parse(body)

    const tablet = await prisma.tablet.update({
      where: { id: id },
      data: {
        ...data,
        tableId: data.tableId === undefined ? undefined : (data.tableId || null),
        assignedTableIds: data.assignedTableIds === undefined ? undefined : (data.assignedTableIds || null),
        waiterId: data.waiterId === undefined ? undefined : (data.waiterId || null),
        floorId: data.floorId === undefined ? undefined : (data.floorId || null),
      }
    })

    return apiResponse(tablet, 'Tablet updated successfully')
  } catch (error) {
    return apiError(error)
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const target = await prisma.tablet.findUnique({ where: { id }, select: { propertyId: true } })
    const guard = await guardRecord(target, { notFound: 'Tablet not found' })
    if (guard.denied) return guard.denied

    await prisma.tablet.delete({
      where: { id: id }
    })

    return apiResponse(null, 'Tablet deleted successfully')
  } catch (error) {
    return apiError(error)
  }
}
