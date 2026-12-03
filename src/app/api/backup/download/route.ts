import { NextRequest, NextResponse } from 'next/server';
import * as fs from 'fs';
import { Readable } from 'stream';
import { getSession } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { resolveAuthorizedPropertyId, PropertyAccessError } from '@/lib/property-access';
import { backupDataPath, isValidBackupName, safeCode } from '@/lib/property-backup';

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

  const file = backupDataPath(property.code, name);
  if (!file) return new NextResponse('Backup not found', { status: 404 });

  const stat = fs.statSync(file);
  const stream = Readable.toWeb(fs.createReadStream(file)) as unknown as ReadableStream;
  return new NextResponse(stream, {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': String(stat.size),
      'Content-Disposition': `attachment; filename="${safeCode(property.code)}-${name}.json"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
