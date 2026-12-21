/**
 * Cookie consent state.
 *
 * Shared by the consent banner (a client component), `instrumentation-client.ts`
 * (which decides whether session replay may start) and the cookie policy page.
 * This module must stay free of server-only imports and of anything that needs
 * a DOM at import time, because it is evaluated before React hydrates.
 *
 * Consent is opt-in: an absent or unparsable cookie means "nothing beyond
 * strictly necessary is allowed", so a visitor who has never been asked is in
 * the same state as one who pressed Reject.
 */

export const CONSENT_COOKIE = "flowmuse_consent";

/** Bump when the purposes described to the visitor change materially. */
export const CONSENT_VERSION = 1;

/** 180 days — long enough that a returning visitor is not re-asked weekly. */
export const CONSENT_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;

export type ConsentPurpose = "essential" | "analytics";

export type Consent = {
  /** Version of the notice the visitor agreed to. */
  v: number;
  /** Error monitoring and session replay (Sentry). Never required. */
  analytics: boolean;
  /** ISO-8601 instant at which the choice was recorded. */
  decidedAt: string;
};

export const DEFAULT_CONSENT: Consent = {
  v: CONSENT_VERSION,
  analytics: false,
  decidedAt: "",
};

function cookieValue(source: string): string | null {
  for (const part of source.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${CONSENT_COOKIE}=`)) {
      return trimmed.slice(CONSENT_COOKIE.length + 1);
    }
  }
  return null;
}

function parse(raw: string | undefined | null): Consent | null {
  if (!raw) return null;
  try {
    let decoded = raw;
    try {
      decoded = decodeURIComponent(raw);
    } catch {
      // Fall back to the raw value for any unencoded cookie written by an older build.
    }
    const value = JSON.parse(decoded) as Partial<Consent>;
    if (typeof value !== "object" || value === null) return null;
    if (typeof value.v !== "number" || typeof value.analytics !== "boolean") return null;
    // A choice made under an older notice has to be asked again.
    if (value.v !== CONSENT_VERSION) return null;
    return {
      v: value.v,
      analytics: value.analytics,
      decidedAt: typeof value.decidedAt === "string" ? value.decidedAt : "",
    };
  } catch {
    return null;
  }
}

/** Read the stored choice. Returns null when the visitor has not chosen yet. */
export function readConsent(cookieString?: string): Consent | null {
  const source =
    typeof cookieString === "string"
      ? cookieString
      : typeof document !== "undefined"
        ? document.cookie
        : "";
  return parse(cookieValue(source));
}

/** Serialise a choice into a `document.cookie` assignment. */
export function consentCookie(consent: Consent): string {
  const secure = typeof location !== "undefined" && location.protocol === "https:" ? "; Secure" : "";
  return `${CONSENT_COOKIE}=${encodeURIComponent(
    JSON.stringify(consent),
  )}; Path=/; Max-Age=${CONSENT_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
}

export function recordConsent(analytics: boolean): Consent {
  return { v: CONSENT_VERSION, analytics, decidedAt: new Date().toISOString() };
}

/**
 * External-store plumbing so the banner can read consent with
 * `useSyncExternalStore` instead of copying it into state inside an effect.
 * The snapshot is memoised on the raw cookie string, so repeated reads during
 * a render pass return the identical object.
 */
const listeners = new Set<() => void>();

let lastRaw: string | null = null;
let snapshot: Consent | null = null;

export function getConsentSnapshot(): Consent | null {
  const raw = typeof document !== "undefined" ? document.cookie : "";
  if (raw !== lastRaw) {
    lastRaw = raw;
    snapshot = readConsent(raw);
  }
  return snapshot;
}

export function subscribeConsent(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Persist a choice and notify every subscriber that the store changed. */
export function writeConsent(consent: Consent): void {
  try {
    document.cookie = consentCookie(consent);
  } catch {
    // Storage disabled: the banner will simply ask again next visit.
  }
  lastRaw = null;
  getConsentSnapshot();
  for (const listener of listeners) listener();
}

/**
 * Name of the event the footer's "Cookie settings" link dispatches so the
 * banner can reopen its preferences panel on any page.
 */
export const OPEN_CONSENT_EVENT = "flowmuse:open-cookie-settings";
