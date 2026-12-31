/**
 * Cancellation-reason options shown in the billing console's cancel flow.
 * Labels are what get stored (`subscriptions.cancel_reason`) and forwarded to
 * Bachs, so they must stay human-readable.
 */
export const CANCEL_REASONS = [
  { value: "too_expensive", label: "Too expensive" },
  { value: "missing_features", label: "Missing features I need" },
  { value: "low_usage", label: "Not using it enough" },
  { value: "switched_competitor", label: "Switched to another product" },
  { value: "support_issues", label: "Support or technical problems" },
  { value: "other", label: "Other" },
] as const;

/** Hard cap enforced by the `/api/billing/cancel` body schema (zod `max(200)`). */
export const CANCEL_REASON_MAX_LENGTH = 200;

/** Prefix applied to free text for the "other" option. */
const OTHER_PREFIX = "Other: ";

/**
 * Longest free-text the "other" option may hold so the prefixed value still
 * fits the route's cap without truncating what the customer typed.
 */
export const CANCEL_REASON_DETAIL_MAX_LENGTH = CANCEL_REASON_MAX_LENGTH - OTHER_PREFIX.length;

/**
 * Builds the `reason` payload for `POST /api/billing/cancel`.
 *
 * Returns `undefined` when nothing was chosen so the field is omitted entirely.
 * Free-text for the "other" option is prefixed and capped at the route's
 * 200-char limit: an over-long value fails body parsing, and the route then
 * falls back to `immediate: false`, which would silently schedule a
 * period-end cancellation instead of an immediate one.
 */
export function buildCancelReason(value: string, detail: string): string | undefined {
  if (value === "other") {
    const text = detail.trim();
    return (text ? `${OTHER_PREFIX}${text}` : "Other").slice(0, CANCEL_REASON_MAX_LENGTH);
  }
  return CANCEL_REASONS.find((option) => option.value === value)?.label;
}
