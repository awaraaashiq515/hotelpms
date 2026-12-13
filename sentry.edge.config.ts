// Sentry for the Edge runtime (middleware, edge routes).
// Loaded by src/instrumentation.ts.
import * as Sentry from '@sentry/nextjs';
import { sharedOptions } from './sentry.shared';

Sentry.init({ ...sharedOptions });
