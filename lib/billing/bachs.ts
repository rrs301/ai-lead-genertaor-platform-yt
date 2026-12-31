import "server-only";
import { Bachs } from "@bachs/sdk";
import {
  DEFAULT_TOPUP_PACK_SLUG,
  MOBILE_MONEY_MARKETS,
  PLAN_CATALOG,
  TOPUP_PACKS,
  getTopupPack,
  isTopupPackSlug,
  type BillingInterval,
  type Plan,
  type PublicPlanSlug,
  type TopupPack,
  type TopupPackSlug,
} from "@/lib/plans-config";

let client: Bachs | undefined;

export function isBachsConfigured(): boolean {
  return Boolean(process.env.BACHS_API_KEY?.trim());
}

export function getBachs(): Bachs {
  const apiKey = process.env.BACHS_API_KEY?.trim();
  if (!apiKey) throw new Error("Bachs payments are not configured.");
  client ??= new Bachs({ apiKey });
  return client;
}

export type PaidPlanSlug = Exclude<PublicPlanSlug, "free">;

export function getBachsProductIdForPlan(
  plan: PaidPlanSlug,
  cadence: BillingInterval
): string | null {
  switch (plan) {
    case "starter":
      return (
        (cadence === "monthly"
          ? process.env.BACHS_STARTER_MONTHLY_PRODUCT_ID
          : process.env.BACHS_STARTER_YEARLY_PRODUCT_ID
        )?.trim() || null
      );
    case "growth":
      return (
        (cadence === "monthly"
          ? process.env.BACHS_GROWTH_MONTHLY_PRODUCT_ID
          : process.env.BACHS_GROWTH_YEARLY_PRODUCT_ID
        )?.trim() || null
      );
    case "agency":
      return (
        (cadence === "monthly"
          ? process.env.BACHS_AGENCY_MONTHLY_PRODUCT_ID
          : process.env.BACHS_AGENCY_YEARLY_PRODUCT_ID
        )?.trim() || null
      );
  }
}

export function getBachsTopupProductId(slug: TopupPackSlug = DEFAULT_TOPUP_PACK_SLUG): string | null {
  return process.env[getTopupPack(slug).productEnvVar]?.trim() || null;
}

/** Pack a Bachs product id belongs to, or null when the product is not a configured top-up. */
export function topupPackForProductId(productId: string | null | undefined): TopupPack | null {
  if (!productId) return null;
  const id = productId.trim();
  if (!id) return null;
  for (const pack of TOPUP_PACKS) {
    if (getBachsTopupProductId(pack.slug) === id) return pack;
  }
  return null;
}

/**
 * Resolves which pack a payment is for, from the strongest signal available:
 * the Bachs product id, then the checkout metadata slug, then the granted
 * credit count. Falls back to Boost so a legacy or malformed payload still
 * grants the pack that has always existed rather than nothing.
 *
 * Client input is never trusted on its own — every path here is server-derived.
 */
export function resolveTopupPackFrom(input: {
  productId?: string | null;
  packSlug?: string | null;
  credits?: number | null;
}): TopupPack {
  const fromProduct = topupPackForProductId(input.productId);
  if (fromProduct) return fromProduct;
  if (isTopupPackSlug(input.packSlug)) return getTopupPack(input.packSlug);
  if (typeof input.credits === "number") {
    const match = TOPUP_PACKS.find((pack) => pack.credits === input.credits);
    if (match) return match;
  }
  return getTopupPack(DEFAULT_TOPUP_PACK_SLUG);
}

export type MobileMoneyCorridor = `MOMO_${(typeof MOBILE_MONEY_MARKETS)[number]["currency"]}`;

/** Bachs payment corridors for mobile money, one per market currency. */
export function mobileMoneyCorridors(): MobileMoneyCorridor[] {
  return MOBILE_MONEY_MARKETS.map((market) => `MOMO_${market.currency}` as MobileMoneyCorridor);
}

function isPublicCheckoutUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    const host = url.hostname.toLowerCase();
    return (
      host !== "localhost" &&
      host !== "127.0.0.1" &&
      host !== "0.0.0.0" &&
      !host.endsWith(".local") &&
      !host.startsWith("192.168.") &&
      !host.startsWith("10.")
    );
  } catch {
    return false;
  }
}

