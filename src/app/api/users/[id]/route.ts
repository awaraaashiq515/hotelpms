import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getSession } from '@/lib/session';
import { hashPassword } from '@/lib/auth';
import { assertCanAssignRole, assertManagesStaff, loadManagedUser, safeUser } from '@/lib/staff-rules';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);
    if (id !== session.id) assertManagesStaff(session);

    return apiResponse(safeUser(await loadManagedUser(session, id, prisma)));
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);
    const isSelf = id === session.id;
    if (!isSelf) assertManagesStaff(session);
    const target = await loadManagedUser(session, id, prisma);

    const body = await request.json();
    const { fullName, email, phone, roleId, isActive, password } = body;
    const data: any = { fullName, email, phone };

    // Role and active status are never changed by the person themselves
    if (!isSelf) {
      data.isActive = typeof isActive === 'boolean' ? isActive : undefined;
      if (roleId && roleId !== target.roleId) {
        const role = await prisma.role.findUnique({ where: { id: String(roleId) } });
        if (!role) return apiError(new Error('Role not found'), 400);
        assertCanAssignRole(session, role.name);
        data.roleId = role.id;
      }
    }
    if (password) {
      if (String(password).length < 6) return apiError(new Error('Password must be at least 6 characters'), 400);
      data.passwordHash = await hashPassword(password);
    }

    const user = await prisma.user.update({ where: { id }, data });
    return apiResponse(safeUser(user), 'User profile updated');
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(_request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const session = await getSession();
    if (!session) return apiError(new Error('Unauthorized'), 401);
    assertManagesStaff(session);
    if (id === session.id) return apiError(new Error('You cannot delete your own login.'), 400);
    await loadManagedUser(session, id, prisma);

    await prisma.user.delete({ where: { id } });
    return apiResponse(null, 'User deleted');
  } catch (error) {
    return apiError(error);
  }
}
