import "server-only";
import { promises as dns } from "node:dns";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { normalizeWebsite } from "@/lib/business-schema";
import { isTransient, withResilience } from "@/lib/resilience";

export const PAGE_TIMEOUT_MS = 10_000;
export const MAX_TEXT_CHARS = 15_000;
const MAX_HTML_BYTES = 3_000_000;
const MAX_LINKS = 80;
const MAX_REDIRECTS = 5;

export type FetchedPage = {
  url: string;
  title: string;
  description: string;
  text: string;
  links: { url: string; text: string }[];
  socials: { x: string | null; linkedin: string | null; instagram: string | null };
  iconUrl: string | null;
};

export class CrawlError extends Error {}

/* ---------- SSRF guard: only public http(s) hosts ---------- */

function isPrivateIp(ip: string) {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivateIp(v6.slice(7));
  return v6 === "::" || v6 === "::1" || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6);
}

export type ResolvedPublicUrl = {
  url: URL;
  addresses: Array<{ address: string; family: number }>;
};

export async function resolvePublicUrl(raw: string): Promise<ResolvedPublicUrl> {
  const normalized = normalizeWebsite(raw);
  if (!normalized) throw new CrawlError(`Not a public http(s) URL: ${raw}`);
  const url = new URL(normalized);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host)
    ? [{ address: host, family: isIP(host) }]
    : await dns.lookup(host, { all: true }).catch(() => [] as Array<{ address: string; family: number }>);
  if (!addrs.length) throw new CrawlError(`Could not resolve ${url.hostname}`);
  if (addrs.some((a) => isPrivateIp(a.address))) throw new CrawlError(`Refusing to fetch private address ${url.hostname}`);
  return { url, addresses: addrs };
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  return (await resolvePublicUrl(raw)).url;
}

/**
 * Fetch a previously resolved public URL with the connection pinned to the
 * validated addresses: the custom lookup always returns those addresses, so
 * a TTL-0 DNS flip between validation and connect cannot reach private hosts.
 * TLS SNI/cert verification still use the original hostname.
 */
export async function fetchPinned(
  target: ResolvedPublicUrl,
  init: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
    maxBytes?: number;
  } = {}
): Promise<{ status: number; headers: IncomingMessage["headers"]; text: string }> {
  const { url, addresses } = target;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const maxBytes = init.maxBytes ?? MAX_HTML_BYTES;
  const lookup = ((hostname: string, options: unknown, callback?: unknown) => {
    const cb = (typeof options === "function" ? options : callback) as (
      err: Error | null,
      address: string | Array<{ address: string; family: number }>,
      family?: number
    ) => void;
    const wantAll = Boolean(options && typeof options === "object" && (options as { all?: boolean }).all);
    if (wantAll) cb(null, addresses);
    else cb(null, addresses[0].address, addresses[0].family);
  }) as never;

  return new Promise((resolve, reject) => {
    const lib = url.protocol === "https:" ? httpsRequest : httpRequest;
    const req = lib(
      {
        protocol: url.protocol,
        hostname: host,
        port: url.port ? Number(url.port) : undefined,
        path: `${url.pathname}${url.search}`,
        method: init.method ?? "GET",
        headers: init.headers,
        signal: init.signal,
        lookup,
        servername: isIP(host) ? undefined : host,
      },
      (res) => {
        const encoding = String(res.headers["content-encoding"] ?? "").toLowerCase();
        const decoded = encoding.includes("gzip")
          ? res.pipe(createGunzip())
          : encoding.includes("br")
            ? res.pipe(createBrotliDecompress())
            : encoding.includes("deflate")
              ? res.pipe(createInflate())
              : res;
        const chunks: Buffer[] = [];
        let size = 0;
        decoded.on("data", (chunk: Buffer) => {
          if (size < maxBytes) {
            const slice = chunk.subarray(0, maxBytes - size);
            chunks.push(slice);
            size += slice.length;
          }
          // Drain beyond the cap without storing (memory stays bounded; the
          // caller's timeout signal bounds decompression CPU).
        });
        decoded.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            text: Buffer.concat(chunks).toString("utf8"),
          })
        );
        decoded.on("error", reject);
      }
    );
    req.on("error", reject);
    if (init.body) req.write(init.body);
    req.end();
  });
}

