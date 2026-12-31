import { after, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";

/**
 * You.com Inference Router + Web Search integration tests — fully mocked.
 * No live API calls: global fetch is replaced with a dispatcher at import time,
 * before any OpenAI client is constructed, and every test routes through it.
 */

/* ---------------- env baseline (set before any client is constructed) -------- */

const REQUESTY_BASE = "https://router.test/v1";
const YOUCOM_BASE = "https://api.you.com/v1";
const REQUESTY_MODEL = "moonshot/kimi-k3.1-pro";

const MANAGED_KEYS = [
  "YDC_API_KEY",
  "YOU_BASE_URL",
  "YOU_SEARCH_URL",
  "YOUCOM_SEARCH_ENABLED",
  "YOUCOM_WEB_TOOLS",
  "YOUCOM_REASONING_EFFORT",
  "YOUCOM_REASONING_MODELS",
  "AI_ROUTE_DEFAULT",
  "AI_ROUTE_BUSINESS_UNDERSTANDING",
  "AI_ROUTE_SEARCH_INTELLIGENCE",
  "AI_ROUTE_LEAD_QUALIFICATION",
  "AI_ROUTE_COMPETITOR_INTELLIGENCE",
  "AI_ROUTE_OUTREACH",
  "AI_MODEL_PRICING",
  "COST_YOU_SEARCH_CREDIT_MICROS",
  "COST_YOU_EXTRACT_CREDIT_MICROS",
  "REQUESTY_API_KEY",
  "REQUESTY_BASE_URL",
  "REQUESTY_MODEL",
  "TAVILY_API_KEY",
  "YOUCOM_TEST_KEY",
];
const savedEnv: Record<string, string | undefined> = {};
for (const k of MANAGED_KEYS) savedEnv[k] = process.env[k];

function setEnv(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}
function clearRoutes() {
  for (const k of MANAGED_KEYS) if (k.startsWith("AI_ROUTE_")) setEnv(k, undefined);
}

process.env.REQUESTY_API_KEY = "test-requesty-key";
process.env.REQUESTY_BASE_URL = REQUESTY_BASE;
process.env.REQUESTY_MODEL = REQUESTY_MODEL;
setEnv("YDC_API_KEY", undefined);
setEnv("YOU_BASE_URL", undefined);
setEnv("YOUCOM_SEARCH_ENABLED", undefined);
clearRoutes();

/* ---------------- fetch dispatcher (installed before client construction) ---- */

type Handler = (url: string, init?: RequestInit) => Promise<Response>;
let handler: Handler = async (url) => {
  throw new Error(`unexpected live fetch: ${url}`);
};
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input);
  return handler(url, init);
}) as typeof globalThis.fetch;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function completion(overrides: Record<string, unknown> = {}) {
  return {
    id: "cmpl_1",
    object: "chat.completion",
    created: 1,
    model: "test-model",
    choices: [{ index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    ...overrides,
  };
}

/* ---------------- modules under test --------------------------------------- */

import {
  isRouteInvalidating,
  listYouModels,
  markYouModelUnavailable,
  primeYouModels,
  resetYouClient,
  resetYouModelCache,
  statusOf,
  youChatStream,
  youConfig,
  youConfigured,
  youModelKnownMissing,
  youModelLimits,
} from "../lib/ai/youcom/client";
import { aiChat, resolveAiRoute } from "../lib/ai/model-routing";
import {
  normalizeYouWebResults,
  youWebExtractTool,
  youWebResultsOf,
  youWebSearchTool,
} from "../lib/ai/youcom/web-tools";
import { youSearch, youSearchEnabled } from "../lib/ai/youcom/search";
import { webSearch } from "../lib/ai/tools/web-search";
import { createRunCost, createToolContext, recordAiUsage } from "../lib/ai/tools/shared";
import { estimateRunCostMicros, EXECUTION_BUDGETS } from "../lib/billing/costs";
import { kimiJson } from "../lib/ai/json";
import { isTransient } from "../lib/resilience";

beforeEach(() => {
  for (const k of MANAGED_KEYS) setEnv(k, savedEnv[k]);
  clearRoutes();
  setEnv("YDC_API_KEY", undefined);
  setEnv("YOU_BASE_URL", undefined);
  setEnv("YOUCOM_SEARCH_ENABLED", undefined);
  setEnv("AI_MODEL_PRICING", undefined);
  setEnv("COST_YOU_SEARCH_CREDIT_MICROS", undefined);
  setEnv("COST_YOU_EXTRACT_CREDIT_MICROS", undefined);
  setEnv("TAVILY_API_KEY", undefined);
  process.env.REQUESTY_API_KEY = "test-requesty-key";
  process.env.REQUESTY_BASE_URL = REQUESTY_BASE;
  process.env.REQUESTY_MODEL = REQUESTY_MODEL;
  resetYouClient();
  resetYouModelCache();
  handler = async (url) => {
    throw new Error(`unexpected live fetch: ${url}`);
  };
});

after(() => {
  globalThis.fetch = realFetch;
  for (const k of MANAGED_KEYS) setEnv(k, savedEnv[k]);
  resetYouClient();
  resetYouModelCache();
});

/* ======================= auth & configuration ============================== */

describe("You.com auth & configuration", () => {
  it("requires YDC_API_KEY server-side and never fabricates one", () => {
    assert.equal(youConfigured(), false);
    assert.throws(() => youConfig(), /YDC_API_KEY is not set/);
  });

  it("reports configured only when the key is present", () => {
    setEnv("YDC_API_KEY", "ydc-test-key");
    assert.equal(youConfigured(), true);
    const cfg = youConfig();
    assert.equal(cfg.apiKey, "ydc-test-key");
    assert.equal(cfg.baseURL, YOUCOM_BASE);
  });

  it("sends the key as an Authorization bearer on model discovery and never logs it", async () => {
    setEnv("YDC_API_KEY", "ydc-super-secret");
    let seenAuth: string | null = null;
    let seenUrl = "";
    handler = async (url, init) => {
      seenUrl = url;
      seenAuth = new Headers(init?.headers).get("authorization");
      return json({ data: [{ id: "model-a", display_name: "A" }] });
    };
    const warnings: string[] = [];
    const origWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(" "));
    try {
      const models = await listYouModels({ force: true });
      assert.equal(models.length, 1);
      assert.equal(seenUrl, `${YOUCOM_BASE}/models`);
      assert.equal(seenAuth, "Bearer ydc-super-secret");
      // Fail-soft path: a failure must never echo the key or auth header.
      handler = async () => json({ error: "nope" }, 500);
      await listYouModels({ force: true });
    } finally {
      console.warn = origWarn;
    }
    assert.ok(!warnings.some((w) => w.includes("ydc-super-secret")), "key leaked into logs");
  });

  it("Web Search API is opt-in and missing-key calls fail loudly", async () => {
    assert.equal(youSearchEnabled(), false); // key missing
    setEnv("YDC_API_KEY", "k");
    assert.equal(youSearchEnabled(), false); // flag missing
    setEnv("YOUCOM_SEARCH_ENABLED", "true");
    assert.equal(youSearchEnabled(), true);
    setEnv("YDC_API_KEY", undefined);
    await assert.rejects(() => youSearch("q"), /YDC_API_KEY is not set/);
  });
});

/* ==================== dynamic model discovery ============================== */

describe("dynamic model discovery (GET /v1/models)", () => {
  it("normalizes the documented fields and drops malformed entries", async () => {
    setEnv("YDC_API_KEY", "k");
    handler = async () =>
      json({
        data: [
          {
            id: "m1",
            display_name: "Model One",
            company: "acme",
            capabilities: { input: ["text", 7], output: ["text"] },
            max_input_tokens: 131_072,
            max_tokens: 16_384,
          },
          { display_name: "no id" },
          { id: "" },
          "garbage",
        ],
      });
    const models = await listYouModels({ force: true });
    assert.equal(models.length, 1);
    assert.deepEqual(models[0], {
      id: "m1",
      displayName: "Model One",
      company: "acme",
      capabilities: { input: ["text"], output: ["text"] },
      maxInputTokens: 131_072,
      maxTokens: 16_384,
    });
    assert.equal(youModelKnownMissing("other-model"), true); // trusted catalog, absent
    assert.equal(youModelKnownMissing("m1"), false);
    assert.deepEqual(youModelLimits("m1"), { maxInputTokens: 131_072, maxTokens: 16_384 });
    assert.equal(youModelLimits("nope"), null);
  });

  it("caches the catalog inside its TTL and refetches when forced", async () => {
    setEnv("YDC_API_KEY", "k");
    let calls = 0;
    handler = async () => {
      calls++;
      return json({ data: [{ id: `m${calls}` }] });
    };
    await listYouModels({ force: true });
    await listYouModels();
    await listYouModels();
    assert.equal(calls, 1);
    await listYouModels({ force: true });
    assert.equal(calls, 2);
  });

  it("fails soft: a broken models endpoint returns the last known list, never throws", async () => {
    setEnv("YDC_API_KEY", "k");
    handler = async () => json({ data: [{ id: "cached-model" }] });
    await listYouModels({ force: true });
    handler = async () => json({ error: "boom" }, 503);
    const models = await listYouModels({ force: true });
    assert.equal(models.length, 1);
    assert.equal(models[0].id, "cached-model");
    // Negative cache: a refused model is never routed to again.
    markYouModelUnavailable("refused-model");
    assert.equal(youModelKnownMissing("refused-model"), true);
    resetYouModelCache();
    assert.equal(youModelKnownMissing("refused-model"), false);
  });
});

/* ============================ model routing ================================ */

describe("configurable model routing", () => {
  it("keeps the existing Requesty default when no route is configured", () => {
    const route = resolveAiRoute("lead-qualification");
    assert.deepEqual(route, { provider: "requesty", model: REQUESTY_MODEL });
  });

  it("honors a per-task You.com route when the key is present", () => {
    setEnv("YDC_API_KEY", "k");
    primeYouModels([{ id: "you-smart" }]);
    setEnv("AI_ROUTE_LEAD_QUALIFICATION", "youcom:you-smart");
    assert.deepEqual(resolveAiRoute("lead-qualification"), { provider: "youcom", model: "you-smart" });
    // Unrouted tasks are untouched.
    assert.deepEqual(resolveAiRoute("outreach"), { provider: "requesty", model: REQUESTY_MODEL });
  });

  it("falls back to the default route when YDC_API_KEY is missing", () => {
    primeYouModels([{ id: "you-smart" }]);
    setEnv("AI_ROUTE_SEARCH_INTELLIGENCE", "youcom:you-smart");
    assert.deepEqual(resolveAiRoute("search-intelligence"), { provider: "requesty", model: REQUESTY_MODEL });
  });

  it("falls back when the catalog says the model is not available to this key", () => {
    setEnv("YDC_API_KEY", "k");
    primeYouModels([{ id: "allowed-model" }]);
    setEnv("AI_ROUTE_BUSINESS_UNDERSTANDING", "youcom:missing-model");
    assert.deepEqual(resolveAiRoute("business-understanding"), { provider: "requesty", model: REQUESTY_MODEL });
    markYouModelUnavailable("refused");
    setEnv("AI_ROUTE_BUSINESS_UNDERSTANDING", "youcom:refused");
    assert.deepEqual(resolveAiRoute("business-understanding"), { provider: "requesty", model: REQUESTY_MODEL });
  });

  it("uses AI_ROUTE_DEFAULT for tasks without their own route", () => {
    setEnv("YDC_API_KEY", "k");
    primeYouModels([{ id: "you-smart" }]);
    setEnv("AI_ROUTE_DEFAULT", "youcom:you-smart");
    assert.deepEqual(resolveAiRoute("outreach"), { provider: "youcom", model: "you-smart" });
    setEnv("AI_ROUTE_OUTREACH", "requesty:cheap-model");
    assert.deepEqual(resolveAiRoute("outreach"), { provider: "requesty", model: "cheap-model" });
  });

  it("rejects malformed route values instead of guessing", () => {
    setEnv("AI_ROUTE_OUTREACH", "banana");
    setEnv("AI_ROUTE_SEARCH_INTELLIGENCE", "provider-without-separator");
    assert.deepEqual(resolveAiRoute("outreach"), { provider: "requesty", model: REQUESTY_MODEL });
    assert.deepEqual(resolveAiRoute("search-intelligence"), { provider: "requesty", model: REQUESTY_MODEL });
  });

  it("resolves a cold You.com route without blocking on the network", () => {
    setEnv("YDC_API_KEY", "k");
    handler = async () => json({ error: "slow" }, 503);
    setEnv("AI_ROUTE_OUTREACH", "youcom:cold-model");
    assert.deepEqual(resolveAiRoute("outreach"), { provider: "youcom", model: "cold-model" });
  });
});

/* ================= chat completions, tools, fallback ======================= */

describe("chat completions through the routing layer", () => {
  it("routes the request body to the You.com model and records per-model usage", async () => {
    setEnv("YDC_API_KEY", "k");
    primeYouModels([{ id: "you-model" }]);
    setEnv("AI_ROUTE_SEARCH_INTELLIGENCE", "youcom:you-model");
    let body: Record<string, unknown> = {};
    handler = async (_url, init) => {
      body = JSON.parse(String(init?.body));
      return json(completion({ model: "you-model" }));
    };
    const cost = createRunCost();
    const res = await aiChat(
      "search-intelligence",
      { messages: [{ role: "user", content: "hi" }], max_tokens: 100 },
      { cost }
    );
    assert.equal(body.model, "you-model");
    assert.equal(res.choices[0]?.message.content, "ok");
    assert.deepEqual(cost.usageByModel["you-model"], { calls: 1, input: 10, output: 5 });
    assert.equal(cost.kimiCalls, 1);
    assert.deepEqual(cost.modelsUsed, ["you-model"]);
  });

  it("preserves function calling end-to-end", async () => {
    setEnv("YDC_API_KEY", "k");
    primeYouModels([{ id: "you-model" }]);
    setEnv("AI_ROUTE_SEARCH_INTELLIGENCE", "youcom:you-model");
    handler = async () =>
      json(
        completion({
          choices: [
            {
              index: 0,
              message: {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    id: "call_1",
                    type: "function",
                    function: { name: "web_search", arguments: JSON.stringify({ query: "crm" }) },
                  },
                ],
              },
              finish_reason: "tool_calls",
            },
          ],
        })
      );
    const res = await aiChat("search-intelligence", {
      messages: [{ role: "user", content: "find leads" }],
      tools: [
        {
          type: "function",
          function: {
            name: "web_search",
            description: "search",
            parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
          },
        },
      ],
      tool_choice: "auto",
      max_tokens: 500,
    });
    const calls = res.choices[0]?.message.tool_calls;
    assert.equal(calls?.length, 1);
    const fn = (calls?.[0] as { function?: { name: string; arguments: string } }).function;
    assert.equal(fn?.name, "web_search");
    assert.deepEqual(JSON.parse(fn?.arguments ?? "{}"), { query: "crm" });
  });

  it("sends built-in web tools to You.com but strips them for Requesty", async () => {
    let sent: unknown;
    const tools = [
      { type: "web_search", max_search_rounds: 3 },
      { type: "function", function: { name: "reddit_search", parameters: { type: "object", properties: {} } } },
    ];
    // You.com route: router tools survive.
    setEnv("YDC_API_KEY", "k");
    primeYouModels([{ id: "you-model" }]);
    setEnv("AI_ROUTE_SEARCH_INTELLIGENCE", "youcom:you-model");
    handler = async (_url, init) => {
      sent = JSON.parse(String(init?.body)).tools;
      return json(completion());
    };
    await aiChat("search-intelligence", { messages: [{ role: "user", content: "x" }], tools: tools as never });
    assert.equal((sent as { type: string }[]).some((t) => t.type === "web_search"), true);

    // Default Requesty route: unknown tool types are stripped (Requesty would 400).
    clearRoutes();
    handler = async (_url, init) => {
      sent = JSON.parse(String(init?.body)).tools;
      return json(completion());
    };
    await aiChat("search-intelligence", { messages: [{ role: "user", content: "x" }], tools: tools as never });
    assert.equal((sent as { type: string }[]).some((t) => t.type === "web_search"), false);
    assert.equal((sent as { type: string }[]).some((t) => t.type === "function"), true);
  });

  it("falls back to the default route once when the router rejects the model", async () => {
    setEnv("YDC_API_KEY", "k");
    primeYouModels([{ id: "bad-model" }]);
    setEnv("AI_ROUTE_SEARCH_INTELLIGENCE", "youcom:bad-model");
    const hits: string[] = [];
    handler = async (url) => {
      hits.push(url);
      if (url.includes("api.you.com")) return json({ error: { message: "no access", type: "invalid_request_error" } }, 403);
      return json(completion({ model: REQUESTY_MODEL }));
    };
    const res = await aiChat("search-intelligence", { messages: [{ role: "user", content: "x" }] });
    assert.equal(res.choices[0]?.message.content, "ok");
    assert.equal(hits.filter((u) => u.includes("api.you.com")).length, 1); // bounded: one attempt
    assert.equal(hits.filter((u) => u.includes("router.test")).length, 1); // then default route
    assert.equal(youModelKnownMissing("bad-model"), true); // remembered as unusable
    assert.deepEqual(resolveAiRoute("search-intelligence"), { provider: "requesty", model: REQUESTY_MODEL });
  });

  it("does not fall back on rate limits (429) — they are the caller's to pace", async () => {
    setEnv("YDC_API_KEY", "k");
    primeYouModels([{ id: "busy-model" }]);
    setEnv("AI_ROUTE_SEARCH_INTELLIGENCE", "youcom:busy-model");
    const hits: string[] = [];
    // retry-after: 0 keeps the SDK's own bounded retries fast in tests.
    handler = async (url) => {
      hits.push(url);
      return new Response(JSON.stringify({ error: { message: "rate limited", type: "rate_limit_error" } }), {
        status: 429,
        headers: { "content-type": "application/json", "retry-after": "0" },
      });
    };
    await assert.rejects(
      () => aiChat("search-intelligence", { messages: [{ role: "user", content: "x" }] }),
      (err: { status?: number }) => err?.status === 429
    );
    assert.equal(hits.some((u) => u.includes("router.test")), false); // no silent fallback
    assert.equal(youModelKnownMissing("busy-model"), false); // not marked unusable
  });

  it("classifies failures: 401/403/404 invalidate a route, 429/5xx do not", () => {
    assert.equal(isRouteInvalidating({ status: 401 }), true);
    assert.equal(isRouteInvalidating({ status: 403 }), true);
    assert.equal(isRouteInvalidating({ status: 404 }), true);
    assert.equal(isRouteInvalidating({ status: 400 }), false);
    assert.equal(isRouteInvalidating({ status: 429 }), false);
    assert.equal(isRouteInvalidating({ status: 503 }), false);
    assert.equal(isRouteInvalidating(null), false);
    assert.equal(statusOf({ response: { status: 403 } }), 403);
    assert.equal(statusOf(new Error("x")), 0);
    assert.equal(isTransient({ status: 429 }), true);
    assert.equal(isTransient({ status: 403 }), false);
  });

  it("structured-output helper works through a routed model", async () => {
    setEnv("YDC_API_KEY", "k");
    primeYouModels([{ id: "you-model" }]);
    setEnv("AI_ROUTE_LEAD_QUALIFICATION", "youcom:you-model");
    handler = async () => json(completion({ choices: [{ index: 0, message: { role: "assistant", content: '{"score": 7}' }, finish_reason: "stop" }] }));
    const schema = z.object({ score: z.number() });
    const cost = createRunCost();
    const out = await kimiJson(schema, "sys", "user", { cost, task: "lead-qualification" });
    assert.deepEqual(out, { score: 7 });
    assert.deepEqual(cost.usageByModel["you-model"], { calls: 1, input: 10, output: 5 });
  });
});

