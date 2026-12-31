import "server-only";
import { randomUUID } from "node:crypto";
import { CronExpressionParser } from "cron-parser";
import { and, count, desc, eq, gte, ne } from "drizzle-orm";
import { z } from "zod";
import { businesses, db, leadScheduleDeliveries, leadSchedules, users, type LeadSchedule } from "@/db";
import { computersConfigured } from "@/lib/computer/client";
import { connectedPlatforms, getComputerRow } from "@/lib/computer/store";
import { syncCreditBalanceInTx } from "@/lib/credits";
import { resolveUserEntitlements, type PlanTransaction } from "@/lib/entitlements";
import { cloudhikeConfig, startLeadRun } from "@/lib/jobs/runner";
import { createLeadRun, getActiveRun } from "@/lib/leads";
import { canUseSchedules, lockLeadQuota, PLANS, type Plan } from "@/lib/plans";
import { DEEP_SEARCH_ENABLED } from "@/lib/plans-config";
import { scheduleSchema, type ScheduleInput } from "@/lib/schedule-schema";
import { createScheduleAlert } from "@/lib/notifications";

export class ScheduleError extends Error {}

type Undo = (tx: PlanTransaction) => Promise<unknown>;

const duplicateMessage = "This business already has a schedule at that time and frequency.";
const deepFallbackNotice = "No cloud computer with connected socials is available. Showing quick-search web results.";
const deepComingSoonNotice = "Deep search is coming soon. This schedule ran as a Quick search instead.";
const deepScheduleComingSoonMessage = "Deep search schedules are coming soon. Create this schedule with Quick search for now.";

function scheduleFields(input: ScheduleInput) {
  const [hour, minute] = input.timeOfDay.split(":").map(Number);
  const day = input.frequency === "weekly" ? input.dayOfWeek : input.frequency === "weekdays" ? "1-5" : "*";
  return { ...input, cron: `${minute} ${hour} * * ${day}` };
}

function nextRun(schedule: Pick<LeadSchedule, "cron" | "timezone" | "enabled">, currentDate = new Date()) {
  return schedule.enabled
    ? CronExpressionParser.parse(schedule.cron, { tz: schedule.timezone, currentDate }).next().toDate()
    : null;
}

const providerResponse = z.object({
  id: z.string().min(1).optional(),
  nextRunAt: z.iso.datetime({ offset: true }).nullish(),
});

async function cloudSchedule(method: "GET" | "POST" | "PATCH" | "DELETE", id?: string, body?: object) {
  const cloud = cloudhikeConfig();
  if (!cloud) throw new ScheduleError("Configure CloudHike Jobs and a public APP_URL to change this schedule.");
  try {
    const path = id ? `/schedules/${encodeURIComponent(id)}` : "/schedules";
    const response = await fetch(`${cloud.apiUrl}${path}`, {
      method,
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
      headers: { "content-type": "application/json", "x-api-key": cloud.apiKey },
      body: body ? JSON.stringify(body) : undefined,
    });
    if ((method === "GET" || method === "DELETE") && response.status === 404) return null;
    if (!response.ok) throw new Error(`CloudHike answered ${response.status}`);
    if (method === "DELETE") return null;
    const payload = response.status === 204 ? {} : providerResponse.parse(await response.json());
    const remoteId = payload.id ?? id;
    if (!remoteId) throw new Error("CloudHike returned no schedule id");
    return { id: remoteId, nextRunAt: payload.nextRunAt };
  } catch (error) {
    console.error("[schedules] CloudHike request failed", method, error);
    throw new ScheduleError("CloudHike could not save the schedule change. Try again in a moment.");
  }
}

function providerFields(schedule: Pick<LeadSchedule, "id" | "cron" | "timezone" | "enabled">) {
  const cloud = cloudhikeConfig();
  if (!cloud) throw new ScheduleError("Configure CloudHike Jobs and a public APP_URL for automatic scheduling.");
  return {
    name: `Lead search ${schedule.id}`,
    cron: schedule.cron,
    timezone: schedule.timezone,
    enabled: schedule.enabled,
    url: `${cloud.appUrl}/api/jobs/scheduled-run`,
    method: "POST",
    body: { scheduleId: schedule.id },
    callbackUrl: null,
  };
}

