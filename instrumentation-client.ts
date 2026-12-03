import * as Sentry from "@sentry/nextjs";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),

  // Forward browser envelopes through this app's own origin so ad blockers don't drop them.
  tunnel: true,

  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,
});

// Instruments client-side navigations so errors carry the route they happened on.
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
