import "server-only";
import * as cheerio from "cheerio";
import { HttpStatusError, isTransient, parseRetryAfter, withResilience } from "@/lib/resilience";
import {
  BROWSER_UA,
  REQUEST_TIMEOUT_MS,
  cached,
  clip,
  getJson,
  log,
  platformForUrl,
  throttle,
  type SourceResult,
  type ToolContext,
} from "@/lib/ai/tools/shared";
import { youSearch, youSearchEnabled } from "@/lib/ai/youcom/search";

/**
 * web_search(query, site?) — free provider chain:
 *   Tavily (if TAVILY_API_KEY) → You.com Web Search (opt-in: YOUCOM_SEARCH_ENABLED + YDC_API_KEY)
 *   → DuckDuckGo HTML → SearXNG (if SEARXNG_URL).
 * The next provider is tried only when the previous one fails or returns nothing.
 * Accepts a single domain/path or up to 5 domains so one call can span multiple sites.
 */
export function webSearch(ctx: ToolContext, query: string, site?: string | string[] | null): Promise<SourceResult[]> {
  const rawSites = Array.isArray(site) ? site : site ? [site] : [];
  const domains = [...new Set(
    rawSites
      .map((s) => s.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "").toLowerCase())
      .filter(Boolean)
  )].slice(0, 5);
  const hasPathFilter = domains.some((d) => d.includes("/"));
  const cleanQuery = query.trim();
  const explicitSiteInQuery = /\bsite:/i.test(cleanQuery);

  const engineQuery = domains.length
    ? domains.length === 1
      ? `${cleanQuery} site:${domains[0]}`
      : `${cleanQuery} (${domains.map((d) => `site:${d}`).join(" OR ")})`
    : explicitSiteInQuery
      ? cleanQuery
      : `${cleanQuery} -site:reddit.com -site:news.ycombinator.com`;

  const tavilyQuery = hasPathFilter ? engineQuery : cleanQuery;
  const includeDomains = !hasPathFilter && domains.length > 0 ? domains : undefined;
  const excludeDomains = !hasPathFilter && domains.length === 0 && !explicitSiteInQuery
    ? ["reddit.com", "news.ycombinator.com"]
    : undefined;

  const evergreen = !!ctx.evergreen;
  const cacheKey = `web_search:${evergreen ? "all" : "month"}:${domains.join(",")}:${cleanQuery.toLowerCase()}`;

  return cached(ctx, cacheKey, [], async () => {
    if (ctx.webSearches >= ctx.maxWebSearches) {
      log("web_search", `budget of ${ctx.maxWebSearches} searches reached, skipping "${engineQuery}"`);
      return [];
    }
    ctx.webSearches++;

    const providers: [string, () => Promise<SourceResult[]>][] = [];
    if (process.env.TAVILY_API_KEY) {
      providers.push(["tavily", () => tavily(tavilyQuery, evergreen, ctx.signal, includeDomains, excludeDomains)]);
    }
    if (youSearchEnabled()) {
      // Billed provider ($5/1k calls) — skipped entirely once the run's credit budget is spent.
      const budget = ctx.cost?.maxYouSearchCredits ?? Number.POSITIVE_INFINITY;
      if ((ctx.cost?.youSearchCredits ?? 0) < budget) {
        providers.push([
          "youcom",
          () => youSearch(tavilyQuery, { evergreen, signal: ctx.signal, includeDomains, excludeDomains }),
        ]);
      }
    }
    providers.push(["duckduckgo", () => duckduckgo(engineQuery, evergreen, ctx.signal)]);
    if (process.env.SEARXNG_URL) providers.push(["searxng", () => searxng(engineQuery, evergreen, ctx.signal)]);

    for (const [name, run] of providers) {
      try {
        if (name === "tavily" && ctx.cost) ctx.cost.tavilyCredits += 1;
        if (name === "youcom" && ctx.cost) ctx.cost.youSearchCredits += 1;
        const results = await run();
        if (results.length) return results;
      } catch (err) {
        if (ctx.signal?.aborted) throw err;
        log("web_search", `${name} failed`, err);
      }
    }
    return [];
  });
}

