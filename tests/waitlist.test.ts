/**
 * Waitlist suite (PostgreSQL).
 *
 * Scope: these tests drive the real delivery worker, which processes rows
 * globally, and they double as the email transport via a mocked Resend fetch.
 * They therefore require a waitlist table without foreign subscribers — i.e.
 * CI's fresh database or a pre-launch local database. If real subscribers are
 * present the suite refuses to run so it can never mark a real email as sent.
 */
import nextEnv from "@next/env";
const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd());

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { eq, inArray, like, sql } from "drizzle-orm";
import { db, users, waitlistCampaigns, waitlistEmailDeliveries, waitlistRateLimits, waitlistSubscribers } from "../db/index";
import {
  checkWaitlistRateLimit,
  confirmationToken,
  enqueueDelivery,
  hashToken,
  processWaitlistDeliveries,
  startLaunchCampaign,
  unsubscribeToken,
} from "../lib/waitlist";
import { POST as waitlistPost, PUT as waitlistPut, DELETE as waitlistDelete } from "../app/api/waitlist/route";

// Resend stays in-process: capture every request and answer with `resendStatus`.
const realFetch = globalThis.fetch;
let resendStatus = 200;
const resendSubjects: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.includes("api.resend.com")) {
    try {
      const parsed = JSON.parse(String(init?.body ?? "{}"));
      if (parsed.subject) resendSubjects.push(String(parsed.subject));
    } catch { /* subject assertions fail loudly if the body was not JSON */ }
    return new Response("{}", { status: resendStatus, headers: { "content-type": "application/json" } });
  }
  return realFetch(input, init);
}) as typeof fetch;

const APP_ORIGIN = new URL(process.env.APP_URL || "http://localhost:3000").origin;
const ROUTE_IPS = ["waitlist-flow-ip", "waitlist-flow-ip-honeypot", "waitlist-flow-ip-journey"];
const RATE_LIMIT_IPS = [...ROUTE_IPS, "waitlist-flow-rl-fixed", "waitlist-flow-rl-fixed-other"];
const rateLimitKeys: string[] = [];
const testEmails: string[] = [];
const createdUserIds: number[] = [];
let campaignCreatedByTest = false;

function rateLimitKey(ip: string) {
  return createHash("sha256").update(`${process.env.WAITLIST_TOKEN_SECRET!.trim()}:${ip}`).digest("hex");
}

function routeRequest(method: string, body: unknown, ip = ROUTE_IPS[0]) {
  return new Request(`${APP_ORIGIN}/api/waitlist`, {
    method,
    headers: {
      "content-type": "application/json",
      origin: APP_ORIGIN,
      "x-real-ip": ip,
    },
    body: JSON.stringify(body),
  });
}

async function subscriberRow(email: string) {
  const [row] = await db.select().from(waitlistSubscribers).where(eq(waitlistSubscribers.email, email)).limit(1);
  return row;
}

async function deliveryRows(subscriberId: string) {
  return db.select().from(waitlistEmailDeliveries).where(eq(waitlistEmailDeliveries.subscriberId, subscriberId));
}

async function insertSubscriber(email: string, overrides: Partial<typeof waitlistSubscribers.$inferInsert> = {}) {
  const id = randomUUID();
  const expiresAt = new Date(Date.now() + 60 * 60_000);
  const [row] = await db
    .insert(waitlistSubscribers)
    .values({
      id,
      email,
      status: "pending",
      consentAt: new Date(),
      confirmationExpiresAt: expiresAt,
      confirmationTokenHash: hashToken(confirmationToken(id, expiresAt)),
      unsubscribeTokenHash: hashToken(unsubscribeToken(id)),
      ...overrides,
    })
    .returning();
  testEmails.push(email);
  return row!;
}

async function createTestUser() {
  const uid = randomUUID().slice(0, 10);
  const [user] = await db
    .insert(users)
    .values({
      authId: `test-waitlist-${uid}`,
      email: `test-waitlist-${uid}@example.com`,
      name: `Waitlist Test ${uid}`,
      plan: "free",
      subscriptionState: "free",
    })
    .returning();
  createdUserIds.push(user.id);
  return user;
}

