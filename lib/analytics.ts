import { track } from "@databuddy/sdk";

/**
 * Custom events reported to Databuddy.
 *
 * Declared on the SDK's `Events` interface so every `track()` call is checked
 * at build time: snake_case names, past tense, low-cardinality properties and
 * never anything personal — no emails, names, URLs or free text.
 */
declare module "@databuddy/sdk" {
  interface Events {
    /** A new account finished signing up. */
    signup_completed: { method: "email" | "google" };
    /** The payment provider confirmed a checkout (plan purchase or credit top-up). */
    checkout_completed: {
      plan: string | null;
      cadence: string | null;
      amount_cents: number | null;
      currency: string | null;
    };
    /** The visitor's first lead run finished successfully — the activation event. */
    first_run_completed: undefined;
  }
}

const FIRST_RUN_KEY = "flowmuse_first_run_completed";
// Browsers that block sessionStorage still get one report per page session.
let firstRunFallback = false;

/**
 * Reports the visitor's first successful lead run exactly once per browser
 * session. `sessionStorage` survives a reload (a run can outlive the page that
 * started it) and the module flag covers storage being unavailable.
 */
export function trackFirstRunCompleted(): void {
  try {
    if (window.sessionStorage.getItem(FIRST_RUN_KEY)) return;
    window.sessionStorage.setItem(FIRST_RUN_KEY, "1");
  } catch {
    if (firstRunFallback) return;
    firstRunFallback = true;
  }
  track("first_run_completed");
}
