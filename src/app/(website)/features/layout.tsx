import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Features',
  description: 'Front desk, tape chart, 2-way OTA channel manager, housekeeping, POS, GST billing and automated night audit.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
