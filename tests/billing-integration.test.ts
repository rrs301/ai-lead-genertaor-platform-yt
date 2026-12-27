import nextEnv from "@next/env";
const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd());
// Never send real Resend emails for synthetic test accounts during integration tests
delete process.env.RESEND_API_KEY;

import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import {
  bachsWebhookEvents,
  businesses,
  creditLedgerEntries,
  db,
  leadRuns,
  leadSchedules,
  subscriptions,
  trialClaims,
  trials,
  users,
} from "../db/index";
import {
  adminAdjustCredits,
  getCreditSummary,
  hashNormalizedEmail,
  lockUserBilling,
  reserveCreditsForRun,
  settleRunReservation,
  startFreeGrowthTrial,
} from "../lib/credits";
import {
  assertCanAddBusiness,
  EntitlementError,
  resolveUserEntitlements,
} from "../lib/entitlements";
import { createLeadRun } from "../lib/leads";
import { processBachsWebhookEvent, runDunningSweep } from "../lib/billing/subscriptions";
import { migrateLegacyProUser } from "../lib/billing/migration";
import { createSchedule, runScheduledSearch, ScheduleError } from "../lib/jobs/scheduler";
import { getUsage } from "../lib/plans";

const createdUserIds: number[] = [];
const createdEmailHashes: string[] = [];
const createdEventIds: string[] = [];

async function createSyntheticUser(overrides: Partial<typeof users.$inferInsert> = {}) {
  const uid = randomUUID().slice(0, 8);
  const email = overrides.email ?? `test-billing-${uid}@example.com`;
  createdEmailHashes.push(hashNormalizedEmail(email));
  const [user] = await db
    .insert(users)
    .values({
      authId: `test-auth-${uid}`,
      email,
      name: `Test User ${uid}`,
      plan: "free",
      subscriptionState: "free",
      ...overrides,
    })
    .returning();
  createdUserIds.push(user.id);
  return user;
}

async function createReadyBusiness(userId: number, suffix = randomUUID().slice(0, 6)) {
  const [biz] = await db
    .insert(businesses)
    .values({
      userId,
      name: `Biz ${suffix}`,
      website: `https://example-${suffix}.test`,
      status: "ready",
    })
    .returning();
  return biz;
}

after(async () => {
  if (createdEventIds.length) {
    await db.delete(bachsWebhookEvents).where(inArray(bachsWebhookEvents.id, createdEventIds)).catch(() => {});
  }
  if (createdEmailHashes.length) {
    await db.delete(trialClaims).where(inArray(trialClaims.normalizedEmailHash, createdEmailHashes)).catch(() => {});
  }
  if (createdUserIds.length) {
    await db.delete(users).where(inArray(users.id, createdUserIds)).catch(() => {});
  }
});

