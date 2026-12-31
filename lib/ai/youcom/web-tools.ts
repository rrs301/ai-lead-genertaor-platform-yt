import "server-only";
import { clip, platformForUrl, type SourceResult } from "@/lib/ai/tools/shared";

/**
 * You.com Inference Router built-in web tools (`web_search`, `web_extract`).
 * The router runs the searches/fetches server-side and returns every source in
 * `web_results` with citation numbers shared across searches and extractions.
 *
 * Exact documented shapes only — any other field returns 400:
 *   https://you.com/docs/guides/inference-router/web-tools
 *
 * A request may declare ONE web_search and ONE web_extract (a duplicate is 400).
 */

export type YouWebSearchParams = {
  /** 1-30; the router caps higher values at 30. Each round = one model call + its searches. */
  max_search_rounds?: number;
  /** Results per search (router default 10, cap 20). */
  count?: number;
  offset?: number;
  /** day | week | month | year | YYYY-MM-DDtoYYYY-MM-DD */
  freshness?: string;
  country?: string;
  language?: string;
  safesearch?: "off" | "moderate" | "strict";
  /** Only we set these — the model cannot override them. */
  include_domains?: string[];
  exclude_domains?: string[];
  boost_domains?: string[];
  /** Seconds to wait for page content, 1-60. */
  crawl_timeout?: number;
};

export type YouWebExtractParams = {
  formats?: ("markdown" | "html" | "metadata")[];
  crawl_timeout?: number;
  /** Max age of cached content in seconds; 0 ignores the cache. */
  max_age?: number;
};

export type YouWebSearchTool = { type: "web_search" } & YouWebSearchParams;
export type YouWebExtractTool = { type: "web_extract" } & YouWebExtractParams;

const clamp = (v: number | undefined, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : undefined;

/** Builds the documented `web_search` tool object; only fields we actually set are present. */
export function youWebSearchTool(params: YouWebSearchParams = {}): YouWebSearchTool {
  const tool: YouWebSearchTool = { type: "web_search" };
  const rounds = clamp(params.max_search_rounds, 1, 30);
  if (rounds != null) tool.max_search_rounds = rounds;
  const count = clamp(params.count, 1, 20);
  if (count != null) tool.count = count;
  if (params.offset != null) tool.offset = clamp(params.offset, 0, 9) ?? 0;
  if (params.freshness) tool.freshness = params.freshness;
  if (params.country) tool.country = params.country;
  if (params.language) tool.language = params.language;
  if (params.safesearch) tool.safesearch = params.safesearch;
  // include_domains and exclude_domains are mutually exclusive (400); boost_domains
  // is a ranking hint we only send when no include filter narrows the set.
  if (params.include_domains?.length) tool.include_domains = params.include_domains.slice(0, 500);
  else if (params.exclude_domains?.length) tool.exclude_domains = params.exclude_domains.slice(0, 500);
  if (!params.include_domains?.length && params.boost_domains?.length) tool.boost_domains = params.boost_domains.slice(0, 500);
  const crawl = clamp(params.crawl_timeout, 1, 60);
  if (crawl != null) tool.crawl_timeout = crawl;
  return tool;
}

/** Builds the documented `web_extract` tool object (the model chooses the URLs, ≤ 5 per call). */
export function youWebExtractTool(params: YouWebExtractParams = {}): YouWebExtractTool {
  const tool: YouWebExtractTool = { type: "web_extract" };
  if (params.formats?.length) tool.formats = params.formats;
  const crawl = clamp(params.crawl_timeout, 1, 60);
  if (crawl != null) tool.crawl_timeout = crawl;
  if (typeof params.max_age === "number" && params.max_age >= 0) tool.max_age = Math.round(params.max_age);
  return tool;
}

/* ---------- web_results normalization ---------- */

export type YouWebSearchResult = {
  citation?: number;
  title?: string;
  url?: string;
  snippet?: string;
  published_at?: string;
};

export type YouWebSearchGroup = { query?: string; results?: YouWebSearchResult[] };

export type YouWebExtractPage = {
  citation?: number;
  title?: string;
  url?: string;
  content?: string;
  content_format?: string;
};

export type YouWebResults = {
  searches?: YouWebSearchGroup[];
  extracts?: { urls?: string[]; pages?: YouWebExtractPage[] }[];
};

/** One source the router used, with its citation number — kept for downstream evidence. */
export type YouWebEvidence = {
  citation: number;
  url: string;
  title: string;
  query?: string;
  publishedAt?: string;
  kind: "search" | "extract";
};

/** Reads `web_results` off a chat completion (absent when no web tool ran). */
export function youWebResultsOf(completion: unknown): YouWebResults | null {
  const web = (completion as { web_results?: unknown } | null)?.web_results;
  if (!web || typeof web !== "object") return null;
  const w = web as YouWebResults;
  if (!Array.isArray(w.searches) && !Array.isArray(w.extracts)) return null;
  return w;
}

/**
 * Normalizes `web_results` into the shared SourceResult shape (so candidates flow
 * into the existing pool/qualification pipeline) plus the citation trail.
 * Snippets are clipped like other tools; extract pages keep more text.
 */
export function normalizeYouWebResults(web: YouWebResults): { sources: SourceResult[]; evidence: YouWebEvidence[] } {
  const sources: SourceResult[] = [];
  const evidence: YouWebEvidence[] = [];
  const seen = new Set<string>();

  const push = (
    url: string | undefined,
    title: string | undefined,
    text: string,
    postedAt: string | undefined,
    citation: number | undefined,
    kind: YouWebEvidence["kind"],
    query?: string
  ) => {
    if (!url || !/^https?:\/\//i.test(url)) return;
    const key = url.replace(/#.*$/, "");
    const clipped = clip((text || "").replace(/\s+/g, " ").trim(), kind === "extract" ? 4_000 : 1_500);
    if (citation != null) {
      evidence.push({ citation, url, title: clip(title || url, 300), ...(query ? { query } : {}), ...(postedAt ? { publishedAt: postedAt } : {}), kind });
    }
    if (seen.has(key) || !clipped) return;
    seen.add(key);
    sources.push({
      platform: platformForUrl(url),
      url,
      title: clip((title || url).trim(), 300),
      text: clipped,
      ...(postedAt ? { postedAt } : {}),
      ...(citation != null ? { citation } : {}),
    });
  };

  for (const group of web.searches ?? []) {
    for (const r of group.results ?? []) {
      push(r.url, r.title, r.snippet ?? "", r.published_at, r.citation, "search", group.query);
    }
  }
  for (const extract of web.extracts ?? []) {
    for (const p of extract.pages ?? []) {
      push(p.url, p.title, p.content ?? "", undefined, p.citation, "extract");
    }
  }
  return { sources, evidence };
}