/* ============================== streaming ================================== */

describe("streaming chat completions", () => {
  it("consumes SSE chunks and carries usage metadata", async () => {
    setEnv("YDC_API_KEY", "k");
    resetYouClient();
    const sse = [
      'data: {"id":"c1","object":"chat.completion.chunk","created":1,"model":"you-model","choices":[{"index":0,"delta":{"role":"assistant"},"finish_reason":null}]}',
      'data: {"id":"c1","object":"chat.completion.chunk","created":1,"model":"you-model","choices":[{"index":0,"delta":{"content":"hel"},"finish_reason":null}]}',
      'data: {"id":"c1","object":"chat.completion.chunk","created":1,"model":"you-model","choices":[{"index":0,"delta":{"content":"lo"},"finish_reason":null}]}',
      'data: {"id":"c1","object":"chat.completion.chunk","created":1,"model":"you-model","choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":4,"completion_tokens":2,"total_tokens":6}}',
      "data: [DONE]",
      "",
    ].join("\n\n");
    handler = async () =>
      new Response(sse, { status: 200, headers: { "content-type": "text/event-stream" } });
    const stream = await youChatStream({ model: "you-model", messages: [{ role: "user", content: "hi" }], stream: true });
    let text = "";
    let usage: { prompt_tokens?: number } | undefined;
    for await (const chunk of stream) {
      const delta = (chunk as { choices?: { delta?: { content?: string } }[] }).choices?.[0]?.delta;
      if (delta?.content) text += delta.content;
      usage = (chunk as { usage?: { prompt_tokens?: number } }).usage ?? usage;
    }
    assert.equal(text, "hello");
    assert.equal(usage?.prompt_tokens, 4);
  });
});

