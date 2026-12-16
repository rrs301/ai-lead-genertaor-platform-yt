/**
 * Payment lifecycle state machine.
 *
 * Every payment record moves through these states only. The server owns the
 * state: a browser redirect, a URL parameter or an unverified webhook body can
 * never set a state directly.
 *
 * Provider facts (docs.bachs.io, checked 2026-12):
 * - Checkout session `status`: open | completed | expired | cancelled.
 * - Checkout session `payment_status`: paid | no_payment_required | succeeded |
 *   failed | pending (a `$0` or setup-mode checkout has no payment).
 * - Payment `status`: SUCCEEDED | FAILED | PENDING | PROCESSING | REQUIRES_ACTION,
 *   plus refund/dispute records.
 */

export const PAYMENT_STATES = [
  "created",
  "initiated",
  "pending",
  "processing",
  "requires_action",
  "succeeded",
  "failed",
  "cancelled",
  "expired",
  "requires_review",
  "refunded",
  "partially_refunded",
  "disputed",
] as const;

export type PaymentState = (typeof PAYMENT_STATES)[number];

/**
 * Allowed moves. A late success is allowed from failed, cancelled, expired and
 * pending, because the provider is the source of truth and a customer can pay
 * after the browser left checkout.
 */
const TRANSITIONS: Record<PaymentState, readonly PaymentState[]> = {
  created: ["initiated", "pending", "cancelled", "expired"],
  initiated: ["pending", "processing", "requires_action", "succeeded", "failed", "cancelled", "expired"],
  pending: ["processing", "requires_action", "succeeded", "failed", "cancelled", "expired"],
  processing: ["pending", "requires_action", "succeeded", "failed", "expired"],
  requires_action: ["pending", "processing", "succeeded", "failed", "cancelled", "expired"],
  succeeded: ["refunded", "partially_refunded", "disputed"],
  failed: ["pending", "succeeded", "cancelled", "expired"],
  cancelled: ["succeeded", "expired"],
  expired: ["succeeded"],
  requires_review: ["succeeded", "failed", "cancelled", "expired", "refunded", "partially_refunded", "disputed"],
  refunded: [],
  partially_refunded: ["refunded", "disputed"],
  disputed: ["succeeded", "refunded", "partially_refunded"],
};

export class PaymentStateError extends Error {
  readonly from: PaymentState;
  readonly to: PaymentState;
  constructor(from: PaymentState, to: PaymentState) {
    super(`Payment cannot move from ${from} to ${to}.`);
    this.name = "PaymentStateError";
    this.from = from;
    this.to = to;
  }
}

export function isPaymentState(value: unknown): value is PaymentState {
  return typeof value === "string" && (PAYMENT_STATES as readonly string[]).includes(value);
}

export function isNoOpTransition(from: PaymentState, to: PaymentState): boolean {
  return from === to;
}

export function canTransition(from: PaymentState, to: PaymentState): boolean {
  if (isNoOpTransition(from, to)) return true;
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: PaymentState, to: PaymentState): void {
  if (!canTransition(from, to)) throw new PaymentStateError(from, to);
}

export function isTerminalState(state: PaymentState): boolean {
  return state === "refunded";
}

/** Only a collected payment may grant paid access or credits. */
export function isEntitlingState(state: PaymentState): boolean {
  return state === "succeeded";
}

/** A state that still needs the provider to confirm or reject the payment. */
export function isPendingState(state: PaymentState): boolean {
  return state === "pending" || state === "processing" || state === "requires_action";
}

export type CheckoutStatusInput = {
  /** Provider checkout session status. */
  status?: string | null;
  /** Provider payment_status. */
  paymentStatus?: string | null;
  /** Provider payment/charge status, when the event carries one. */
  paymentState?: string | null;
};

/**
 * Maps the provider fields we actually receive onto one lifecycle state.
 * `checkout.completed` is not success by itself: a `$0` or setup checkout
 * completes with `no_payment_required` and collects nothing.
 */
export function mapCheckoutStatus(input: CheckoutStatusInput): PaymentState {
  const status = (input.status ?? "").trim().toLowerCase();
  const payment = (input.paymentStatus ?? "").trim().toLowerCase();
  const paymentState = mapProviderPaymentStatus(input.paymentState);

  if (status === "expired") return "expired";
  if (status === "cancelled" || status === "canceled") return "cancelled";

  if (payment === "no_payment_required" || payment === "not_required") return "cancelled";

  if (paymentState) return paymentState;

  if (status === "completed") return payment === "paid" ? "succeeded" : "requires_review";
  if (status === "open") return "pending";
  return "pending";
}

/** Maps a provider payment/charge status onto a lifecycle state. */
export function mapProviderPaymentStatus(raw?: string | null): PaymentState | null {
  const status = (raw ?? "").trim().toLowerCase();
  if (!status) return null;
  if (["succeeded", "success", "paid", "captured", "settled"].includes(status)) return "succeeded";
  // "accepted" means accepted for processing, not collected funds.
  if (status === "accepted") return "pending";
  if (["failed", "declined", "rejected", "cancelled_refund", "error"].includes(status)) return "failed";
  if (["processing"].includes(status)) return "processing";
  if (["requires_action", "requires_customer_action", "action_required"].includes(status)) return "requires_action";
  if (["pending", "initiated", "created", "incomplete", "open"].includes(status)) return "pending";
  if (["cancelled", "canceled"].includes(status)) return "cancelled";
  if (["expired", "timed_out", "timeout"].includes(status)) return "expired";
  if (["refunded"].includes(status)) return "refunded";
  if (["partially_refunded", "partial_refund"].includes(status)) return "partially_refunded";
  if (["disputed", "chargeback"].includes(status)) return "disputed";
  return null;
}

/** Plain-language message for a state. Safe to show to customers. */
export function describePaymentState(state: PaymentState): string {
  switch (state) {
    case "created":
    case "initiated":
      return "Checkout started.";
    case "pending":
      return "We are waiting for confirmation from the payment provider.";
    case "processing":
      return "Your payment is being processed.";
    case "requires_action":
      return "Your bank or mobile money provider needs one more step from you.";
    case "succeeded":
      return "Payment received.";
    case "failed":
      return "The payment did not go through.";
    case "cancelled":
      return "Checkout was cancelled. No payment was taken.";
    case "expired":
      return "This checkout expired before payment.";
    case "requires_review":
      return "We are reviewing this payment. Do not pay again.";
    case "refunded":
      return "Payment refunded.";
    case "partially_refunded":
      return "Part of the payment was refunded.";
    case "disputed":
      return "This payment is under dispute.";
  }
}
