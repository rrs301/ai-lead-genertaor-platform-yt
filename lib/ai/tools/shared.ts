import "server-only";
import type { LeadPlatform } from "@/db/schema";
import { HttpStatusError, isTransient, parseRetryAfter, withResilience } from "@/lib/resilience";

/** Common shape every search/fetch tool returns. */
export type SourceResult = {
  platform: LeadPlatform;
  url: string;
  title: string;
  text: string;
  author?: string;
  authorUrl?: string;
  postedAt?: string;
  /** Router citation number when the result came from a You.com built-in web tool. */
  citation?: number;
};

/** Per-run cost accumulator: token usage, paid API credits, and browser telemetry consumed. */
export type RunCost = {
  kimiCalls: number;
  kimiTokensIn: number;
  kimiTokensOut: number;
  tavilyCredits: number;
  /** You.com Web Search API calls (router built-in searches + the search provider). */
  youSearchCredits: number;
  /** URLs fetched by the router's built-in web_extract tool. */
  youExtractCredits: number;
  hunterCredits: number;
  browserSteps: number;
  browserDurationMs: number;
  retryCount: number;
  modelsUsed: string[];
  /** Per-model call/token attribution — feeds per-model cost calculation and run logs. */
  usageByModel: Record<string, { calls: number; input: number; output: number }>;
  maxAiCalls?: number;
  maxInputTokens?: number;
  maxOutputTokens?: number;
  maxHunterCredits?: number;
  maxYouSearchCredits?: number;
  maxYouExtractCredits?: number;
};

export function createRunCost(limits?: {
  maxAiCalls?: number;
  maxInputTokens?: number;
  maxOutputTokens?: number;
  maxHunterCredits?: number;
  maxYouSearchCredits?: number;
  maxYouExtractCredits?: number;
}): RunCost {
  return {
    kimiCalls: 0,
    kimiTokensIn: 0,
    kimiTokensOut: 0,
    tavilyCredits: 0,
    youSearchCredits: 0,
    youExtractCredits: 0,
    hunterCredits: 0,
    browserSteps: 0,
    browserDurationMs: 0,
    retryCount: 0,
    modelsUsed: [],
    usageByModel: {},
    maxAiCalls: limits?.maxAiCalls,
    maxInputTokens: limits?.maxInputTokens,
    maxOutputTokens: limits?.maxOutputTokens,
    maxHunterCredits: limits?.maxHunterCredits,
    maxYouSearchCredits: limits?.maxYouSearchCredits,
    maxYouExtractCredits: limits?.maxYouExtractCredits,
  };
}

export function recordAiUsage(
  cost: RunCost | undefined,
  model: string,
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null
) {
  if (!cost) return;
  cost.kimiCalls += 1;
  cost.kimiTokensIn += usage?.prompt_tokens ?? 0;
  cost.kimiTokensOut += usage?.completion_tokens ?? 0;
  if (model && !cost.modelsUsed.includes(model)) {
    cost.modelsUsed.push(model);
  }
  if (model) {
    const entry = (cost.usageByModel[model] ??= { calls: 0, input: 0, output: 0 });
    entry.calls += 1;
    entry.input += usage?.prompt_tokens ?? 0;
    entry.output += usage?.completion_tokens ?? 0;
  }
}

export function isAiBudgetExceeded(cost: RunCost | undefined): boolean {
  if (!cost) return false;
  if (cost.maxAiCalls && cost.kimiCalls >= cost.maxAiCalls) return true;
  if (cost.maxInputTokens && cost.kimiTokensIn >= cost.maxInputTokens) return true;
  if (cost.maxOutputTokens && cost.kimiTokensOut >= cost.maxOutputTokens) return true;
  return false;
}

/** Per-run state shared by all tools: cache, budgets and the run's abort signal. */
export type ToolContext = {
  signal?: AbortSignal;
  /** The same tool call (name + args) is never requested twice in a run. */
  cache: Map<string, Promise<unknown>>;
  webSearches: number;
  maxWebSearches: number;
  fetchPages: number;
  maxFetchPages: number;
  evergreen?: boolean;
  /** Mutable per-run cost accumulator shared with the agent. */
  cost?: RunCost;
};

export function createToolContext(signal?: AbortSignal, maxWebSearches = 12, evergreen = false, cost?: RunCost): ToolContext {
  return {
    signal,
    cache: new Map(),
    webSearches: 0,
    maxWebSearches,
    fetchPages: 0,
    maxFetchPages: 12,
    evergreen,
    cost,
  };
}

export const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
export const BOT_UA = "FlowmuseLeadAgent/0.1";
export const REQUEST_TIMEOUT_MS = 10_000;

export function log(tool: string, message: string, err?: unknown) {
  console.warn(`[lead-tools:${tool}] ${message}${err ? `: ${(err as Error)?.message ?? err}` : ""}`);
}

