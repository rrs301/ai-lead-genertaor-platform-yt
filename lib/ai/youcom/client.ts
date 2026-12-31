import "server-only";
import OpenAI from "openai";
import { randomUUID } from "node:crypto";
import type {
  ChatCompletion,
  ChatCompletionChunk,
  ChatCompletionCreateParams,
  ChatCompletionCreateParamsNonStreaming,
} from "openai/resources/chat/completions";
import type { Stream } from "openai/streaming";
import { withResilience } from "@/lib/resilience";

/**
 * You.com Inference Router — OpenAI-compatible AI provider.
 * Server-only: the key never reaches the browser and is never logged.
 *
 * Env:
 *   YDC_API_KEY           required for every call (Authorization: Bearer …)
 *   YOU_BASE_URL          default https://api.you.com/v1
 *
 * Docs: https://you.com/docs/guides/inference-router
 */

const DEFAULT_BASE_URL = "https://api.you.com/v1";
const MODEL_LIST_TTL_MS = 10 * 60_000;
const MODEL_LIST_TIMEOUT_MS = 15_000;

export function youConfigured(): boolean {
  return !!process.env.YDC_API_KEY;
}

export function youConfig() {
  const apiKey = process.env.YDC_API_KEY;
  if (!apiKey) throw new Error("YDC_API_KEY is not set");
  return {
    apiKey,
    baseURL: (process.env.YOU_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, ""),
  };
}

let client: OpenAI | null = null;

export function you() {
  if (!client) {
    const { apiKey, baseURL } = youConfig();
    // Separate breaker from the Requesty "ai" key: one provider failing must not
    // fail-fast calls to the other.
    client = new OpenAI({ apiKey, baseURL, timeout: 120_000, maxRetries: 2 });
  }
  return client;
}

/** Test/script hook: drop the cached client after env changes. */
export function resetYouClient() {
  client = null;
}

/**
 * One non-streaming chat completion behind the "ai-youcom" circuit breaker —
 * the same fail-fast + watchdog pattern as kimiChat(): the SDK's own retries
 * (maxRetries: 2) handle transient faults, this layer caps the whole call at
 * 150 s and carries a fresh Idempotency-Key so a lost response is not double-charged.
 */
export function youChat(
  params: ChatCompletionCreateParamsNonStreaming,
  options: { signal?: AbortSignal } = {}
): Promise<ChatCompletion> {
  const idempotencyKey = randomUUID();
  return withResilience(
    "ai-youcom",
    (attemptSignal) => you().chat.completions.create(params, { ...options, signal: attemptSignal, idempotencyKey }),
    {
      retries: 0,
      signal: options.signal,
      totalBudgetMs: 150_000,
      label: "youcom",
    }
  );
}

/**
 * Streaming chat completion (SSE). Nothing in the current flows streams, but the
 * router supports it (`stream: true`, `stream_options.include_usage`), so callers
 * that need incremental output can use this. No resilience wrapper: the caller
 * owns the stream lifecycle (the SDK surfaces connection errors per chunk).
 */
export function youChatStream(
  params: ChatCompletionCreateParams & { stream: true },
  options: { signal?: AbortSignal } = {}
): Promise<Stream<ChatCompletionChunk>> {
  return you().chat.completions.create(params, { ...options });
}

/* ---------- Dynamic model discovery ---------- */

export type YouModel = {
  id: string;
  displayName?: string;
  company?: string | null;
  capabilities?: { input?: string[]; output?: string[] };
  /** Context window; only present when the router publishes a limit for every request. */
  maxInputTokens?: number;
  /** Largest output a request may ask for; omitted when not published. */
  maxTokens?: number;
};

type ModelCache = { at: number; models: YouModel[]; verified: boolean };

let modelCache: ModelCache | null = null;
/** Models the router rejected (403/404) — never routed to again this process. */
const unavailableModels = new Set<string>();

