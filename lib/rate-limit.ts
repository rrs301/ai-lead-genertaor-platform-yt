import "server-only";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, rateLimits } from "@/db";

/**
 * Database-backed fixed-window rate limiting.
 *
 * Why the database: this app deploys to Vercel serverless, where a module-level
 * Map is private to one warm instance. Each instance would then enforce the
 * limit on its own, so the effective limit becomes `limit x instances`, and the
 * map also grows forever. A row in Postgres is shared by every instance and the
 * counter increments atomically inside one statement.
 *
 * Windows are aligned to the clock (`floor(now / windowMs) * windowMs`) so the
 * reset instant is deterministic and an expired window is detected by a single
 * comparison.
 *
 * Failure mode: if the store is unreachable we allow the request. The handlers
 * these limits protect share the same database, so they fail regardless, and
 * failing closed would turn a partial outage into a total one.
 */

export type RateLimitRule = {
  /** Maximum number of requests allowed inside one window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
};

/**
 * Per-bucket budgets. Keyed by user or API key where one exists, otherwise by
 * client IP (see `clientIp`). IP-only buckets are deliberately generous so a
 * shared office or carrier NAT address is never locked out; the tighter
 * per-account bucket is what actually slows password guessing.
 */
export const RATE_LIMIT_RULES = {
  /** Unauthenticated sign-in / sign-up / reset traffic, per IP. */
  auth: { limit: 30, windowMs: 60_000 },
  /** Credential attempts for one IP + account pair. */
  authAccount: { limit: 8, windowMs: 60_000 },
  /** Business creation, which triggers an AI analysis. */
  business: { limit: 6, windowMs: 60_000 },
  /** Manual lead-run creation, which spends AI and search credits. */
  leadGenerate: { limit: 6, windowMs: 60_000 },
  /** Outreach draft generation for a single lead. */
  leadDraft: { limit: 20, windowMs: 60_000 },
  /** Checkout, top-up, portal and other payment-adjacent calls. */
  billing: { limit: 12, windowMs: 60_000 },
  /** Administrator billing adjustments. */
  adminBilling: { limit: 30, windowMs: 60_000 },
  /** OAuth connect and integration configuration. */
  integrations: { limit: 10, windowMs: 60_000 },
  /** Cloud-computer start/stop/verify/preview. */
  computer: { limit: 10, windowMs: 60_000 },
  /** Public v1 API, keyed by the API key's owner. */
  apiV1: { limit: 120, windowMs: 60_000 },
  /** "Send test notification" and manual delivery retries. */
  notifyAction: { limit: 10, windowMs: 60_000 },
  /** Default budget for authenticated server actions. */
  action: { limit: 60, windowMs: 60_000 },
} as const satisfies Record<string, RateLimitRule>;

export type RateLimitBucket = keyof typeof RATE_LIMIT_RULES;

export type RateLimitResult = {
  ok: boolean;
  limit: number;
  remaining: number;
  /** Unix seconds when the current window resets. */
  resetAt: number;
  retryAfterSeconds: number;
};

/** Salt so raw IP addresses and email addresses are never stored. */
function keySalt() {
  return (
    process.env.RATE_LIMIT_SECRET?.trim() ||
    process.env.NEON_AUTH_COOKIE_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    "flowmuse-rate-limit"
  );
}

function digest(value: string) {
  return createHash("sha256").update(`${keySalt()}:${value}`).digest("hex");
}

/**
 * Best-effort client address. Vercel writes `x-vercel-forwarded-for` itself, so
 * it cannot be forged by the caller; the remaining headers are fallbacks for
 * local development and other hosts. When nothing is present every caller
 * shares one bucket rather than escaping the limit entirely.
 */
export function clientIp(request: Request): string {
  const forwarded =
    request.headers.get("x-vercel-forwarded-for") ||
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for");
  const raw = forwarded?.split(",")[0]?.trim();
  if (!raw || raw === "unknown") return "unknown";
  // A single IPv6 subscriber is commonly handed a /64, so key on the prefix
  // instead of the full address or one attacker gets 2^64 identities.
  if (raw.includes(":")) return raw.split(":").slice(0, 4).join(":");
  return raw;
}

/**
 * Spend one request from `bucket` for `identity`.
 *
 * `identity` should be a user id or API-key owner where the caller is
 * authenticated, and falls back to the client IP when omitted. Passing several
 * parts (for example IP and email) combines them into one tighter bucket.
 */
export async function checkRateLimit(
  bucket: RateLimitBucket,
  identity: Array<string | number> = [],
): Promise<RateLimitResult> {
  const rule = RATE_LIMIT_RULES[bucket];
  const windowMs = rule.windowMs;
  const now = Date.now();
  const windowStart = new Date(Math.floor(now / windowMs) * windowMs);
  const resetAt = windowStart.getTime() + windowMs;
  const key = digest(identity.length ? `${bucket}:${identity.join("|")}` : `${bucket}:anonymous`);

  const empty: RateLimitResult = {
    ok: true,
    limit: rule.limit,
    remaining: rule.limit,
    resetAt: Math.ceil(resetAt / 1000),
    retryAfterSeconds: 0,
  };

  try {
    const [row] = await db
      .insert(rateLimits)
      .values({ key, windowStartedAt: windowStart, attempts: 1, updatedAt: new Date(now) })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: {
          attempts: sql`CASE WHEN ${rateLimits.windowStartedAt} < ${windowStart} THEN 1 ELSE ${rateLimits.attempts} + 1 END`,
          windowStartedAt: sql`CASE WHEN ${rateLimits.windowStartedAt} < ${windowStart} THEN ${windowStart} ELSE ${rateLimits.windowStartedAt} END`,
          updatedAt: new Date(now),
        },
      })
      .returning({ attempts: rateLimits.attempts });

    void pruneExpiredRows();

    const attempts = row?.attempts ?? 1;
    const remaining = Math.max(0, rule.limit - attempts);
    return {
      ok: attempts <= rule.limit,
      limit: rule.limit,
      remaining,
      resetAt: Math.ceil(resetAt / 1000),
      retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
    };
  } catch (error) {
    console.error("[rate-limit] Store unavailable, allowing request", error);
    return empty;
  }
}

