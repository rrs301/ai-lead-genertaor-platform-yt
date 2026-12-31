import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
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
import {
  CARD_PAYMENT_OPTION,
  isSupportedPaymentMethod,
  parsePaymentMethod,
  PAYMENT_METHOD_OPTIONS,
  paymentMethodCorridor,
} from "../lib/payment-methods";
import { MOBILE_MONEY_MARKETS } from "../lib/plans-config";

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

describe("Payment method selection (hosted checkout restriction)", () => {
  const publicFile = (src: string) => path.join(process.cwd(), "public", ...src.split("/").filter(Boolean));

  it("offers card plus exactly one option per Bachs mobile money corridor", () => {
    assert.equal(PAYMENT_METHOD_OPTIONS.length, MOBILE_MONEY_MARKETS.length + 1);
    assert.equal(PAYMENT_METHOD_OPTIONS[0].id, "card");
    assert.equal(PAYMENT_METHOD_OPTIONS[0].category, "card");
    const corridors = PAYMENT_METHOD_OPTIONS.map((option) => option.corridor);
    assert.equal(new Set(corridors).size, corridors.length, "corridors must be unique");
    for (const market of MOBILE_MONEY_MARKETS) {
      assert.ok(
        PAYMENT_METHOD_OPTIONS.some((option) => option.corridor === `MOMO_${market.currency}`),
        `missing option for ${market.currency}`
      );
    }
  });

  it("restricts each option to its documented Bachs corridor", () => {
    assert.equal(paymentMethodCorridor("card"), "USD_CARD");
    assert.equal(paymentMethodCorridor("MOMO_GHS"), "MOMO_GHS");
    assert.equal(paymentMethodCorridor("MOMO_KES"), "MOMO_KES");
    assert.equal(paymentMethodCorridor(CARD_PAYMENT_OPTION.id), "USD_CARD");
  });

  it("accepts only methods FlowMuse actually offers", () => {
    assert.equal(isSupportedPaymentMethod("card"), true);
    assert.equal(isSupportedPaymentMethod("MOMO_UGX"), true);
    for (const bogus of ["paypal", "CRYPTO", "NGN_CARD", "MOMO_USD", "CARD", "Card", " card", "", 42, {}, []]) {
      assert.equal(isSupportedPaymentMethod(bogus), false, `must reject ${JSON.stringify(bogus)}`);
      assert.equal(paymentMethodCorridor(bogus), null);
    }
  });

  it("defaults to card only when the client supplies no method, never for an invalid one", () => {
    assert.equal(parsePaymentMethod(undefined), "card");
    assert.equal(parsePaymentMethod(null), "card");
    assert.equal(parsePaymentMethod("MOMO_XOF"), "MOMO_XOF");
    assert.equal(parsePaymentMethod("MOMO_USD"), null);
    assert.equal(parsePaymentMethod(""), null);
    assert.equal(parsePaymentMethod({ corridor: "MOMO_GHS" }), null);
  });

  it("lists the brands of every market so no option is silently empty", () => {
    for (const option of PAYMENT_METHOD_OPTIONS) {
      assert.ok(option.brands.length > 0, `${option.id} has no brands`);
      assert.ok(option.description.length > 0, `${option.id} has no description`);
      assert.ok(option.label.length > 0, `${option.id} has no label`);
    }
    const ghana = PAYMENT_METHOD_OPTIONS.find((option) => option.corridor === "MOMO_GHS");
    assert.ok(ghana?.brands.includes("MTN MoMo"));
    const kenya = PAYMENT_METHOD_OPTIONS.find((option) => option.corridor === "MOMO_KES");
    assert.ok(kenya?.brands.includes("M-Pesa"));
  });

  it("ships an authentic brand logo file for every logo referenced by an option", () => {
    const referenced = new Set<string>();
    for (const option of PAYMENT_METHOD_OPTIONS) {
      for (const logo of option.logos) referenced.add(logo.src);
    }
    assert.ok(referenced.has("/payments/visa.svg"));
    assert.ok(referenced.has("/payments/mastercard.svg"));
    assert.ok(referenced.has("/payments/amex.svg"));
    assert.ok(referenced.has("/payments/mtn-momo.svg"));
    assert.ok(referenced.has("/payments/airtel-money.svg"));
    for (const src of referenced) {
      assert.ok(existsSync(publicFile(src)), `missing logo asset for ${src}`);
      const svg = readFileSync(publicFile(src), "utf8");
      assert.match(svg, /^\s*(?:<\?xml[^>]*>\s*)?<svg[\s>]/i, `${src} is not an SVG`);
      assert.doesNotMatch(svg, /<script/i, `${src} must not contain script`);
    }
  });

  it("never fabricates a logo for a brand we hold no asset for", () => {
    // Brands without an official mark are shown as plain text only.
    const ghana = PAYMENT_METHOD_OPTIONS.find((option) => option.corridor === "MOMO_GHS");
    assert.ok(ghana);
    assert.equal(ghana.logos.some((logo) => /telecel|airteltigo/i.test(logo.alt)), false);
    for (const option of PAYMENT_METHOD_OPTIONS) {
      for (const logo of option.logos) {
        assert.ok(existsSync(publicFile(logo.src)), `${option.id} references a missing asset`);
      }
    }
  });
});
