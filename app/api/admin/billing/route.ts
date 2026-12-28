import type { WebhookEvent } from "@bachs/sdk";
import { eq } from "drizzle-orm";
import { after, NextResponse } from "next/server";
import { z } from "zod";
import {
  adminAuditLogs,
  bachsWebhookEvents,
  db,
  subscriptionEntitlementHistory,
  users,
} from "@/db";
import { isSameOriginRequest } from "@/lib/billing/bachs";
import { migrateLegacyProUser } from "@/lib/billing/migration";
import {
  processBachsWebhookEvent,
  reconcileUserSubscription,
} from "@/lib/billing/subscriptions";
import { getDbUser } from "@/lib/businesses";
import { adminAdjustCredits, lockUserBilling, syncCreditBalanceInTx } from "@/lib/credits";
import { syncWorkspaceAccountForUser, syncWorkspaceAccountForWebhookEvent } from "@/lib/databuddy-accounts";
import { isAdminUser, pauseSchedulesAboveLimit } from "@/lib/entitlements";
import { enforceRateLimit } from "@/lib/rate-limit";
import { PLAN_CATALOG, type Plan, type SubscriptionState } from "@/lib/plans-config";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("adjust_credits"),
    targetUserId: z.number().int().positive(),
    delta: z.number().int().refine((n) => n !== 0 && Math.abs(n) <= 500, "Delta must be non-zero (-500..500)."),
    bucket: z.enum(["monthly", "topup"]),
    reason: z.string().trim().min(5, "Audit reason must be at least 5 characters.").max(300),
  }),
  z.object({
    action: z.literal("set_entitlement"),
    targetUserId: z.number().int().positive(),
    plan: z.enum(["free", "starter", "growth", "agency", "pro"]),
    subscriptionState: z.enum([
      "free",
      "trialing",
      "active",
      "past_due",
      "payment_failed",
      "canceling",
      "canceled",
      "expired",
      "suspended",
    ]),
    reason: z.string().trim().min(5).max(300),
  }),
  z.object({
    action: z.literal("toggle_suspend"),
    targetUserId: z.number().int().positive(),
    suspend: z.boolean(),
    reason: z.string().trim().min(5).max(300),
  }),
  z.object({
    action: z.literal("reconcile_user"),
    targetUserId: z.number().int().positive(),
    reason: z.string().trim().min(3).max(300),
  }),
  z.object({
    action: z.literal("replay_webhook"),
    eventId: z.string().trim().min(1),
    reason: z.string().trim().min(3).max(300),
  }),
  z.object({
    action: z.literal("migrate_legacy_pro"),
    targetUserId: z.number().int().positive(),
    reason: z.string().trim().min(3).max(300),
  }),
]);

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const admin = await getDbUser();
  if (!admin) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (!isAdminUser(admin)) {
    return NextResponse.json({ error: "Administrator privileges required." }, { status: 403 });
  }

  // Administrator billing actions change entitlements and credits.
  const throttled = await enforceRateLimit("adminBilling", request, [admin.id]);
  if (throttled) return throttled;

  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid admin billing request." },
      { status: 400 }
    );
  }

  const data = parsed.data;

  try {
    if (data.action === "adjust_credits") {
      const updated = await adminAdjustCredits({
        adminUserId: admin.id,
        targetUserId: data.targetUserId,
        delta: data.delta,
        bucket: data.bucket,
        reason: data.reason,
      });
      await db.insert(adminAuditLogs).values({
        adminUserId: admin.id,
        targetUserId: data.targetUserId,
        action: "adjust_credits",
        reason: data.reason,
        afterState: {
          delta: data.delta,
          bucket: data.bucket,
          monthlyRemaining: updated.monthlyCreditsRemaining,
          purchasedRemaining: updated.purchasedCreditsRemaining,
        },
      });
      return NextResponse.json({ ok: true, message: "Credit balance adjusted and logged." });
    }

    if (data.action === "set_entitlement") {
      await db.transaction(async (tx) => {
        await lockUserBilling(tx, data.targetUserId);
        const [target] = await tx.select().from(users).where(eq(users.id, data.targetUserId)).limit(1);
        if (!target) throw new Error("Target user not found.");

        const prevPlan = target.plan;
        const prevState = target.subscriptionState;
        const now = new Date();
        const isSuspended = data.subscriptionState === "suspended";

        await tx
          .update(users)
          .set({
            plan: data.plan as Plan,
            subscriptionState: data.subscriptionState as SubscriptionState,
            planUpdatedAt: now,
            suspendedAt: isSuspended ? now : null,
            suspendedReason: isSuspended ? data.reason : null,
          })
          .where(eq(users.id, target.id));

        await syncCreditBalanceInTx(tx, target.id, now);
        await pauseSchedulesAboveLimit(target.id, PLAN_CATALOG[data.plan].maxActiveSchedules, tx);

        await tx.insert(subscriptionEntitlementHistory).values({
          userId: target.id,
          previousPlan: prevPlan,
          newPlan: data.plan,
          previousState: prevState,
          newState: data.subscriptionState,
          source: "admin",
          actorUserId: admin.id,
          reason: data.reason,
        });

        await tx.insert(adminAuditLogs).values({
          adminUserId: admin.id,
          targetUserId: target.id,
          action: "set_entitlement",
          reason: data.reason,
          beforeState: { plan: prevPlan, subscriptionState: prevState },
          afterState: { plan: data.plan, subscriptionState: data.subscriptionState },
        });
      });
      after(() => syncWorkspaceAccountForUser(data.targetUserId));
      return NextResponse.json({ ok: true, message: "Entitlement updated and audited." });
    }

    if (data.action === "toggle_suspend") {
      await db.transaction(async (tx) => {
        await lockUserBilling(tx, data.targetUserId);
        const [target] = await tx.select().from(users).where(eq(users.id, data.targetUserId)).limit(1);
        if (!target) throw new Error("Target user not found.");
        const now = new Date();
        const nextState: SubscriptionState = data.suspend
          ? "suspended"
          : target.bachsSubscriptionId
            ? "active"
            : "free";

        await tx
          .update(users)
          .set({
            suspendedAt: data.suspend ? now : null,
            suspendedReason: data.suspend ? data.reason : null,
            subscriptionState: nextState,
          })
          .where(eq(users.id, target.id));

        if (data.suspend) {
          await pauseSchedulesAboveLimit(target.id, 0, tx);
        }

        await tx.insert(subscriptionEntitlementHistory).values({
          userId: target.id,
          previousPlan: target.plan,
          newPlan: data.suspend ? "free" : target.plan,
          previousState: target.subscriptionState,
          newState: nextState,
          source: "admin",
          actorUserId: admin.id,
          reason: data.reason,
        });

        await tx.insert(adminAuditLogs).values({
          adminUserId: admin.id,
          targetUserId: target.id,
          action: data.suspend ? "suspend_account" : "unsuspend_account",
          reason: data.reason,
          beforeState: { suspended: Boolean(target.suspendedAt), subscriptionState: target.subscriptionState },
          afterState: { suspended: data.suspend, subscriptionState: nextState },
        });
      });
      after(() => syncWorkspaceAccountForUser(data.targetUserId));
      return NextResponse.json({
        ok: true,
        message: data.suspend ? "Account suspended." : "Account suspension lifted.",
      });
    }

    if (data.action === "reconcile_user") {
      const res = await reconcileUserSubscription(data.targetUserId, {
        source: "admin",
        adminUserId: admin.id,
      });
      await db.insert(adminAuditLogs).values({
        adminUserId: admin.id,
        targetUserId: data.targetUserId,
        action: "reconcile_subscription",
        reason: data.reason,
        afterState: res,
      });
      after(() => syncWorkspaceAccountForUser(data.targetUserId));
      return NextResponse.json({ ok: res.ok, message: res.message }, { status: res.ok ? 200 : 503 });
    }

    if (data.action === "replay_webhook") {
      const [ev] = await db
        .select()
        .from(bachsWebhookEvents)
        .where(eq(bachsWebhookEvents.id, data.eventId))
        .limit(1);
      if (!ev || !ev.payload) {
        return NextResponse.json({ error: "Webhook event payload not found." }, { status: 404 });
      }
      const event: WebhookEvent = {
        id: ev.id,
        type: ev.type,
        created_at: ev.eventCreatedAt.toISOString(),
        organization_id: "replay",
        data: ev.payload,
      };
      const result = await processBachsWebhookEvent(event, { isReplay: true });
      await db.insert(adminAuditLogs).values({
        adminUserId: admin.id,
        targetUserId: ev.relatedUserId,
        action: "replay_webhook",
        reason: data.reason,
        afterState: { eventId: ev.id, result },
      });
      after(() => syncWorkspaceAccountForWebhookEvent(data.eventId));
      return NextResponse.json({ ok: true, message: `Webhook replayed (${result.status}).` });
    }

    if (data.action === "migrate_legacy_pro") {
      const res = await migrateLegacyProUser(data.targetUserId, admin.id);
      await db.insert(adminAuditLogs).values({
        adminUserId: admin.id,
        targetUserId: data.targetUserId,
        action: "migrate_legacy_pro",
        reason: data.reason,
        afterState: res,
      });
      after(() => syncWorkspaceAccountForUser(data.targetUserId));
      return NextResponse.json({ ok: true, message: res.outcome });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("[admin/billing] Action failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Admin action failed." },
      { status: 500 }
    );
  }
}
