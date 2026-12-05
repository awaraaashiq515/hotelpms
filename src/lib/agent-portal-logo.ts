import { prisma } from '@/lib/prisma';

/**
 * Fetches the platform website's configured logoUrl (if any) so agent-portal
 * endpoints can strip it if it was previously synced onto Property.logoUrl.
 */
export async function getWebsiteLogoUrl(): Promise<string | null> {
  const settings = await prisma.websiteSettings.findFirst({
    select: { logoUrl: true },
  });
  return settings?.logoUrl || null;
}

/**
 * Returns the property's own logoUrl, or null if it matches the platform
 * website logo (which must never be shown as a hotel/restaurant logo).
 */
export function sanitizePropertyLogo(
  logoUrl: string | null | undefined,
  websiteLogoUrl: string | null | undefined
): string | null {
  if (!logoUrl) return null;
  if (websiteLogoUrl && logoUrl === websiteLogoUrl) return null;
  return logoUrl;
}
