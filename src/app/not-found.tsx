import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Page not found',
};

// Branded 404. Before this, bad links showed Next.js's bare black-and-white page with no way back.
export default function NotFound() {
  return (
    <main
      className="min-h-screen flex items-center justify-center px-6 text-center"
      style={{ background: '#080d18', color: '#fff' }}
    >
      <div className="max-w-md">
        <div
          className="w-12 h-12 mx-auto mb-6 rounded-xl flex items-center justify-center font-black text-black"
          style={{ background: 'linear-gradient(135deg, #0099e6, #00c8ff)' }}
        >
          OM
        </div>
        <p className="text-sm font-bold tracking-[0.2em] uppercase mb-3" style={{ color: '#00c8ff' }}>
          Error 404
        </p>
        <h1 className="text-3xl md:text-4xl font-black mb-4">This page could not be found</h1>
        <p className="text-sm mb-8" style={{ color: 'rgba(255,255,255,0.5)' }}>
          The link may be old or mistyped. Try one of these instead:
        </p>
        <div className="flex flex-wrap gap-3 justify-center">
          <Link
            href="/"
            className="px-5 py-2.5 rounded-xl text-sm font-bold text-black"
            style={{ background: 'linear-gradient(135deg, #0099e6, #00c8ff)' }}
          >
            Go to homepage
          </Link>
          <Link href="/login" className="px-5 py-2.5 rounded-xl text-sm font-bold border border-slate-700 text-white">
            Sign in
          </Link>
          <Link href="/contact" className="px-5 py-2.5 rounded-xl text-sm font-bold border border-slate-700 text-white">
            Contact support
          </Link>
        </div>
      </div>
    </main>
  );
}
