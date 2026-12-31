/**
 * Coarse per-IP throttle for `/api/*`, evaluated in `proxy.ts`.
 *
 * This is a second, deliberately loose layer that runs before any route boots,
 * so an unauthenticated flood is cut off before it reaches the framework. The
 * precise, per-user budgets live in `lib/rate-limit.ts` inside each handler,
 * because those need the session, the parsed body and the business meaning of
 * the call.
 *
 * State here is per warm serverless instance and therefore best effort: it can
 * only ever be stricter than reality on one instance, never weaker than the
 * database-backed limits underneath. It is bounded and self-healing — the map
 * is swept as it fills and reset outright if it ever exceeds its cap, which
 * fails open rather than blocking legitimate traffic.
 */

type Entry = { count: number; resetAt: number };

const WINDOW_MS = 60_000;
/** Generous enough for a busy dashboard, low enough to blunt a flood. */
const LIMIT = 600;
/** Hard cap on tracked addresses; beyond this the map is dropped. */
const MAX_ENTRIES = 10_000;

const buckets = new Map<string, Entry>();

/** Key IPv6 callers on their /64 prefix so one subscriber is one identity. */
function normalizeIp(raw: string): string {
  if (!raw) return "unknown";
  const ip = raw.split(",")[0].trim() || "unknown";
  if (ip.includes(":")) return ip.split(":").slice(0, 4).join(":");
  return ip;
}

function sweep(now: number) {
  for (const [key, entry] of buckets) {
    if (entry.resetAt <= now) buckets.delete(key);
  }
}

export type ProxyRateLimitResult = {
  ok: boolean;
  retryAfterSeconds: number;
};

export function checkProxyRateLimit(rawIp: string): ProxyRateLimitResult {
  const now = Date.now();

  if (buckets.size >= MAX_ENTRIES) {
    sweep(now);
    if (buckets.size >= MAX_ENTRIES) buckets.clear();
  }

  const key = normalizeIp(rawIp);
  const entry = buckets.get(key);

  if (!entry || entry.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return { ok: true, retryAfterSeconds: 0 };
  }

  entry.count += 1;
  if (entry.count > LIMIT) {
    return {
      ok: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { ok: true, retryAfterSeconds: 0 };
}

/** Test seam: drop all remembered addresses. */
export function resetProxyRateLimits() {
  buckets.clear();
}
