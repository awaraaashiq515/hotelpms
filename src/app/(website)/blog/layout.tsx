import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Blog',
  description: 'Guides, product updates and hotel-operations insights from the OrderMint PMS team.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
