import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Pricing',
  description: 'Simple, transparent plans for hotels, resorts and restaurants. Every plan starts with a 14-day free trial.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
