// Sentry for the Node.js runtime. Loaded by src/instrumentation.ts.
import * as Sentry from '@sentry/nextjs';
import { sharedOptions } from './sentry.shared';

Sentry.init({
  ...sharedOptions,
  integrations: [
    // Server-side console.warn / console.error become searchable logs,
    // linked to the trace and error they came from.
    Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] }),
  ],
});