before(async () => {
  process.env.WAITLIST_TOKEN_SECRET ??= "waitlist-test-secret-at-least-32-characters-long";
  process.env.RESEND_API_KEY ??= "re_test_key";
  process.env.RESEND_FROM_EMAIL ??= "FlowMuse <test@example.com>";

  for (const ip of RATE_LIMIT_IPS) rateLimitKeys.push(rateLimitKey(ip));

  // Refuse to run against a database that carries real waitlist data: the
  // delivery worker has no tenant filter, so a mocked send would swallow it.
  const [foreign] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(waitlistSubscribers)
    .where(sql`email not like 'waitlist-flow-%'`);
  if (Number(foreign?.n ?? 0) > 0) {
    throw new Error(
      `waitlist tests refuse to run: ${foreign!.n} non-test subscriber(s) exist in waitlist_subscribers. ` +
        "Run them against CI's fresh database or a pre-launch database only.",
    );
  }

  // Remove leftovers from a previously crashed run so ordering assumptions hold.
  await db.delete(waitlistSubscribers).where(like(waitlistSubscribers.email, "waitlist-flow-%"));

  // Any campaign row left at this point has no subscribers (real ones would
  // have tripped the guard above, test ones were just wiped, and deliveries
  // cascade from subscribers), so it is inert and safe to remove.
  await db.delete(waitlistCampaigns).where(eq(waitlistCampaigns.id, "launch-announcement"));

  await db.delete(waitlistRateLimits).where(inArray(waitlistRateLimits.key, rateLimitKeys));
});

after(async () => {
  globalThis.fetch = realFetch;
  if (testEmails.length) {
    // waitlist_email_deliveries cascade on subscriber delete.
    await db.delete(waitlistSubscribers).where(inArray(waitlistSubscribers.email, testEmails)).catch(() => {});
  }
  if (campaignCreatedByTest) {
    await db.delete(waitlistCampaigns).where(eq(waitlistCampaigns.id, "launch-announcement")).catch(() => {});
  }
  if (rateLimitKeys.length) {
    await db.delete(waitlistRateLimits).where(inArray(waitlistRateLimits.key, rateLimitKeys)).catch(() => {});
  }
  if (createdUserIds.length) {
    await db.delete(users).where(inArray(users.id, createdUserIds)).catch(() => {});
  }
});

describe("Waitlist token helpers", () => {
  it("derives purpose-bound, expiring confirmation tokens and stable unsubscribe tokens", () => {
    const id = randomUUID();
    const expires = new Date(Date.now() + 48 * 60 * 60_000);
    const later = new Date(expires.getTime() + 1000);
    assert.equal(confirmationToken(id, expires), confirmationToken(id, expires), "same inputs must be deterministic");
    assert.notEqual(confirmationToken(id, expires), confirmationToken(id, later), "expiration must be part of the material");
    assert.notEqual(confirmationToken(id, expires), confirmationToken(randomUUID(), expires), "subscriber id must be part of the material");
    assert.notEqual(confirmationToken(id, expires), unsubscribeToken(id), "purposes must not collide");
    assert.equal(unsubscribeToken(id), unsubscribeToken(id));
    assert.match(hashToken(confirmationToken(id, expires)), /^[0-9a-f]{64}$/, "stored material is a sha256 hex digest");
  });

  it("refuses to mint tokens without a sufficiently long secret", () => {
    const saved = process.env.WAITLIST_TOKEN_SECRET;
    try {
      delete process.env.WAITLIST_TOKEN_SECRET;
      assert.throws(() => confirmationToken(randomUUID(), new Date()), /not configured/);
      process.env.WAITLIST_TOKEN_SECRET = "short";
      assert.throws(() => confirmationToken(randomUUID(), new Date()), /not configured/);
    } finally {
      process.env.WAITLIST_TOKEN_SECRET = saved;
    }
  });
});

describe("Waitlist rate limiting", () => {
  it("allows five attempts per hour for one key and then blocks", async () => {
    const ip = "waitlist-flow-rl-fixed";
    for (let attempt = 1; attempt <= 5; attempt++) {
      assert.equal(await checkWaitlistRateLimit(ip), true, `attempt ${attempt} must pass`);
    }
    assert.equal(await checkWaitlistRateLimit(ip), false, "sixth attempt within the hour must be blocked");
    assert.equal(await checkWaitlistRateLimit(`${ip}-other`), true, "a different key must have its own budget");
  });
});

