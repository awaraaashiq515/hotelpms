import { NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { apiError, apiResponse } from '@/lib/api-utils'
import { createNotification } from '@/lib/notificationService'
import { LOCK_TX, lockInTx } from '@/lib/db-lock'
import { endOfBusinessDay, startOfBusinessDay } from '@/lib/time'
import { guardSession } from '@/lib/api-guard'

const dayClosingSchema = z.object({
  propertyId: z.string().min(1, 'Property ID is required'),
  closedBy: z.string().min(1, 'Closed By internal ID is required'),
  closingDate: z.string().optional(),
  openingCash: z.number().default(0),
  cashSales: z.number().default(0),
  cashReceived: z.number().default(0),
  cashPaid: z.number().default(0),
  actualCash: z.number().min(0, 'Actual cash cannot be negative'),
  remarks: z.string().optional(),
})

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const parsedData = dayClosingSchema.parse(body)
    const g = await guardSession({ propertyId: parsedData.propertyId })
    if (g.denied) return g.denied

    // Calculate Variance
    // Expected Cash = Opening + Sales (Cash) + Received (From dues/debtors in cash) - Paid (Cash expenses/refunds)
    const expectedCash = 
      parsedData.openingCash + 
      parsedData.cashSales + 
      parsedData.cashReceived - 
      parsedData.cashPaid

    const varianceAmount = parsedData.actualCash - expectedCash

    const closingDate = parsedData.closingDate ? new Date(parsedData.closingDate) : new Date()
    if (isNaN(closingDate.getTime())) return apiError(new Error('Closing date is not valid'), 400)

    // One closing per business day. The lock makes two people pressing the button together wait for each other.
    const dayClosing = await prisma.$transaction(async (tx) => {
      await lockInTx(tx, 'day-closing', parsedData.propertyId)
      const existing = await tx.dayClosing.findFirst({
        where: { propertyId: parsedData.propertyId, closingDate: { gte: startOfBusinessDay(undefined, closingDate), lte: endOfBusinessDay(undefined, closingDate) } },
        select: { id: true },
      })
      if (existing) return null
      return tx.dayClosing.create({
        data: { ...parsedData, closingDate, expectedCash, varianceAmount },
      })
    }, LOCK_TX)
    if (!dayClosing) return apiError(new Error('This day is already closed.'), 409)

    // Notify about day closing
    try {
      await createNotification({
        propertyId: parsedData.propertyId,
        title: 'Day Closing Completed',
        message: `Day closed for ${dayClosing.closingDate.toDateString()}. Variance: ₹${varianceAmount}.`,
        type: 'DAY_CLOSING',
        priority: Math.abs(varianceAmount) > 500 ? 'URGENT' : 'HIGH',
        metadata: {
          closingId: dayClosing.id,
          variance: varianceAmount,
          link: '/day-closing'
        }
      });
    } catch (e) {}

    return apiResponse(dayClosing, 'Day Closing completed successfully', 201)
  } catch (error) {
    return apiError(error)
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const propertyId = searchParams.get('propertyId')

    if (!propertyId) {
      return apiError(new Error('propertyId is required'), 400)
    }
    const g = await guardSession({ propertyId })
    if (g.denied) return g.denied

    const closings = await prisma.dayClosing.findMany({
      where: { propertyId },
      orderBy: { closingDate: 'desc' },
      take: 30 // Get last 30 days
    })

    return apiResponse(closings, 'Day Closing records fetched successfully')
  } catch (error) {
    return apiError(error)
  }
}
