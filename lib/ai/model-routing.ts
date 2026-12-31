import "server-only";
import type {
  ChatCompletion,
  ChatCompletionCreateParamsNonStreaming,
} from "openai/resources/chat/completions";
import { isK3, kimiChat, kimiConfig } from "@/lib/ai/kimi";
import {
  isRouteInvalidating,
  isYouModelUnavailable,
  listYouModels,
  markYouModelUnavailable,
  statusOf,
  youChat,
  youConfigured,
  youModelKnownMissing,
  youModelLimits,
} from "@/lib/ai/youcom/client";
import { recordAiUsage, type RunCost } from "@/lib/ai/tools/shared";

/**
 * Configurable AI model routing. Each FlowMuse task can be served by the existing
 * Requesty gateway (default — unchanged behavior) or by the You.com Inference Router,
 * selected purely through environment variables, so business logic never hardcodes
 * a provider or model:
 *
 *   AI_ROUTE_<TASK>=<provider>:<model>     provider = requesty | youcom
 *   AI_ROUTE_DEFAULT=…                    fallback for every task without its own route
 *
 * Tasks without a (valid) route keep the existing REQUESTY_MODEL. A You.com route
 * falls back to the default route when the key is missing or the router rejects the
 * model (401/403/404), so a bad route degrades to current behavior instead of
 * failing a run.
 */

export type AiTask =
  | "business-understanding"
  | "search-intelligence"
  | "lead-qualification"
  | "competitor-intelligence"
  | "outreach";

export type AiProvider = "requesty" | "youcom";

export type AiRoute = { provider: AiProvider; model: string };

const TASK_ENV: Record<AiTask, string> = {
  "business-understanding": "AI_ROUTE_BUSINESS_UNDERSTANDING",
  "search-intelligence": "AI_ROUTE_SEARCH_INTELLIGENCE",
  "lead-qualification": "AI_ROUTE_LEAD_QUALIFICATION",
  "competitor-intelligence": "AI_ROUTE_COMPETITOR_INTELLIGENCE",
  outreach: "AI_ROUTE_OUTREACH",
};

const DEFAULT_ROUTE_ENV = "AI_ROUTE_DEFAULT";

const warned = new Set<string>();
function warnOnce(key: string, message: string) {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(message);
}

/** The unchanged default: whatever REQUESTY_MODEL says (kimiConfig throws when unset). */
function defaultRoute(): AiRoute {
  const { model } = kimiConfig();
  return { provider: "requesty", model };
}

function parseRouteEnv(name: string): AiRoute | null {
  const raw = process.env[name]?.trim();
  if (!raw) return null;
  const sep = raw.indexOf(":");
  const provider = sep > 0 ? raw.slice(0, sep).trim().toLowerCase() : "";
  const model = sep > 0 ? raw.slice(sep + 1).trim() : "";
  if ((provider === "requesty" || provider === "youcom") && model) return { provider, model };
  warnOnce(
    `route:${name}`,
    `[ai-routing] ${name}="${raw.slice(0, 80)}" is invalid — expected "requesty:<model>" or "youcom:<model>". Using the default route.`
  );
  return null;
}

/**
 * Resolves the route for a task. Sync on purpose (call sites are sync); the You.com
 * catalog is warmed in the background and consulted only when already cached, so a
 * cold cache never blocks a call — an unavailable model surfaces as a 403 on the
 * first call and is then remembered (markYouModelUnavailable).
 */
export function resolveAiRoute(task?: AiTask): AiRoute {
  const parsed = (task ? parseRouteEnv(TASK_ENV[task]) : null) ?? parseRouteEnv(DEFAULT_ROUTE_ENV);
  if (!parsed) return defaultRoute();

  if (parsed.provider === "requesty") return parsed;

  if (!youConfigured()) {
    warnOnce(
      "youcom:key",
      "[ai-routing] a You.com route is configured but YDC_API_KEY is not set — falling back to the default route."
    );
    return defaultRoute();
  }
  if (isYouModelUnavailable(parsed.model) || youModelKnownMissing(parsed.model)) {
    warnOnce(
      `youcom:model:${parsed.model}`,
      `[ai-routing] model "${parsed.model}" is not available to this You.com key — falling back to the default route.`
    );
    return defaultRoute();
  }
  // Warm/refresh the catalog (fail-soft, rate-limited by its TTL) so the next
  // resolution can verify availability without a network call.
  void listYouModels().catch(() => {});
  return parsed;
}

