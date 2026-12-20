import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { encrypt, decrypt } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { guardSession } from '@/lib/api-guard';

export const SPA_COOKIE = 'spa_session';

/** Signed spa-owner token (SEC-14: the old login handed out a random string nobody checked). */
export async function signSpaToken(spaId: string): Promise<string> {
  return encrypt({ kind: 'spa-owner', spaId });
}

async function spaIdFromToken(req: NextRequest): Promise<string | null> {
  const auth = req.headers.get('authorization') || '';
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  const raw = bearer || req.headers.get('x-spa-token') || (await cookies()).get(SPA_COOKIE)?.value || '';
  if (!raw) return null;
  try {
    const p: any = await decrypt(raw);
    return p && p.kind === 'spa-owner' && p.spaId ? String(p.spaId) : null;
  } catch {
    return null;
  }
}

/**
 * Allowed: the spa's own owner (signed token / cookie), or hotel staff signed in to the
 * hotel that the spa belongs to. Returns a response to send back when not allowed.
 */
export async function denySpaAccess(req: NextRequest, spaId: string): Promise<NextResponse | null> {
  const ownSpa = await spaIdFromToken(req);
  if (ownSpa && ownSpa === spaId) return null;
  const spa = await prisma.spa.findUnique({ where: { id: spaId }, select: { propertyId: true } });
  if (!spa) return NextResponse.json({ success: false, error: 'Spa not found' }, { status: 404 });
  const g = await guardSession({ propertyId: spa.propertyId ?? null });
  return g.denied ?? null;
}
