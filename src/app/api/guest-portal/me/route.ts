import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { jwtVerify } from 'jose';
import { getJwtKey } from '@/lib/jwt-secret';
import { getBillHiddenPropertyIds } from '@/lib/bill-visibility';


export async function GET(request: NextRequest) {
  try {
    // Only check Authorization header (localStorage token)
    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json({ success: false, message: 'No token provided.' }, { status: 401 });
    }

    const token = authHeader.substring(7);
    
    let payload: any;
    try {
      const result = await jwtVerify(token, getJwtKey(), { algorithms: ['HS256'] });
      payload = result.payload;
    } catch (jwtErr: any) {
      console.error('[Guest Portal JWT Error]:', jwtErr.message);
      return NextResponse.json({ success: false, message: 'Invalid or expired session.' }, { status: 401 });
    }

    if (!payload || payload.type !== 'GUEST_PORTAL' || !payload.guestId) {
      return NextResponse.json({ success: false, message: 'Invalid session type.' }, { status: 401 });
    }

    const guest = await prisma.guest.findUnique({
      where: { id: payload.guestId as string },
      include: {
        reservations: {
          include: {
            roomType: true,
            property: true,
            rooms: {
              include: {
                room: true,
              }
            },
            folios: {
              include: {
                transactions: {
                  orderBy: { txnDate: 'desc' }
                },
                posOrders: {
                  orderBy: { createdAt: 'desc' },
                  include: {
                    outlet: { select: { name: true, type: true } },
                    items: {
                      select: {
                        id: true,
                        quantity: true,
                        unitPrice: true,
                        totalAmount: true,
                        variantName: true,
                        product: {
                          select: {
                            name: true
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!guest) {
      return NextResponse.json({ success: false, message: 'Guest not found.' }, { status: 404 });
    }

    const hiddenPropertyIds = await getBillHiddenPropertyIds(
      guest.reservations.map((r) => r.propertyId)
    );
    const sanitizedReservations = guest.reservations.map((r) => {
      const hidden = hiddenPropertyIds.has(r.propertyId);
      if (!hidden) {
        return { ...r, hideBillsEverywhere: false };
      }
      return {
        ...r,
        hideBillsEverywhere: true,
        totalAmount: 0,
        advanceAmount: 0,
        dueAmount: 0,
        poolPassCost: 0,
        spaPackageCost: 0,
        folios: [],
      };
    });
    const allBillsHidden =
      sanitizedReservations.length > 0 &&
      sanitizedReservations.every((r) => r.hideBillsEverywhere);

    return NextResponse.json({
      success: true,
      data: {
        id: guest.id,
        firstName: guest.firstName,
        lastName: guest.lastName,
        mobile: guest.mobile,
        email: guest.email,
        avatarUrl: guest.avatarUrl,
        gender: guest.gender,
        nationality: guest.nationality,
        birthDate: guest.birthDate,
        idType: guest.idType,
        idNumber: guest.idNumber,
        address: guest.address,
        companyName: guest.companyName,
        gstNumber: guest.gstNumber,
        billingAddress: guest.billingAddress,
        loyaltyPoints: guest.loyaltyPoints,
        segment: guest.segment,
        hideBillsEverywhere: allBillsHidden,
        reservations: sanitizedReservations,
      },
    });
  } catch (error: any) {
    console.error('[Guest Portal Me Error]:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to load data.' }, { status: 500 });
  }
}
