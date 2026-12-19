import "server-only";
import { and, desc, eq, lte, ne } from "drizzle-orm";
import { db, deadLetters, leadRuns } from "@/db";
import type { LeadRunMode } from "@/db/schema";
import { CircuitOpenError, isTransient } from "@/lib/resilience";

/**
 * Dead letters + automatic replay for dependency-caused lead-run failures
 * (Phase 4 of the resilience plan).
 *
 * Flow: a run that fails because an outbound dependency was down (breaker open,
 * exhausted retries, watchdog timeout) is parked here with exponential backoff.
 * A lazy sweep — triggered from the same read paths that already expire stale
 * runs (getLatestRun/getActiveRun) — replays it as a *new* run through the
 * normal createLeadRun path, so quota, entitlements and credit reservations all
 * behave exactly as if the user had clicked Run again. Three strikes: after
 * max_attempts dispatches (or a quota/plan refusal, or a user Stop) the entry
 * is abandoned and the failure simply stands.
 *
 * Design notes:
 *  - Backoff [2min, 10min, 30min] between strikes; 20min after a dispatch,
 *    long enough for the replay run to finish (runs also self-expire at 7min).
 *  - Reentrancy guard: the default createRun path re-enters getActiveRun,
 *    which triggers the sweep again — nested sweeps must no-op.
 *  - Everything here swallows its own errors: dead letters must never break the
 *    failure path or the page that triggered the sweep.
 */

/** Delay before strike 1, 2, 3 — also what a repeated failure pushes out. */
const BACKOFF_MS = [2 * 60_000, 10 * 60_000, 30 * 60_000];
const MAX_ATTEMPTS = 3;
/** After dispatching a replay, wait this long before judging its outcome. */
const OUTCOME_WAIT_MS = 20 * 60_000;
/** A run is already in flight for this business — check back later. */
const DEFER_MS = 5 * 60_000;

/** True when a run failure was caused by an outbound dependency (worth auto-replaying). */
export function isReplayableFailure(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: string }).name;
  if (name === "AbortError") return false; // user pressed Stop — never resurrect
  if (err instanceof CircuitOpenError) return true; // breaker fail-fast fired
  return isTransient(err); // exhausted retries / watchdog timeout / socket fault
}

function describe(err: unknown): string {
  const message = err instanceof Error ? err.message || err.name : String(err);
  return message.slice(0, 500);
}

export type ReplayTarget = { userId: number; businessId: string; mode: LeadRunMode; evergreen: boolean };

/**
 * Park a dependency-caused failure so sweepDeadLetters can replay it.
 * Never throws: this runs inside the failure path of an already-failed run.
 */
export async function enqueueRunReplay(params: { runId: string; target: ReplayTarget; error: unknown }): Promise<void> {
  try {
    const { userId, businessId, mode, evergreen } = params.target;
    const lastError = describe(params.error);
    const [existing] = await db
      .select()
      .from(deadLetters)
      .where(and(eq(deadLetters.businessId, businessId), eq(deadLetters.mode, mode), ne(deadLetters.status, "abandoned")))
      .limit(1);

    const now = Date.now();
    if (existing) {
      // A "replayed" row means the previous outage resolved — this is a new one,
      // so the strike counter starts over.
      const attempts = existing.status === "replayed" ? 0 : existing.attempts;
      if (attempts >= existing.maxAttempts) {
        await db
          .update(deadLetters)
          .set({ status: "abandoned", lastError, updatedAt: new Date() })
          .where(eq(deadLetters.id, existing.id));
        console.warn(`[dead-letter] run ${params.runId} failed again after ${attempts} replays; giving up on business ${businessId}`);
        return;
      }
      // Keep the obligation owed; never pull the due time earlier than the
      // backoff matching the strikes already spent.
      const due = new Date(now + BACKOFF_MS[Math.min(attempts, BACKOFF_MS.length - 1)]);
      const nextAttemptAt = due > existing.nextAttemptAt ? due : existing.nextAttemptAt;
      await db
        .update(deadLetters)
        .set({ status: "pending", attempts, runId: params.runId, lastError, nextAttemptAt, updatedAt: new Date() })
        .where(eq(deadLetters.id, existing.id));
      console.warn(`[dead-letter] run ${params.runId} failed on a dependency again; replay ${attempts}/${existing.maxAttempts} owed for business ${businessId}`);
      return;
    }

    await db.insert(deadLetters).values({
      runId: params.runId,
      userId,
      businessId,
      mode,
      evergreen,
      lastError,
      maxAttempts: MAX_ATTEMPTS,
      nextAttemptAt: new Date(now + BACKOFF_MS[0]),
    });
    console.warn(`[dead-letter] run ${params.runId} parked for replay in ${BACKOFF_MS[0] / 1000}s (${lastError})`);
  } catch (e) {
    console.error("[dead-letter] enqueue failed:", e);
  }
}

