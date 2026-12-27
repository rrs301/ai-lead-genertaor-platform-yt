"use client";

import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import {
  ANNUAL_DISCOUNT_PERCENT,
  CREDIT_COSTS,
  DEEP_SEARCH_ENABLED,
  formatTopupUnitPrice,
  formatUsdCents,
  PLAN_CATALOG,
  PUBLIC_PLAN_SLUGS,
  TOPUP_EXPIRY_MONTHS,
  TOPUP_PACKS,
  TRIAL_CONFIG,
  type BillingInterval,
  type PublicPlanSlug,
} from "@/lib/plans-config";
import { cn } from "@/lib/utils";

type PlanPriceOverride = Partial<
  Record<
    Exclude<PublicPlanSlug, "free">,
    { monthlyCents: number; annualTotalCents: number; currency: string; source: "bachs" | "catalog" }
  >
>;

const PRICING_FAQS = [
  {
    q: "How do search credits work?",
    a: DEEP_SEARCH_ENABLED
      ? `Every lead-discovery run consumes search credits rather than arbitrary daily quotas. A Quick search (including Evergreen SEO mode) uses ${CREDIT_COSTS.quick} credit. A Deep search — which runs public-web discovery followed by cloud-browser inspection on your connected social accounts — uses ${CREDIT_COSTS.deep} credits. Monthly plan credits reset each billing cycle.`
      : `Every lead-discovery run consumes search credits rather than arbitrary daily quotas. A Quick search (including Evergreen SEO mode) uses ${CREDIT_COSTS.quick} credit. Deep search — public-web discovery followed by cloud-browser inspection on your connected social accounts — is coming soon and will use ${CREDIT_COSTS.deep} credits when it launches. Monthly plan credits reset each billing cycle.`,
  },
  {
    q: "What happens when I run out of monthly credits?",
    a: `FlowMuse never bills surprise overages. When your monthly credits reach 0, new manual and scheduled runs pause until your next monthly reset, or you can upgrade your plan or purchase a one-time credit pack — from ${TOPUP_PACKS[0].credits} credits for ${TOPUP_PACKS[0].priceLabel} up to ${TOPUP_PACKS[TOPUP_PACKS.length - 1].credits} credits for ${TOPUP_PACKS[TOPUP_PACKS.length - 1].priceLabel} (valid for ${TOPUP_EXPIRY_MONTHS} months, consumed after monthly credits).`,
  },
  {
    q: "How does the 7-day Growth trial work?",
    a: `Eligible accounts can activate a ${TRIAL_CONFIG.durationDays}-day Growth trial with ${TRIAL_CONFIG.totalCredits} trial credits and no credit card required. There is no automatic paid conversion — when the trial ends, your account returns to Free while preserving all of your businesses, leads, and historical data.`,
  },
  {
    q: "Are annual plans billed upfront?",
    a: `Yes. Annual plans offer a ${ANNUAL_DISCOUNT_PERCENT}% discount and are prepaid for 12 months in a single checkout. You still receive a fresh monthly credit allocation every month throughout the year. Exact checkout totals are confirmed in Bachs before payment.`,
  },
  {
    q: "What happens if a search fails or times out?",
    a: "Credits are reserved before a run starts and finalized when it completes. If a run fails due to a system or provider error before discovering leads, reserved credits are refunded automatically. Completed searches that return zero matching buyers are not refunded.",
  },
  {
    q: "How do cancellations and payment failures work?",
    a: "You can cancel at the end of your billing period (keeping access until period end) or cancel immediately from Billing settings. If a renewal payment fails, FlowMuse notifies you immediately, preserves all your data, and gives you a recovery window to update your card via the Bachs Customer Portal.",
  },
] as const;

