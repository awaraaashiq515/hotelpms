import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Contact Us',
  description: 'Book a demo or get help from the OrderMint PMS team.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