describe("Waitlist signup and confirmation routes", () => {
  it("validates payload and same-origin before touching the database", async () => {
    const badEmail = await waitlistPost(routeRequest("POST", { email: "not-an-email", consent: true }));
    assert.equal(badEmail.status, 400);

    const noConsent = await waitlistPost(routeRequest("POST", { email: "waitlist-flow-noconsent@example.com" }));
    assert.equal(noConsent.status, 400);

    const crossOrigin = new Request(`${APP_ORIGIN}/api/waitlist`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.example.com" },
      body: JSON.stringify({ email: "waitlist-flow-csrf@example.com", consent: true }),
    });
    assert.equal((await waitlistPost(crossOrigin)).status, 403);

    assert.equal(await subscriberRow("waitlist-flow-noconsent@example.com"), undefined);
    assert.equal(await subscriberRow("waitlist-flow-csrf@example.com"), undefined);
  });

  it("accepts honeypot submissions without persisting them", async () => {
    const email = "waitlist-flow-honeypot@example.com";
    const res = await waitlistPost(routeRequest("POST", { email, consent: true, website: "http://spam.example" }, ROUTE_IPS[1]));
    assert.equal(res.status, 200, "the honeypot answers like a success so bots learn nothing");
    assert.equal((await res.json()).ok, true);
    assert.equal(await subscriberRow(email), undefined);
  });

  it("signs up, confirms and unsubscribes with double opt-in", async () => {
    const email = "waitlist-flow-journey@example.com";
    const ip = ROUTE_IPS[2];

    const signup = await waitlistPost(routeRequest("POST", { email, consent: true, source: "hero" }, ip));
    assert.equal(signup.status, 202);
    assert.equal((await signup.json()).ok, true);

    const row = await subscriberRow(email);
    testEmails.push(email);
    assert.ok(row, "subscriber must be persisted");
    assert.equal(row.status, "pending");
    assert.equal(row.source, "hero");
    assert.ok(row.confirmationExpiresAt, "confirmation must expire");
    assert.equal(row.confirmationTokenHash, hashToken(confirmationToken(row.id, row.confirmationExpiresAt)), "only the token hash is stored");

    const deliveries = await deliveryRows(row.id);
    const confirmation = deliveries.find((d) => d.kind === "confirmation");
    assert.ok(confirmation, "confirmation delivery must be queued");
    assert.equal(confirmation.status, "sent", "the first confirmation is attempted inline");
    assert.equal(confirmation.attempts, 1);
    assert.ok(deliveries.some((d) => d.kind === "welcome" && d.status === "pending"), "welcome follows confirmation");
    assert.ok(resendSubjects.some((s) => s.includes("Confirm your FlowMuse early access")));

    const token = confirmationToken(row.id, row.confirmationExpiresAt!);
    const tamperedToken = `${token.slice(0, -4)}AAAA`;
    assert.equal((await waitlistPut(routeRequest("PUT", { token: tamperedToken }, ip))).status, 400, "a tampered token must be rejected");

    const confirm = await waitlistPut(routeRequest("PUT", { token }, ip));
    assert.equal(confirm.status, 200);
    const confirmed = await subscriberRow(email);
    assert.equal(confirmed!.status, "confirmed");
    assert.ok(confirmed!.confirmedAt);
    assert.equal(confirmed!.confirmationTokenHash, null, "the confirmation token is consumed");

    const confirmAgain = await waitlistPut(routeRequest("PUT", { token }, ip));
    assert.equal(confirmAgain.status, 400, "a consumed token must not confirm twice");
    assert.equal((await subscriberRow(email))!.status, "confirmed");

    const welcome = (await deliveryRows(row.id)).find((d) => d.kind === "welcome");
    assert.equal(welcome!.status, "sent", "the welcome message is delivered after confirmation");

    const unsubToken = unsubscribeToken(row.id);
    assert.equal((await waitlistDelete(routeRequest("DELETE", { token: "too-short" }, ip))).status, 400, "malformed tokens are rejected");

    const unsubscribe = await waitlistDelete(routeRequest("DELETE", { token: unsubToken }, ip));
    assert.equal(unsubscribe.status, 200);
    assert.equal((await subscriberRow(email))!.status, "unsubscribed");

    const again = await waitlistDelete(routeRequest("DELETE", { token: unsubToken }, ip));
    assert.equal(again.status, 200, "unsubscribing twice is idempotent");
    assert.equal((await subscriberRow(email))!.status, "unsubscribed");
  });
});

