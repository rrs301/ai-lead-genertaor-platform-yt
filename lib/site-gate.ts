/**
 * Signup pause gate.
 *
 * While the site is live but still being changed, account creation is paused:
 * existing users are unaffected; brand-new identities get no app account.
 *
 * Controlled by env `SIGNUPS_ENABLED` (default enabled; only the literal
 * "false" pauses). Production + Preview have it set to "false" in Vercel;
 * local dev leaves it unset. To reopen signups: set it to "true" (or remove
 * it) in Vercel and redeploy, and re-enable "Sign-up with Email" in Neon
 * Console → Settings → Auth.
 */
export function signupsEnabled(): boolean {
  return process.env.SIGNUPS_ENABLED !== "false";
}

export const SIGNUPS_PAUSED_MESSAGE =
  "New signups are temporarily paused while we finish updates. Please try again soon.";
