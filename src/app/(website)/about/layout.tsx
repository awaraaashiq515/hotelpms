import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'About Us',
  description: 'The team behind OrderMint PMS, the cloud operating system for hotels and resorts.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