const YOU_REASONING_EFFORTS = new Set(["minimal", "low", "medium", "high"]);
let reasoningModels: RegExp | null | undefined;

/** Models that receive `reasoning_effort` on You.com (router forwards it; others may 400). */
function youSendReasoning(model: string): string | null {
  const effort = process.env.YOUCOM_REASONING_EFFORT?.trim().toLowerCase();
  if (!effort || !YOU_REASONING_EFFORTS.has(effort)) return null;
  if (reasoningModels === undefined) {
    const pattern = process.env.YOUCOM_REASONING_MODELS?.trim() || "kimi-k3";
    try {
      reasoningModels = new RegExp(pattern, "i");
    } catch {
      reasoningModels = null;
      warnOnce("youcom:regex", `[ai-routing] YOUCOM_REASONING_MODELS is not a valid regex; reasoning_effort will not be sent.`);
    }
  }
  return reasoningModels?.test(model) ? effort : null;
}

function isRouterWebTool(tool: unknown): boolean {
  const t = tool as { type?: unknown } | null;
  return !!t && typeof t === "object" && (t.type === "web_search" || t.type === "web_extract");
}

/**
 * Applies per-provider request policy:
 *  - Requesty: K3 keeps its reasoning_effort behavior (unchanged from today), and the
 *    router's built-in web tools are stripped (Requesty rejects unknown tool types) —
 *    this is what makes a You.com → default-route fallback safe mid-run.
 *  - You.com: reasoning_effort only for opted-in models; max_tokens clamped to the
 *    published per-model output limit when the catalog reports one.
 */
function prepareParams(route: AiRoute, params: AiChatParams): ChatCompletionCreateParamsNonStreaming {
  const out: ChatCompletionCreateParamsNonStreaming = { ...params, model: route.model };
  if (route.provider === "requesty") {
    if (Array.isArray(out.tools)) {
      const cleaned = out.tools.filter((t) => !isRouterWebTool(t));
      if (cleaned.length !== out.tools.length) {
        if (cleaned.length) out.tools = cleaned;
        else {
          delete out.tools;
          delete out.tool_choice;
        }
      }
    }
    if (isK3(route.model) && out.reasoning_effort == null) out.reasoning_effort = kimiConfig().reasoningEffort;
    return out;
  }
  const effort = youSendReasoning(route.model);
  if (effort && out.reasoning_effort == null) {
    out.reasoning_effort = effort as ChatCompletionCreateParamsNonStreaming["reasoning_effort"];
  }
  const limits = youModelLimits(route.model);
  if (limits?.maxTokens && typeof out.max_tokens === "number" && out.max_tokens > limits.maxTokens) {
    out.max_tokens = limits.maxTokens;
  }
  return out;
}

/** Callers omit `model` — the resolved route always supplies it. */
export type AiChatParams = Omit<ChatCompletionCreateParamsNonStreaming, "model"> & { model?: string };

async function callRoute(
  route: AiRoute,
  params: AiChatParams,
  options: { signal?: AbortSignal; cost?: RunCost }
): Promise<ChatCompletion> {
  const prepared = prepareParams(route, params);
  const res =
    route.provider === "youcom"
      ? await youChat(prepared, { signal: options.signal })
      : await kimiChat(prepared, { signal: options.signal });
  if (options.cost) recordAiUsage(options.cost, route.model, res.usage);
  return res;
}

export type AiChatOptions = { signal?: AbortSignal; cost?: RunCost };

/**
 * One chat completion through the configured route. Token usage is recorded on the
 * run's cost accumulator against the model that actually served the call.
 * A You.com route invalidated by the router (401/403/404) is remembered and the
 * call retried once on the default route — bounded to one fallback per call.
 */
export async function aiChat(
  task: AiTask | undefined,
  params: AiChatParams,
  options: AiChatOptions = {}
): Promise<ChatCompletion> {
  const route = resolveAiRoute(task);
  try {
    return await callRoute(route, params, options);
  } catch (err) {
    if (route.provider !== "youcom" || !task || !isRouteInvalidating(err)) throw err;
    markYouModelUnavailable(route.model);
    warnOnce(
      `youcom:invalidate:${route.model}`,
      `[ai-routing] You.com rejected model "${route.model}" (HTTP ${statusOf(err)}) — model marked unavailable, retrying on the default route.`
    );
    const fallback = resolveAiRoute(undefined);
    if (fallback.provider === route.provider && fallback.model === route.model) throw err;
    return await callRoute(fallback, params, options);
  }
}
