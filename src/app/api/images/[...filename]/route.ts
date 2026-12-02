import { NextRequest, NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import { join, resolve, sep } from 'path';
import { existsSync } from 'fs';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { verifyKycScanToken } from '@/lib/kyc-scan-token';

const UPLOAD_ROOT = resolve(join(process.cwd(), 'public/uploads'));

/**
 * Serves uploaded images.
 * Security:
 *  - The resolved path must stay inside public/uploads (blocks ../ path traversal).
 *  - Guest ID documents (kyc/…) are private: staff of the guest's organization, or the
 *    phone scan token for that guest, only. They are never cached publicly.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ filename: string[] }> }
) {
  try {
    const { filename } = await params;
    const fullFilename = filename.map((p) => decodeURIComponent(p)).join('/');

    const filePath = resolve(UPLOAD_ROOT, fullFilename);
    if (!filePath.startsWith(UPLOAD_ROOT + sep)) {
      return new NextResponse('Not Found', { status: 404 });
    }

    const isKyc = fullFilename.startsWith('kyc/');
    if (isKyc) {
      const url = `/api/images/${fullFilename}`;
      const doc = await prisma.guestDocument.findFirst({
        where: { documentUrl: url },
        select: { guestId: true, guest: { select: { organizationId: true } } },
      });
      const [session, claims] = await Promise.all([
        getSession(),
        verifyKycScanToken(request.nextUrl.searchParams.get('token') || request.headers.get('x-kyc-token')),
      ]);
      const staffOk =
        !!session && (session.role === 'SUPER_ADMIN' || (!!doc && session.organizationId === doc.guest?.organizationId));
      const tokenOk = !!claims && !!doc && claims.guestId === doc.guestId;
      if (!staffOk && !tokenOk) return new NextResponse('Not Found', { status: 404 });
    }

    if (!existsSync(filePath)) {
      return new NextResponse('Not Found', { status: 404 });
    }

    const fileBuffer = await readFile(filePath);

    const ext = fullFilename.split('.').pop()?.toLowerCase();
    const contentTypeMap: Record<string, string> = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      gif: 'image/gif',
      webp: 'image/webp',
      pdf: 'application/pdf',
      svg: 'image/svg+xml',
    };
    const contentType = contentTypeMap[ext || ''] || 'application/octet-stream';

    return new NextResponse(fileBuffer, {
      headers: {
        'Content-Type': contentType,
        'X-Content-Type-Options': 'nosniff',
        // Uploaded SVGs must not run scripts
        ...(ext === 'svg' ? { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } : {}),
        'Cache-Control': isKyc ? 'private, no-store' : 'public, max-age=31536000, immutable',
      },
    });
  } catch (error) {
    console.error('Image serving error:', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