/* ---------- Per-host rate limiter (process-wide, so parallel runs stay polite too) ---------- */

const nextSlot = new Map<string, number>();

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(signal.reason);
      },
      { once: true }
    );
  });
}

const MAX_THROTTLE_WAIT_MS = 60_000;

/** Waits until `host` may be called again; requests to one host are spaced at least `minIntervalMs` apart. */
export async function throttle(host: string, minIntervalMs: number, signal?: AbortSignal) {
  const now = Date.now();
  const at = Math.max(now, nextSlot.get(host) ?? 0);
  if (at - now > MAX_THROTTLE_WAIT_MS) {
    throw new Error(`Rate-limit queue for ${host} is full; skipping this call.`);
  }
  nextSlot.set(host, at + minIntervalMs);
  if (at > now) {
    try {
      await sleep(at - now, signal);
    } catch (err) {
      // Roll back our reservation if it is still the tail slot, so aborted
      // callers do not poison later same-process calls.
      if (nextSlot.get(host) === at + minIntervalMs) nextSlot.set(host, at);
      throw err;
    }
  }
}

/** Cached, fail-soft wrapper: errors are logged and turn into `fallback`. */
export function cached<T>(ctx: ToolContext, key: string, fallback: T, fn: () => Promise<T>): Promise<T> {
  const hit = ctx.cache.get(key);
  if (hit) return hit as Promise<T>;
  const tool = key.split(":")[0];
  const p = fn().catch((err) => {
    if (ctx.signal?.aborted) throw err;
    log(tool, `failed (${key.slice(0, 120)})`, err);
    return fallback;
  });
  ctx.cache.set(key, p);
  return p;
}

/**
 * fetch with a timeout tied to the run's signal. Throws HttpStatusError on non-2xx.
 * Transient faults (socket errors, 429/5xx, honouring Retry-After) are retried with
 * backoff; timeouts are not, so a hung host cannot multiply the tool latency.
 */
export async function getJson<T>(url: string, init: RequestInit & { signal?: AbortSignal } = {}): Promise<T> {
  const host = new URL(url).hostname;
  return withResilience(
    host,
    async (attemptSignal) => {
      const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
      const res = await fetch(url, {
        ...init,
        cache: "no-store",
        signal: attemptSignal ? AbortSignal.any([attemptSignal, timeout]) : timeout,
      });
      if (!res.ok) {
        throw new HttpStatusError(res.status, `HTTP ${res.status} from ${host}`, parseRetryAfter(res.headers.get("retry-after")));
      }
      return (await res.json()) as T;
    },
    {
      retries: 2,
      signal: init.signal,
      // 15s ceiling: one full per-attempt timeout plus room for fast retries.
      // Without it, three slow attempts + backoff could stretch past 30s.
      totalBudgetMs: REQUEST_TIMEOUT_MS * 1.5,
      isRetryable: (err) => isTransient(err) && (err as { name?: string }).name !== "TimeoutError",
      label: `getJson:${host}`,
    }
  );
}

/* ---------- Text helpers ---------- */

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#x27": "'", "#39": "'", "#x2F": "/" };

export function stripHtml(html: string) {
  return html
    .replace(/<p>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (ENTITIES[e]) return ENTITIES[e];
      if (e[0] === "#") {
        const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
      }
      return m;
    })
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

export function clip(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Hosts we never fetch: login-walled, so only the search snippet is used. */
const LOGIN_WALLED = /(^|\.)(linkedin\.com|instagram\.com|facebook\.com|x\.com|twitter\.com|threads\.net)$/i;

export function isLoginWalled(url: string) {
  try {
    return LOGIN_WALLED.test(new URL(url).hostname);
  } catch {
    return true;
  }
}

export function platformForUrl(url: string): LeadPlatform {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    if (/(^|\.)(x|twitter)\.com$/.test(host)) return "x";
    if (/(^|\.)linkedin\.com$/.test(host)) return "linkedin";
    if (/(^|\.)reddit\.com$/.test(host)) return "reddit";
    if (host === "news.ycombinator.com" || host.endsWith(".ycombinator.com")) return "hackernews";
    if (host === "bsky.app" || host.endsWith(".bsky.app")) return "bluesky";
    if (host === "github.com" || host.endsWith(".github.com")) return "github";
    if (/(^|\.)instagram\.com$/.test(host)) return "instagram";
    if (/(^|\.)facebook\.com$/.test(host)) return "facebook";
  } catch {}
  return "web";
}

export function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

/** Simple concurrency limiter. */
export function limiter(max: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  return async function run<T>(fn: () => Promise<T>): Promise<T> {
    if (active >= max) await new Promise<void>((r) => queue.push(r));
    active++;
    try {
      return await fn();
    } finally {
      active--;
      queue.shift()?.();
    }
  };
}