function toResult(url: string, title: string, text: string, postedAt?: string | null): SourceResult {
  return {
    platform: platformForUrl(url),
    url,
    title: clip(title.trim(), 300),
    text: clip(text.trim(), 1500),
    ...(postedAt ? { postedAt } : {}),
  };
}

async function tavily(
  query: string,
  evergreen: boolean,
  signal?: AbortSignal,
  includeDomains?: string[],
  excludeDomains?: string[]
): Promise<SourceResult[]> {
  const data = await getJson<{ results?: { url: string; title: string; content: string; published_date?: string }[] }>(
    "https://api.tavily.com/search",
    {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
      body: JSON.stringify({
        query,
        max_results: 10,
        search_depth: "basic",
        ...(evergreen ? {} : { time_range: "month" }),
        ...(includeDomains?.length ? { include_domains: includeDomains } : {}),
        ...(excludeDomains?.length ? { exclude_domains: excludeDomains } : {}),
      }),
    }
  );
  return (data.results ?? []).map((r) => toResult(r.url, r.title, r.content, r.published_date));
}

async function duckduckgo(query: string, evergreen: boolean, signal?: AbortSignal): Promise<SourceResult[]> {
  await throttle("html.duckduckgo.com", 2_000, signal);
  const df = evergreen ? "" : "&df=m";
  // One quick retry for socket blips / 5xx; a bot check or timeout fails over to the next provider.
  const res = await withResilience(
    "html.duckduckgo.com",
    async (attemptSignal) => {
      const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
      const r = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}${df}`, {
        cache: "no-store",
        signal: attemptSignal ? AbortSignal.any([attemptSignal, timeout]) : timeout,
        headers: {
          "user-agent": BROWSER_UA,
          accept: "text/html,application/xhtml+xml",
          "accept-language": "en-US,en;q=0.9",
        },
      });
      if (!r.ok) throw new HttpStatusError(r.status, `HTTP ${r.status}`, parseRetryAfter(r.headers.get("retry-after")));
      return r;
    },
    {
      retries: 1,
      signal,
      // 15s ceiling over two attempts; the search provider failover downstream
      // should not wait behind a host that is timing out repeatedly.
      totalBudgetMs: REQUEST_TIMEOUT_MS * 1.5,
      isRetryable: (err) => isTransient(err) && (err as { name?: string }).name !== "TimeoutError",
      label: "duckduckgo",
    }
  );
  const $ = cheerio.load(await res.text());

  const results: SourceResult[] = [];
  $(".result").each((_, el) => {
    const item = $(el);
    if (item.hasClass("result--ad")) return;
    const link = item.find("a.result__a").first();
    const href = link.attr("href");
    if (!href) return;
    let url: string;
    try {
      // Result links are DDG redirects: //duckduckgo.com/l/?uddg=<encoded target>
      const u = new URL(href, "https://duckduckgo.com");
      url = u.searchParams.get("uddg") ?? u.toString();
      if (!/^https?:\/\//.test(url) || new URL(url).hostname.endsWith("duckduckgo.com")) return;
    } catch {
      return;
    }
    results.push(toResult(url, link.text(), item.find(".result__snippet").text()));
  });
  // An empty page with an anomaly form means DDG served a bot check.
  if (!results.length && /anomaly|captcha/i.test($("body").text())) throw new Error("DuckDuckGo bot check");
  return results.slice(0, 15);
}

async function searxng(query: string, evergreen: boolean, signal?: AbortSignal): Promise<SourceResult[]> {
  const base = process.env.SEARXNG_URL!.replace(/\/+$/, "");
  const range = evergreen ? "" : "&time_range=month";
  const data = await getJson<{ results?: { url: string; title: string; content?: string; publishedDate?: string }[] }>(
    `${base}/search?q=${encodeURIComponent(query)}&format=json${range}`,
    { signal, headers: { "user-agent": BROWSER_UA, accept: "application/json" } }
  );
  return (data.results ?? []).slice(0, 15).map((r) => toResult(r.url, r.title, r.content ?? "", r.publishedDate));
}