async function compensate(tx: PlanTransaction, undos: Undo[]) {
  for (const undo of undos.reverse()) {
    try {
      await undo(tx);
    } catch (error) {
      console.error("[schedules] CloudHike rollback failed", error);
    }
  }
  undos.length = 0;
}

/** Stage DB changes first, then sync CloudHike before committing. */
async function scheduleChange<T>(userId: number, change: (tx: PlanTransaction, undos: Undo[]) => Promise<T>) {
  const undos: Undo[] = [];
  try {
    const result = await db.transaction(async (tx) => {
      await lockLeadQuota(tx, userId);
      try {
        return { value: await tx.transaction((savepoint) => change(savepoint, undos)) };
      } catch (error) {
        // The savepoint has rolled back while the outer transaction still owns the account lock.
        await compensate(tx, undos);
        return { error };
      }
    });
    if ("error" in result) throw result.error;
    return result.value;
  } catch (error) {
    if (undos.length) {
      await db.transaction(async (tx) => {
        await lockLeadQuota(tx, userId);
        await compensate(tx, undos);
      }).catch((rollbackError) => console.error("[schedules] Could not coordinate rollback", rollbackError));
    }
    throw error;
  }
}

async function ownerEntitlements(tx: PlanTransaction, userId: number) {
  return resolveUserEntitlements(userId, tx);
}

async function requireSchedulesEnabled(tx: PlanTransaction, userId: number, frequency?: ScheduleInput["frequency"]) {
  const ent = await ownerEntitlements(tx, userId);
  if (ent.suspended) throw new ScheduleError("Your account is suspended.");
  if (ent.paidFeaturesRestricted) {
    throw new ScheduleError("Your subscription payment is past due. Update your payment method in Billing to use schedules.");
  }
  if (!ent.limits.features.recurringSchedules || !canUseSchedules(ent.effectivePlan)) {
    throw new ScheduleError("Recurring schedules require Starter, Growth, or Agency.");
  }
  if (frequency && !ent.limits.allowedScheduleFrequencies.includes(frequency)) {
    throw new ScheduleError(
      `${PLANS[ent.effectivePlan].name} supports ${ent.limits.allowedScheduleFrequencies.join(", ")} schedules only. Upgrade to Growth for daily or weekday schedules.`
    );
  }
  return ent;
}

async function requireActiveSlot(tx: PlanTransaction, userId: number, limit: number) {
  const [{ active }] = await tx.select({ active: count() }).from(leadSchedules)
    .where(and(eq(leadSchedules.userId, userId), eq(leadSchedules.enabled, true)));
  if (active >= limit) throw new ScheduleError(`You can have up to ${limit} enabled schedule${limit === 1 ? "" : "s"} on your current plan. Pause one or upgrade to continue.`);
}

async function ownedSchedule(tx: PlanTransaction, userId: number, id: string) {
  const [row] = await tx.select({ schedule: leadSchedules, businessStatus: businesses.status })
    .from(leadSchedules).innerJoin(businesses, eq(businesses.id, leadSchedules.businessId))
    .where(and(eq(leadSchedules.id, id), eq(leadSchedules.userId, userId), eq(businesses.userId, userId)));
  return row;
}

async function validateTarget(tx: PlanTransaction, userId: number, target: ReturnType<typeof scheduleFields>, id?: string) {
  const [business] = await tx.select({ id: businesses.id }).from(businesses).where(and(
    eq(businesses.id, target.businessId), eq(businesses.userId, userId), eq(businesses.status, "ready")
  ));
  if (!business) throw new ScheduleError("Choose a business that is ready to search.");
  const [duplicate] = await tx.select({ id: leadSchedules.id }).from(leadSchedules).where(and(
    eq(leadSchedules.businessId, target.businessId), eq(leadSchedules.cron, target.cron), id ? ne(leadSchedules.id, id) : undefined
  ));
  if (duplicate) throw new ScheduleError(duplicateMessage);
}