const COMPARISON_ROWS: {
  label: string;
  values: Record<PublicPlanSlug, string | boolean>;
}[] = [
  {
    label: "Monthly search credits",
    values: {
      free: `${PLAN_CATALOG.free.monthlyCredits} / mo`,
      starter: `${PLAN_CATALOG.starter.monthlyCredits} / mo`,
      growth: `${PLAN_CATALOG.growth.monthlyCredits} / mo`,
      agency: `${PLAN_CATALOG.agency.monthlyCredits} / mo`,
    },
  },
  {
    label: "Max leads per search",
    values: {
      free: `${PLAN_CATALOG.free.maxLeadsPerSearch}`,
      starter: `${PLAN_CATALOG.starter.maxLeadsPerSearch}`,
      growth: `${PLAN_CATALOG.growth.maxLeadsPerSearch}`,
      agency: `${PLAN_CATALOG.agency.maxLeadsPerSearch}`,
    },
  },
  {
    label: "Businesses",
    values: {
      free: `${PLAN_CATALOG.free.maxBusinesses}`,
      starter: `${PLAN_CATALOG.starter.maxBusinesses}`,
      growth: `${PLAN_CATALOG.growth.maxBusinesses}`,
      agency: `${PLAN_CATALOG.agency.maxBusinesses}`,
    },
  },
  {
    label: "User seats",
    values: {
      free: `${PLAN_CATALOG.free.maxSeats}`,
      starter: `${PLAN_CATALOG.starter.maxSeats}`,
      growth: `${PLAN_CATALOG.growth.maxSeats}`,
      agency: `${PLAN_CATALOG.agency.maxSeats}`,
    },
  },
  {
    label: "Quick search (1 credit)",
    values: { free: true, starter: true, growth: true, agency: true },
  },
  {
    label: "Deep search (3 credits)",
    values: DEEP_SEARCH_ENABLED
      ? { free: false, starter: true, growth: true, agency: true }
      : { free: false, starter: "Coming Soon", growth: "Coming Soon", agency: "Coming Soon" },
  },
  {
    label: "Active recurring schedules",
    values: {
      free: "None",
      starter: "1 weekly",
      growth: "Up to 5",
      agency: "Up to 20",
    },
  },
  {
    label: "Alerts & basic integrations",
    values: { free: false, starter: true, growth: true, agency: true },
  },
  {
    label: "CRM sync (HubSpot)",
    values: { free: false, starter: false, growth: true, agency: true },
  },
  {
    label: "White-label CSV exports",
    values: { free: false, starter: false, growth: false, agency: true },
  },
  {
    label: "Priority run processing",
    values: { free: false, starter: false, growth: false, agency: true },
  },
];

function PlanFeatureBullets({ slug }: { slug: PublicPlanSlug }) {
  const p = PLAN_CATALOG[slug];
  const bullets: string[] = [
    `${p.monthlyCredits} search credits per month`,
    `Up to ${p.maxLeadsPerSearch} leads per search`,
    `${p.maxBusinesses} ${p.maxBusinesses === 1 ? "business" : "businesses"} · ${p.maxSeats} ${p.maxSeats === 1 ? "user seat" : "user seats"}`,
  ];

  if (slug === "free") {
    bullets.push("Quick search only (1 credit / run)");
    bullets.push("Standard lead discovery & qualification");
    bullets.push("Basic lead management & drafts");
  } else if (slug === "starter") {
    bullets.push("1 active weekly schedule");
    bullets.push(DEEP_SEARCH_ENABLED ? "Deep search at 3 credits per execution" : "Deep search — coming soon");
    bullets.push("Alerts & basic integrations (Sheets, Notion, Gmail)");
  } else if (slug === "growth") {
    bullets.push("Up to 5 active schedules (daily, weekday, weekly)");
    bullets.push(DEEP_SEARCH_ENABLED ? "Deep search at 3 credits per execution" : "Deep search — coming soon");
    bullets.push("CRM sync and connected apps");
  } else {
    bullets.push("Up to 20 active schedules");
    bullets.push(DEEP_SEARCH_ENABLED ? "Deep search at 3 credits per execution" : "Deep search — coming soon");
    bullets.push("White-label exports & priority processing");
    bullets.push("Full CRM sync and connected apps");
  }

  return (
    <ul className="mt-6 flex-1 space-y-2.5 border-t border-border pt-5 text-sm">
      {bullets.map((item) => (
        <li key={item} className="flex items-start gap-2.5">
          <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
          <span className="text-foreground/90">{item}</span>
        </li>
      ))}
    </ul>
  );
}

