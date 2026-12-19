import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { businesses, db, deadLetters, leadRuns, users } from "../db/index";
import { CircuitOpenError, HttpStatusError } from "@/lib/resilience";
import { enqueueRunReplay, isReplayableFailure, sweepDeadLetters } from "@/lib/dead-letter";

const createdUserIds: number[] = [];

async function makeUser() {
  const uid = randomUUID().slice(0, 8);
  const [user] = await db
    .insert(users)
    .values({
      authId: `test-deadletter-${uid}`,
      email: `test-deadletter-${uid}@example.com`,
      name: `DL Test ${uid}`,
      plan: "free",
      subscriptionState: "free",
    })
    .returning();
  createdUserIds.push(user.id);
  return user;
}

async function makeBusiness(userId: number) {
  const suffix = randomUUID().slice(0, 6);
  const [biz] = await db
    .insert(businesses)
    .values({ userId, name: `DL Biz ${suffix}`, website: `https://dl-${suffix}.test`, status: "ready" })
    .returning();
  return biz;
}

async function makeRun(
  businessId: string,
  userId: number,
  status: "queued" | "running" | "succeeded" | "failed",
  opts: { stopRequested?: boolean } = {}
) {
  const [run] = await db
    .insert(leadRuns)
    .values({
      businessId,
      userId,
      status,
      mode: "quick",
      stopRequested: opts.stopRequested ?? false,
      ...(status === "failed" ? { error: 'Circuit "ai" is open after repeated failures.', finishedAt: new Date() } : {}),
    })
    .returning({ id: leadRuns.id });
  return run;
}

const target = (userId: number, businessId: string) => ({ userId, businessId, mode: "quick" as const, evergreen: false });

async function rowFor(businessId: string) {
  const [row] = await db.select().from(deadLetters).where(eq(deadLetters.businessId, businessId));
  return row;
}

async function park(userId: number, businessId: string, overrides: Partial<typeof deadLetters.$inferInsert> = {}) {
  await db.insert(deadLetters).values({ userId, businessId, mode: "quick", ...overrides });
  return rowFor(businessId);
}

after(async () => {
  // Deleting the users cascades businesses → runs → dead letters.
  if (createdUserIds.length) {
    await db
      .delete(users)
      .where(inArray(users.id, createdUserIds))
      .catch(() => {});
  }
});

describe("isReplayableFailure", () => {
  it("classifies dependency faults as replayable and everything else as not", () => {
    assert.equal(isReplayableFailure(new CircuitOpenError("ai", 1_000)), true);
    assert.equal(isReplayableFailure(Object.assign(new Error("fetch failed"), { code: "ECONNRESET" })), true);
    assert.equal(isReplayableFailure(Object.assign(new Error("slow"), { name: "TimeoutError" })), true);
    assert.equal(isReplayableFailure(Object.assign(new Error("stop"), { name: "AbortError" })), false);
    assert.equal(isReplayableFailure(new HttpStatusError(404, "HTTP 404")), false);
    assert.equal(isReplayableFailure(new Error("This business no longer exists.")), false);
    assert.equal(isReplayableFailure(null), false);
  });
});

