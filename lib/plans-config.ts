/**
 * Authoritative client- and server-safe pricing, credit, trial, and entitlement definitions.
 * Never duplicate hardcoded tier limits in UI components or API routes — import from here.
 */

export const PUBLIC_PLAN_SLUGS = ["free", "starter", "growth", "agency"] as const;
export type PublicPlanSlug = (typeof PUBLIC_PLAN_SLUGS)[number];
export type Plan = PublicPlanSlug | "pro";

export type BillingInterval = "monthly" | "yearly";

export type SubscriptionState =
  | "free"
  | "trialing"
  | "active"
  | "past_due"
  | "payment_failed"
  | "canceling"
  | "canceled"
  | "expired"
  | "suspended";

export type PlanFeatures = {
  deepSearch: boolean;
  recurringSchedules: boolean;
  alerts: boolean;
  basicIntegrations: boolean;
  crmSync: boolean;
  apiAccess: boolean;
  webhooks: boolean;
  slack: boolean;
  whiteLabelExports: boolean;
  priorityProcessing: boolean;
};

export type PlanDefinition = {
  slug: Plan;
  name: string;
  tagline: string;
  isPublic: boolean;
  featured: boolean;
  monthlyPriceCents: number;
  annualMonthlyEquivalentCents: number;
  annualTotalCents: number;
  monthlyCredits: number;
  maxLeadsPerSearch: number;
  maxBusinesses: number;
  maxSeats: number;
  maxActiveSchedules: number;
  allowedScheduleFrequencies: readonly ("daily" | "weekdays" | "weekly")[];
  /** Null means unlimited connected integrations within allowed feature categories. */
  connectedAppsLimit: number | null;
  searchModes: readonly ("quick" | "deep")[];
  features: PlanFeatures;
};

export const PLAN_CATALOG: Record<Plan, PlanDefinition> = {
  free: {
    slug: "free",
    name: "Free",
    tagline: "For evaluating FlowMuse.",
    isPublic: true,
    featured: false,
    monthlyPriceCents: 0,
    annualMonthlyEquivalentCents: 0,
    annualTotalCents: 0,
    monthlyCredits: 3,
    maxLeadsPerSearch: 5,
    maxBusinesses: 1,
    maxSeats: 1,
    maxActiveSchedules: 0,
    allowedScheduleFrequencies: [],
    connectedAppsLimit: 0,
    searchModes: ["quick"],
    features: {
      deepSearch: false,
      recurringSchedules: false,
      alerts: false,
      basicIntegrations: false,
      crmSync: false,
      apiAccess: false,
      webhooks: false,
      slack: false,
      whiteLabelExports: false,
      priorityProcessing: false,
    },
  },
  starter: {
    slug: "starter",
    name: "Starter",
    tagline: "For solo founders and operators.",
    isPublic: true,
    featured: false,
    monthlyPriceCents: 2900,
    annualMonthlyEquivalentCents: 2300,
    annualTotalCents: 27600,
    monthlyCredits: 10,
    maxLeadsPerSearch: 10,
    maxBusinesses: 1,
    maxSeats: 1,
    maxActiveSchedules: 1,
    allowedScheduleFrequencies: ["weekly"],
    connectedAppsLimit: 2,
    searchModes: ["quick", "deep"],
    features: {
      deepSearch: true,
      recurringSchedules: true,
      alerts: true,
      basicIntegrations: true,
      crmSync: false,
      apiAccess: false,
      webhooks: false,
      slack: false,
      whiteLabelExports: false,
      priorityProcessing: false,
    },
  },
  growth: {
    slug: "growth",
    name: "Growth",
    tagline: "For founders building a consistent sales pipeline.",
    isPublic: true,
    featured: true,
    monthlyPriceCents: 7900,
    annualMonthlyEquivalentCents: 6300,
    annualTotalCents: 75600,
    monthlyCredits: 30,
    maxLeadsPerSearch: 30,
    maxBusinesses: 3,
    maxSeats: 3,
    maxActiveSchedules: 5,
    allowedScheduleFrequencies: ["daily", "weekdays", "weekly"],
    connectedAppsLimit: null,
    searchModes: ["quick", "deep"],
    features: {
      deepSearch: true,
      recurringSchedules: true,
      alerts: true,
      basicIntegrations: true,
      crmSync: true,
      apiAccess: false,
      webhooks: false,
      slack: true,
      whiteLabelExports: false,
      priorityProcessing: false,
    },
  },
  agency: {
    slug: "agency",
    name: "Agency",
    tagline: "For agencies managing multiple clients.",
    isPublic: true,
    featured: false,
    monthlyPriceCents: 19900,
    annualMonthlyEquivalentCents: 15900,
    annualTotalCents: 190800,
    monthlyCredits: 75,
    maxLeadsPerSearch: 50,
    maxBusinesses: 10,
    maxSeats: 10,
    maxActiveSchedules: 20,
    allowedScheduleFrequencies: ["daily", "weekdays", "weekly"],
    connectedAppsLimit: null,
    searchModes: ["quick", "deep"],
    features: {
      deepSearch: true,
      recurringSchedules: true,
      alerts: true,
      basicIntegrations: true,
      crmSync: true,
      apiAccess: false,
      webhooks: false,
      slack: true,
      whiteLabelExports: true,
      priorityProcessing: true,
    },
  },
  pro: {
    slug: "pro",
    name: "Pro (Legacy)",
    tagline: "Grandfathered legacy Pro subscription.",
    isPublic: false,
    featured: false,
    monthlyPriceCents: 2900,
    annualMonthlyEquivalentCents: 2400,
    annualTotalCents: 28800,
    monthlyCredits: 30,
    maxLeadsPerSearch: 50,
    maxBusinesses: 10,
    maxSeats: 3,
    maxActiveSchedules: 5,
    allowedScheduleFrequencies: ["daily", "weekdays", "weekly"],
    connectedAppsLimit: null,
    searchModes: ["quick", "deep"],
    features: {
      deepSearch: true,
      recurringSchedules: true,
      alerts: true,
      basicIntegrations: true,
      crmSync: true,
      apiAccess: false,
      webhooks: false,
      slack: true,
      whiteLabelExports: false,
      priorityProcessing: false,
    },
  },
};