/**
 * Checkout return URLs. Bachs refuses localhost, so a local URL is dropped.
 * Without return URLs the customer stays on the Bachs success page.
 */
export function getBillingReturnUrls(): { successUrl?: string; cancelUrl?: string } {
  const base = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/$/, "");
  const success = process.env.BACHS_CHECKOUT_SUCCESS_URL?.trim() || (base ? `${base}/billing?checkout=success` : "");
  const cancel = process.env.BACHS_CHECKOUT_CANCEL_URL?.trim() || (base ? `${base}/billing?checkout=cancelled` : "");
  return {
    successUrl: success && isPublicCheckoutUrl(success) ? success : undefined,
    cancelUrl: cancel && isPublicCheckoutUrl(cancel) ? cancel : undefined,
  };
}

export function bachsProductId(cadence: BillingInterval, plan: PaidPlanSlug = "growth"): string | null {
  return getBachsProductIdForPlan(plan, cadence);
}

export type ResolvedBachsProduct =
  | { kind: "subscription"; plan: Plan; cadence: BillingInterval; isLegacyPro: boolean }
  | { kind: "topup"; credits: number };

export function resolveBachsProduct(productId: string | null | undefined): ResolvedBachsProduct | null {
  if (!productId) return null;
  const id = productId.trim();
  if (!id) return null;

  const pack = topupPackForProductId(id);
  if (pack) {
    return { kind: "topup", credits: pack.credits };
  }

  for (const plan of ["starter", "growth", "agency"] as const) {
    for (const cadence of ["monthly", "yearly"] as const) {
      if (getBachsProductIdForPlan(plan, cadence) === id) {
        return { kind: "subscription", plan, cadence, isLegacyPro: false };
      }
    }
  }

  // Legacy Pro product IDs remain recognized so existing subscribers are never silently downgraded
  if (process.env.BACHS_PRO_MONTHLY_PRODUCT_ID?.trim() === id) {
    return { kind: "subscription", plan: "pro", cadence: "monthly", isLegacyPro: true };
  }
  if (process.env.BACHS_PRO_YEARLY_PRODUCT_ID?.trim() === id) {
    return { kind: "subscription", plan: "pro", cadence: "yearly", isLegacyPro: true };
  }

  return null;
}

export function isConfiguredBachsProductId(productId: string | null | undefined): boolean {
  return resolveBachsProduct(productId) !== null;
}

export function isBachsHostedUrl(value: string, host: "checkout" | "portal"): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === `${host}.bachs.io`;
  } catch {
    return false;
  }
}

export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const requestUrl = new URL(origin);
    const requestOrigin = requestUrl.origin;
    // Only server-configured origins are trusted. Request-derived values
    // (request.url, Host, X-Forwarded-*) are attacker-preservable at some
    // edges and would make this check tautological.
    const allowedOrigins = new Set<string>();
    for (const candidate of [
      process.env.APP_URL,
      process.env.NEXT_PUBLIC_APP_URL,
      process.env.NEXT_PUBLIC_SITE_URL,
      process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
      process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : undefined,
    ]) {
      if (!candidate) continue;
      try {
        allowedOrigins.add(new URL(candidate).origin);
      } catch {}
    }
    if (allowedOrigins.has(requestOrigin)) return true;
    // Local development convenience (never in production).
    return (
      process.env.NODE_ENV !== "production" &&
      (requestUrl.hostname === "localhost" || requestUrl.hostname === "127.0.0.1")
    );
  } catch {
    return false;
  }
}

export type LiveProductPrice = {
  productId: string | null;
  configured: boolean;
  amountCents: number;
  currency: string;
  source: "bachs" | "catalog";
};

const productPriceCache = new Map<string, { amountCents: number; currency: string; fetchedAt: number }>();
const CACHE_TTL_MS = 5 * 60_000;

function parseDecimalToCents(amount: string | null | undefined, fallbackCents: number): number {
  if (!amount) return fallbackCents;
  const num = Number(amount);
  if (!Number.isFinite(num) || num < 0) return fallbackCents;
  return Math.round(num * 100);
}

/**
 * Fetches authoritative product pricing from Bachs when configured, falling back safely to the local catalog.
 */
