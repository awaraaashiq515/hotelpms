import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { resolveAuthorizedPropertyId, PropertyAccessError } from '@/lib/property-access';
import { backupForDownload, isValidBackupName, readPropertyBackupJson, safeCode } from '@/lib/property-backup';

// Download one backup file. Hotel admins and receptionists, own property only.
const BACKUP_ROLES = ['SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANTS_ADMIN', 'ADMIN', 'OWNER', 'HOTEL_RECEPTIONIST'];

export async function GET(req: NextRequest) {
  const session: any = await getSession();
  if (!session) return new NextResponse('Unauthorized', { status: 401 });
  if (!BACKUP_ROLES.includes(session.role)) return new NextResponse('Forbidden', { status: 403 });

  const name = req.nextUrl.searchParams.get('name') || '';
  const propertyCode = req.nextUrl.searchParams.get('propertyCode') || undefined;
  if (!isValidBackupName(name)) return new NextResponse('Invalid backup name', { status: 400 });

  let propertyId: string | null;
  try {
    propertyId = await resolveAuthorizedPropertyId(session, { propertyCode }, prisma);
  } catch (e: any) {
    if (e instanceof PropertyAccessError) return new NextResponse(e.message, { status: e.status });
    throw e;
  }
  const property = propertyId ? await prisma.property.findUnique({ where: { id: propertyId } }) as any : null;
  if (!property) return new NextResponse('Property not found', { status: 404 });

  // From disk, or the database copy when the file is gone after a redeploy (QA-09)
  const json = await readPropertyBackupJson(safeCode(property.code), name);
  if (!json) return new NextResponse('Backup not found', { status: 404 });
  return new NextResponse(backupForDownload(json), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="${safeCode(property.code)}-${name}.json"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
