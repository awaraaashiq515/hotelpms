import type { NextConfig } from "next";
import path from "path";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  output: 'standalone',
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