/* ========================= built-in web tools ============================== */

describe("built-in web_search / web_extract tools", () => {
  it("builds the exact documented shapes with clamped bounds", () => {
    const search = youWebSearchTool({
      max_search_rounds: 99,
      count: 500,
      freshness: "month",
      include_domains: ["a.com"],
      exclude_domains: ["b.com"],
      boost_domains: ["c.com"],
      crawl_timeout: 999,
    });
    assert.equal(search.type, "web_search");
    assert.equal(search.max_search_rounds, 30); // documented cap
    assert.equal(search.count, 20); // documented cap
    assert.equal(search.crawl_timeout, 60);
    assert.deepEqual(search.include_domains, ["a.com"]);
    assert.equal(search.exclude_domains, undefined); // mutually exclusive with include
    assert.equal(search.boost_domains, undefined); // only when neither filter is set

    const noInclude = youWebSearchTool({ exclude_domains: ["b.com"], boost_domains: ["c.com"] });
    assert.deepEqual(noInclude.exclude_domains, ["b.com"]);
    assert.deepEqual(noInclude.boost_domains, ["c.com"]); // boost is a ranking hint, only blocked by include_domains

    const bare = youWebSearchTool({ max_search_rounds: 0, count: -4 });
    assert.equal(bare.max_search_rounds, 1); // clamped to the documented minimum
    assert.equal(bare.count, 1);

    const extract = youWebExtractTool({ formats: ["markdown"], crawl_timeout: 30, max_age: 60 });
    assert.equal(extract.type, "web_extract");
    assert.deepEqual(extract.formats, ["markdown"]);
    assert.equal(extract.max_age, 60);
    assert.deepEqual(youWebExtractTool({}).formats, undefined); // only set what we mean
  });

  it("reads web_results off a completion and normalizes sources + citation evidence", () => {
    assert.equal(youWebResultsOf({}), null);
    assert.equal(youWebResultsOf(null), null);
    const web = {
      searches: [
        {
          query: "crm alternatives",
          results: [
            { citation: 1, url: "https://forum.example.com/t/1", title: "Thread", snippet: "we need a crm", published_at: "2026-12-01" },
            { citation: 2, url: "https://forum.example.com/t/1#dup", title: "Same thread", snippet: "dup" }, // dup URL
            { citation: 3, url: "javascript:alert(1)", title: "bad", snippet: "x" }, // rejected scheme
          ],
        },
      ],
      extracts: [{ urls: ["https://forum.example.com/t/1"], pages: [{ citation: 4, url: "https://forum.example.com/t/1", title: "Thread", content: "full page" }] }],
    };
    assert.deepEqual(youWebResultsOf({ web_results: web }), web);
    const { sources, evidence } = normalizeYouWebResults(web);
    assert.equal(sources.length, 1); // dup URL collapsed, bad scheme dropped, extract deduped into it
    assert.equal(sources[0].url, "https://forum.example.com/t/1");
    assert.equal(sources[0].postedAt, "2026-12-01");
    assert.equal(evidence.length, 3); // citations 1, 2, 4 preserved (3 was an invalid scheme)
    assert.deepEqual(evidence.map((e) => e.citation), [1, 2, 4]);
    assert.equal(evidence[2].kind, "extract");
    assert.ok(sources.every((s) => s.text.length <= 1_500));
  });
});

