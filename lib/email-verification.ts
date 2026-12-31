/**
 * Pure helpers for the email verification flow.
 *
 * Deliberately free of React and of the auth client so the rules that decide
 * whether a code may be submitted can be unit-tested without a browser.
 */

/** Permissive address check — the auth provider owns the real validation. */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Digits a verification code must hold before we submit it. */
export const VERIFICATION_CODE_LENGTH = 6;

/** Seconds a user waits before another code may be requested. */
export const RESEND_COOLDOWN_SECONDS = 30;

/** Trim and lowercase so one address always maps to one account. */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  return EMAIL_PATTERN.test(normalizeEmail(raw));
}

/** Drop everything that is not a digit and cap at the code length. */
export function sanitizeCode(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, VERIFICATION_CODE_LENGTH);
}

/** True only for an exactly full, digits-only code. */
export function isCompleteCode(raw: string): boolean {
  return raw.length === VERIFICATION_CODE_LENGTH && /^\d+$/.test(raw);
}

/** "Resend in 24s" while cooling down, "Resend code" once it is allowed. */
export function resendLabel(cooldownSeconds: number): string {
  return cooldownSeconds > 0 ? `Resend in ${cooldownSeconds}s` : "Resend code";
}

/**
 * Same-origin URL an emailed verification link returns to. `continueTo` is
 * already narrowed by safeContinuePath, so this can only be a path on our host.
 */
export function verificationCallbackURL(continueTo: string): string {
  if (typeof window === "undefined") return continueTo;
  try {
    const origin = new URL(process.env.NEXT_PUBLIC_APP_URL || window.location.origin).origin;
    return `${origin}${continueTo}`;
  } catch {
    return `${window.location.origin}${continueTo}`;
  }
}
