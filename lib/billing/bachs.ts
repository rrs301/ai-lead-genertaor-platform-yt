import "server-only";
import { Bachs } from "@bachs/sdk";

let client: Bachs | undefined;

export function getBachs() {
  const apiKey = process.env.BACHS_API_KEY;
  if (!apiKey) throw new Error("Bachs payments are not configured.");
  client ??= new Bachs({ apiKey });
  return client;
}

export function bachsProductId(cadence: "monthly" | "yearly") {
  return cadence === "monthly"
    ? process.env.BACHS_PRO_MONTHLY_PRODUCT_ID
    : process.env.BACHS_PRO_YEARLY_PRODUCT_ID;
}

export function isBachsHostedUrl(value: string, host: "checkout" | "portal") {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === `${host}.bachs.io`;
  } catch {
    return false;
  }
}

export function isSameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const requestOrigin = new URL(origin).origin;
    const allowedOrigins = new Set<string>();
    for (const candidate of [
      process.env.APP_URL,
      process.env.NEXT_PUBLIC_APP_URL,
      process.env.NEXT_PUBLIC_SITE_URL,
      process.env.RENDER_EXTERNAL_URL,
      request.url,
    ]) {
      if (!candidate) continue;
      try {
        allowedOrigins.add(new URL(candidate).origin);
      } catch {}
    }
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
    if (forwardedHost) {
      try {
        allowedOrigins.add(new URL(`${forwardedProto}://${forwardedHost}`).origin);
      } catch {}
    }
    return allowedOrigins.has(requestOrigin);
  } catch {
    return false;
  }
}