function PlanComparisonValue({ value }: { value: string | boolean }) {
  if (typeof value === "boolean") {
    return value ? (
      <span className="inline-flex items-center gap-1.5 text-sm text-foreground">
        <Check aria-hidden="true" className="size-4 text-primary" />
        <span className="sr-only">Included</span>
      </span>
    ) : (
      <span className="text-muted-foreground/50" aria-label="Not included">—</span>
    );
  }

  return <span className="text-[13px] tabular-nums">{value}</span>;
}

export function PricingExperience({
  signedIn = false,
  livePrices,
  compact = false,
}: {
  signedIn?: boolean;
  livePrices?: PlanPriceOverride;
  compact?: boolean;
}) {
  const [cadence, setCadence] = useState<BillingInterval>("monthly");

  return (
    <div className="space-y-16">
      {/* Header & Billing Cadence Toggle */}
      <div className="flex flex-col gap-8 border-b border-border pb-10 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          Turn live buyer conversations into qualified pipeline.
        </h1>
        <p className="mt-4 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg">
          Find the right level of lead discovery for your team. Every plan includes clear monthly credit limits, with a 7-day Growth trial available without a card.
        </p>
        </div>

        <div className="shrink-0">
        <div className="inline-flex items-center gap-1 rounded-xl border border-border bg-muted/40 p-1 text-xs">
          {(["monthly", "yearly"] as const).map((option) => {
            const active = cadence === option;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setCadence(option)}
                aria-pressed={active}
                className={cn(
                  "relative z-10 inline-flex items-center gap-2 rounded-full px-4 py-2 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                  active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span className="capitalize">{option === "yearly" ? "Annual" : "Monthly"}</span>
                {option === "yearly" && (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums",
                      active ? "text-foreground" : "text-muted-foreground"
                    )}
                  >
                    Save {ANNUAL_DISCOUNT_PERCENT}%
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {cadence === "yearly" && (
          <p className="mt-2.5 text-xs text-muted-foreground">
            Annual billing is prepaid for 12 months at checkout. Search credits continue resetting monthly.
          </p>
        )}
        </div>
      </div>

      {/* Four Tiers Grid */}
      <div className="grid overflow-hidden border-y border-border md:grid-cols-2 xl:grid-cols-4">
        {PUBLIC_PLAN_SLUGS.map((slug) => {
          const plan = PLAN_CATALOG[slug];
          const isGrowth = slug === "growth";
          const isFree = slug === "free";
          const override = !isFree ? livePrices?.[slug] : undefined;

          const monthlyPriceCents = override?.monthlyCents ?? plan.monthlyPriceCents;
          const annualTotalCents = override?.annualTotalCents ?? plan.annualTotalCents;
          const annualEquivCents = Math.round(annualTotalCents / 12);

          const displayMonthly = isFree
            ? "$0"
            : cadence === "monthly"
              ? formatUsdCents(monthlyPriceCents)
              : formatUsdCents(annualEquivCents);

          const href = signedIn ? "/billing" : isFree ? "/sign-up" : `/sign-up?plan=${slug}&cadence=${cadence}`;

          return (
            <section
              key={slug}
              className={cn("relative flex flex-col border-b border-border p-6 last:border-b-0 md:border-b-0 md:border-r xl:last:border-r-0", isGrowth && "bg-primary/[0.05]")}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-xl font-semibold tracking-tight">{plan.name}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{plan.tagline}</p>
                </div>
                {isGrowth && (
                  <span className="shrink-0 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground">
                    Most popular
                  </span>
                )}
              </div>

              <div className="mt-6 border-y border-border py-5">
                  <div key={`${slug}-${cadence}`}>
                    <div className="flex items-baseline gap-1.5">
                    <span className="text-4xl font-semibold tracking-tight tabular-nums">
                        {displayMonthly}
                      </span>
                      <span className="text-sm text-muted-foreground">/month</span>
                    </div>
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      {isFree
                        ? "No card required"
                        : cadence === "yearly"
                          ? `Billed annually at ${formatUsdCents(annualTotalCents)}/yr (prepaid)`
                          : "Billed monthly · Cancel anytime"}
                    </p>
                  </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2 border-y border-border py-3 text-xs">
                <div>
                  <p className="text-muted-foreground">Monthly credits</p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums">{plan.monthlyCredits}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Leads / search</p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums">Up to {plan.maxLeadsPerSearch}</p>
                </div>
              </div>

              <PlanFeatureBullets slug={slug} />

              <Link
                href={href}
                className={cn(
                  "mt-6 inline-flex h-10 w-full items-center justify-center rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                  isGrowth ? "bg-primary text-primary-foreground hover:bg-primary/80" : "border border-border bg-transparent hover:bg-muted"
                )}
              >
                {signedIn
                  ? isFree
                    ? "Open dashboard"
                    : `Select ${plan.name}`
                  : isFree
                    ? "Start free"
                    : isGrowth
                      ? "Start 7-day trial or subscribe"
                      : `Choose ${plan.name}`}
              </Link>
            </section>
          );
        })}
      </div>

      {/* Trial, Credits & Top-Up Explanations */}
      {!compact && (
        <>
          <div className="grid gap-x-8 gap-y-8 border-y border-border py-8 md:grid-cols-3">
            <div>
              <p className="text-[13px] font-medium text-muted-foreground">Search modes &amp; credits</p>
              <h3 className="mt-3 text-lg font-semibold">Predictable per-run credits</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Every manual and scheduled search draws from the same monthly credit balance. Credit costs are always shown before a search starts.
              </p>
              <dl className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Quick search &amp; Evergreen SEO</dt>
                  <dd className="font-medium tabular-nums">{CREDIT_COSTS.quick} credit</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Deep search</dt>
                  <dd className="font-medium tabular-nums">{DEEP_SEARCH_ENABLED ? `${CREDIT_COSTS.deep} credits` : "Coming Soon"}</dd>
                </div>
              </dl>
              <p className="mt-3 text-xs text-muted-foreground">
                {DEEP_SEARCH_ENABLED
                  ? "Deep search uses 3 credits because it runs both public-web discovery and a cloud-browser session across connected accounts."
                  : "Deep search is coming soon. When it launches, it will run public-web discovery plus a cloud-browser session across connected accounts and use 3 credits per run on Starter and higher."}
              </p>
            </div>

            <div>
              <p className="text-[13px] font-medium text-muted-foreground">7-day Growth trial</p>
              <h3 className="mt-3 text-lg font-semibold">Evaluate Growth with zero risk</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Activate a {TRIAL_CONFIG.durationDays}-day Growth trial with {TRIAL_CONFIG.totalCredits} total trial credits. No credit card required and no automatic conversion.
              </p>
              <ul className="mt-4 space-y-2 border-t border-border pt-4 text-sm text-muted-foreground">
                <li className="flex items-center gap-2">
                  <Check aria-hidden="true" className="size-4 shrink-0 text-primary" />
                  Returns cleanly to Free on expiry
                </li>
                <li className="flex items-center gap-2">
                  <Check aria-hidden="true" className="size-4 shrink-0 text-primary" />
                  Preserves all businesses &amp; leads
                </li>
              </ul>
            </div>

            <div>
              <p className="text-[13px] font-medium text-muted-foreground">One-time credit top-ups</p>
              <h3 className="mt-3 text-lg font-semibold">
                Three pack sizes, no commitment
              </h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Need extra capacity mid-month? Buy a one-time credit pack with no recurring charges, no
                auto-replenishment, and no surprise overages. The bigger the pack, the less you pay
                per credit.
              </p>
              <ul className="mt-4 divide-y divide-border border-t border-border text-sm">
                {TOPUP_PACKS.map((pack) => (
                  <li
                    key={pack.slug}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="font-medium tabular-nums">{pack.credits} credits</span>
                      {pack.featured && (
                        <span className="rounded-full bg-primary/10 px-1.5 py-px text-[10px] font-medium text-primary">
                          Best value
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {pack.priceLabel} · {formatTopupUnitPrice(pack)}/credit
                    </span>
                  </li>
                ))}
              </ul>
              <ul className="mt-4 space-y-2 border-t border-border pt-4 text-sm text-muted-foreground">
                <li className="flex items-center gap-2">
                  <Check aria-hidden="true" className="size-4 shrink-0 text-primary" />
                  Monthly credits are consumed first
                </li>
                <li className="flex items-center gap-2">
                  <Check aria-hidden="true" className="size-4 shrink-0 text-primary" />
                  Valid for {TOPUP_EXPIRY_MONTHS} months from purchase
                </li>
              </ul>
            </div>
          </div>

          {/* Full Feature Comparison Table */}
          <section className="overflow-hidden rounded-2xl border border-border bg-card">
            <div className="border-b border-border px-6 py-5">
              <h2 className="text-xl font-semibold tracking-tight">Plan comparison</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Every capability listed below reflects production-enforced server entitlements.
              </p>
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th className="px-6 py-3.5 font-medium text-muted-foreground">Capability</th>
                    {PUBLIC_PLAN_SLUGS.map((slug) => (
                      <th
                        key={slug}
                        className={cn(
                          "px-4 py-3.5 font-semibold",
                          slug === "growth" && "text-primary"
                        )}
                      >
                        {PLAN_CATALOG[slug].name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.label} className="hover:bg-muted/20">
                      <td className="px-6 py-3 text-muted-foreground">{row.label}</td>
                      {PUBLIC_PLAN_SLUGS.map((slug) => {
                        const val = row.values[slug];
                        return (
                          <td key={slug} className="px-4 py-3 font-medium">
                            <PlanComparisonValue value={val} />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid gap-3 md:hidden">
              {COMPARISON_ROWS.map((row) => (
                <div key={row.label} className="rounded-xl border border-border bg-card p-4">
                  <p className="text-sm font-medium text-foreground">{row.label}</p>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    {PUBLIC_PLAN_SLUGS.map((slug) => (
                      <div key={slug} className="rounded-lg bg-muted/40 px-3 py-2">
                        <dt className="text-xs text-muted-foreground">{PLAN_CATALOG[slug].name}</dt>
                        <dd className="mt-1 font-medium">
                          <PlanComparisonValue value={row.values[slug]} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          </section>

          {/* FAQ */}
          <section className="space-y-6">
            <h2 className="text-2xl font-semibold tracking-tight">Billing &amp; pricing FAQ</h2>
            <div className="grid gap-x-8 md:grid-cols-2">
              {PRICING_FAQS.map((item) => (
                <div key={item.q} className="border-t border-border py-5">
                  <h3 className="font-semibold">{item.q}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.a}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Billing & Cancellation Terms Disclosure */}
          <section className="rounded-2xl border border-border bg-muted/30 p-6 text-xs leading-6 text-muted-foreground">
            <p className="font-semibold text-foreground">Billing, renewals, taxes, and cancellation terms</p>
            <p className="mt-2">
              All paid subscriptions renew automatically at the end of their monthly or annual billing cycle unless canceled prior to renewal. Annual plans are prepaid upfront for 12 months. Cancellations can be scheduled at period end or executed immediately from Billing settings. Applicable taxes and final currency totals are calculated and displayed in Bachs before payment confirmation. One-time top-up packs carry no recurring obligation and expire 12 months from purchase. For refund inquiries or billing support, review our{" "}
              <Link href="/terms" className="underline underline-offset-2 hover:text-foreground">
                Terms of Service
              </Link>{" "}
              or{" "}
              <Link href="/contact" className="underline underline-offset-2 hover:text-foreground">
                contact support
              </Link>
              .
            </p>
          </section>
        </>
      )}
    </div>
  );
}
