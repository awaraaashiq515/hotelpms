import { NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { apiError, apiResponse } from '@/lib/api-utils'
import { guardSession } from '@/lib/api-guard'

const updateSchema = z.object({
  name: z.string().min(2).optional(),
  type: z.string().min(2).optional(),
  isActive: z.boolean().optional(),
})

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const signedIn = await guardSession()
    if (signedIn.denied) return signedIn.denied
    const existing = await prisma.paymentMode.findUnique({ where: { id }, select: { propertyId: true } })
    if (!existing) return apiError(new Error('Payment Mode not found'), 404)
    const g = await guardSession({ propertyId: existing.propertyId })
    if (g.denied) return g.denied
    const body = await request.json()
    const parsedData = updateSchema.parse(body)

    const paymentMode = await prisma.paymentMode.update({
      where: { id },
      data: parsedData,
    })

    return apiResponse(paymentMode, 'Payment Mode updated successfully')
  } catch (error) {
    return apiError(error)
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const signedIn = await guardSession()
    if (signedIn.denied) return signedIn.denied
    const existing = await prisma.paymentMode.findUnique({ where: { id }, select: { propertyId: true } })
    if (!existing) return apiError(new Error('Payment Mode not found'), 404)
    const g = await guardSession({ propertyId: existing.propertyId })
    if (g.denied) return g.denied

    await prisma.paymentMode.delete({
      where: { id },
    })

    return apiResponse(null, 'Payment Mode deleted successfully')
  } catch (error) {
    return apiError(error)
  }
}
