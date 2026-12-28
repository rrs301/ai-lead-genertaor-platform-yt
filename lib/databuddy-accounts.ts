import "server-only";
import { createHmac } from "node:crypto";
import { Databuddy } from "@databuddy/sdk/node";
import { eq } from "drizzle-orm";
import { bachsWebhookEvents, db, users, workspaces } from "@/db";
import { getAuthoritativePlanPrice, type PaidPlanSlug } from "@/lib/billing/bachs";

/** The website the Accounts page belongs to — same ID the browser sends. */
const WEBSITE_ID = "67974b8e-bf54-43ed-bccc-4d25663b13e1";

/** Subscription states where an amount is (or stays) collected; they carry MRR. */
const REVENUE_STATES = new Set(["active", "past_due", "payment_failed", "canceling"]);

let client: Databuddy | null | undefined;

function getClient(): Databuddy | null {
  if (client !== undefined) return client;
  const apiKey = process.env.DATABUDDY_API_KEY?.trim();
  client = apiKey ? new Databuddy({ apiKey, websiteId: WEBSITE_ID }) : null;
  return client;
}

/**
 * Server-only account traits for Databuddy's Accounts page.
 *
 * The browser may send display traits (name, membership) but never billing
 * or dates, so `billing_plan`, `billing_status`, `billing_mrr`,
 * `billing_currency` and `created_at` are posted from here with the API
 * key. Everything is best effort: failures are logged and never thrown, so
 * a webhook is still acknowledged and a request still renders. Nothing runs
 * outside production, so local dev and the test suite never post test
 * accounts to the real dashboard.
 */
export async function syncWorkspaceAccount(workspaceId: string): Promise<void> {
  if (process.env.NODE_ENV !== "production") return;
  try {
    const databuddy = getClient();
    if (!databuddy) return;
    const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1);
    if (!workspace) return;
    // The workspace owner holds the subscription: entitlements and billing
    // are resolved from `ownerUserId` everywhere in this app.
    const [owner] = await db.select().from(users).where(eq(users.id, workspace.ownerUserId)).limit(1);
    if (!owner) return;

    // MRR is the plan's recurring price in its billing currency. A free plan
    // and a trial carry none; `null` clears a value left by an earlier
    // subscription so a churned account stops counting as revenue.
    let billingMrr: number | null = null;
    let billingCurrency: string | null = null;
    if (owner.plan !== "free" && REVENUE_STATES.has(owner.subscriptionState)) {
      const cadence = owner.billingInterval === "yearly" ? "yearly" : "monthly";
      const price = await getAuthoritativePlanPrice(owner.plan as PaidPlanSlug, cadence);
      const monthlyCents = cadence === "monthly" ? price.amountCents : price.amountCents / 12;
      billingMrr = Math.round(monthlyCents) / 100;
      billingCurrency = price.currency;
    }

    await databuddy.group({
      groupType: "workspace",
      groupKey: workspace.id,
      traits: {
        name: workspace.name,
        created_at: workspace.createdAt,
        billing_plan: owner.plan,
        billing_status: owner.subscriptionState,
        billing_mrr: billingMrr,
        billing_currency: billingCurrency,
      },
    });
  } catch (error) {
    console.error("[analytics] Workspace account sync failed:", error instanceof Error ? error.message : error);
  }
}

/** Sync every workspace this user owns (the owner's row carries billing). */
export async function syncWorkspaceAccountForUser(userId: number): Promise<void> {
  if (process.env.NODE_ENV !== "production") return;
  try {
    const owned = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.ownerUserId, userId));
    for (const workspace of owned) await syncWorkspaceAccount(workspace.id);
  } catch (error) {
    console.error("[analytics] Workspace account sync failed:", error instanceof Error ? error.message : error);
  }
}

/** Throttle for the visit-triggered catch-all sync below. */
const userSyncedAt = new Map<number, number>();
const USER_SYNC_INTERVAL_MS = 10 * 60_000;

/**
 * Catch-all for plan changes that never touch a webhook — trial expiry,
 * admin entitlement edits, reconcile — so the Accounts page still updates
 * when the owner next opens the app. At most one sync per user per 10
 * minutes, per server instance.
 */
export async function syncWorkspaceAccountForUserThrottled(userId: number): Promise<void> {
  const now = Date.now();
  if (now - (userSyncedAt.get(userId) ?? 0) < USER_SYNC_INTERVAL_MS) return;
  userSyncedAt.set(userId, now);
  await syncWorkspaceAccountForUser(userId);
}

/**
 * Lowercase hex HMAC-SHA256 of the user ID with the website's identify
 * secret, exactly what verified identify expects. Returns null while the
 * secret is unset, so the client simply omits `signature` and identify
 * runs unsigned — correct while the dashboard switch is off, and ready the
 * moment it is turned on.
 */
export function identifySignature(userId: string): string | null {
  const secret = process.env.DATABUDDY_IDENTIFY_SECRET?.trim();
  if (!secret) return null;
  return createHmac("sha256", secret).update(userId).digest("hex");
}

/**
 * Sync the account touched by a Bachs webhook. Handlers record the user
 * they resolved on the event row (`relatedUserId`) as they work, so one
 * read covers subscription, invoice, payment and checkout events alike.
 */
export async function syncWorkspaceAccountForWebhookEvent(eventId: string): Promise<void> {
  if (process.env.NODE_ENV !== "production") return;
  try {
    const [row] = await db
      .select({ userId: bachsWebhookEvents.relatedUserId })
      .from(bachsWebhookEvents)
      .where(eq(bachsWebhookEvents.id, eventId))
      .limit(1);
    if (row?.userId) await syncWorkspaceAccountForUser(row.userId);
  } catch (error) {
    console.error("[analytics] Workspace account sync failed:", error instanceof Error ? error.message : error);
  }
}