/**
 * Deep search (public web + cloud-computer agent on connected social accounts)
 * is paused for launch and shown as "Coming Soon" everywhere. The code, plan
 * catalog entitlements (`features.deepSearch`), and billing settlement paths
 * are kept intact — flip this to `true` to relaunch with no other changes.
 */
export const DEEP_SEARCH_ENABLED = false;

export const DEEP_SEARCH_COMING_SOON_MESSAGE =
  "Deep search is coming soon. Quick search is available now.";

export const CREDIT_COSTS = {
  quick: 1,
  deep: 3,
} as const;

/**
 * One-time credit top-ups. Three sizes form a good-better-best ladder: the
 * per-credit price falls as the pack grows, but never below a plan's per-credit
 * price. That invariant is what keeps the ladder profitable — a pack is always
 * the more expensive way to get capacity, so sustained demand upgrades to a
 * plan instead of replacing the subscription with packs.
 *
 * Enforced by "prices the top-up ladder so no pack ever undercuts a plan" in
 * tests/plans-and-entitlements.test.ts.
 */
export type TopupPackSlug = "boost" | "sprint" | "scale";

export type TopupPack = {
  slug: TopupPackSlug;
  name: string;
  credits: number;
  priceCents: number;
  priceLabel: string;
  /**
   * Server-only env var holding the Bachs one-time product id. Never read from
   * client code — `lib/billing/bachs.ts` resolves it.
   */
  productEnvVar: string;
  /** Marks the option the pricing surface should steer buyers toward. */
  featured?: boolean;
};

export const TOPUP_PACKS: readonly TopupPack[] = [
  {
    slug: "boost",
    name: "Boost",
    credits: 5,
    priceCents: 1900,
    priceLabel: "$19",
    productEnvVar: "BACHS_TOPUP_5_PRODUCT_ID",
  },
  {
    slug: "sprint",
    name: "Sprint",
    credits: 15,
    priceCents: 4900,
    priceLabel: "$49",
    productEnvVar: "BACHS_TOPUP_15_PRODUCT_ID",
    featured: true,
  },
  {
    slug: "scale",
    name: "Scale",
    credits: 40,
    priceCents: 11900,
    priceLabel: "$119",
    productEnvVar: "BACHS_TOPUP_40_PRODUCT_ID",
  },
];

export const DEFAULT_TOPUP_PACK_SLUG: TopupPackSlug = "boost";

/** Purchased top-up credits are consumed last and expire this many months after purchase. */
export const TOPUP_EXPIRY_MONTHS = 12;

/**
 * @deprecated Use `TOPUP_PACKS` / `getTopupPack()`. Retained as an alias to the
 * Boost pack so existing call sites, expiry logic and tests keep working while
 * the rest of the code migrates. Do not add new reads of this constant.
 */
export const TOPUP_PACK = {
  credits: 5,
  priceCents: 1900,
  priceLabel: "$19",
  expiryMonths: TOPUP_EXPIRY_MONTHS,
} as const;

