'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

/**
 * Last-resort boundary: catches errors the route-level boundaries did not,
 * including failures in the root layout. Next.js replaces the whole document
 * with this, so it has to render its own <html> and <body>.
 *
 * Front-desk staff see this mid-shift, so it says what to do next rather than
 * showing a stack trace. The digest is shown because it is the one string that
 * lets support find this exact failure in Sentry.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0b0f1a',
          color: '#e2e8f0',
          fontFamily:
            "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
          padding: '24px',
        }}
      >
        <main
          style={{
            maxWidth: '480px',
            width: '100%',
            padding: '32px',
            borderRadius: '18px',
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.1)',
          }}
        >
          <p
            style={{
              margin: '0 0 10px',
              fontSize: '11px',
              fontWeight: 800,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color: '#10b981',
            }}
          >
            OrderMint PMS
          </p>
          <h1
            style={{
              margin: '0 0 12px',
              fontSize: '22px',
              fontWeight: 700,
              letterSpacing: '-0.02em',
              color: '#fff',
            }}
          >
            Something went wrong on this screen
          </h1>
          <p
            style={{
              margin: '0 0 24px',
              fontSize: '14px',
              lineHeight: 1.6,
              color: '#94a3b8',
            }}
          >
            Nothing you were working on has been lost. Try again, and if the
            screen keeps failing, carry on in another tab and report the
            reference below to support.
          </p>

          <button
            type="button"
            onClick={() => reset()}
            style={{
              appearance: 'none',
              border: 'none',
              borderRadius: '10px',
              padding: '11px 20px',
              fontSize: '14px',
              fontWeight: 600,
              color: '#04120c',
              background: '#10b981',
              cursor: 'pointer',
            }}
          >
            Try again
          </button>

          {error.digest ? (
            <p
              style={{
                margin: '22px 0 0',
                fontSize: '12px',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                color: '#64748b',
              }}
            >
              Reference: {error.digest}
            </p>
          ) : null}
        </main>
      </body>
    </html>
  );
}
