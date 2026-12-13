import "server-only";
import { getBachs, isBachsConfigured } from "@/lib/billing/bachs";
import { mapCheckoutStatus, type PaymentState } from "@/lib/billing/payment-state";

/**
 * Server-side payment verification.
 *
 * A webhook says something happened. This module asks Bachs what actually
 * happened and compares it with what we expect before any entitlement is
 * granted. Facts are from docs.bachs.io:
 * - `GET /v1/checkout-sessions/{checkout_id}` returns `status`
 *   (open|completed|expired|cancelled), `payment_status`, `amount`, `currency`
 *   and `charge.payment_id`.
 * - Money values are decimal strings, so we convert them to integer cents.
 */

export type PaymentKind = "plan_period" | "topup";

export type PaymentExpectation = {
  /** Minor units we priced the checkout at. */
  amountCents: number;
  currency: string;
  userId: number;
  kind: PaymentKind;
  planSlug?: string | null;
};

export type ProviderPaymentSnapshot = {
  state: PaymentState;
  providerStatus: string | null;
  paymentStatus: string | null;
  amountCents: number | null;
  currency: string | null;
  paymentId: string | null;
  checkoutId: string | null;
};

export type VerificationFailure =
  | "not_paid"
  | "amount_mismatch"
  | "amount_missing"
  | "currency_mismatch"
  | "not_found"
  | "unavailable";

export type VerificationResult =
  | { ok: true; snapshot: ProviderPaymentSnapshot }
  | { ok: false; reason: VerificationFailure; detail?: string; snapshot?: ProviderPaymentSnapshot };

/** Decimal provider amount (`"29.00"`) to integer minor units. */
export function toCents(raw: string | number | null | undefined): number | null {
  if (raw == null) return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

/**
 * Pure comparison of provider truth against our expectation. No network, so it
 * is fully testable.
 */
export function evaluatePayment(
  expectation: PaymentExpectation,
  snapshot: ProviderPaymentSnapshot
): VerificationResult {
  if (snapshot.state !== "succeeded") {
    return { ok: false, reason: "not_paid", detail: `Provider state is ${snapshot.state}.`, snapshot };
  }

  if (snapshot.amountCents == null) {
    // Never grant on an unknown amount. A human must check this payment.
    return { ok: false, reason: "amount_missing", detail: "Provider did not return an amount.", snapshot };
  }

  if (snapshot.amountCents !== expectation.amountCents) {
    return {
      ok: false,
      reason: "amount_mismatch",
      detail: `Expected ${expectation.amountCents} but provider reported ${snapshot.amountCents}.`,
      snapshot,
    };
  }

  const expectedCurrency = expectation.currency.trim().toUpperCase();
  const actualCurrency = (snapshot.currency ?? "").trim().toUpperCase();
  if (!actualCurrency || actualCurrency !== expectedCurrency) {
    return {
      ok: false,
      reason: "currency_mismatch",
      detail: `Expected ${expectedCurrency} but provider reported ${actualCurrency || "nothing"}.`,
      snapshot,
    };
  }

  return { ok: true, snapshot };
}

type RawCheckout = {
  checkout_id?: string;
  status?: string;
  payment_status?: string;
  amount?: string | number | null;
  currency?: string | null;
  charge?: { payment_id?: string | null; status?: string | null } | null;
  payment?: { payment_id?: string | null; status?: string | null } | null;
  expires_at?: string | null;
};

/** Reads the provider's checkout session and shapes it for comparison. */
export async function fetchCheckoutSnapshot(checkoutId: string): Promise<VerificationResult> {
  if (!isBachsConfigured()) {
    return { ok: false, reason: "unavailable", detail: "Bachs is not configured." };
  }
  let raw: RawCheckout;
  try {
    raw = (await getBachs().checkoutSessions.get(checkoutId)) as unknown as RawCheckout;
  } catch (error) {
    const status = (error as { status?: number; statusCode?: number })?.status ?? (error as { statusCode?: number })?.statusCode;
    if (status === 404) {
      return { ok: false, reason: "not_found", detail: "Bachs has no such checkout session." };
    }
    console.warn(
      "[billing] Payment verification could not reach Bachs for checkout",
      checkoutId,
      error instanceof Error ? error.message : error
    );
    return { ok: false, reason: "unavailable", detail: "Bachs did not answer." };
  }

  if (!raw || !raw.checkout_id) {
    return { ok: false, reason: "not_found", detail: "Bachs returned no checkout session." };
  }

  const paymentId = raw.charge?.payment_id ?? raw.payment?.payment_id ?? null;
  const paymentStatus = raw.payment_status ?? null;
  const paymentState = raw.charge?.status ?? raw.payment?.status ?? null;
  const state = mapCheckoutStatus({
    status: raw.status,
    paymentStatus,
    paymentState,
  });

  return {
    ok: true,
    snapshot: {
      state,
      providerStatus: raw.status ?? null,
      paymentStatus,
      amountCents: toCents(raw.amount),
      currency: raw.currency ?? null,
      paymentId,
      checkoutId: raw.checkout_id,
    },
  };
}

/** Verifies one checkout against what we charged for it. */
export async function verifyCheckoutPayment(
  checkoutId: string,
  expectation: PaymentExpectation
): Promise<VerificationResult> {
  const fetched = await fetchCheckoutSnapshot(checkoutId);
  if (!fetched.ok) return fetched;
  return evaluatePayment(expectation, fetched.snapshot);
}
