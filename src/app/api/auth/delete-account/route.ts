import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { comparePassword } from '@/lib/auth';
import { apiError, apiResponse } from '@/lib/api-utils';

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return apiError(new Error('Unauthorized'), 401);
    }

    if (session.role === 'SUPER_ADMIN') {
      return apiError(new Error('Super Admin accounts cannot be deleted from here.'), 403);
    }

    const body = await request.json();
    const password = String(body?.password || '');
    if (!password) {
      return apiError(new Error('Current password is required to delete your account.'), 400);
    }

    const user = await prisma.user.findUnique({
      where: { id: session.id },
      select: { id: true, passwordHash: true, supplierId: true, isActive: true },
    });

    if (!user || !user.isActive) {
      return apiError(new Error('Account not found or already deleted.'), 404);
    }

    const isValid = await comparePassword(password, user.passwordHash);
    if (!isValid) {
      return apiError(new Error('Incorrect password. Please try again.'), 401);
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          isActive: false,
          fullName: 'Deleted User',
          email: `deleted_${user.id}@deleted.ordermintpms.in`,
          phone: null,
        },
      });

      if (user.supplierId) {
        await tx.b2BSupplier.update({
          where: { id: user.supplierId },
          data: {
            isActive: false,
            isShopOpen: false,
            email: `deleted_sup_${user.supplierId}@deleted.ordermintpms.in`,
            phone: null,
          },
        }).catch(() => null);
      }
    });

    const response = apiResponse(null, 'Your account has been permanently deleted.');
    response.cookies.set({
      name: 'session',
      value: '',
      expires: new Date(0),
      path: '/',
    });
    return response;
  } catch (error) {
    return apiError(error);
  }
}
