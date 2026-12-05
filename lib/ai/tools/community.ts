import "server-only";
import {
  BOT_UA,
  cached,
  clip,
  getJson,
  log,
  stripHtml,
  throttle,
  type SourceResult,
  type ToolContext,
} from "@/lib/ai/tools/shared";
import { webSearch } from "@/lib/ai/tools/web-search";

const DAY = 86_400;

/* ---------- reddit_search ---------- */

type RedditTimeframe = "hour" | "day" | "week" | "month" | "year" | "all";

type RedditListing = {
  data?: {
    children?: {
      data: {
        title: string;
        selftext?: string;
        permalink: string;
        author: string;
        created_utc: number;
        subreddit: string;
        over_18?: boolean;
        stickied?: boolean;
      };
    }[];
  };
};

export function redditSearch(
  ctx: ToolContext,
  query: string,
  timeframe: RedditTimeframe = "month",
  subreddit?: string | null
): Promise<SourceResult[]> {
  const sub = subreddit?.replace(/^\/?r\//i, "").replace(/[^A-Za-z0-9_]/g, "") || null;
  const t = ctx.evergreen
    ? "all"
    : (["hour", "day", "week", "month", "year", "all"] as const).includes(timeframe)
      ? timeframe
      : "month";

  return cached(ctx, `reddit_search:${sub ?? ""}:${t}:${query.toLowerCase()}`, [], async () => {
    const params = new URLSearchParams({ q: query, sort: "relevance", t, limit: "25", raw_json: "1" });
    if (sub) params.set("restrict_sr", "1");
    const path = sub ? `/r/${sub}/search` : "/search";

    let data: RedditListing | null = null;
    // 1. Public JSON (Reddit blocks it from some IPs / hosting providers).
    try {
      await throttle("www.reddit.com", 6_000, ctx.signal);
      data = await getJson<RedditListing>(`https://www.reddit.com${path}.json?${params}`, {
        signal: ctx.signal,
        headers: { "user-agent": BOT_UA, accept: "application/json" },
      });
    } catch (err) {
      if (ctx.signal?.aborted) throw err;
      log("reddit_search", "public JSON unavailable", err);
    }
    // 2. Optional app-only OAuth (read-only, no user login) when REDDIT_CLIENT_ID/SECRET are set.
    if (!data) {
      const token = await redditAppToken(ctx.signal).catch((err) => {
        log("reddit_search", "app-only OAuth unavailable", err);
        return null;
      });
      if (token) {
        await throttle("oauth.reddit.com", 1_000, ctx.signal);
        data = await getJson<RedditListing>(`https://oauth.reddit.com${path}?${params}`, {
          signal: ctx.signal,
          headers: { "user-agent": BOT_UA, authorization: `Bearer ${token}`, accept: "application/json" },
        });
      }
    }
    // 3. Last resort: a site:reddit.com web search (snippets only, capped so Reddit cannot drain the web budget).
    if (!data) {
      if (ctx.redditWebFallbacks >= ctx.maxRedditWebFallbacks) {
        log("reddit_search", `web fallback cap (${ctx.maxRedditWebFallbacks}) reached, skipping "${query}"`);
        return [];
      }
      ctx.redditWebFallbacks++;
      const results = await webSearch(ctx, query, sub ? `reddit.com/r/${sub}` : "reddit.com");
      return results.filter((r) => r.platform === "reddit" && (/\/comments\//.test(r.url) || /\/r\/[^/]+\//.test(r.url)) && !/\/user\//.test(r.url));
    }

    return (data.data?.children ?? [])
      .map((c) => c.data)
      .filter((p) => !p.over_18 && !p.stickied && p.author && !["[deleted]", "AutoModerator"].includes(p.author))
      .map((p) => ({
        platform: "reddit" as const,
        url: `https://www.reddit.com${p.permalink}`,
        title: `r/${p.subreddit}: ${p.title}`,
        text: clip(p.selftext?.trim() || p.title, 2000),
        author: p.author,
        authorUrl: `https://www.reddit.com/user/${p.author}`,
        postedAt: new Date(p.created_utc * 1000).toISOString(),
      }));
  });
}

let redditToken: { value: string; expires: number } | null = null;

async function redditAppToken(signal?: AbortSignal) {
  const id = process.env.REDDIT_CLIENT_ID;
  const secret = process.env.REDDIT_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (redditToken && redditToken.expires > Date.now() + 60_000) return redditToken.value;
  const data = await getJson<{ access_token?: string; expires_in?: number }>("https://www.reddit.com/api/v1/access_token", {
    method: "POST",
    signal,
    headers: {
      "user-agent": BOT_UA,
      authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!data.access_token) return null;
  redditToken = { value: data.access_token, expires: Date.now() + (data.expires_in ?? 3600) * 1000 };
  return redditToken.value;
}

/* ---------- hn_search (Algolia, last 30 days) ---------- */

type HnHit = {
  objectID: string;
  title?: string | null;
  url?: string | null;
  story_title?: string | null;
  story_text?: string | null;
  story_url?: string | null;
  comment_text?: string | null;
  author: string;
  created_at: string;
  created_at_i: number;
  num_comments?: number;
  points?: number | null;
  parent_id?: number | null;
  story_id?: number | null;
  _tags?: string[];
};
type HnHits = { hits?: HnHit[] };

export function hnSearch(ctx: ToolContext, query: string): Promise<SourceResult[]> {
  const evergreen = !!ctx.evergreen;
  return cached(ctx, `hn_search:${evergreen ? "all" : "month"}:${query.toLowerCase()}`, [], async () => {
    await throttle("hn.algolia.com", 500, ctx.signal);
    const since = Math.floor(Date.now() / 1000) - 30 * DAY;
    const params = new URLSearchParams({
      query,
      tags: evergreen ? "story" : "(story,comment)",
      hitsPerPage: "25",
      ...(evergreen ? {} : { numericFilters: `created_at_i>${since}` }),
    });
    const endpoint = evergreen ? "search" : "search_by_date";
    const data = await getJson<HnHits>(`https://hn.algolia.com/api/v1/${endpoint}?${params}`, {
      signal: ctx.signal,
    });
    return (data.hits ?? []).map((h) => {
      const body = stripHtml(h.comment_text ?? h.story_text ?? "");
      const isComment = !!h.comment_text || h._tags?.includes("comment");
      const isStory = !isComment;
      // For stories with an external URL, include that for context
      const storyLink = h.url ?? h.story_url;
      const context = storyLink && isStory ? `\n\nLinked article: ${storyLink}` : "";
      const pointsInfo = isStory && h.points ? ` (${h.points} points, ${h.num_comments ?? 0} comments)` : "";
      return {
        platform: "hackernews" as const,
        url: `https://news.ycombinator.com/item?id=${h.objectID}`,
        title: isComment
          ? (h.story_title ? `Comment on: ${h.story_title}` : "Hacker News comment")
          : (h.title ?? "Hacker News story") + pointsInfo,
        text: clip((body || h.title || "") + context, 2000),
        author: h.author,
        authorUrl: `https://news.ycombinator.com/user?id=${encodeURIComponent(h.author)}`,
        postedAt: h.created_at,
      };
    });
  });
}

/* ---------- hn_item (fetch a single HN item + children via API) ---------- */

type HnItem = {
  id: number;
  type?: string;
  by?: string;
  text?: string;
  title?: string;
  url?: string;
  time?: number;
  kids?: number[];
  score?: number;
  descendants?: number;
};

/** Fetch a single HN item by id from the official Firebase API. */
async function hnItem(id: number, signal?: AbortSignal): Promise<HnItem | null> {
  await throttle("hacker-news.firebaseio.com", 200, signal);
  try {
    return await getJson<HnItem>(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, { signal });
  } catch (err) {
    log("hn_thread", `failed to fetch item ${id}`, err);
    return null;
  }
}

/**
 * hn_thread(itemId): fetches the item and up to `maxComments` of its top-level
 * + 2nd-level comments. Returns the story/comment author plus commenting authors
 * as separate SourceResults, so the qualify step can evaluate each person.
 */
export function hnThread(ctx: ToolContext, itemId: string): Promise<SourceResult[]> {
  const id = parseInt(itemId, 10);
  if (!Number.isFinite(id) || id <= 0) return Promise.resolve([]);

  return cached(ctx, `hn_thread:${id}`, [], async () => {
    const root = await hnItem(id, ctx.signal);
    if (!root) return [];

    const results: SourceResult[] = [];
    const rootBody = stripHtml(root.text ?? "");
    const rootTitle = root.title ?? (root.type === "comment" ? "HN comment" : "HN story");
    const rootContext = root.url ? `\n\nLinked article: ${root.url}` : "";

    // Add the root item itself as a result
    results.push({
      platform: "hackernews" as const,
      url: `https://news.ycombinator.com/item?id=${root.id}`,
      title: rootTitle + (root.score ? ` (${root.score} points)` : ""),
      text: clip((rootBody || rootTitle) + rootContext, 2000),
      author: root.by ?? "unknown",
      authorUrl: root.by ? `https://news.ycombinator.com/user?id=${encodeURIComponent(root.by)}` : undefined,
      postedAt: root.time ? new Date(root.time * 1000).toISOString() : undefined,
    });

    // Fetch top-level children, up to 15
    const kidIds = (root.kids ?? []).slice(0, 15);
    const kids = await Promise.all(kidIds.map((kid) => hnItem(kid, ctx.signal)));

    for (const child of kids) {
      if (!child || !child.by || child.by === "[deleted]") continue;
      const childBody = stripHtml(child.text ?? "");
      if (!childBody || childBody.length < 20) continue;

      results.push({
        platform: "hackernews" as const,
        url: `https://news.ycombinator.com/item?id=${child.id}`,
        title: `Comment on: ${rootTitle}`,
        text: clip(childBody, 2000),
        author: child.by,
        authorUrl: `https://news.ycombinator.com/user?id=${encodeURIComponent(child.by)}`,
        postedAt: child.time ? new Date(child.time * 1000).toISOString() : undefined,
      });

      // Also fetch 2nd-level replies (up to 5 per top comment), where people
      // often share their own needs and what tools they use
      const grandkidIds = (child.kids ?? []).slice(0, 5);
      if (grandkidIds.length && !ctx.signal?.aborted) {
        const grandkids = await Promise.all(grandkidIds.map((gk) => hnItem(gk, ctx.signal)));
        for (const gk of grandkids) {
          if (!gk || !gk.by || gk.by === "[deleted]") continue;
          const gkBody = stripHtml(gk.text ?? "");
          if (!gkBody || gkBody.length < 20) continue;
          results.push({
            platform: "hackernews" as const,
            url: `https://news.ycombinator.com/item?id=${gk.id}`,
            title: `Reply in: ${rootTitle}`,
            text: clip(gkBody, 2000),
            author: gk.by,
            authorUrl: `https://news.ycombinator.com/user?id=${encodeURIComponent(gk.by)}`,
            postedAt: gk.time ? new Date(gk.time * 1000).toISOString() : undefined,
          });
        }
      }
    }
    return results;
  });
}

/* ---------- hn_user (fetch HN user profile for enrichment) ---------- */

type HnUser = {
  id: string;
  about?: string;
  created: number;
  karma: number;
};

/**
 * Fetches a Hacker News user profile. The `about` field often contains:
 * - Real name, company, role
 * - Email address (some users put it right in their bio)
 * - Personal website or company URL (great for email discovery)
 * Returns a SourceResult with the bio text and profile URL.
 */
export function hnUserProfile(ctx: ToolContext, username: string): Promise<SourceResult | null> {
  if (!username || username === "[deleted]") return Promise.resolve(null);

  return cached(ctx, `hn_user:${username.toLowerCase()}`, null, async () => {
    await throttle("hacker-news.firebaseio.com", 200, ctx.signal);
    const user = await getJson<HnUser>(
      `https://hacker-news.firebaseio.com/v0/user/${encodeURIComponent(username)}.json`,
      { signal: ctx.signal }
    ).catch((err) => {
      log("hn_user", `failed for ${username}`, err);
      return null;
    });
    if (!user || !user.about) return null;

    const bio = stripHtml(user.about);
    if (bio.length < 5) return null;

    return {
      platform: "hackernews" as const,
      url: `https://news.ycombinator.com/user?id=${encodeURIComponent(user.id)}`,
      title: `${user.id}'s HN profile (${user.karma.toLocaleString()} karma)`,
      text: clip(bio, 2000),
      author: user.id,
      authorUrl: `https://news.ycombinator.com/user?id=${encodeURIComponent(user.id)}`,
    };
  });
}

/* ---------- bluesky_search (public AppView, no auth) ---------- */

type BskyPosts = {
  posts?: {
    uri: string;
    author: { handle: string; displayName?: string; description?: string };
    record: { text?: string; createdAt?: string };
    indexedAt?: string;
  }[];
};

export function blueskySearch(ctx: ToolContext, query: string): Promise<SourceResult[]> {
  const evergreen = !!ctx.evergreen;
  return cached(ctx, `bluesky_search:${evergreen ? "all" : "month"}:${query.toLowerCase()}`, [], async () => {
    const params = new URLSearchParams({
      q: query,
      limit: "25",
      sort: evergreen ? "top" : "latest",
      ...(evergreen ? {} : { since: new Date(Date.now() - 30 * 86_400_000).toISOString() }),
    });
    // public.api.bsky.app is often 403 for search; api.bsky.app serves the same public AppView.
    let data: BskyPosts | null = null;
    for (const host of ["api.bsky.app", "public.api.bsky.app"]) {
      try {
        await throttle(host, 1_000, ctx.signal);
        data = await getJson<BskyPosts>(`https://${host}/xrpc/app.bsky.feed.searchPosts?${params}`, {
          signal: ctx.signal,
          headers: { "user-agent": BOT_UA, accept: "application/json" },
        });
        break;
      } catch (err) {
        if (ctx.signal?.aborted) throw err;
        log("bluesky_search", `${host} failed`, err);
      }
    }
    if (!data) return [];
    return (data.posts ?? []).map((p) => {
      const rkey = p.uri.split("/").pop();
      const profile = `https://bsky.app/profile/${p.author.handle}`;
      const name = p.author.displayName?.trim();
      return {
        platform: "bluesky" as const,
        url: `${profile}/post/${rkey}`,
        title: `${name || p.author.handle} on Bluesky`,
        // Include the bio: find_email checks it for a publicly written address.
        text: clip(
          [p.record.text ?? "", p.author.description ? `\n\nAuthor bio: ${p.author.description}` : ""].join(""),
          2000
        ),
        author: name ? `${name} (@${p.author.handle})` : `@${p.author.handle}`,
        authorUrl: profile,
        postedAt: p.record.createdAt ?? p.indexedAt,
      };
    });
  });
}

/* ---------- github_search (issues: "alternative to X", feature requests) ---------- */

type GhIssues = {
  items?: {
    html_url: string;
    title: string;
    body?: string | null;
    user?: { login: string; html_url: string };
    created_at: string;
  }[];
};

export function githubSearch(ctx: ToolContext, query: string): Promise<SourceResult[]> {
  const evergreen = !!ctx.evergreen;
  return cached(ctx, `github_search:${evergreen ? "all" : "month"}:${query.toLowerCase()}`, [], async () => {
    const token = process.env.GITHUB_TOKEN;
    // Unauthenticated search allows 10 requests/minute.
    await throttle("api.github.com", token ? 2_000 : 6_000, ctx.signal);
    const since = new Date(Date.now() - 30 * DAY * 1000).toISOString().slice(0, 10);
    const params = new URLSearchParams({
      q: evergreen ? `${query} is:issue` : `${query} is:issue created:>${since}`,
      sort: evergreen ? "comments" : "created",
      order: "desc",
      per_page: "20",
    });
    const data = await getJson<GhIssues>(`https://api.github.com/search/issues?${params}`, {
      signal: ctx.signal,
      headers: {
        accept: "application/vnd.github+json",
        "user-agent": BOT_UA,
        "x-github-api-version": "2022-11-28",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    });
    return (data.items ?? []).map((i) => ({
      platform: "github" as const,
      url: i.html_url,
      title: i.title,
      text: clip((i.body ?? i.title).trim(), 2000),
      author: i.user?.login,
      authorUrl: i.user?.html_url,
      postedAt: i.created_at,
    }));
  });
}