/**
 * IP-addressed buckets write one row per address an attacker can invent, so
 * sweep expired rows now and then to keep the table bounded. Runs off the
 * response path and never blocks the caller.
 */
async function pruneExpiredRows() {
  if (Math.random() > 0.02) return;
  const cutoff = new Date(Date.now() - 60 * 60_000);
  try {
    await db.execute(
      sql`DELETE FROM rate_limits WHERE key IN (SELECT key FROM rate_limits WHERE window_started_at < ${cutoff} LIMIT 1000)`,
    );
  } catch (error) {
    console.error("[rate-limit] Prune failed", error);
  }
}

/** Build the 429 response for a spent bucket, with retry guidance. */
export function rateLimitResponse(result: RateLimitResult): Response {
  return Response.json(
    { error: "Too many requests. Please try again shortly.", code: "RATE_LIMITED" },
    {
      status: 429,
      headers: {
        "Retry-After": String(result.retryAfterSeconds),
        "X-RateLimit-Limit": String(result.limit),
        "X-RateLimit-Remaining": String(result.remaining),
        "X-RateLimit-Reset": String(result.resetAt),
        "Cache-Control": "no-store",
      },
    },
  );
}

/**
 * Enforce a bucket for a route handler. Returns `null` when the request may
 * proceed, or a ready-to-return 429 response when the bucket is spent.
 *
 * Call this at the very top of the handler, before parsing a body or calling a
 * provider, so rejected work never runs.
 */
export async function enforceRateLimit(
  bucket: RateLimitBucket,
  request: Request,
  identity?: Array<string | number>,
): Promise<Response | null> {
  const parts = identity?.length ? identity : [clientIp(request)];
  const result = await checkRateLimit(bucket, parts);
  return result.ok ? null : rateLimitResponse(result);
}

/**
 * Same as `enforceRateLimit` for server actions, which have no `Request` and
 * cannot return a `Response`. Returns `false` when the caller should stop with
 * its own user-facing error.
 */
export async function enforceActionRateLimit(
  bucket: RateLimitBucket,
  identity: Array<string | number>,
): Promise<boolean> {
  const result = await checkRateLimit(bucket, identity);
  if (result.ok) return true;
  console.warn(`[rate-limit] ${bucket} bucket spent for identity ${identity.join("|")}`);
  return false;
}
