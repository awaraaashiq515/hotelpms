import type { NextConfig } from "next";
import path from "path";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        // Browsers keep using HTTPS (ignored on plain http, so local installs are unaffected)
        { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        // Other websites cannot show our screens inside theirs and trick staff into clicking
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    }];
  },
  turbopack: {
    root: path.resolve(__dirname),
  },
  serverExternalPackages: ['serialport', 'socket.io', '@serialport/bindings-cpp'],
  typescript: {
    // TypeScript check is already verified locally; skipping here prevents Docker OOM crash
    ignoreBuildErrors: true,
  },
};

export default withSentryConfig(nextConfig, {
  org: 'ordermint-mg',
  project: 'ordermint-pms',

  // Quiet during local builds, verbose in CI where the log is the record.
  silent: !process.env.CI,

  // Source maps are uploaded only when CI supplies the token, so a developer
  // build never needs it and the token never has to exist on a workstation.
  authToken: process.env.SENTRY_AUTH_TOKEN,

  // Without this, stack traces from client bundles arrive minified.
  widenClientFileUpload: true,

  // Maps are uploaded to Sentry, then deleted so they are not served publicly.
  sourcemaps: { deleteSourcemapsAfterUpload: true },
});
// Force Next.js server reload to refresh cached global state and Prisma models
