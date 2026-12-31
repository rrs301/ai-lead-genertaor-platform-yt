import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { BachsWebhookError, webhooks } from "@bachs/sdk";
import {
  ANNUAL_DISCOUNT_PERCENT,
  CREDIT_COSTS,
  DEEP_SEARCH_ENABLED,
  DUNNING_POLICY,
  formatTopupUnitPrice,
  formatUsdCents,
  getCreditCost,
  getTopupPack,
  isTopupPackSlug,
  PLAN_CATALOG,
  TOPUP_EXPIRY_MONTHS,
  TOPUP_PACK,
  TOPUP_PACKS,
  topupPriceCentsSet,
  topupUnitPriceCents,
  TRIAL_CONFIG,
} from "../lib/plans-config";
import { normalizeEmailForTrial, hashNormalizedEmail } from "../lib/credits";
import { estimateRunCostMicros } from "../lib/billing/costs";
import { renderBillingEmail } from "../lib/billing/emails";
import { getBachsTopupProductId, resolveBachsProduct, resolveTopupPackFrom } from "../lib/billing/bachs";
import { isAdminUser } from "../lib/entitlements";

describe("FlowMuse Pricing & Plan Configuration", () => {
  it("defines exact entitlements for Free, Starter, Growth, and Agency", () => {
    assert.equal(PLAN_CATALOG.free.monthlyPriceCents, 0);
    assert.equal(PLAN_CATALOG.free.monthlyCredits, 3);
    assert.equal(PLAN_CATALOG.free.maxLeadsPerSearch, 5);
    assert.equal(PLAN_CATALOG.free.maxBusinesses, 1);
    assert.equal(PLAN_CATALOG.free.maxSeats, 1);
    assert.equal(PLAN_CATALOG.free.maxActiveSchedules, 0);
    assert.equal(PLAN_CATALOG.free.features.deepSearch, false);

    assert.equal(PLAN_CATALOG.starter.monthlyPriceCents, 2900);
    assert.equal(PLAN_CATALOG.starter.annualMonthlyEquivalentCents, 2300);
    assert.equal(PLAN_CATALOG.starter.monthlyCredits, 10);
    assert.equal(PLAN_CATALOG.starter.maxLeadsPerSearch, 10);
    assert.equal(PLAN_CATALOG.starter.maxBusinesses, 1);
    assert.equal(PLAN_CATALOG.starter.maxSeats, 1);
    assert.equal(PLAN_CATALOG.starter.maxActiveSchedules, 1);
    assert.deepEqual(PLAN_CATALOG.starter.allowedScheduleFrequencies, ["weekly"]);
    assert.equal(PLAN_CATALOG.starter.features.deepSearch, true);
    assert.equal(PLAN_CATALOG.starter.features.crmSync, false);

    assert.equal(PLAN_CATALOG.growth.monthlyPriceCents, 7900);
    assert.equal(PLAN_CATALOG.growth.annualMonthlyEquivalentCents, 6300);
    assert.equal(PLAN_CATALOG.growth.monthlyCredits, 30);
    assert.equal(PLAN_CATALOG.growth.maxLeadsPerSearch, 30);
    assert.equal(PLAN_CATALOG.growth.maxBusinesses, 3);
    assert.equal(PLAN_CATALOG.growth.maxSeats, 3);
    assert.equal(PLAN_CATALOG.growth.maxActiveSchedules, 5);
    assert.equal(PLAN_CATALOG.growth.features.crmSync, true);
    assert.equal(PLAN_CATALOG.growth.features.apiAccess, false);
    assert.equal(PLAN_CATALOG.growth.features.webhooks, false);
    assert.equal(PLAN_CATALOG.growth.features.slack, true);
    assert.equal(PLAN_CATALOG.growth.features.whiteLabelExports, false);

    assert.equal(PLAN_CATALOG.agency.monthlyPriceCents, 19900);
    assert.equal(PLAN_CATALOG.agency.annualMonthlyEquivalentCents, 15900);
    assert.equal(PLAN_CATALOG.agency.monthlyCredits, 75);
    assert.equal(PLAN_CATALOG.agency.maxLeadsPerSearch, 50);
    assert.equal(PLAN_CATALOG.agency.maxBusinesses, 10);
    assert.equal(PLAN_CATALOG.agency.maxSeats, 10);
    assert.equal(PLAN_CATALOG.agency.maxActiveSchedules, 20);
    assert.equal(PLAN_CATALOG.agency.features.whiteLabelExports, true);
    assert.equal(PLAN_CATALOG.agency.features.priorityProcessing, true);
  });

  it("keeps Deep search paused for launch (coming soon) while retaining its future entitlement", () => {
    // Deep search / cloud computer agent does not launch now; flip DEEP_SEARCH_ENABLED to relaunch.
    assert.equal(DEEP_SEARCH_ENABLED, false);
    assert.equal(PLAN_CATALOG.starter.features.deepSearch, true);
    assert.equal(PLAN_CATALOG.growth.features.deepSearch, true);
    assert.equal(PLAN_CATALOG.agency.features.deepSearch, true);
  });

  it("enforces credit costs, top-up pack, trial, and dunning policy constants", () => {
    assert.equal(CREDIT_COSTS.quick, 1);
    assert.equal(CREDIT_COSTS.deep, 3);
    assert.equal(getCreditCost("quick"), 1);
    assert.equal(getCreditCost("deep"), 3);

    assert.equal(TOPUP_PACK.credits, 5);
    assert.equal(TOPUP_PACK.priceCents, 1900);
    assert.equal(TOPUP_PACK.expiryMonths, 12);

    assert.equal(TRIAL_CONFIG.plan, "growth");
    assert.equal(TRIAL_CONFIG.durationDays, 7);
    assert.equal(TRIAL_CONFIG.totalCredits, 10);
    assert.equal(TRIAL_CONFIG.requiresCard, false);
    assert.equal(TRIAL_CONFIG.autoConverts, false);

    assert.equal(ANNUAL_DISCOUNT_PERCENT, 20);
    assert.equal(DUNNING_POLICY.reminderDays, 4);
    assert.equal(DUNNING_POLICY.restrictPaidFeaturesDays, 7);
    assert.equal(formatUsdCents(1900), "$19");
    assert.equal(formatUsdCents(2950), "$29.50");
  });

  it("normalizes gmail aliases and plus-addressing for trial anti-abuse", () => {
    assert.equal(normalizeEmailForTrial("Founder+test@gmail.com"), "founder@gmail.com");
    assert.equal(normalizeEmailForTrial("f.o.u.n.d.e.r+2@googlemail.com"), "founder@gmail.com");
    assert.equal(
      hashNormalizedEmail("Founder+one@gmail.com"),
      hashNormalizedEmail("f.o.u.n.d.e.r+two@googlemail.com")
    );
    assert.notEqual(
      hashNormalizedEmail("alice@acme.io"),
      hashNormalizedEmail("bob@acme.io")
    );
  });

  it("resolves configured Bachs product IDs accurately", () => {
    process.env.BACHS_STARTER_MONTHLY_PRODUCT_ID = "prod_starter_m";
    process.env.BACHS_GROWTH_YEARLY_PRODUCT_ID = "prod_growth_y";
    process.env.BACHS_TOPUP_5_PRODUCT_ID = "prod_topup_5";

    assert.deepEqual(resolveBachsProduct("prod_starter_m"), {
      kind: "subscription",
      plan: "starter",
      cadence: "monthly",
      isLegacyPro: false,
    });
    assert.deepEqual(resolveBachsProduct("prod_growth_y"), {
      kind: "subscription",
      plan: "growth",
      cadence: "yearly",
      isLegacyPro: false,
    });
    assert.deepEqual(resolveBachsProduct("prod_topup_5"), {
      kind: "topup",
      credits: 5,
    });
    assert.equal(resolveBachsProduct("prod_unknown"), null);
  });

  it("prices the top-up ladder so no pack ever undercuts a plan", () => {
    // The profitability invariant: a pack is always the more expensive way to
    // buy capacity, so sustained demand upgrades to a plan rather than
    // replacing the subscription with packs. Compared against the cheapest
    // purchasable plan credit (Growth annual, 6300/30 = 210c). The hidden
    // legacy Pro plan is excluded because it cannot be bought.
    const cheapestPlanUnit = Math.min(
      ...Object.values(PLAN_CATALOG)
        .filter((p) => p.isPublic && p.monthlyPriceCents > 0)
        .flatMap((p) => [
          Math.floor(p.monthlyPriceCents / p.monthlyCredits),
          Math.floor(p.annualMonthlyEquivalentCents / p.monthlyCredits),
        ])
    );

    assert.equal(TOPUP_PACKS.length, 3);
    assert.deepEqual(
      TOPUP_PACKS.map((p) => [p.slug, p.credits, p.priceCents]),
      [
        ["boost", 5, 1900],
        ["sprint", 15, 4900],
        ["scale", 40, 11900],
      ]
    );

    for (const pack of TOPUP_PACKS) {
      assert.ok(
        topupUnitPriceCents(pack) > cheapestPlanUnit,
        `${pack.slug} at ${topupUnitPriceCents(pack)}c/credit must stay above the cheapest plan credit (${cheapestPlanUnit}c)`
      );
    }

    // Per-credit price falls as the pack grows: the volume discount is real,
    // which is what makes the ladder worth offering at all.
    for (let i = 1; i < TOPUP_PACKS.length; i++) {
      assert.ok(
        topupUnitPriceCents(TOPUP_PACKS[i]) < topupUnitPriceCents(TOPUP_PACKS[i - 1]),
        `${TOPUP_PACKS[i].slug} must be cheaper per credit than ${TOPUP_PACKS[i - 1].slug}`
      );
    }

    assert.equal(formatTopupUnitPrice(TOPUP_PACKS[0]), "$3.80");
    assert.equal(formatTopupUnitPrice(TOPUP_PACKS[1]), "$3.26");
    assert.equal(formatTopupUnitPrice(TOPUP_PACKS[2]), "$2.97");
    assert.equal(TOPUP_EXPIRY_MONTHS, 12);
    // The deprecated alias still describes Boost, so unmigrated call sites and
    // the existing assertions keep behaving exactly as before.
    assert.equal(TOPUP_PACK.credits, TOPUP_PACKS[0].credits);
    assert.equal(TOPUP_PACK.priceCents, TOPUP_PACKS[0].priceCents);
    assert.equal(TOPUP_PACK.expiryMonths, TOPUP_EXPIRY_MONTHS);
  });

  it("resolves every configured top-up product to the right pack", () => {
    process.env.BACHS_TOPUP_5_PRODUCT_ID = "prod_topup_5b";
    process.env.BACHS_TOPUP_15_PRODUCT_ID = "prod_topup_15";
    process.env.BACHS_TOPUP_40_PRODUCT_ID = "prod_topup_40";

    assert.equal(getBachsTopupProductId("boost"), "prod_topup_5b");
    assert.equal(getBachsTopupProductId("sprint"), "prod_topup_15");
    assert.equal(getBachsTopupProductId("scale"), "prod_topup_40");

    assert.deepEqual(resolveBachsProduct("prod_topup_5b"), { kind: "topup", credits: 5 });
    assert.deepEqual(resolveBachsProduct("prod_topup_15"), { kind: "topup", credits: 15 });
    assert.deepEqual(resolveBachsProduct("prod_topup_40"), { kind: "topup", credits: 40 });
    assert.equal(resolveBachsProduct("prod_topup_15")?.kind, "topup");
  });

  it("resolves which pack a payment belongs to, from strongest signal to weakest", () => {
    process.env.BACHS_TOPUP_15_PRODUCT_ID = "prod_topup_15c";

    // 1. The Bachs product id wins — it is written by the server at checkout.
    assert.equal(resolveTopupPackFrom({ productId: "prod_topup_15c" }).slug, "sprint");
    // 2. Then the checkout metadata slug the server wrote.
    assert.equal(resolveTopupPackFrom({ packSlug: "scale" }).slug, "scale");
    // 3. Then the granted credit count — mobile money has no product at all.
    assert.equal(resolveTopupPackFrom({ credits: 40 }).slug, "scale");
    // 4. Anything unrecognised falls back to Boost rather than granting nothing
    //    for a payment that genuinely succeeded.
    assert.equal(resolveTopupPackFrom({}).slug, "boost");
    assert.equal(
      resolveTopupPackFrom({ productId: "prod_unknown", packSlug: "nope", credits: 999 }).slug,
      "boost"
    );
    // A product id outranks a conflicting metadata claim.
    assert.equal(resolveTopupPackFrom({ productId: "prod_topup_15c", packSlug: "boost" }).slug, "sprint");
    // A non-numeric credit count (a malformed payload) must not crash resolution.
    assert.equal(resolveTopupPackFrom({ credits: Number.NaN }).slug, "boost");
  });

  it("rejects unknown pack slugs instead of silently substituting a price", () => {
    assert.equal(isTopupPackSlug("boost"), true);
    assert.equal(isTopupPackSlug("sprint"), true);
    assert.equal(isTopupPackSlug("scale"), true);
    assert.equal(isTopupPackSlug("enterprise"), false);
    assert.equal(isTopupPackSlug(undefined), false);
    // getTopupPack is the lenient accessor used by display paths.
    assert.equal(getTopupPack("enterprise").slug, "boost");
    assert.equal(getTopupPack(null).slug, "boost");
    assert.deepEqual([...topupPriceCentsSet()].sort((a, b) => a - b), [1900, 4900, 11900]);
  });

  it("calculates run micro-dollar costs and checks admin RBAC", () => {
    const micros = estimateRunCostMicros({
      inputTokens: 100_000,
      outputTokens: 20_000,
      tavilyCredits: 10,
      hunterCredits: 2,
      browserDurationMs: 20_000,
    });
    // 100k*1000/1k = 100,000 + 20k*3000/1k = 60,000 + 80,000 + 60,000 + 10,000 = 310,000 ($0.31)
    assert.equal(micros, 310_000);

    process.env.ADMIN_EMAILS = "ops@flowmuse.ai";
    assert.equal(isAdminUser({ role: "user", email: "user@example.com" }), false);
    assert.equal(isAdminUser({ role: "admin", email: "user@example.com" }), true);
    assert.equal(isAdminUser({ role: "user", email: "ops@flowmuse.ai" }), true);
  });

  it("renders all 16 transactional billing emails without sensitive data", () => {
    const now = new Date("2026-12-15T00:00:00Z");
    const samples = [
      renderBillingEmail({ type: "welcome", name: "Alex" }),
      renderBillingEmail({ type: "trial_started", expiresAt: now, credits: 10 }),
      renderBillingEmail({ type: "trial_ending", expiresAt: now, creditsRemaining: 4 }),
      renderBillingEmail({ type: "trial_expired" }),
      renderBillingEmail({ type: "payment_successful", amountLabel: "$79", planName: "Growth", periodEnd: now }),
      renderBillingEmail({ type: "payment_failed", amountLabel: "$79", planName: "Growth", graceEnd: now }),
      renderBillingEmail({ type: "payment_recovery_reminder", planName: "Growth", daysPastDue: 4, restrictDate: now }),
      renderBillingEmail({ type: "subscription_upgraded", previousPlanName: "Starter", newPlanName: "Growth", monthlyCredits: 30 }),
      renderBillingEmail({ type: "subscription_downgraded", previousPlanName: "Growth", newPlanName: "Starter", effectiveDate: now }),
      renderBillingEmail({ type: "cancellation_confirmed", planName: "Growth", immediate: false, periodEnd: now }),
      renderBillingEmail({ type: "subscription_expired", planName: "Growth" }),
      renderBillingEmail({ type: "refund_processed", amountLabel: "$19", description: "5-credit top-up" }),
      renderBillingEmail({ type: "topup_purchased", credits: 5, amountLabel: "$19", expiresAt: now }),
      renderBillingEmail({ type: "credits_running_low", creditsRemaining: 2, monthlyLimit: 30 }),
      renderBillingEmail({ type: "credits_exhausted", resetsAt: now }),
      renderBillingEmail({ type: "upcoming_renewal", planName: "Growth", amountLabel: "$79", renewalDate: now }),
    ];
    assert.equal(samples.length, 16);
    for (const s of samples) {
      assert.ok(s.subject.length > 4);
      assert.ok(s.title.length > 4);
      assert.ok(s.body.length > 15);
      assert.equal(/sk_live|sk_sandbox|card number|cvv/i.test(s.body), false);
    }
  });

  it("verifies valid Bachs V2 webhook signatures and rejects invalid/tampered ones", () => {
    const secret = "whsec_test_secret_123456";
    const ts = Math.floor(Date.now() / 1000);
    const payload = JSON.stringify({
      id: "evt_sig_test_1",
      type: "invoice.paid",
      created_at: new Date().toISOString(),
      organization_id: "org_1",
      data: { invoice_id: "inv_1" },
    });
    const sig = createHmac("sha256", secret).update(`${ts}.${payload}`).digest("hex");
    const event = webhooks.constructEvent(
      payload,
      { "x-bachs-signature-v2": `t=${ts},v1=${sig}` },
      secret
    );
    assert.equal(event.id, "evt_sig_test_1");

    assert.throws(
      () =>
        webhooks.constructEvent(
          payload,
          { "x-bachs-signature-v2": `t=${ts},v1=${"0".repeat(64)}` },
          secret
        ),
      BachsWebhookError
    );
  });
});