describe("enqueueRunReplay", () => {
  it("parks a fresh dependency failure with a 2-minute backoff", async () => {
    const user = await makeUser();
    const biz = await makeBusiness(user.id);
    const run = await makeRun(biz.id, user.id, "failed");

    await enqueueRunReplay({ runId: run.id, target: target(user.id, biz.id), error: new Error("fetch failed") });

    const row = await rowFor(biz.id);
    assert.ok(row, "dead letter created");
    assert.equal(row.status, "pending");
    assert.equal(row.attempts, 0);
    assert.equal(row.maxAttempts, 3);
    assert.equal(row.runId, run.id);
    assert.match(row.lastError ?? "", /fetch failed/);
    const delta = row.nextAttemptAt.getTime() - Date.now();
    assert.ok(delta > 90_000 && delta < 185_000, `due in ~2min, got ${Math.round(delta / 1000)}s`);
  });

  it("keeps the strike count on a repeat failure and pushes the due time to the next backoff rung", async () => {
    const user = await makeUser();
    const biz = await makeBusiness(user.id);
    const run = await makeRun(biz.id, user.id, "failed");
    await enqueueRunReplay({ runId: run.id, target: target(user.id, biz.id), error: new Error("fetch failed") });
    // Simulate a sweep that already spent strike 1 (dispatched, awaiting outcome).
    await db
      .update(deadLetters)
      .set({ attempts: 1, nextAttemptAt: new Date(Date.now() + 20 * 60_000) })
      .where(eq(deadLetters.businessId, biz.id));

    const before = await rowFor(biz.id);
    await enqueueRunReplay({ runId: run.id, target: target(user.id, biz.id), error: new Error("fetch failed again") });

    const row = await rowFor(biz.id);
    assert.equal(row.attempts, 1, "strike count untouched by the failure hook");
    assert.equal(row.status, "pending");
    assert.ok(row.nextAttemptAt.getTime() >= before.nextAttemptAt.getTime(), "due time never moves earlier");
    const delta = row.nextAttemptAt.getTime() - Date.now();
    assert.ok(delta > 9 * 60_000, `after strike 1 the next rung is ~10min, got ${Math.round(delta / 60_000)}min`);
  });

  it("abandons once the strikes are exhausted", async () => {
    const user = await makeUser();
    const biz = await makeBusiness(user.id);
    const run = await makeRun(biz.id, user.id, "failed");
    await enqueueRunReplay({ runId: run.id, target: target(user.id, biz.id), error: new Error("fetch failed") });
    await db.update(deadLetters).set({ attempts: 3 }).where(eq(deadLetters.businessId, biz.id));

    await enqueueRunReplay({ runId: run.id, target: target(user.id, biz.id), error: new Error("still down") });

    const row = await rowFor(biz.id);
    assert.equal(row.status, "abandoned");
    assert.equal(row.attempts, 3);
  });

  it("starts a fresh chain after a resolved (replayed) outage", async () => {
    const user = await makeUser();
    const biz = await makeBusiness(user.id);
    const run = await makeRun(biz.id, user.id, "failed");
    await db
      .insert(deadLetters)
      .values({ userId: user.id, businessId: biz.id, mode: "quick", status: "replayed", attempts: 3, maxAttempts: 3 });

    await enqueueRunReplay({ runId: run.id, target: target(user.id, biz.id), error: new Error("fetch failed") });

    const row = await rowFor(biz.id);
    assert.equal(row.status, "pending");
    assert.equal(row.attempts, 0, "a new outage gets a new strike budget");
  });
});

