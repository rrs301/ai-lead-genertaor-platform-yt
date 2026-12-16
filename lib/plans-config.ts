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

export const TOPUP_PACK = {
  credits: 5,
  priceCents: 1900,
  priceLabel: "$19",
  expiryMonths: 12,
} as const;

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
