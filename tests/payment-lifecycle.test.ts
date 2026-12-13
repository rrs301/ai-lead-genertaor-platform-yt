import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  assertTransition,
  canTransition,
  describePaymentState,
  isEntitlingState,
  mapCheckoutStatus,
  mapProviderPaymentStatus,
  PaymentStateError,
} from "../lib/billing/payment-state";
import { evaluatePayment, toCents, type PaymentExpectation, type ProviderPaymentSnapshot } from "../lib/billing/verify";

const expectation: PaymentExpectation = {
  amountCents: 2900,
  currency: "USD",
  userId: 7,
  kind: "plan_period",
  planSlug: "starter",
};

function snapshot(overrides: Partial<ProviderPaymentSnapshot> = {}): ProviderPaymentSnapshot {
  return {
    state: "succeeded",
    providerStatus: "completed",
    paymentStatus: "paid",
    amountCents: 2900,
    currency: "USD",
    paymentId: "pay_1",
    checkoutId: "chk_1",
    ...overrides,
  };
}

describe("Payment lifecycle state machine", () => {
  it("allows the normal path from created to succeeded", () => {
    assert.equal(canTransition("created", "pending"), true);
    assert.equal(canTransition("pending", "processing"), true);
    assert.equal(canTransition("processing", "succeeded"), true);
    assert.equal(canTransition("requires_action", "pending"), true);
  });

  it("allows a late success after the customer left or the local record expired", () => {
    assert.equal(canTransition("cancelled", "succeeded"), true);
    assert.equal(canTransition("expired", "succeeded"), true);
    assert.equal(canTransition("failed", "succeeded"), true);
  });

  it("rejects moves that would undo a collected payment or skip verification", () => {
    assert.equal(canTransition("succeeded", "pending"), false);
    assert.equal(canTransition("refunded", "succeeded"), false);
    assert.equal(canTransition("created", "refunded"), false);
    assert.throws(() => assertTransition("succeeded", "failed"), PaymentStateError);
  });

  it("treats only a collected payment as entitling", () => {
    assert.equal(isEntitlingState("succeeded"), true);
    for (const state of ["created", "pending", "processing", "requires_action", "failed", "cancelled", "expired", "requires_review"] as const) {
      assert.equal(isEntitlingState(state), false);
    }
  });

  it("never treats a completed checkout without a payment as paid", () => {
    assert.equal(mapCheckoutStatus({ status: "completed", paymentStatus: "paid" }), "succeeded");
    assert.notEqual(mapCheckoutStatus({ status: "completed", paymentStatus: "no_payment_required" }), "succeeded");
    assert.equal(mapCheckoutStatus({ status: "open" }), "pending");
    assert.equal(mapCheckoutStatus({ status: "expired" }), "expired");
    assert.equal(mapCheckoutStatus({ status: "cancelled" }), "cancelled");
  });

  it("maps provider payment statuses and ignores unknown ones", () => {
    assert.equal(mapProviderPaymentStatus("SUCCEEDED"), "succeeded");
    assert.equal(mapProviderPaymentStatus("FAILED"), "failed");
    assert.equal(mapProviderPaymentStatus("REQUIRES_ACTION"), "requires_action");
    assert.equal(mapProviderPaymentStatus("something_new"), null);
  });

  it("gives a plain-language message for each state", () => {
    assert.match(describePaymentState("pending"), /confirmation/i);
    assert.match(describePaymentState("failed"), /did not go through/i);
  });
});

describe("Server-side payment verification", () => {
  it("converts decimal provider amounts to integer cents", () => {
    assert.equal(toCents("29.00"), 2900);
    assert.equal(toCents("0.5"), 50);
    assert.equal(toCents(199), 19900);
    assert.equal(toCents("-1"), null);
    assert.equal(toCents("nope"), null);
  });

  it("accepts a payment that matches amount, currency and status", () => {
    const result = evaluatePayment(expectation, snapshot());
    assert.equal(result.ok, true);
  });

  it("rejects a payment that the provider has not collected", () => {
    const result = evaluatePayment(expectation, snapshot({ state: "pending" }));
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.reason, "not_paid");
  });

  it("rejects an amount mismatch and grants nothing", () => {
    const result = evaluatePayment(expectation, snapshot({ amountCents: 100 }));
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.reason, "amount_mismatch");
  });

  it("rejects a currency mismatch", () => {
    const result = evaluatePayment(expectation, snapshot({ currency: "EUR" }));
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.reason, "currency_mismatch");
  });

  it("rejects a payment with no amount instead of guessing", () => {
    const result = evaluatePayment(expectation, snapshot({ amountCents: null }));
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.reason, "amount_missing");
  });
});