async function syncSchedule(tx: PlanTransaction, undos: Undo[], schedule: LeadSchedule, previous?: LeadSchedule) {
  const id = previous?.cloudhikeScheduleId;
  if (!id && !cloudhikeConfig() && process.env.NODE_ENV !== "production") return;
  const payload = providerFields(schedule);
  if (id && previous) undos.push(() => cloudSchedule("PATCH", id, providerFields(previous)));
  const remote = await cloudSchedule(id ? "PATCH" : "POST", id ?? undefined, payload);
  if (!remote) throw new ScheduleError("CloudHike did not return a schedule.");
  if (!id) undos.push(() => cloudSchedule("DELETE", remote.id));
  await tx.update(leadSchedules).set({
    cloudhikeScheduleId: remote.id,
    nextRunAt: schedule.enabled && remote.nextRunAt ? new Date(remote.nextRunAt) : nextRun(schedule),
  }).where(eq(leadSchedules.id, schedule.id));
}

export async function createSchedule(userId: number, input: ScheduleInput) {
  if (input.mode === "deep" && !DEEP_SEARCH_ENABLED) throw new ScheduleError(deepScheduleComingSoonMessage);
  const target = scheduleFields(scheduleSchema.parse(input));
  return scheduleChange(userId, async (tx, undos) => {
    const ent = await requireSchedulesEnabled(tx, userId, target.frequency);
    await requireActiveSlot(tx, userId, ent.limits.maxActiveSchedules);
    await validateTarget(tx, userId, target);
    const [schedule] = await tx.insert(leadSchedules).values({
      ...target, userId, nextRunAt: nextRun({ ...target, enabled: true }),
    }).returning();
    await syncSchedule(tx, undos, schedule);
  });
}

export async function updateSchedule(userId: number, id: string, input: ScheduleInput) {
  if (input.mode === "deep" && !DEEP_SEARCH_ENABLED) throw new ScheduleError(deepScheduleComingSoonMessage);
  const target = scheduleFields(scheduleSchema.parse(input));
  return scheduleChange(userId, async (tx, undos) => {
    await requireSchedulesEnabled(tx, userId, target.frequency);
    const owned = await ownedSchedule(tx, userId, id);
    if (!owned) throw new ScheduleError("Schedule not found.");
    const { schedule } = owned;
    await validateTarget(tx, userId, target, id);
    const [updated] = await tx.update(leadSchedules).set({
      ...target,
      nextRunAt: nextRun({ ...target, enabled: schedule.enabled }),
      ...(target.businessId !== schedule.businessId ? { lastRunId: null, lastRunAt: null, lastStatus: null, lastMessage: null } : {}),
    }).where(eq(leadSchedules.id, id)).returning();
    await syncSchedule(tx, undos, updated, schedule);
  });
}

async function setEnabled(tx: PlanTransaction, undos: Undo[], schedule: LeadSchedule, enabled: boolean) {
  const next = nextRun({ ...schedule, enabled });
  const id = schedule.cloudhikeScheduleId;
  await tx.update(leadSchedules).set({ enabled, nextRunAt: next }).where(eq(leadSchedules.id, schedule.id));
  if (id) {
    undos.push(() => cloudSchedule("PATCH", id, { enabled: schedule.enabled }));
    const remote = await cloudSchedule("PATCH", id, { enabled });
    if (enabled && remote?.nextRunAt) {
      await tx.update(leadSchedules).set({ nextRunAt: new Date(remote.nextRunAt) }).where(eq(leadSchedules.id, schedule.id));
    }
  } else if (enabled) {
    await syncSchedule(tx, undos, { ...schedule, enabled }, schedule);
  }
}