/* ==================== You.com Web Search API provider ====================== */

describe("You.com Web Search API (discovery provider)", () => {
  it("POSTs with X-API-Key, normalizes results, and dedupes", async () => {
    setEnv("YDC_API_KEY", "ydc-key");
    setEnv("YOUCOM_SEARCH_ENABLED", "true");
    const seen: { url?: string; headers?: Headers; body?: Record<string, unknown> } = {};
    handler = async (url, init) => {
      seen.url = url;
      seen.headers = new Headers(init?.headers);
      seen.body = JSON.parse(String(init?.body));
      return json({
        results: {
          web: [
            { url: "https://a.example.com/p1", title: "Post", description: "desc", page_age: "2026-11-01" },
            { url: "https://a.example.com/p1#x", title: "dup", description: "dup" },
            { url: "https://b.example.com/p2", title: "Post 2", snippets: ["s1", "s2"] },
          ],
        },
        metadata: { search_uuid: "u1" },
      });
    };
    const results = await youSearch("best crm for agencies");
    assert.equal(seen.url, "https://ydc-index.io/v1/search");
    assert.equal(seen.headers?.get("x-api-key"), "ydc-key");
    assert.equal(seen.headers?.get("authorization"), null); // never the router's auth header
    assert.equal(seen.headers?.get("content-type"), "application/json");
    assert.deepEqual(seen.body?.query, "best crm for agencies");
    assert.equal(seen.body?.count, 10);
    assert.equal(seen.body?.freshness, "month"); // non-evergreen runs want recent posts
    assert.equal(results.length, 2); // deduped
    assert.equal(results[0].url, "https://a.example.com/p1");
    assert.equal(results[0].postedAt, "2026-11-01");
    assert.equal(results[1].text, "s1\ns2"); // snippets preferred over description
    assert.ok(results.every((r) => r.platform && r.title && r.text));
  });

  it("keeps evergreen mode unrestricted and passes domain filters", async () => {
    setEnv("YDC_API_KEY", "ydc-key");
    setEnv("YOUCOM_SEARCH_ENABLED", "true");
    let body: Record<string, unknown> = {};
    handler = async (_url, init) => {
      body = JSON.parse(String(init?.body));
      return json({ results: { web: [] } });
    };
    await youSearch("q", { evergreen: true, includeDomains: ["g2.com"] });
    assert.equal("freshness" in body, false);
    assert.deepEqual(body.include_domains, ["g2.com"]);
  });

  it("keeps Tavily first: a successful Tavily call never also hits You.com", async () => {
    setEnv("TAVILY_API_KEY", "tavily-key");
    setEnv("YDC_API_KEY", "ydc-key");
    setEnv("YOUCOM_SEARCH_ENABLED", "true");
    const hits: string[] = [];
    handler = async (url) => {
      hits.push(url);
      if (url.includes("api.tavily.com")) {
        return json({ results: [{ url: "https://t.example.com/1", title: "T", content: "c" }] });
      }
      return json({ results: { web: [{ url: "https://y.example.com/1", title: "Y", description: "d" }] } });
    };
    const ctx = createToolContext(undefined, 10, false, createRunCost());
    const results = await webSearch(ctx, "crm alternatives");
    assert.equal(results.length, 1);
    assert.equal(results[0].url, "https://t.example.com/1");
    assert.equal(hits.some((u) => u.includes("ydc-index.io")), false); // not run through both
    assert.equal(ctx.cost?.tavilyCredits, 1);
    assert.equal(ctx.cost?.youSearchCredits, 0);
  });

  it("falls over to You.com only when Tavily fails/returns nothing, and counts credits", async () => {
    setEnv("TAVILY_API_KEY", "tavily-key");
    setEnv("YDC_API_KEY", "ydc-key");
    setEnv("YOUCOM_SEARCH_ENABLED", "true");
    const hits: string[] = [];
    handler = async (url) => {
      hits.push(url);
      if (url.includes("api.tavily.com")) return json({ results: [] });
      return json({ results: { web: [{ url: "https://y.example.com/1", title: "Y", description: "d" }] } });
    };
    const cost = createRunCost();
    const ctx = createToolContext(undefined, 10, false, cost);
    const results = await webSearch(ctx, "crm alternatives");
    assert.equal(results.length, 1);
    assert.equal(results[0].url, "https://y.example.com/1");
    assert.equal(cost.tavilyCredits, 1);
    assert.equal(cost.youSearchCredits, 1);
    assert.equal(hits.some((u) => u.includes("html.duckduckgo.com")), false); // chain stops at first hit
  });

  it("stays out of the chain entirely when the opt-in flag is off", async () => {
    setEnv("TAVILY_API_KEY", "tavily-key");
    setEnv("YDC_API_KEY", "ydc-key"); // key alone must not enable the billed provider
    const hits: string[] = [];
    handler = async (url) => {
      hits.push(url);
      if (url.includes("api.tavily.com")) return json({ results: [{ url: "https://t.example.com/1", title: "T", content: "c" }] });
      throw new Error(`unexpected provider call: ${url}`);
    };
    const ctx = createToolContext(undefined, 10, false, createRunCost());
    const results = await webSearch(ctx, "crm alternatives");
    assert.equal(results.length, 1);
    assert.equal(hits.some((u) => u.includes("ydc-index.io")), false);
  });

  it("skips the billed provider once the run's search credit budget is spent", async () => {
    setEnv("TAVILY_API_KEY", "tavily-key");
    setEnv("YDC_API_KEY", "ydc-key");
    setEnv("YOUCOM_SEARCH_ENABLED", "true");
    const hits: string[] = [];
    handler = async (url) => {
      hits.push(url);
      if (url.includes("api.tavily.com")) return json({ results: [] }); // force failover
      if (url.includes("ydc-index.io")) return json({ results: { web: [{ url: "https://y.example.com/1", title: "Y", description: "d" }] } });
      return new Response("<html></html>", { status: 200 }); // DDG: empty page, no results
    };
    const cost = createRunCost({ maxYouSearchCredits: 0 });
    const ctx = createToolContext(undefined, 10, false, cost);
    await webSearch(ctx, "crm alternatives");
    assert.equal(hits.some((u) => u.includes("ydc-index.io")), false);
    assert.equal(cost.youSearchCredits, 0);
  });
});