function headerString(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

/* ---------- Fetch with timeout + manual, re-validated redirects ---------- */

export async function fetchHtml(rawUrl: string, signal?: AbortSignal) {
  let target = await resolvePublicUrl(rawUrl);
  // The 10s budget spans the whole redirect chain (and any retry), as before.
  const deadline = Date.now() + PAGE_TIMEOUT_MS;

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const host = target.url.hostname;
      // One quick retry for socket-level blips only: timeouts, HTTP responses and
      // caller aborts keep their existing behaviour (the reader fallback covers the rest).
      const res = await withResilience(
        host,
        async () => {
          const timeout = AbortSignal.timeout(Math.max(1, deadline - Date.now()));
          try {
            return await fetchPinned(target, {
              signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
              headers: {
                "user-agent":
                  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 FlowmuseBot/1.0",
                accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
                "accept-language": "en-US,en;q=0.9",
              },
            });
          } catch (err) {
            if (timeout.aborted) throw new CrawlError(`Timed out after ${PAGE_TIMEOUT_MS / 1000}s`);
            throw err;
          }
        },
        { retries: 1, baseDelayMs: 300, signal, isRetryable: (err) => !(err instanceof CrawlError) && isTransient(err), label: `fetch:${host}` }
      );

      if (res.status >= 300 && res.status < 400 && headerString(res.headers.location)) {
        target = await resolvePublicUrl(new URL(headerString(res.headers.location), target.url).toString());
        continue;
      }
      if (res.status === 401 || res.status === 403 || res.status === 429 || res.status === 503) {
        throw new CrawlError(`The site blocked automated access (HTTP ${res.status})`);
      }
      if (res.status < 200 || res.status >= 300) throw new CrawlError(`HTTP ${res.status}`);

      const type = headerString(res.headers["content-type"]);
      if (type && !/html|text\/plain|xml/i.test(type)) throw new CrawlError(`Not an HTML page (${type.split(";")[0]})`);

      return { url: target.url.toString(), html: res.text };
    }
    throw new CrawlError("Too many redirects");
  } catch (err) {
    if (signal?.aborted) throw err;
    if (err instanceof CrawlError) throw err;
    throw new CrawlError(`Could not load page: ${(err as Error).message}`);
  }
}

/* ---------- HTML → text ---------- */

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–",
  hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©", reg: "®", trade: "™",
};

function decode(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const attr = (tag: string, name: string) =>
  tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"))?.slice(1).find((v) => v != null);

function meta(html: string, key: string) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if ((attr(tag, "property") ?? attr(tag, "name"))?.toLowerCase() === key) return decode(attr(tag, "content") ?? "").trim();
  }
  return "";
}

const BLOCK_TAGS = new Set([
  "script", "style", "noscript", "svg", "template", "iframe", "nav", "footer", "form", "select", "button", "head",
]);

/** Linear block stripper: lazy pair regexes are quadratic on unclosed tags. */
function stripBlocks(html: string): string {
  const lower = html.toLowerCase();
  let out = "";
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      out += html.slice(i);
      break;
    }
    out += html.slice(i, lt);
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      i = end === -1 ? html.length : end + 3;
      out += " ";
      continue;
    }
    let j = lt + 1;
    let name = "";
    while (j < html.length && /[a-z0-9]/.test(lower[j])) {
      name += lower[j];
      j++;
    }
    if (BLOCK_TAGS.has(name)) {
      const close = lower.indexOf(`</${name}`, j);
      if (close === -1) {
        i = html.length;
      } else {
        const gt = html.indexOf(">", close);
        i = gt === -1 ? html.length : gt + 1;
      }
      out += " ";
      continue;
    }
    out += "<";
    i = lt + 1;
  }
  return out;
}

