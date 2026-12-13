import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Public base URL of this app, used for CloudHike callbacks, invites and emails.
 * Configure a public URL with APP_URL, NEXT_PUBLIC_APP_URL or NEXT_PUBLIC_SITE_URL.
 */
export function publicAppUrl(): string | null {
  for (const key of ["APP_URL", "NEXT_PUBLIC_APP_URL", "NEXT_PUBLIC_SITE_URL"] as const) {
    const value = process.env[key]?.trim();
    if (!value) continue;
    try {
      const url = new URL(value);
      if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname) continue;
      return value.replace(/\/+$/, "");
    } catch {
      // Ignore a malformed value and try the next one.
    }
  }
  return null;
}

function isLocalHost(host: string) {
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]" || host === "0.0.0.0";
}

/**
 * Background runner configuration.
 *  - Production with CloudHike Jobs configured → CloudHike calls /api/jobs/lead-agent.
 *  - Otherwise (local dev, or missing public URL) → runs in-process with `after()`.
 */
export function cloudhikeConfig() {
  const { JOBS_API_URL, JOBS_API_KEY } = process.env;
  const appUrl = publicAppUrl();
  if (!JOBS_API_URL || !JOBS_API_KEY || !appUrl) return null;
  try {
    if (isLocalHost(new URL(appUrl).hostname)) return null;
  } catch {
    return null;
  }
  return { apiUrl: JOBS_API_URL.replace(/\/+$/, ""), apiKey: JOBS_API_KEY, appUrl };
}

/** Verifies `x-cloudhike-signature: t=<unix>,v1=<hex>` (HMAC-SHA256 of `${t}.${rawBody}`), max 5 minutes old. */
export function verifyCloudhikeSignature(rawBody: string, header: string | null) {
  const key = process.env.JOBS_API_KEY;
  if (!key || !header) return false;
  const parts = Object.fromEntries(
    header.split(",").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    })
  );
  const t = Number(parts.t);
  if (!Number.isFinite(t) || !t || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const v1 = String(parts.v1 ?? "");
  if (!/^[0-9a-f]{64}$/i.test(v1)) return false;
  const expected = createHmac("sha256", key).update(`${t}.${rawBody}`).digest();
  const given = Buffer.from(v1, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
