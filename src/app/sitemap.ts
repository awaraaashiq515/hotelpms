import { MetadataRoute } from 'next';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://ordermintpms.in';

  // Every public marketing page (before, only the homepage was listed)
  const staticPages = [
    '',
    '/features',
    '/pricing',
    '/about',
    '/blog',
    '/contact',
    '/login',
    '/signup',
    '/privacy',
    '/terms',
    '/cookies',
  ].map((page) => ({
    url: `${baseUrl}${page}`,
    lastModified: new Date(),
    changeFrequency: 'monthly' as const,
    priority: page === '' ? 1 : 0.8,
  }));

  return staticPages;
}
