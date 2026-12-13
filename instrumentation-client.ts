import * as Sentry from "@sentry/nextjs";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),

  // Forward browser envelopes through this app's own origin so ad blockers don't drop them.
  tunnel: true,

  integrations: [
    // Session Replay (text and inputs are masked by default).
    Sentry.replayIntegration(),

    // The feedback form is opened from the app's own Feedback entry points, so the
    // default floating launcher button is not injected.
    Sentry.feedbackIntegration({
      autoInject: false,
      colorScheme: "system",
      formTitle: "Send feedback",
      messageLabel: "What should we know?",
      messagePlaceholder: "Share a bug, an idea, or anything that felt off.",
      submitButtonLabel: "Send feedback",
      isNameRequired: false,
    }),
  ],

  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,

  // Sample 10% of sessions, but always record the session where an error happens.
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0,
});

// Instruments client-side navigations so errors carry the route they happened on.
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
