// Sentry in the browser. Next.js loads this before the app hydrates.
import * as Sentry from '@sentry/nextjs';
import { sharedOptions } from '../sentry.shared';

Sentry.init({ ...sharedOptions });

// Lets Sentry tie a navigation to the transaction it starts.
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