export type SweepDeps = {
  /** Create the replay run. Defaults to createLeadRun (quota/plan-checked, credits reserved). */
  createRun?: (target: ReplayTarget) => Promise<{ kind: string; runId?: string }>;
  /** Start the replay run. Defaults to startLeadRun scheduled after the response. */
  dispatch?: (runId: string) => Promise<unknown>;
  limit?: number;
};

let sweeping = false;

/**
 * Replay due dead letters. Returns what it did; never throws.
 * Safe to call on any read path — a no-op when nothing is due.
 */
export async function sweepDeadLetters(deps: SweepDeps = {}): Promise<{ replayed: number; deferred: number; abandoned: number }> {
  const stats = { replayed: 0, deferred: 0, abandoned: 0 };
  if (sweeping) return stats; // reentrancy guard (default createRun re-enters getActiveRun)
  sweeping = true;
  try {
    const due = await db
      .select()
      .from(deadLetters)
      .where(and(eq(deadLetters.status, "pending"), lte(deadLetters.nextAttemptAt, new Date())))
      .orderBy(deadLetters.nextAttemptAt)
      .limit(deps.limit ?? 5);
    if (!due.length) return stats;

    const createRun = deps.createRun ?? defaultCreateRun;
    const dispatch = deps.dispatch ?? defaultDispatch;

    for (const row of due) {
      const defer = async () => {
        await db
          .update(deadLetters)
          .set({ nextAttemptAt: new Date(Date.now() + DEFER_MS), updatedAt: new Date() })
          .where(eq(deadLetters.id, row.id));
        stats.deferred++;
      };
      const finish = async (status: "replayed" | "abandoned", lastError?: string) => {
        await db
          .update(deadLetters)
          .set({ status, ...(lastError ? { lastError } : {}), updatedAt: new Date() })
          .where(eq(deadLetters.id, row.id));
        if (status === "abandoned") stats.abandoned++;
      };

      // Judge the newest run for this business: it decides whether the
      // obligation is still open, already met, or should be respected as a stop.
      const [latest] = await db
        .select({ status: leadRuns.status, stopRequested: leadRuns.stopRequested })
        .from(leadRuns)
        .where(eq(leadRuns.businessId, row.businessId))
        .orderBy(desc(leadRuns.createdAt))
        .limit(1);

      if (latest && (latest.status === "queued" || latest.status === "running")) {
        await defer();
        continue;
      }
      if (latest?.status === "succeeded") {
        // Dependency recovered (or the user's own rerun worked) — obligation met.
        await finish("replayed");
        continue;
      }
      if (latest?.status === "failed" && latest.stopRequested) {
        await finish("abandoned", "User stopped the replayed run.");
        continue;
      }

      try {
        const result = await createRun({ userId: row.userId, businessId: row.businessId, mode: row.mode, evergreen: row.evergreen });
        if (result.kind === "created" && result.runId) {
          // Record the strike BEFORE dispatching so a crash mid-dispatch still counts.
          await db
            .update(deadLetters)
            .set({ attempts: row.attempts + 1, nextAttemptAt: new Date(Date.now() + OUTCOME_WAIT_MS), updatedAt: new Date() })
            .where(eq(deadLetters.id, row.id));
          await dispatch(result.runId);
          stats.replayed++;
          console.warn(`[dead-letter] replaying business ${row.businessId} as run ${result.runId} (attempt ${row.attempts + 1}/${row.maxAttempts})`);
        } else if (result.kind === "active") {
          await defer();
        } else {
          // quota / plan / unavailable — replaying would be unfair or impossible.
          await finish("abandoned", `Replay refused (${result.kind}).`);
        }
      } catch (err) {
        const attempts = row.attempts + 1;
        const abandoned = attempts >= row.maxAttempts;
        await db
          .update(deadLetters)
          .set({
            status: abandoned ? "abandoned" : "pending",
            attempts,
            lastError: describe(err),
            nextAttemptAt: new Date(Date.now() + BACKOFF_MS[Math.min(attempts, BACKOFF_MS.length - 1)]),
            updatedAt: new Date(),
          })
          .where(eq(deadLetters.id, row.id));
        if (abandoned) stats.abandoned++;
        console.error(`[dead-letter] replay dispatch failed for business ${row.businessId} (strike ${attempts}/${row.maxAttempts}):`, err);
      }
    }
  } catch (e) {
    console.error("[dead-letter] sweep failed:", e);
  } finally {
    sweeping = false;
  }
  return stats;
}

/** Dynamic imports keep lib/leads and the runner out of this module's static graph (leads.ts calls the sweep). */
async function defaultCreateRun(target: ReplayTarget) {
  const { createLeadRun } = await import("@/lib/leads");
  return createLeadRun({ ...target, trigger: "manual", notice: "Retried automatically after a temporary failure." });
}

async function defaultDispatch(runId: string) {
  const { startLeadRun } = await import("@/lib/jobs/runner");
  const { after } = await import("next/server");
  // Runs from the request context that triggered the sweep; dispatch continues
  // after the response (CloudHike POST, or the local after() runner).
  after(startLeadRun(runId));
}
