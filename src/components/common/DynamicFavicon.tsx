'use client';

import { useEffect } from 'react';

function applyFaviconToHead(rawUrl: string) {
  if (!rawUrl || typeof document === 'undefined' || !document.head) return;
  const sep = rawUrl.includes('?') ? '&' : '?';
  const href = `${rawUrl}${sep}v=${Date.now()}`;

  // Update existing icon <link> elements in-place without removing React-managed DOM nodes
  const rels = ['icon', 'shortcut icon', 'apple-touch-icon'];
  rels.forEach((rel) => {
    const existing = document.head.querySelectorAll(`link[rel="${rel}"]`);
    if (existing.length > 0) {
      existing.forEach((el) => {
        (el as HTMLLinkElement).href = href;
      });
    } else {
      const link = document.createElement('link');
      link.rel = rel;
      link.href = href;
      link.setAttribute('data-dynamic-favicon', 'true');
      document.head.appendChild(link);
    }
  });
}

export function DynamicFavicon() {
  useEffect(() => {
    const syncFavicon = () => {
      fetch(`/api/website/settings?_t=${Date.now()}`, { cache: 'no-store' })
        .then((r) => r.json())
        .then((d) => {
          if (d?.success && d?.data) {
            const iconUrl = d.data.faviconUrl || d.data.logoUrl;
            if (iconUrl) {
              applyFaviconToHead(iconUrl);
            }
          }
        })
        .catch(() => {});
    };

    syncFavicon();
    window.addEventListener('website-settings-updated', syncFavicon);
    return () => window.removeEventListener('website-settings-updated', syncFavicon);
  }, []);

  return null;
}
