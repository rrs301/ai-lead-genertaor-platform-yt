import "server-only";
import type { ChatCompletionFunctionTool } from "openai/resources/chat/completions";
import { blueskySearch, githubSearch, hnSearch, hnThread, hnUserProfile, redditSearch } from "@/lib/ai/tools/community";
import { fetchPageTool } from "@/lib/ai/tools/fetch-page";
import { webSearch } from "@/lib/ai/tools/web-search";
import { log, platformForUrl, type SourceResult, type ToolContext } from "@/lib/ai/tools/shared";

export { createToolContext, type SourceResult, type ToolContext } from "@/lib/ai/tools/shared";
export { findEmail, cleanDomain, type EmailHit } from "@/lib/ai/tools/find-email";
export { fetchPageTool, webSearch, redditSearch, hnSearch, hnThread, hnUserProfile, blueskySearch, githubSearch };

const str = (description: string) => ({ type: "string", description });

/** Search tools the lead agent can call. All of them are free, public and need no social login. */
export const SEARCH_TOOLS: ChatCompletionFunctionTool[] = [
  {
    type: "function",
    function: {
      name: "reddit_search",
      description: "Search public Reddit posts for people asking for tool recommendations, comparing options, or describing a problem.",
      parameters: {
        type: "object",
        properties: {
          query: str("Search query, phrased like a real post, 2-8 words"),
          timeframe: { type: "string", enum: ["week", "month"], description: "Default month (leads must be from the last 30 days)" },
          subreddit: str("Optional subreddit name without r/, e.g. SaaS"),
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "hn_search",
      description: "Search Hacker News stories and comments from the last 30 days. Great for tech-savvy founders, developers and early adopters discussing tools, workflows and pain points.",
      parameters: { type: "object", properties: { query: str("Search query, 1-5 words") }, required: ["query"] },
    },
  },
  {
    type: "function",
    function: {
      name: "hn_thread",
      description: "Read a full Hacker News thread (story + comments + replies). Use after hn_search finds a promising post — thread comments often reveal more leads than the original post. Pass the HN item ID (the number from news.ycombinator.com/item?id=NNN).",
      parameters: { type: "object", properties: { itemId: str("The HN item ID number, e.g. '12345678'") }, required: ["itemId"] },
    },
  },
  {
    type: "function",
    function: {
      name: "bluesky_search",
      description: "Search recent public Bluesky posts.",
      parameters: { type: "object", properties: { query: str("Search query, 1-6 words") }, required: ["query"] },
    },
  },
  {
    type: "function",
    function: {
      name: "github_search",
      description: 'Search recent GitHub issues and discussions, e.g. "alternative to <competitor>", workflow pain points, or tool/feature requests.',
      parameters: { type: "object", properties: { query: str("Search query") }, required: ["query"] },
    },
  },
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "Search the open web across public forums, Q&A sites (Quora, Stack Exchange), review/comparison sites (G2, Capterra, Trustpilot, Product Hunt, Indie Hackers), and industry blogs. Leave site/sites empty for broad open-web discovery (Reddit and HN are excluded automatically), or pass up to 5 domains in `sites` to search them together in one call.",
      parameters: {
        type: "object",
        properties: {
          query: str("Search query"),
          site: str("Optional single domain/path filter, e.g. indiehackers.com"),
          sites: {
            type: "array",
            items: { type: "string" },
            maxItems: 5,
            description: "Optional list of up to 5 domains to search together in one call, e.g. [\"quora.com\",\"indiehackers.com\",\"g2.com\"]",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "x_search",
      description: "Search public X/Twitter posts and profiles via web search with an x.com site filter. Use for buying intent, complaints, recommendations, and alternatives.",
      parameters: { type: "object", properties: { query: str("Search query, 2-8 words") }, required: ["query"] },
    },
  },
  {
    type: "function",
    function: {
      name: "linkedin_search",
      description: "Search public LinkedIn posts/profiles/pages via web search with a linkedin.com site filter. Use for B2B buyers, hiring signals, pain points, and tool comparisons.",
      parameters: { type: "object", properties: { query: str("Search query, 2-8 words") }, required: ["query"] },
    },
  },
  {
    type: "function",
    function: {
      name: "instagram_search",
      description: "Search public Instagram posts/profiles via web search with an instagram.com site filter. Useful for creators, brands, and consumer buying intent.",
      parameters: { type: "object", properties: { query: str("Search query, 2-8 words") }, required: ["query"] },
    },
  },
  {
    type: "function",
    function: {
      name: "facebook_search",
      description: "Search public Facebook posts/pages/groups via web search with a facebook.com site filter. Useful for local/community and consumer buying intent.",
      parameters: { type: "object", properties: { query: str("Search query, 2-8 words") }, required: ["query"] },
    },
  },
  {
    type: "function",
    function: {
      name: "fetch_page",
      description: "Read one public page (forum thread, blog post, public profile/page) when the snippet is too short to judge intent. Login-walled pages may be unreadable.",
      parameters: { type: "object", properties: { url: str("Absolute URL") }, required: ["url"] },
    },
  },
  {
    type: "function",
    function: {
      name: "finish_search",
      description: "Call when you have gathered enough candidate posts (or searched all planned queries).",
      parameters: { type: "object", properties: {} },
    },
  },
];

export type ToolArgs = { query?: string; site?: string; sites?: string[]; subreddit?: string; timeframe?: string; url?: string; itemId?: string; username?: string };

async function socialWebSearch(
  ctx: ToolContext,
  platform: "x" | "linkedin" | "instagram" | "facebook",
  query: string,
  domains: string[]
): Promise<SourceResult[]> {
  const results = await webSearch(ctx, query, domains);
  return results.filter((r) => platformForUrl(r.url) === platform);
}

/** Runs a search tool by name. Never throws (except on abort) — unknown tools / failures return []. */
export async function runSearchTool(ctx: ToolContext, name: string, args: ToolArgs): Promise<SourceResult[]> {
  const query = String(args.query ?? "").trim().slice(0, 200);
  switch (name) {
    case "reddit_search":
      return query ? redditSearch(ctx, query, args.timeframe === "week" ? "week" : "month", args.subreddit) : [];
    case "hn_search":
      return query ? hnSearch(ctx, query) : [];
    case "hn_thread": {
      const itemId = String(args.itemId ?? "").trim();
      return itemId ? hnThread(ctx, itemId) : [];
    }
    case "bluesky_search":
      return query ? blueskySearch(ctx, query) : [];
    case "github_search":
      return query ? githubSearch(ctx, query) : [];
    case "web_search": {
      if (!query) return [];
      const rawSite = String(args.site ?? "").trim().toLowerCase();
      const rawSites = Array.isArray(args.sites)
        ? args.sites.map((s) => String(s ?? "").trim().toLowerCase()).filter(Boolean)
        : [];
      const allSites = [...new Set([...(rawSite ? [rawSite] : []), ...rawSites])];
      const hnSiteMatch =
        (allSites.length === 1 && /(?:^|\.)ycombinator\.com$/.test(allSites[0])) ||
        /\bsite:(?:news\.)?ycombinator\.com\b/i.test(query);
      if (hnSiteMatch) {
        const cleanHnQuery = query.replace(/\bsite:(?:https?:\/\/)?(?:news\.)?ycombinator\.com\S*/gi, "").trim();
        return cleanHnQuery ? hnSearch(ctx, cleanHnQuery) : [];
      }
      const filteredSites = allSites.filter((s) => !/(?:^|\.)ycombinator\.com$/.test(s));
      return webSearch(ctx, query, filteredSites.length ? filteredSites : null);
    }
    case "x_search":
      return query ? socialWebSearch(ctx, "x", query, ["x.com", "twitter.com"]) : [];
    case "linkedin_search":
      return query ? socialWebSearch(ctx, "linkedin", query, ["linkedin.com"]) : [];
    case "instagram_search":
      return query ? socialWebSearch(ctx, "instagram", query, ["instagram.com"]) : [];
    case "facebook_search":
      return query ? socialWebSearch(ctx, "facebook", query, ["facebook.com"]) : [];
    case "fetch_page": {
      if (!args.url) return [];
      if (ctx.fetchPages >= ctx.maxFetchPages) {
        log("fetch_page", `per-run fetch budget of ${ctx.maxFetchPages} reached, skipping ${String(args.url)}`);
        return [];
      }
      ctx.fetchPages += 1;
      return fetchPageTool(ctx, String(args.url));
    }
    default:
      return [];
  }
}