export async function toggleSchedule(userId: number, id: string, enabled: boolean) {
  return scheduleChange(userId, async (tx, undos) => {
    const owned = await ownedSchedule(tx, userId, id);
    if (!owned) throw new ScheduleError("Schedule not found.");
    const ent = await requireSchedulesEnabled(tx, userId, enabled ? owned.schedule.frequency : undefined);
    if (owned.schedule.enabled === enabled) return;
    if (enabled) {
      if (owned.businessStatus !== "ready") throw new ScheduleError("This business is unavailable.");
      await requireActiveSlot(tx, userId, ent.limits.maxActiveSchedules);
    }
    await setEnabled(tx, undos, owned.schedule, enabled);
  });
}

async function removeSchedule(tx: PlanTransaction, undos: Undo[], schedule: LeadSchedule) {
  const id = schedule.cloudhikeScheduleId;
  await tx.delete(leadSchedules).where(eq(leadSchedules.id, schedule.id));
  if (!id) return;
  let deleted = false;
  undos.push(async (rollback) => {
    const [restored] = await rollback.select().from(leadSchedules)
      .where(and(eq(leadSchedules.id, schedule.id), eq(leadSchedules.cloudhikeScheduleId, id)));
    if (!restored || (!deleted && await cloudSchedule("GET", id))) return;
    const remote = await cloudSchedule("POST", undefined, providerFields(restored));
    if (remote) await rollback.update(leadSchedules).set({
      cloudhikeScheduleId: remote.id,
      nextRunAt: restored.enabled && remote.nextRunAt ? new Date(remote.nextRunAt) : nextRun(restored),
    }).where(eq(leadSchedules.id, restored.id));
  });
  await cloudSchedule("DELETE", id);
  deleted = true;
}

export async function deleteSchedule(userId: number, id: string) {
  return scheduleChange(userId, async (tx, undos) => {
    const owned = await ownedSchedule(tx, userId, id);
    if (!owned) throw new ScheduleError("Schedule not found.");
    await removeSchedule(tx, undos, owned.schedule);
  });
}

export async function discardOwnedBusiness(userId: number, businessId: string) {
  return scheduleChange(userId, async (tx, undos) => {
    const [owned] = await tx.select({ id: businesses.id }).from(businesses)
      .where(and(eq(businesses.id, businessId), eq(businesses.userId, userId)));
    if (!owned) return;
    const active = await getActiveRun(businessId, tx);
    if (active) throw new ScheduleError("Stop the active lead search before deleting this business.");
    const schedules = await tx.select().from(leadSchedules)
      .where(and(eq(leadSchedules.businessId, businessId), eq(leadSchedules.userId, userId)));
    for (const schedule of schedules) await removeSchedule(tx, undos, schedule);
    await tx.delete(businesses).where(eq(businesses.id, businessId));
  });
}

export async function setUserPlan(userId: number, plan: Plan) {
  return scheduleChange(userId, async (tx, undos) => {
    await applyPlanInTransaction(tx, undos, userId, plan);
  });
}

async function applyPlanInTransaction(tx: PlanTransaction, undos: Undo[], userId: number, plan: Plan) {
  const ent = await ownerEntitlements(tx, userId);
  if (ent.rawPlan === plan) return;
  await tx.update(users).set({
    plan,
    subscriptionState: plan === "free" ? "free" : "active",
    planUpdatedAt: new Date(),
  }).where(eq(users.id, userId));
  await syncCreditBalanceInTx(tx, userId, new Date());
  const maxSchedules = PLANS[plan].maxActiveSchedules;
  const enabled = await tx.select().from(leadSchedules)
    .where(and(eq(leadSchedules.userId, userId), eq(leadSchedules.enabled, true)));
  const toPause = enabled.slice(maxSchedules);
  if (!toPause.length) return;
  const outcomes = await Promise.allSettled(toPause.map((schedule) => setEnabled(tx, undos, schedule, false)));
  const failure = outcomes.find((outcome) => outcome.status === "rejected");
  if (failure) throw failure.reason;
}