describe("sweepDeadLetters", () => {
  it("replays a due entry whose newest run failed", async () => {
    const user = await makeUser();
    const biz = await makeBusiness(user.id);
    await makeRun(biz.id, user.id, "failed");
    await park(user.id, biz.id, { nextAttemptAt: new Date(Date.now() - 1_000) });
    const dispatched: string[] = [];

    const stats = await sweepDeadLetters({
      createRun: async () => ({ kind: "created", runId: "run-replay-1" }),
      dispatch: async (id) => {
        dispatched.push(id);
      },
    });

    assert.equal(stats.replayed, 1);
    assert.deepEqual(dispatched, ["run-replay-1"]);
    const row = await rowFor(biz.id);
    assert.equal(row.attempts, 1, "strike recorded before dispatch");
    const delta = row.nextAttemptAt.getTime() - Date.now();
    assert.ok(delta > 19 * 60_000 && delta < 21 * 60_000, `awaiting outcome for ~20min, got ${Math.round(delta / 60_000)}min`);
  });

  it("leaves entries that are not due yet alone", async () => {
    const user = await makeUser();
    const biz = await makeBusiness(user.id);
    await makeRun(biz.id, user.id, "failed");
    await park(user.id, biz.id, { nextAttemptAt: new Date(Date.now() + 60 * 60_000) });
    let called = false;

    const stats = await sweepDeadLetters({
      createRun: async () => {
        called = true;
        return { kind: "created", runId: "should-not-happen" };
      },
    });

    assert.equal(called, false);
    assert.equal(stats.replayed, 0);
    const row = await rowFor(biz.id);
    assert.equal(row.attempts, 0);
  });

  it("defers while a run for the business is still in flight", async () => {
    const user = await makeUser();
    const biz = await makeBusiness(user.id);
    await makeRun(biz.id, user.id, "queued");
    await park(user.id, biz.id, { nextAttemptAt: new Date(Date.now() - 1_000) });

    const stats = await sweepDeadLetters({
      createRun: async () => ({ kind: "created", runId: "never" }),
      dispatch: async () => {},
    });

    assert.equal(stats.deferred, 1);
    assert.equal(stats.replayed, 0);
    const row = await rowFor(biz.id);
    assert.equal(row.attempts, 0, "a deferral is not a strike");
    const delta = row.nextAttemptAt.getTime() - Date.now();
    assert.ok(delta > 4 * 60_000 && delta < 6 * 60_000, `deferred ~5min, got ${Math.round(delta / 60_000)}min`);
  });

  it("closes the entry when the newest run succeeded", async () => {
    const user = await makeUser();
    const biz = await makeBusiness(user.id);
    await makeRun(biz.id, user.id, "succeeded");
    await park(user.id, biz.id, { attempts: 1, nextAttemptAt: new Date(Date.now() - 1_000) });

    const stats = await sweepDeadLetters({
      createRun: async () => ({ kind: "created", runId: "never" }),
      dispatch: async () => {},
    });

    assert.equal(stats.replayed, 0);
    const row = await rowFor(biz.id);
    assert.equal(row.status, "replayed", "obligation met by a successful run");
  });

  it("respects a user stop on the replayed run", async () => {
    const user = await makeUser();
    const biz = await makeBusiness(user.id);
    await makeRun(biz.id, user.id, "failed", { stopRequested: true });
    await park(user.id, biz.id, { nextAttemptAt: new Date(Date.now() - 1_000) });

    const stats = await sweepDeadLetters({
      createRun: async () => ({ kind: "created", runId: "never" }),
      dispatch: async () => {},
    });

    assert.equal(stats.abandoned, 1);
    const row = await rowFor(biz.id);
    assert.equal(row.status, "abandoned");
    assert.match(row.lastError ?? "", /stopped/i);
  });

  it("abandons when the replay is refused (quota/plan)", async () => {
    const user = await makeUser();
    const biz = await makeBusiness(user.id);
    await makeRun(biz.id, user.id, "failed");
    await park(user.id, biz.id, { nextAttemptAt: new Date(Date.now() - 1_000) });

    const stats = await sweepDeadLetters({
      createRun: async () => ({ kind: "quota" }),
      dispatch: async () => {},
    });

    assert.equal(stats.abandoned, 1);
    const row = await rowFor(biz.id);
    assert.equal(row.status, "abandoned");
    assert.match(row.lastError ?? "", /quota/);
  });

  it("counts a failed dispatch toward the strike limit", async () => {
    const user = await makeUser();
    const biz = await makeBusiness(user.id);
    await makeRun(biz.id, user.id, "failed");
    await park(user.id, biz.id, { attempts: 2, maxAttempts: 3, nextAttemptAt: new Date(Date.now() - 1_000) });

    const stats = await sweepDeadLetters({
      createRun: async () => {
        throw new Error("dispatch exploded");
      },
      dispatch: async () => {},
    });

    assert.equal(stats.abandoned, 1);
    const row = await rowFor(biz.id);
    assert.equal(row.attempts, 3, "the failed dispatch consumed the last strike");
    assert.equal(row.status, "abandoned");
    assert.match(row.lastError ?? "", /dispatch exploded/);
  });

  it("does not re-enter itself when the default createRun path triggers the sweep", async () => {
    const user = await makeUser();
    const biz = await makeBusiness(user.id);
    await makeRun(biz.id, user.id, "failed");
    await park(user.id, biz.id, { nextAttemptAt: new Date(Date.now() - 1_000) });
    const innerSweeps: Awaited<ReturnType<typeof sweepDeadLetters>>[] = [];

    const stats = await sweepDeadLetters({
      createRun: async () => {
        // re-entrant call — must no-op
        innerSweeps.push(await sweepDeadLetters());
        return { kind: "created", runId: "run-replay-2" };
      },
      dispatch: async () => {},
    });

    assert.equal(innerSweeps.length, 1, "re-entrant sweep ran");
    assert.equal(innerSweeps[0].replayed, 0);
    assert.equal(innerSweeps[0].deferred, 0);
    assert.equal(stats.replayed, 1, "outer sweep still completed");
  });
});
