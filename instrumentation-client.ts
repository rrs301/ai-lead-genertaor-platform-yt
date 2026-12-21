import * as Sentry from "@sentry/nextjs";
import { readConsent } from "@/lib/consent";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

/** Strip credential-bearing query/path segments from a recorded replay URL. */
function scrubReplayUrl(raw: string): string {
  try {
    const url = new URL(raw, window.location.origin);
    for (const key of [...url.searchParams.keys()]) {
      if (/token|code|secret|key|verifier|signature/i.test(key)) url.searchParams.set(key, "[redacted]");
    }
    if (url.hash && /token|code|secret/i.test(url.hash)) url.hash = "";
    url.pathname = url.pathname.replace(/^\/invite\/[^/]+/, "/invite/[redacted]");
    return url.pathname + url.search + url.hash;
  } catch {
    return raw;
  }
}

// Evaluated once at page load: without a stored "Accept all" the replay sample
// rates below stay at zero, so nothing is recorded before consent exists.
const analyticsAllowed = readConsent()?.analytics === true;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),

  // Forward browser envelopes through this app's own origin so ad blockers don't drop them.
  tunnel: true,

  integrations: [
    // Session Replay (text and inputs are masked by default). Scrub recorded
    // URLs so password-reset/invitation tokens never leave the browser.
    Sentry.replayIntegration({
      beforeAddRecordingEvent(event) {
        const meta = event as unknown as { data?: { href?: unknown } };
        if (meta?.data && typeof meta.data.href === "string") {
          meta.data.href = scrubReplayUrl(meta.data.href);
        }
        return event;
      },
    }),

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

  // Session replay records what a person did on the page, so it is opt-in: the
  // rates stay at zero until an explicit "Accept all" is on file, and
  // components/cookie-consent.tsx starts or stops the integration when the
  // visitor changes the choice without reloading.
  replaysSessionSampleRate: analyticsAllowed ? 0.1 : 0,
  replaysOnErrorSampleRate: analyticsAllowed ? 1.0 : 0,
});

// Instruments client-side navigations so errors carry the route they happened on.
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
