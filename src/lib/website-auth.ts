/**
 * Guards for the public marketing-website APIs (/api/website/*).
 *
 * The marketing site (ordermintpms.in) is ONE shared record for the whole platform,
 * so only the platform owner (SUPER_ADMIN) may change it or read private data
 * such as enquiries, SMTP credentials or AI keys. Visitors only ever get the
 * public fields.
 */
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';

/** Fields of WebsiteSettings that must never leave the server for a non-admin. */
export const WEBSITE_SECRET_FIELDS = [
  'smtpHost',
  'smtpPort',
  'smtpEmail',
  'smtpPassword',
  'contactReceiverEmail',
  'geminiApiKey',
  'openAiApiKey',
] as const;

export async function isPlatformAdmin(): Promise<boolean> {
  try {
    const session = await getSession();
    return session?.role === 'SUPER_ADMIN';
  } catch {
    return false;
  }
}

/** Returns a 401/403 response when the caller is not the platform owner, else null. */
export async function requirePlatformAdmin(): Promise<NextResponse | null> {
  let session: any = null;
  try {
    session = await getSession();
  } catch {
    session = null;
  }
  if (!session) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (session.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }
  return null;
}

/** Copy of a settings row with every secret field removed. */
export function stripWebsiteSecrets<T extends Record<string, any> | null>(settings: T): T {
  if (!settings) return settings;
  const copy: Record<string, any> = { ...settings };
  for (const f of WEBSITE_SECRET_FIELDS) delete copy[f];
  return copy as T;
}
