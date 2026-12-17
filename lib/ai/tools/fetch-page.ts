import "server-only";
import * as cheerio from "cheerio";
import { CrawlError, MAX_TEXT_CHARS, assertPublicUrl, fetchHtml, fetchPinned, resolvePublicUrl } from "@/lib/ai/crawler";
import { isTransient, withResilience } from "@/lib/resilience";
import {
  BROWSER_UA,
  REQUEST_TIMEOUT_MS,
  cached,
  isLoginWalled,
  log,
  platformForUrl,
  throttle,
  type SourceResult,
  type ToolContext,
} from "@/lib/ai/tools/shared";

const MIN_TEXT = 200;

export type PageContent = SourceResult & { html?: string };

/**
 * fetch_page(url): main content (cheerio), capped at 15k chars, plus author/date from meta tags.
 * Uses the crawler's SSRF guard (public hosts only, re-validated redirects, 10s timeout).
 * Empty / JS-only / blocked pages fall back to r.jina.ai. Login-walled hosts are never fetched.
 * Returns [] on failure.
 */
export function fetchPageTool(ctx: ToolContext, url: string, opts: { keepHtml?: boolean } = {}): Promise<PageContent[]> {
  return cached(ctx, `fetch_page:${url}:${opts.keepHtml ? 1 : 0}`, [], async () => {
    if (isLoginWalled(url)) {
      log("fetch_page", `skipping login-walled page ${url}`);
      return [];
    }

    let page: PageContent | null = null;
    try {
      const res = await fetchHtml(url, ctx.signal);
      page = extract(res.html, res.url);
      if (opts.keepHtml) page.html = res.html;
    } catch (err) {
      if (ctx.signal?.aborted) throw err;
      // Private/unresolvable addresses must not be handed to the proxy either.
      if (err instanceof CrawlError && /private address|Not a public|resolve/.test(err.message)) throw err;
      log("fetch_page", `direct fetch failed for ${url}, trying reader fallback`, err);
    }

    if (!page || page.text.length < MIN_TEXT) {
      const viaReader = await jinaReader(url, ctx.signal).catch((err) => {
        if (ctx.signal?.aborted) throw err;
        log("fetch_page", `reader fallback failed for ${url}`, err);
        return null;
      });
      if (viaReader && viaReader.length > (page?.text.length ?? 0)) {
        page = { ...(page ?? { platform: platformForUrl(url), url, title: "" }), text: viaReader.slice(0, MAX_TEXT_CHARS) };
      }
    }
    return page ? [page] : [];
  });
}

function extract(html: string, url: string): PageContent {
  const $ = cheerio.load(html);
  const meta = (...keys: string[]) => {
    for (const k of keys) {
      const v = $(`meta[property="${k}"], meta[name="${k}"], meta[itemprop="${k}"]`).first().attr("content");
      if (v?.trim()) return v.trim();
    }
    return undefined;
  };

  const title = meta("og:title") || $("title").first().text().trim();
  const author = meta("author", "article:author", "twitter:creator", "parsely-author") || $('[rel="author"]').first().text().trim() || undefined;
  const postedAt =
    meta("article:published_time", "og:published_time", "datePublished", "date", "pubdate", "dc.date") ||
    $("time[datetime]").first().attr("datetime") ||
    undefined;

  $("script, style, noscript, svg, template, iframe, nav, footer, header, aside, form, button, [aria-hidden='true']").remove();
  const root = ["article", "main", "[role='main']", "#content", ".content", "body"]
    .map((sel) => $(sel).first())
    .find((el) => el.length && el.text().trim().length > MIN_TEXT) ?? $("body");

  // Per-element Cheerio mutations reparse + indexOf-scan per element (O(N^2)
  // on many-sibling pages). Bound the work: past the cap, plain text wins.
  const brCount = root.find("br").length;
  const blockCount = root.find("p, div, li, h1, h2, h3, h4, h5, h6, blockquote, tr, section").length;
  if (brCount + blockCount <= 2_000) {
    root.find("br").replaceWith("\n");
    root.find("p, div, li, h1, h2, h3, h4, h5, h6, blockquote, tr, section").each((_, el) => {
      $(el).append("\n");
    });
  }
  const text = root
    .text()
    .replace(/[ \t\f\v ]+/g, " ")
    .replace(/ *\n\s*/g, "\n")
    .trim()
    .slice(0, MAX_TEXT_CHARS);

  return {
    platform: platformForUrl(url),
    url,
    title,
    text,
    ...(author ? { author } : {}),
    ...(postedAt && !Number.isNaN(Date.parse(postedAt)) ? { postedAt: new Date(postedAt).toISOString() } : {}),
  };
}

/** r.jina.ai renders JS pages and returns readable text. Max 1 request per 3s. */
async function jinaReader(url: string, signal?: AbortSignal) {
  await assertPublicUrl(url);
  await throttle("r.jina.ai", 3_000, signal);
  // Pinned connection to r.jina.ai, redirects never followed (a redirect could
  // otherwise leave the validated host), body capped before it is buffered.
  const target = await resolvePublicUrl(`https://r.jina.ai/${url}`);
  // One retry for socket blips; backoff stays ≥ the 3s per-host spacing. Status
  // errors and timeouts surface immediately — this is already the fallback path.
  const res = await withResilience(
    "r.jina.ai",
    async (attemptSignal) => {
      const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
      return fetchPinned(target, {
        signal: attemptSignal ? AbortSignal.any([attemptSignal, timeout]) : timeout,
        headers: { "user-agent": BROWSER_UA, accept: "text/plain", "x-return-format": "text" },
        maxBytes: 1_000_000,
      });
    },
    {
      retries: 1,
      baseDelayMs: 6_000,
      signal,
      // 18s ceiling: a full first attempt (10s) + the mandated 6s spacing +
      // the start of a second attempt. The reader is a fallback — never linger.
      totalBudgetMs: REQUEST_TIMEOUT_MS + 8_000,
      isRetryable: (err) => isTransient(err) && (err as { name?: string }).name !== "TimeoutError",
      label: "jinaReader",
    }
  );
  if (res.status >= 300 && res.status < 400) throw new Error("Reader fallback attempted a redirect; refusing to follow it.");
  if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}`);
  return res.text.trim();
}