function normalizeModel(raw: unknown): YouModel | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.id !== "string" || !m.id.trim()) return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);
  const caps = m.capabilities && typeof m.capabilities === "object" ? (m.capabilities as Record<string, unknown>) : null;
  return {
    id: m.id,
    displayName: typeof m.display_name === "string" ? m.display_name : undefined,
    company: typeof m.company === "string" ? m.company : null,
    capabilities: caps
      ? {
          input: Array.isArray(caps.input) ? caps.input.filter((x): x is string => typeof x === "string") : undefined,
          output: Array.isArray(caps.output) ? caps.output.filter((x): x is string => typeof x === "string") : undefined,
        }
      : undefined,
    maxInputTokens: num(m.max_input_tokens),
    maxTokens: num(m.max_tokens),
  };
}

/**
 * Models the configured key may call (GET /v1/models — access is per account, so
 * this list is the source of truth; never hardcode a catalog). Cached for 10 min.
 * Fail-soft: a failed fetch returns the last known list (or []) so a transient
 * models-endpoint problem never blocks a run.
 */
export async function listYouModels(opts: { signal?: AbortSignal; force?: boolean } = {}): Promise<YouModel[]> {
  if (!opts.force && modelCache && Date.now() - modelCache.at < MODEL_LIST_TTL_MS) return modelCache.models;
  const { apiKey, baseURL } = youConfig();
  try {
    const timeout = AbortSignal.timeout(MODEL_LIST_TIMEOUT_MS);
    const signal = opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout;
    const res = await fetch(`${baseURL}/models`, {
      method: "GET",
      cache: "no-store",
      signal,
      headers: { authorization: `Bearer ${apiKey}`, accept: "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { data?: unknown };
    const models = Array.isArray(data.data) ? data.data.map(normalizeModel).filter((m): m is YouModel => !!m) : [];
    modelCache = { at: Date.now(), models, verified: true };
    return models;
  } catch (err) {
    // Never include headers/key in the message. Back off by refreshing the TTL so a
    // persistently failing endpoint is not re-hit on every single call.
    console.warn("[youcom] model discovery failed:", (err as Error).message);
    modelCache = modelCache ? { ...modelCache, at: Date.now() } : { at: Date.now(), models: [], verified: false };
    return modelCache.models;
  }
}

/** True when a previously fetched (trusted) catalog is cached and does not list `model`. */
export function youModelKnownMissing(model: string): boolean {
  if (!modelCache?.verified || !modelCache.models.length) return false;
  if (unavailableModels.has(model)) return true;
  return !modelCache.models.some((m) => m.id === model);
}

/** Token limits for `model` from the last successful catalog fetch (null when unknown). */
export function youModelLimits(model: string): { maxInputTokens?: number; maxTokens?: number } | null {
  const hit = modelCache?.models.find((m) => m.id === model);
  if (!hit) return null;
  return { maxInputTokens: hit.maxInputTokens, maxTokens: hit.maxTokens };
}

/** Remember a model the router refused (403/404) so routing stops selecting it. */
export function markYouModelUnavailable(model: string) {
  unavailableModels.add(model);
}

export function isYouModelUnavailable(model: string): boolean {
  return unavailableModels.has(model);
}

/** Test hook: clear the model catalog and negative cache. */
export function resetYouModelCache() {
  modelCache = null;
  unavailableModels.clear();
}

/** Test/script hook: seed the catalog without a network call. */
export function primeYouModels(models: YouModel[], verified = true) {
  modelCache = { at: Date.now(), models, verified };
}

/* ---------- Error classification (for routing fallback) ---------- */

/** HTTP status of an OpenAI SDK / fetch error, or 0. Never reads message bodies (may hold key material). */
export function statusOf(err: unknown): number {
  const e = err as { status?: unknown; response?: { status?: unknown } } | null;
  if (typeof e?.status === "number") return e.status;
  if (typeof e?.response?.status === "number") return e.response.status;
  return 0;
}

/**
 * True when the error means "this route is unusable" (bad key, no access to the
 * model, unknown model) and the caller should fall back to the default route
 * instead of burning the run budget on retries. 400/429/5xx are NOT included:
 * those are request- or rate-level, and falling back would hide real faults.
 */
export function isRouteInvalidating(err: unknown): boolean {
  const status = statusOf(err);
  return status === 401 || status === 403 || status === 404;
}