export function planToggleAllowed() {
  return process.env.NODE_ENV !== "production" || process.env.ALLOW_PLAN_TOGGLE === "true";
}

export async function listSchedules(userId: number) {
  return db.select({
    id: leadSchedules.id, businessId: leadSchedules.businessId, businessName: businesses.name,
    mode: leadSchedules.mode, frequency: leadSchedules.frequency, timeOfDay: leadSchedules.timeOfDay,
    dayOfWeek: leadSchedules.dayOfWeek, timezone: leadSchedules.timezone, enabled: leadSchedules.enabled,
    lastRunId: leadSchedules.lastRunId, lastRunAt: leadSchedules.lastRunAt, lastStatus: leadSchedules.lastStatus,
    lastMessage: leadSchedules.lastMessage, nextRunAt: leadSchedules.nextRunAt,
  }).from(leadSchedules).innerJoin(businesses, eq(businesses.id, leadSchedules.businessId))
    .where(and(eq(leadSchedules.userId, userId), eq(businesses.userId, userId)))
    .orderBy(desc(leadSchedules.createdAt));
}

export type ScheduleListItem = Awaited<ReturnType<typeof listSchedules>>[number];
type RunRequest = { source: "manual"; userId: number } | { source: "cloud"; deliveryId: string | null };

async function recordDelivery(tx: PlanTransaction, scheduleId: string, deliveryId: string | null, now: Date) {
  // Also guard the signed body against replay with a missing or changed, unsigned run-ID header.
  const [recent] = await tx.select({ id: leadScheduleDeliveries.id }).from(leadScheduleDeliveries)
    .where(and(eq(leadScheduleDeliveries.scheduleId, scheduleId),
      gte(leadScheduleDeliveries.receivedAt, new Date(now.getTime() - 5 * 60_000)))).limit(1);
  if (recent) return false;
  const [recorded] = await tx.insert(leadScheduleDeliveries)
    .values({ id: deliveryId ? `cloud:${deliveryId}` : `local:${randomUUID()}`, scheduleId, receivedAt: now })
    .onConflictDoNothing().returning({ id: leadScheduleDeliveries.id });
  return !!recorded;
}