describe("Billing, Credits, Webhooks & Entitlements Integration (PostgreSQL)", () => {
  it("allocates monthly credits, reserves for quick/deep, and enforces concurrency", async () => {
    const user = await createSyntheticUser();
    const biz = await createReadyBusiness(user.id);

    const initialUsage = await getUsage(user.id);
    assert.equal(initialUsage.plan, "free");
    assert.equal(initialUsage.creditsRemaining, 3);
    assert.equal(initialUsage.leadsPerRunLimit, 5);

    // Free cannot run deep search (3 credits / Starter+ required)
    const deepAttempt = await createLeadRun({
      userId: user.id,
      businessId: biz.id,
      mode: "deep",
      trigger: "manual",
    });
    assert.equal(deepAttempt.kind, "forbidden");

    // Exhaust 2 credits sequentially
    for (let i = 0; i < 2; i++) {
      const r = await createLeadRun({
        userId: user.id,
        businessId: biz.id,
        mode: "quick",
        trigger: "manual",
      });
      assert.equal(r.kind, "created");
      if (r.kind === "created") {
        await db.update(leadRuns).set({ status: "succeeded", leadsFound: 1 }).where(eq(leadRuns.id, r.runId));
        await settleRunReservation(r.runId, { status: "succeeded", mode: "quick", leadsFound: 1 });
      }
    }

    // Now 1 credit remains; race TWO simultaneous quick searches across TWO businesses!
    const biz2 = await createReadyBusiness(user.id);
    // Allow 2 businesses temporarily? Free only allows 1 via API, DB insert allowed biz2 for concurrency test
    const [r1, r2] = await Promise.all([
      createLeadRun({ userId: user.id, businessId: biz.id, mode: "quick", trigger: "manual" }),
      createLeadRun({ userId: user.id, businessId: biz2.id, mode: "quick", trigger: "manual" }),
    ]);

    const outcomes = [r1.kind, r2.kind].sort();
    assert.deepEqual(outcomes, ["created", "quota"]);

    const afterRace = await getCreditSummary(user.id);
    assert.equal(afterRace.totalAvailable, 0);
    assert.equal(afterRace.reservedCredits, 1);

    // Qualifying failure on the created run refunds the 1 credit
    const wonRunId = r1.kind === "created" ? r1.runId : r2.kind === "created" ? r2.runId : "";
    await db.update(leadRuns).set({ status: "failed", leadsFound: 0 }).where(eq(leadRuns.id, wonRunId));
    const settled = await settleRunReservation(wonRunId, {
      status: "failed",
      mode: "quick",
      leadsFound: 0,
      failureReason: "Simulated AI outage",
    });
    assert.equal(settled.creditsRefunded, 1);

    const afterRefund = await getCreditSummary(user.id);
    assert.equal(afterRefund.totalAvailable, 1);
    assert.equal(afterRefund.reservedCredits, 0);
  });

  it("handles Deep search 3-credit deduction and 2-credit fallback refund", async () => {
    process.env.BACHS_STARTER_MONTHLY_PRODUCT_ID = "prod_starter_m_int";
    const user = await createSyntheticUser({
      plan: "starter",
      subscriptionState: "active",
      billingInterval: "monthly",
      bachsProductId: "prod_starter_m_int",
    });
    const biz = await createReadyBusiness(user.id);

    const startSummary = await getCreditSummary(user.id);
    assert.equal(startSummary.monthlyLimit, 10);
    assert.equal(startSummary.totalAvailable, 10);

    const runRes = await createLeadRun({
      userId: user.id,
      businessId: biz.id,
      mode: "deep",
      trigger: "manual",
    });
    assert.equal(runRes.kind, "created");
    if (runRes.kind !== "created") return;
    assert.equal(runRes.creditsReserved, 3);

    // Cloud computer did not run -> consumes 1, refunds 2
    const settled = await settleRunReservation(runRes.runId, {
      status: "succeeded",
      mode: "deep",
      leadsFound: 2,
      deepComputerUsed: false,
    });
    assert.equal(settled.creditsConsumed, 1);
    assert.equal(settled.creditsRefunded, 2);

    const afterSummary = await getCreditSummary(user.id);
    assert.equal(afterSummary.totalAvailable, 9);
  });

  it("processes Bachs webhooks idempotently for subscriptions, top-ups, duplicates, dunning, and cancellation", async () => {
    process.env.BACHS_GROWTH_YEARLY_PRODUCT_ID = "prod_growth_y_int";
    process.env.BACHS_TOPUP_5_PRODUCT_ID = "prod_topup_5_int";

    const user = await createSyntheticUser();
    const custId = `cust_int_${user.id}`;
    const subId = `sub_int_${user.id}`;

    const subEventId = `evt_sub_create_${user.id}`;
    createdEventIds.push(subEventId);

    const subEvent = {
      id: subEventId,
      type: "customer.subscription.created",
      created_at: new Date().toISOString(),
      organization_id: "org_test",
      data: {
        subscription_id: subId,
        customer: { customer_id: custId, email: user.email },
        product_id: "prod_growth_y_int",
        status: "active",
        amount: "756.00",
        currency: "USD",
        current_period_start: new Date().toISOString(),
        current_period_end: new Date(Date.now() + 365 * 86_400_000).toISOString(),
        cancel_at_period_end: false,
        metadata: { user_id: String(user.id) },
      },
    };

    const firstSub = await processBachsWebhookEvent(subEvent);
    assert.equal(firstSub.status, "processed");

    // Duplicate delivery is ignored
    const dupSub = await processBachsWebhookEvent(subEvent);
    assert.equal(dupSub.status, "duplicate");

    const entAfterGrowth = await resolveUserEntitlements(user.id);
    assert.equal(entAfterGrowth.effectivePlan, "growth");
    assert.equal(entAfterGrowth.billingInterval, "yearly");
    assert.equal(entAfterGrowth.limits.monthlyCredits, 30);

    // Top-up purchase webhook: grants 5 credits exactly once even if delivered twice
    const topupEventId = `evt_topup_${user.id}`;
    createdEventIds.push(topupEventId);
    const payId = `pay_topup_${user.id}`;

    const topupEvent = {
      id: topupEventId,
      type: "payment.succeeded",
      created_at: new Date().toISOString(),
      organization_id: "org_test",
      data: {
        payment_id: payId,
        customer: { customer_id: custId },
        product_id: "prod_topup_5_int",
        status: "succeeded",
        amount: "19.00",
        currency: "USD",
        metadata: { user_id: String(user.id), kind: "topup" },
      },
    };

    assert.equal((await processBachsWebhookEvent(topupEvent)).status, "processed");
    assert.equal((await processBachsWebhookEvent(topupEvent)).status, "duplicate");

    const creditsWithTopup = await getCreditSummary(user.id);
    assert.equal(creditsWithTopup.monthlyRemaining, 30);
    assert.equal(creditsWithTopup.purchasedRemaining, 5);
    assert.equal(creditsWithTopup.totalAvailable, 35);

    // Monthly credits are consumed BEFORE top-up credits
    const biz = await createReadyBusiness(user.id);
    await db.transaction(async (tx) => {
      await lockUserBilling(tx, user.id);
      const [run] = await tx
        .insert(leadRuns)
        .values({ userId: user.id, businessId: biz.id, mode: "quick", trigger: "manual" })
        .returning();
      const { reservation } = await reserveCreditsForRun(tx, {
        userId: user.id,
        runId: run.id,
        mode: "quick",
      });
      assert.equal(reservation.fromMonthly, 1);
      assert.equal(reservation.fromTopup, 0);
    });

    // Simulate invoice.payment_failed -> past_due -> Day 7 restriction -> invoice.paid recovery
    const failEventId = `evt_fail_${user.id}`;
    createdEventIds.push(failEventId);
    await processBachsWebhookEvent({
      id: failEventId,
      type: "invoice.payment_failed",
      created_at: new Date().toISOString(),
      organization_id: "org_test",
      data: {
        invoice_id: `inv_fail_${user.id}`,
        subscription: { subscription_id: subId },
        customer: { customer_id: custId },
        total: "79.00",
        currency: "USD",
        attempt_count: 1,
      },
    });

    const pastDueEnt = await resolveUserEntitlements(user.id);
    assert.equal(pastDueEnt.subscriptionState, "past_due");
    assert.equal(pastDueEnt.paidFeaturesRestricted, false); // Day 0 still in grace

    // Backdate pastDueSince to Day 8 -> triggers paid feature restriction while preserving data
    const eightDaysAgo = new Date(Date.now() - 8 * 86_400_000);
    await db
      .update(users)
      .set({ pastDueSince: eightDaysAgo })
      .where(eq(users.id, user.id));
    await db
      .update(subscriptions)
      .set({ pastDueSince: eightDaysAgo })
      .where(eq(subscriptions.bachsSubscriptionId, subId));

    const restrictedEnt = await resolveUserEntitlements(user.id);
    assert.equal(restrictedEnt.paidFeaturesRestricted, true);
    assert.equal(restrictedEnt.effectivePlan, "free");

    // Invoice paid -> recovers subscription automatically!
    const paidEventId = `evt_paid_${user.id}`;
    createdEventIds.push(paidEventId);
    await processBachsWebhookEvent({
      id: paidEventId,
      type: "invoice.paid",
      created_at: new Date().toISOString(),
      organization_id: "org_test",
      data: {
        invoice_id: `inv_fail_${user.id}`,
        subscription: { subscription_id: subId },
        customer: { customer_id: custId },
        total: "79.00",
        currency: "USD",
      },
    });

    const recoveredEnt = await resolveUserEntitlements(user.id);
    assert.equal(recoveredEnt.subscriptionState, "active");
    assert.equal(recoveredEnt.paidFeaturesRestricted, false);
    assert.equal(recoveredEnt.effectivePlan, "growth");

    // Cancellation webhook -> returns account to Free while preserving purchased top-up credits
    const cancelEventId = `evt_sub_del_${user.id}`;
    createdEventIds.push(cancelEventId);
    await processBachsWebhookEvent({
      id: cancelEventId,
      type: "customer.subscription.deleted",
      created_at: new Date(Date.now() + 2000).toISOString(),
      organization_id: "org_test",
      data: {
        subscription_id: subId,
        customer: { customer_id: custId },
        product_id: "prod_growth_y_int",
        status: "canceled",
        cancel_at_period_end: false,
        metadata: { user_id: String(user.id) },
      },
    });

    const canceledEnt = await resolveUserEntitlements(user.id);
    assert.equal(canceledEnt.effectivePlan, "free");
    assert.equal(canceledEnt.subscriptionState, "canceled");
    const creditsAfterCancel = await getCreditSummary(user.id);
    assert.equal(creditsAfterCancel.purchasedRemaining, 5);
  });

  it("grants each credit pack at its own size and blocks an amount that matches no pack", async () => {
    process.env.BACHS_TOPUP_5_PRODUCT_ID = "prod_topup_5_pack";
    process.env.BACHS_TOPUP_15_PRODUCT_ID = "prod_topup_15_pack";
    process.env.BACHS_TOPUP_40_PRODUCT_ID = "prod_topup_40_pack";

    const user = await createSyntheticUser();
    const custId = `cust_pack_${user.id}`;

    const sprintEventId = `evt_topup_sprint_${user.id}`;
    createdEventIds.push(sprintEventId);
    const sprintEvent = {
      id: sprintEventId,
      type: "payment.succeeded",
      created_at: new Date().toISOString(),
      organization_id: "org_test",
      data: {
        payment_id: `pay_sprint_${user.id}`,
        customer: { customer_id: custId },
        product_id: "prod_topup_15_pack",
        status: "succeeded",
        amount: "49.00",
        currency: "USD",
        metadata: { user_id: String(user.id), kind: "topup" },
      },
    };

    // The Sprint product id resolves the pack server-side: 15 credits for $49,
    // granted exactly once even when Bachs delivers the event twice.
    assert.equal((await processBachsWebhookEvent(sprintEvent)).status, "processed");
    assert.equal((await processBachsWebhookEvent(sprintEvent)).status, "duplicate");
    let summary = await getCreditSummary(user.id);
    assert.equal(summary.purchasedRemaining, 15);

    // The Scale product grants 40 more; pack size never falls back to Boost.
    const scaleEventId = `evt_topup_scale_${user.id}`;
    createdEventIds.push(scaleEventId);
    assert.equal(
      (
        await processBachsWebhookEvent({
          id: scaleEventId,
          type: "payment.succeeded",
          created_at: new Date().toISOString(),
          organization_id: "org_test",
          data: {
            payment_id: `pay_scale_${user.id}`,
            customer: { customer_id: custId },
            product_id: "prod_topup_40_pack",
            status: "succeeded",
            amount: "119.00",
            currency: "USD",
            metadata: { user_id: String(user.id), kind: "topup" },
          },
        })
      ).status,
      "processed"
    );
    summary = await getCreditSummary(user.id);
    assert.equal(summary.purchasedRemaining, 55);

    // An amount that matches no configured pack price is refused outright:
    // no checkout session exists here, so the signed body is the only proof
    // of payment and $25 is not proof of any pack.
    const badEventId = `evt_topup_bad_${user.id}`;
    createdEventIds.push(badEventId);
    const blocked = await processBachsWebhookEvent({
      id: badEventId,
      type: "payment.succeeded",
      created_at: new Date().toISOString(),
      organization_id: "org_test",
      data: {
        payment_id: `pay_bad_${user.id}`,
        customer: { customer_id: custId },
        product_id: "prod_topup_40_pack",
        status: "succeeded",
        amount: "25.00",
        currency: "USD",
        metadata: { user_id: String(user.id), kind: "topup" },
      },
    });
    assert.equal(blocked.status, "processed");
    assert.match(blocked.reason ?? "", /verification/i);
    summary = await getCreditSummary(user.id);
    assert.equal(summary.purchasedRemaining, 55);
  });

  it("activates 7-day Growth trial, blocks repeat email aliases, and expires safely back to Free", async () => {
    const uid = randomUUID().slice(0, 6);
    const u1 = await createSyntheticUser({ email: `Founder.Test+${uid}@gmail.com` });
    const biz = await createReadyBusiness(u1.id);

    const { trial } = await startFreeGrowthTrial(u1.id);
    assert.equal(trial.creditsGranted, 10);

    const trialEnt = await resolveUserEntitlements(u1.id);
    assert.equal(trialEnt.effectivePlan, "growth");
    assert.equal(trialEnt.subscriptionState, "trialing");

    // Second account with normalized-identical Gmail alias is blocked from claiming another trial
    const u3 = await createSyntheticUser({ email: `foundertest+${uid}@googlemail.com` });
    await assert.rejects(() => startFreeGrowthTrial(u3.id), EntitlementError);

    // Expire u1 trial -> returns cleanly to Free, preserving business!
    await db
      .update(trials)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(trials.id, trial.id));

    const afterExpiry = await resolveUserEntitlements(u1.id);
    assert.equal(afterExpiry.effectivePlan, "free");
    assert.equal(afterExpiry.subscriptionState, "free");

    const [preservedBiz] = await db.select().from(businesses).where(eq(businesses.id, biz.id));
    assert.ok(preservedBiz);
  });

  it("enforces business limits, schedule frequencies, scheduled credit exhaustion, legacy Pro migration, and admin audit", async () => {
    // 1. Starter: weekly schedule allowed, daily rejected, business limit 1
    const starter = await createSyntheticUser({ plan: "starter", subscriptionState: "active" });
    const biz = await createReadyBusiness(starter.id);

    await assert.rejects(() => assertCanAddBusiness(starter.id), EntitlementError);
    await assert.rejects(
      () =>
        createSchedule(starter.id, {
          businessId: biz.id,
          mode: "quick",
          frequency: "daily",
          timeOfDay: "09:00",
          dayOfWeek: null,
          timezone: "UTC",
        }),
      ScheduleError
    );

    await createSchedule(starter.id, {
      businessId: biz.id,
      mode: "quick",
      frequency: "weekly",
      timeOfDay: "09:00",
      dayOfWeek: 1,
      timezone: "UTC",
    });

    const [sched] = await db
      .select()
      .from(leadSchedules)
      .where(eq(leadSchedules.userId, starter.id));
    assert.ok(sched);

    // Exhaust all 10 Starter credits via admin adjustment -> scheduled run must skip with skipped_quota!
    const admin = await createSyntheticUser({ role: "admin" });
    await adminAdjustCredits({
      adminUserId: admin.id,
      targetUserId: starter.id,
      delta: -10,
      bucket: "monthly",
      reason: "Test credit exhaustion for scheduled search enforcement",
    });

    const schedOutcome = await runScheduledSearch(sched.id, { source: "manual", userId: starter.id });
    assert.equal(schedOutcome.status, "skipped_quota");

    // Verify ledger audit entry exists
    const ledger = await db
      .select()
      .from(creditLedgerEntries)
      .where(eq(creditLedgerEntries.userId, starter.id));
    assert.ok(ledger.some((e) => e.entryType === "admin_deduct" && e.adminUserId === admin.id));

    // 2. Legacy Pro migration preserves annual commitment without silent downgrade
    const legacyPro = await createSyntheticUser({
      plan: "pro",
      subscriptionState: "active",
      billingInterval: "yearly",
      bachsSubscriptionId: `sub_legacy_${randomUUID().slice(0, 6)}`,
      bachsSubscriptionStatus: "active",
      bachsCurrentPeriodEnd: new Date(Date.now() + 180 * 86_400_000),
    });
    const mig = await migrateLegacyProUser(legacyPro.id, admin.id);
    assert.equal(mig.migrated, true);

    const migEnt = await resolveUserEntitlements(legacyPro.id);
    assert.equal(migEnt.effectivePlan, "pro");
    assert.equal(migEnt.limits.monthlyCredits, 40);

    // 3. Dunning sweep sends reminder at Day 4
    await runDunningSweep(new Date());
  });
});