export async function getAuthoritativePlanPrice(
  plan: PaidPlanSlug,
  cadence: BillingInterval
): Promise<LiveProductPrice> {
  const def = PLAN_CATALOG[plan];
  const fallbackCents = cadence === "monthly" ? def.monthlyPriceCents : def.annualTotalCents;
  const productId = getBachsProductIdForPlan(plan, cadence);

  if (!productId || !isBachsConfigured()) {
    return { productId, configured: false, amountCents: fallbackCents, currency: "USD", source: "catalog" };
  }

  const cached = productPriceCache.get(productId);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { productId, configured: true, amountCents: cached.amountCents, currency: cached.currency, source: "bachs" };
  }

  try {
    const product = await getBachs().products.get(productId);
    const rawPrice = (product as unknown as { price?: { amount?: string; currency?: string } }).price;
    const amountCents = parseDecimalToCents(rawPrice?.amount, fallbackCents);
    const currency = (rawPrice?.currency || "USD").toUpperCase();
    productPriceCache.set(productId, { amountCents, currency, fetchedAt: Date.now() });
    return { productId, configured: true, amountCents, currency, source: "bachs" };
  } catch (err) {
    console.warn("[billing] Could not load Bachs product price for", productId, (err as Error).message);
    return { productId, configured: true, amountCents: fallbackCents, currency: "USD", source: "catalog" };
  }
}

export async function getAuthoritativeTopupPrice(
  slug: TopupPackSlug = DEFAULT_TOPUP_PACK_SLUG
): Promise<LiveProductPrice> {
  const pack = getTopupPack(slug);
  const productId = getBachsTopupProductId(pack.slug);
  if (!productId || !isBachsConfigured()) {
    return { productId, configured: false, amountCents: pack.priceCents, currency: "USD", source: "catalog" };
  }

  const cached = productPriceCache.get(productId);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { productId, configured: true, amountCents: cached.amountCents, currency: cached.currency, source: "bachs" };
  }

  try {
    const product = await getBachs().products.get(productId);
    const rawPrice = (product as unknown as { price?: { amount?: string; currency?: string } }).price;
    const amountCents = parseDecimalToCents(rawPrice?.amount, pack.priceCents);
    const currency = (rawPrice?.currency || "USD").toUpperCase();
    productPriceCache.set(productId, { amountCents, currency, fetchedAt: Date.now() });
    return { productId, configured: true, amountCents, currency, source: "bachs" };
  } catch (err) {
    console.warn("[billing] Could not load Bachs topup product price", productId, (err as Error).message);
    return { productId, configured: true, amountCents: pack.priceCents, currency: "USD", source: "catalog" };
  }
}

export type BachsCapabilitiesSummary = {
  configured: boolean;
  supported: string[];
  limitations: { capability: string; workaround: string }[];
};

export function getBachsCapabilitiesSummary(): BachsCapabilitiesSummary {
  return {
    configured: isBachsConfigured(),
    supported: [
      "Hosted checkout sessions for Starter, Growth, Agency (monthly & annual) and one-time credit top-up packs",
      "Signed webhook verification (X-Bachs-Signature-V2 + timestamp tolerance)",
      "Period-end cancellation and immediate cancellation via subscriptions.cancel",
      "Hosted Customer Portal for payment method updates and invoice history",
      "Subscription & payment reconciliation via subscriptions.get/list and payments.get/list",
    ],
    limitations: [
      {
        capability: "In-place plan upgrade/downgrade & proration API",
        workaround:
          "Upgrades and cadence changes start a new verified Bachs checkout session and automatically cancel the superseded subscription upon activation to prevent double billing. Downgrades cancel at period end.",
      },
      {
        capability: "Programmatic subscription reactivation (un-cancel)",
        workaround:
          "Customers can manage pending cancellations inside the Bachs Customer Portal before period end, or start a new checkout session once canceled/expired.",
      },
      {
        capability: "API-triggered refunds and manual payment retries",
        workaround:
          "Bachs manages automated renewal retries internally; customers update cards in the Bachs Customer Portal. Refunds issued in the Bachs dashboard are synced via webhooks/reconciliation.",
      },
    ],
  };
}
