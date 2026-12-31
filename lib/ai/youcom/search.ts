import "server-only";
import { getJson, clip, platformForUrl, type SourceResult } from "@/lib/ai/tools/shared";

/**
 * You.com Web Search API — a discovery provider for the existing web_search chain.
 * POST https://ydc-index.io/v1/search with `X-API-Key` (NOT the Inference Router's
 * Authorization header). Powers buyer-intent discovery queries; results are raw
 * candidates that still flow through the normal qualification pipeline — a search
 * hit is never a qualified lead.
 *
 * Docs: https://you.com/docs/guides/search
 */

const DEFAULT_SEARCH_URL = "https://ydc-index.io/v1/search";

export function youSearchEnabled(): boolean {
  return !!process.env.YDC_API_KEY && process.env.YOUCOM_SEARCH_ENABLED === "true";
}

export type YouSearchOptions = {
  evergreen?: boolean;
  signal?: AbortSignal;
  includeDomains?: string[];
  excludeDomains?: string[];
  count?: number;
};

type YouSearchWebResult = {
  url?: string;
  title?: string;
  description?: string;
  snippets?: string[];
  page_age?: string;
};

type YouSearchResponse = {
  results?: { web?: YouSearchWebResult[] };
  metadata?: { search_uuid?: string; query?: string; latency?: number };
};

function toResult(r: YouSearchWebResult): SourceResult {
  const url = String(r.url ?? "");
  const text = (r.snippets?.length ? r.snippets.join("\n") : r.description ?? "").trim();
  return {
    platform: platformForUrl(url),
    url,
    title: clip(String(r.title ?? url).trim(), 300),
    text: clip(text, 1_500),
    ...(r.page_age ? { postedAt: r.page_age } : {}),
  };
}

/**
 * One search against the Web Search API, normalized into SourceResult.
 * Throws on API errors (the caller chain fail-softs to the next provider);
 * a missing key throws a config error that the chain also treats as a failure.
 */
export async function youSearch(query: string, opts: YouSearchOptions = {}): Promise<SourceResult[]> {
  const apiKey = process.env.YDC_API_KEY;
  if (!apiKey) throw new Error("YDC_API_KEY is not set");
  const url = (process.env.YOU_SEARCH_URL || DEFAULT_SEARCH_URL).replace(/\/+$/, "");

  const body: Record<string, unknown> = {
    query,
    count: Math.min(100, Math.max(1, opts.count ?? 10)),
  };
  // Non-evergreen runs only care about recent posts — same semantics as the Tavily provider.
  if (!opts.evergreen) body.freshness = "month";
  if (opts.includeDomains?.length) body.include_domains = opts.includeDomains.slice(0, 500);
  else if (opts.excludeDomains?.length) body.exclude_domains = opts.excludeDomains.slice(0, 5_000);

  const data = await getJson<YouSearchResponse>(url, {
    method: "POST",
    signal: opts.signal,
    headers: { "content-type": "application/json", "x-api-key": apiKey },
    body: JSON.stringify(body),
  });

  const seen = new Set<string>();
  const out: SourceResult[] = [];
  for (const raw of data.results?.web ?? []) {
    if (!raw?.url) continue;
    const key = raw.url.replace(/#.*$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(toResult(raw));
  }
  return out;
}