const TOPUP_PACK_BY_SLUG: Record<TopupPackSlug, TopupPack> = TOPUP_PACKS.reduce(
  (acc, pack) => {
    acc[pack.slug] = pack;
    return acc;
  },
  {} as Record<TopupPackSlug, TopupPack>
);

export function isTopupPackSlug(value: unknown): value is TopupPackSlug {
  return typeof value === "string" && Object.hasOwn(TOPUP_PACK_BY_SLUG, value);
}

/** Unknown or missing slugs fall back to Boost, the pack that has always existed. */
export function getTopupPack(slug: string | null | undefined): TopupPack {
  return isTopupPackSlug(slug) ? TOPUP_PACK_BY_SLUG[slug] : TOPUP_PACK_BY_SLUG[DEFAULT_TOPUP_PACK_SLUG];
}

/** Effective price per credit, floored — 4900/15 is not a whole cent. */
export function topupUnitPriceCents(pack: TopupPack): number {
  return Math.floor(pack.priceCents / pack.credits);
}

export function formatTopupUnitPrice(pack: TopupPack): string {
  return `$${(topupUnitPriceCents(pack) / 100).toFixed(2)}`;
}

/**
 * "5 to 40 credits ($19–$119)" — shared phrasing for terse copy that offers
 * the whole ladder instead of a single pack.
 */
export function topupPackRangeLabel(): string {
  const first = TOPUP_PACKS[0];
  const last = TOPUP_PACKS[TOPUP_PACKS.length - 1];
  return `${first.credits} to ${last.credits} credits (${first.priceLabel}–${last.priceLabel})`;
}

/** Every accepted top-up price, for payment verification against a provider amount. */
export function topupPriceCentsSet(): Set<number> {
  return new Set(TOPUP_PACKS.map((pack) => pack.priceCents));
}

/**
 * Mobile money is a one-time payment. Bachs lets only cards renew a subscription,
 * so a mobile money payment buys one prepaid plan period.
 */
export const PLAN_PERIOD_MONTHS = {
  monthly: 1,
  yearly: 12,
} as const;

/** Markets where Bachs collects mobile money. The code is the ISO currency. */
export const MOBILE_MONEY_MARKETS = [
  { currency: "KES", country: "Kenya", method: "M-Pesa" },
  { currency: "GHS", country: "Ghana", method: "MTN MoMo, Telecel Cash, AirtelTigo" },
  { currency: "UGX", country: "Uganda", method: "MTN MoMo, Airtel Money" },
  { currency: "TZS", country: "Tanzania", method: "M-Pesa, Airtel Money, Tigo Pesa" },
  { currency: "RWF", country: "Rwanda", method: "MTN MoMo, Airtel Money" },
  { currency: "ZMW", country: "Zambia", method: "MTN MoMo, Airtel Money" },
  { currency: "MWK", country: "Malawi", method: "Airtel Money, TNM Mpamba" },
  { currency: "XOF", country: "West Africa CFA", method: "Orange Money, MTN MoMo, Moov" },
  { currency: "XAF", country: "Central Africa CFA", method: "Orange Money, MTN MoMo" },
] as const;

export const TRIAL_CONFIG = {
  plan: "growth" as const,
  durationDays: 7,
  totalCredits: 10,
  requiresCard: false,
  autoConverts: false,
} as const;

export const ANNUAL_DISCOUNT_PERCENT = 20;

export const DUNNING_POLICY = {
  reminderDays: 4,
  restrictPaidFeaturesDays: 7,
  gracePeriodDays: 10,
} as const;

export const PLAN_RANK: Record<Plan, number> = {
  free: 0,
  starter: 1,
  growth: 2,
  pro: 2,
  agency: 3,
};

export const SUBSCRIPTION_STATE_LABELS: Record<SubscriptionState, string> = {
  free: "Free",
  trialing: "Growth Trial",
  active: "Active",
  past_due: "Past due",
  payment_failed: "Payment failed",
  canceling: "Canceling at period end",
  canceled: "Canceled",
  expired: "Expired",
  suspended: "Suspended",
};

export function formatUsdCents(cents: number, opts: { showZeroDecimals?: boolean } = {}) {
  const dollars = cents / 100;
  if (!opts.showZeroDecimals && cents % 100 === 0) {
    return `$${dollars.toFixed(0)}`;
  }
  return `$${dollars.toFixed(2)}`;
}

export function getCreditCost(mode: "quick" | "deep"): number {
  return mode === "deep" ? CREDIT_COSTS.deep : CREDIT_COSTS.quick;
}

export function isPublicPlan(plan: string): plan is PublicPlanSlug {
  return (PUBLIC_PLAN_SLUGS as readonly string[]).includes(plan);
}