function htmlToText(html: string) {
  return decode(
    stripBlocks(html)
      .replace(/<(br|hr)\b[^>]*>/gi, "\n")
      .replace(/<\/?(p|div|section|article|main|header|aside|li|ul|ol|tr|table|h[1-6]|blockquote|dd|dt)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/[ \t\f\v ]+/g, " ")
    .replace(/ *\n[\s]*/g, "\n")
    .trim();
}

const sameSite = (a: string, b: string) => a.replace(/^www\./, "") === b.replace(/^www\./, "");
const ASSET = /\.(png|jpe?g|gif|webp|svg|ico|pdf|zip|mp4|mp3|css|js|json|xml|woff2?)$/i;

function parse(html: string, pageUrl: string): FetchedPage {
  const base = new URL(pageUrl);
  const links = new Map<string, string>();
  const socials: FetchedPage["socials"] = { x: null, linkedin: null, instagram: null };

  // Linear anchor scan: a lazy <a>...</a> regex rescans the remainder for
  // every unclosed opener, which is quadratic on attacker markup.
  const lowerHtml = html.toLowerCase();
  let cursor = 0;
  while (cursor < html.length && links.size < MAX_LINKS) {
    const lt = lowerHtml.indexOf("<a", cursor);
    if (lt === -1) break;
    const afterA = html[lt + 2];
    if (afterA && !/[\s>/]/.test(afterA)) {
      cursor = lt + 2;
      continue;
    }
    const openEnd = html.indexOf(">", lt + 2);
    if (openEnd === -1) break;
    const closeStart = lowerHtml.indexOf("</a", openEnd + 1);
    if (closeStart === -1) break;
    const closeEnd = html.indexOf(">", closeStart);
    cursor = closeEnd === -1 ? html.length : closeEnd + 1;
    const href = attr(html.slice(lt + 2, openEnd), "href");
    if (!href || /^(mailto:|tel:|javascript:|#)/i.test(href)) continue;
    let u: URL;
    try {
      u = new URL(decode(href), base);
    } catch {
      continue;
    }
    const host = u.hostname.replace(/^www\./, "");
    if (!socials.x && /^(x|twitter)\.com$/.test(host) && /^\/[^/]+\/?$/.test(u.pathname) && !/\/(intent|share|home)/.test(u.pathname)) socials.x = u.toString();
    if (!socials.linkedin && /(^|\.)linkedin\.com$/.test(host) && /^\/(company|in|showcase)\//.test(u.pathname)) socials.linkedin = u.toString();
    if (!socials.instagram && /(^|\.)instagram\.com$/.test(host) && /^\/[^/]+\/?$/.test(u.pathname) && !/^\/(p|explore)\//.test(u.pathname)) socials.instagram = u.toString();

    if (!/^https?:$/.test(u.protocol) || !sameSite(u.hostname, base.hostname) || ASSET.test(u.pathname)) continue;
    u.hash = "";
    const key = u.toString().replace(/\/$/, "");
    if (key === pageUrl.replace(/\/$/, "") || links.has(key)) continue;
    const text = htmlToText(html.slice(openEnd + 1, closeStart)).replace(/\s+/g, " ").slice(0, 60);
    links.set(key, text);
  }

  let iconUrl: string | null = null;
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = (attr(tag, "rel") ?? "").toLowerCase();
    const href = attr(tag, "href");
    if (!href || !/icon/.test(rel)) continue;
    try {
      const resolved = new URL(decode(href), base).toString();
      if (rel.includes("apple-touch-icon") || !iconUrl) iconUrl = resolved;
    } catch {}
  }

  const title = decode(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim() || meta(html, "og:title");
  const description = meta(html, "description") || meta(html, "og:description");
  const body = htmlToText(html);
  const text = [description && `Meta description: ${description}`, body].filter(Boolean).join("\n\n").slice(0, MAX_TEXT_CHARS);

  return {
    url: pageUrl,
    title,
    description,
    text,
    links: [...links].map(([url, text]) => ({ url, text })),
    socials,
    iconUrl,
  };
}

export async function fetchPage(url: string, signal?: AbortSignal): Promise<FetchedPage> {
  const res = await fetchHtml(url, signal);
  return parse(res.html, res.url);
}

/** Only allow the agent to crawl the business's own site (any subdomain of it). */
export function isOnSite(url: string, siteHost: string) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    const root = siteHost.replace(/^www\./, "");
    return host === root || host.endsWith(`.${root}`);
  } catch {
    return false;
  }
}