export async function runScheduledSearch(id: string, request: RunRequest) {
  const manuallyRequested = request.source === "manual";
  const userId = manuallyRequested ? request.userId : (
    await db.select({ userId: leadSchedules.userId }).from(leadSchedules).where(eq(leadSchedules.id, id))
  )[0]?.userId;
  if (!userId) return { status: "ignored" } as const;

  let remoteToPurge: string | null = null;
  const outcome = await scheduleChange(userId, async (tx, undos) => {
    const owned = await ownedSchedule(tx, userId, id);
    if (manuallyRequested) await requireSchedulesEnabled(tx, userId, owned?.schedule.frequency);
    if (!owned || (!owned.schedule.enabled && !manuallyRequested)) {
      // Locally revoked but possibly still registered remotely: purge the
      // CloudHike copy best-effort after the transaction (below).
      if (owned?.schedule.cloudhikeScheduleId) remoteToPurge = owned.schedule.cloudhikeScheduleId;
      return { status: "ignored" } as const;
    }
    const { schedule, businessStatus } = owned;
    const now = new Date();
    if (!manuallyRequested && !(await recordDelivery(tx, id, request.deliveryId, now))) return { status: "ignored" } as const;

    async function record(status: NonNullable<LeadSchedule["lastStatus"]>, message: string | null, runId?: string) {
      await tx.update(leadSchedules).set({
        lastStatus: status, lastMessage: message, lastRunAt: now, lastRunId: runId ?? null,
        nextRunAt: nextRun(schedule, now),
      }).where(eq(leadSchedules.id, id));
      return { status, message, runId };
    }

    const ent = await ownerEntitlements(tx, userId);
    if (!ent.limits.features.recurringSchedules || ent.paidFeaturesRestricted || ent.suspended) {
      const reason = ent.paidFeaturesRestricted
        ? "This schedule was paused because the subscription payment is past due."
        : "This schedule was paused because recurring schedules are not active on your current plan.";
      const result = await record("failed", reason);
      await setEnabled(tx, undos, schedule, false);
      return result;
    }
    if (!ent.limits.allowedScheduleFrequencies.includes(schedule.frequency)) {
      const result = await record("failed", `Paused: ${PLANS[ent.effectivePlan].name} allows ${ent.limits.allowedScheduleFrequencies.join(", ")} schedules only.`);
      await setEnabled(tx, undos, schedule, false);
      return result;
    }
    // Defence in depth against excess enabled schedules after a downgrade
    // (e.g. prepaid branch): only the oldest maxActiveSchedules may fire.
    const enabledSchedules = await tx.select({ id: leadSchedules.id }).from(leadSchedules)
      .where(and(eq(leadSchedules.userId, userId), eq(leadSchedules.enabled, true)))
      .orderBy(leadSchedules.createdAt);
    const enabledIndex = enabledSchedules.findIndex((s) => s.id === id);
    if (enabledIndex >= ent.limits.maxActiveSchedules) {
      const result = await record("failed", `Paused: ${PLANS[ent.effectivePlan].name} allows up to ${ent.limits.maxActiveSchedules} active schedule${ent.limits.maxActiveSchedules === 1 ? "" : "s"}.`);
      await setEnabled(tx, undos, schedule, false);
      return result;
    }
    if (businessStatus !== "ready") return record("failed", "This business is unavailable.");
    const active = await getActiveRun(schedule.businessId, tx);
    if (active) return record("skipped_active", "A search is already running for this business.", active.id);

    const deepPaused = schedule.mode === "deep" && !DEEP_SEARCH_ENABLED;
    const useQuickFallback = schedule.mode === "deep" && (
      deepPaused || !computersConfigured() || !(await getComputerRow(userId, tx)) || !(await connectedPlatforms(userId, tx)).length
    );
    const fallbackNotice = deepPaused ? deepComingSoonNotice : deepFallbackNotice;
    const result = await createLeadRun({
      userId, businessId: schedule.businessId, trigger: "schedule", scheduleId: id,
      mode: useQuickFallback ? "quick" : schedule.mode,
      notice: useQuickFallback ? fallbackNotice : undefined,
    }, tx);
    if (result.kind === "quota") return record("skipped_quota", result.message ?? "Search credits exhausted. Scheduled search skipped.");
    if (result.kind === "forbidden") return record("failed", result.reason ?? "This schedule cannot run on the current plan.");
    if (result.kind === "active") return record("skipped_active", "A search is already running for this business.", result.runId);
    if (result.kind !== "created") return record("failed", "This schedule is unavailable.");
    return record("started", useQuickFallback ? fallbackNotice : null, result.runId);
  });

  if (remoteToPurge) {
    await cloudSchedule("DELETE", remoteToPurge).catch(() => {});
  }

  if (outcome.status === "started" && outcome.runId) {
    try {
      await startLeadRun(outcome.runId);
    } catch (error) {
      console.error("[schedules] Lead run could not start", error);
      const message = "The lead agent could not start.";
      await db.update(leadSchedules).set({ lastStatus: "failed", lastMessage: message })
        .where(and(eq(leadSchedules.id, id), eq(leadSchedules.lastRunId, outcome.runId), eq(leadSchedules.lastStatus, "started")));
      await createScheduleAlert(userId, id, message).catch((e) => console.error("[notifications] Could not create schedule alert:", e));
      return { ...outcome, status: "failed" as const, message };
    }
  }
  if (outcome.status !== "started" && outcome.status !== "ignored" && outcome.message) {
    await createScheduleAlert(userId, id, outcome.message).catch((e) => console.error("[notifications] Could not create schedule alert:", e));
  }
  return outcome;
}