/* ========================= cost & usage tracking =========================== */

describe("per-model usage and cost accounting", () => {
  it("accumulates per-model calls/tokens without schema changes", () => {
    const cost = createRunCost();
    recordAiUsage(cost, "cheap-model", { prompt_tokens: 100, completion_tokens: 10 });
    recordAiUsage(cost, "cheap-model", { prompt_tokens: 50, completion_tokens: 5 });
    recordAiUsage(cost, "smart-model", { prompt_tokens: 1_000, completion_tokens: 200 });
    recordAiUsage(cost, "smart-model", null);
    assert.deepEqual(cost.usageByModel, {
      "cheap-model": { calls: 2, input: 150, output: 15 },
      "smart-model": { calls: 2, input: 1_000, output: 200 },
    });
    assert.equal(cost.kimiCalls, 4);
    assert.equal(cost.kimiTokensIn, 1_150);
    assert.equal(cost.kimiTokensOut, 215);
    assert.deepEqual(cost.modelsUsed, ["cheap-model", "smart-model"]);
  });

  it("unchanged behavior without AI_MODEL_PRICING (global env rates only)", () => {
    const base = { inputTokens: 10_000, outputTokens: 2_000, tavilyCredits: 2, hunterCredits: 1, browserDurationMs: 0 };
    const withAttribution = estimateRunCostMicros({ ...base, usageByModel: { "m": { input: 10_000, output: 2_000 } } });
    assert.equal(withAttribution, estimateRunCostMicros(base));
    // 10k in * 1 micro + 2k out * 3 micros + 2 * 8000 + 1 * 30000
    assert.equal(withAttribution, 10_000 + 6_000 + 16_000 + 30_000);
  });

  it("prices opted-in models from AI_MODEL_PRICING and the rest at global rates", () => {
    setEnv(
      "AI_MODEL_PRICING",
      JSON.stringify({ "smart-model": { inputMicrosPer1K: 3_000, outputMicrosPer1K: 15_000 } })
    );
    const micros = estimateRunCostMicros({
      inputTokens: 2_000,
      outputTokens: 1_000,
      tavilyCredits: 0,
      hunterCredits: 0,
      browserDurationMs: 0,
      usageByModel: { "smart-model": { input: 1_000, output: 500 }, "other": { input: 1_000, output: 500 } },
    });
    // smart: 1k * 3000/1k + 0.5k * 15000/1k = 3000 + 7500; other: 1000*1/1k? global = 1 micro per token input, 3 per output:
    // 1000 in * 1 + 500 out * 3 = 1000 + 1500
    assert.equal(micros, 3_000 + 7_500 + 1_000 + 1_500);
    // Broken config falls back to global rates instead of guessing.
    setEnv("AI_MODEL_PRICING", "{not json");
    const fallback = estimateRunCostMicros({
      inputTokens: 1_000,
      outputTokens: 500,
      tavilyCredits: 0,
      hunterCredits: 0,
      browserDurationMs: 0,
      usageByModel: { "smart-model": { input: 1_000, output: 500 } },
    });
    assert.equal(fallback, 1_000 + 1_500);
  });

  it("prices You.com search/extract credits at published rates with env overrides", () => {
    const base = { inputTokens: 0, outputTokens: 0, tavilyCredits: 0, hunterCredits: 0, browserDurationMs: 0 };
    // Web Search $5/1k calls = 5000 micros; Extract $0.90/1k = 900 micros.
    assert.equal(estimateRunCostMicros({ ...base, youSearchCredits: 3, youExtractCredits: 2 }), 15_000 + 1_800);
    setEnv("COST_YOU_SEARCH_CREDIT_MICROS", "1000");
    assert.equal(estimateRunCostMicros({ ...base, youSearchCredits: 3 }), 3_000);
  });

  it("budgets bound You.com spend per run", () => {
    assert.ok(EXECUTION_BUDGETS.quick.maxYouSearchCredits > 0);
    assert.ok(EXECUTION_BUDGETS.quick.maxYouExtractCredits > 0);
    assert.ok(EXECUTION_BUDGETS.deep.maxYouSearchCredits >= EXECUTION_BUDGETS.quick.maxYouSearchCredits);
    assert.ok(EXECUTION_BUDGETS.quick.maxAiCalls > 0);
    assert.ok(EXECUTION_BUDGETS.quick.maxDurationMs > 0);
  });
});
