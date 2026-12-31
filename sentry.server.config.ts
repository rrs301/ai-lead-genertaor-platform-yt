import * as Sentry from "@sentry/nextjs";

// Server-only DSN first, so the server can report to a different project than the browser.
// When neither variable is set the SDK stays disabled instead of warning on every request.
const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),

  integrations: dsn
    ? [
        Sentry.serveTunnelIntegration({
          allowedDsns: [
            dsn,
            process.env.NEXT_PUBLIC_SENTRY_DSN,
          ].filter((value): value is string => Boolean(value)),
        }),
      ]
    : [],

  // Capture 10% of transactions in production and everything in development.
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,
});