describe("Waitlist delivery worker edge cases", () => {
  it("keeps a failed send pending with exponential backoff", async () => {
    const subscriber = await insertSubscriber("waitlist-flow-retry@example.com");
    await db.insert(waitlistEmailDeliveries).values({ subscriberId: subscriber.id, kind: "confirmation" });
    resendStatus = 500;
    try {
      const result = await processWaitlistDeliveries(10);
      assert.ok(result.processed >= 1);
    } finally {
      resendStatus = 200;
    }
    const [delivery] = await deliveryRows(subscriber.id);
    assert.equal(delivery!.status, "pending", "failed sends stay pending for retry");
    assert.equal(delivery!.attempts, 1);
    assert.equal(delivery!.lastError, "Delivery attempt failed.");
    assert.ok(delivery!.nextAttemptAt.getTime() > Date.now(), "retry must be delayed");
  });

  it("fails deliveries that violate subscriber state", async () => {
    const unconfirmed = await insertSubscriber("waitlist-flow-unconfirmed@example.com");
    await db.insert(waitlistEmailDeliveries).values({ subscriberId: unconfirmed.id, kind: "welcome" });

    const expired = await insertSubscriber("waitlist-flow-expired@example.com", {
      confirmationExpiresAt: new Date(Date.now() - 1000),
    });
    await db.insert(waitlistEmailDeliveries).values({ subscriberId: expired.id, kind: "confirmation" });

    const unsubscribed = await insertSubscriber("waitlist-flow-unsubscribed@example.com", { status: "unsubscribed" });
    await db.insert(waitlistEmailDeliveries).values({ subscriberId: unsubscribed.id, kind: "launch" });

    await processWaitlistDeliveries(10);

    const [welcome] = await deliveryRows(unconfirmed.id);
    assert.equal(welcome!.status, "failed");
    assert.equal(welcome!.lastError, "Subscriber is not confirmed.");

    const [confirmation] = await deliveryRows(expired.id);
    assert.equal(confirmation!.status, "failed");
    assert.equal(confirmation!.lastError, "Confirmation link expired.");

    const [launch] = await deliveryRows(unsubscribed.id);
    assert.equal(launch!.status, "failed", "unsubscribed subscribers must not receive the launch announcement");
  });

  it("enqueues each subscriber/kind pair exactly once", async () => {
    const subscriber = await insertSubscriber("waitlist-flow-enqueue@example.com");
    await enqueueDelivery(subscriber.id, "confirmation");
    await enqueueDelivery(subscriber.id, "confirmation");
    const rows = await deliveryRows(subscriber.id);
    assert.equal(rows.length, 1);
  });

  it("runs the launch campaign exactly once and completes it", async () => {
    const admin = await createTestUser();
    const reachable = await insertSubscriber("waitlist-flow-campaign-a@example.com", {
      status: "confirmed",
      confirmedAt: new Date(),
      confirmationTokenHash: null,
      confirmationExpiresAt: null,
    });
    await insertSubscriber("waitlist-flow-campaign-b@example.com", { status: "unsubscribed" });

    assert.equal(await startLaunchCampaign(admin.id), true);
    assert.equal(await startLaunchCampaign(admin.id), false, "the campaign is one-time even if clicked repeatedly");

    const queued = await deliveryRows(reachable.id);
    assert.equal(queued.filter((d) => d.kind === "launch").length, 1, "exactly one launch row per confirmed subscriber");

    const result = await processWaitlistDeliveries(10);
    assert.ok(result.sent >= 1);

    const launch = (await deliveryRows(reachable.id)).find((d) => d.kind === "launch");
    assert.equal(launch!.status, "sent");
    assert.equal(launch!.attempts, 1);

    const [campaign] = await db
      .select()
      .from(waitlistCampaigns)
      .where(eq(waitlistCampaigns.id, "launch-announcement"))
      .limit(1);
    assert.equal(campaign!.status, "sent");
    assert.ok(campaign!.completedAt, "the campaign completes once no launch delivery is pending");
    campaignCreatedByTest = true;
  });
});
