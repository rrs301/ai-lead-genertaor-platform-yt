"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  ExternalLink,
  Minus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Zap,
} from "lucide-react";
import { BachsBillingActions } from "@/components/app/bachs-billing-actions";
import { CheckoutStatus } from "@/components/app/billing/checkout-status";
import { PaymentLogos } from "@/components/app/billing/payment-logos";
import { PaymentMethodDialog } from "@/components/app/billing/payment-method-dialog";
import { CancelSubscriptionButton } from "@/components/app/cancel-subscription-button";
import { PlanChangeForm } from "@/components/app/plan-change-form";
import { Button } from "@/components/ui/button";
import { CARD_NETWORK_LOGOS, PAYMENT_METHOD_OPTIONS } from "@/lib/payment-methods";
import type { Usage } from "@/lib/plans";
import {
  DEFAULT_TOPUP_PACK_SLUG,
  DEEP_SEARCH_ENABLED,
  formatTopupUnitPrice,
  formatUsdCents,
  PLAN_CATALOG,
  PLAN_RANK,
  PUBLIC_PLAN_SLUGS,
  SUBSCRIPTION_STATE_LABELS,
  TOPUP_PACKS,
  TOPUP_EXPIRY_MONTHS,
  TRIAL_CONFIG,
  type BillingInterval,
  type PlanDefinition,
  type PublicPlanSlug,
  type SubscriptionState,
  type TopupPack,
  type TopupPackSlug,
} from "@/lib/plans-config";
import { cn } from "@/lib/utils";

type PaymentRow = {
  id: string;
  kind: string;
  status: string;
  amountCents: number;
  currency: string;
  billingReason: string | null;
  failureMessage: string | null;
  /** Bachs invoice id, when the provider issued one for this transaction. */
  invoiceId: string | null;
  createdAt: string;
};

type LedgerRow = {
  id: string;
  bucket: string;
  entryType: string;
  amount: number;
  balanceAfter: number;
  reason: string;
  createdAt: string;
};

type LivePlanPrice = {
  monthlyCents: number;
  annualTotalCents: number;
  currency: string;
  configuredMonthly: boolean;
  configuredYearly: boolean;
};

const dateFmt = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

/** Every mobile money mark we hold an official asset for, de-duplicated across markets. */
const PREPAID_NETWORK_LOGOS = PAYMENT_METHOD_OPTIONS.filter((option) => option.category === "mobile_money")
  .flatMap((option) => option.logos)
  .filter((logo, index, all) => all.findIndex((other) => other.src === logo.src) === index);

const STATE_DOT: Record<SubscriptionState, string> = {
  free: "bg-muted-foreground",
  trialing: "bg-primary",
  active: "bg-primary",
  past_due: "bg-amber-400",
  payment_failed: "bg-destructive",
  canceling: "bg-amber-400",
  canceled: "bg-muted-foreground",
  expired: "bg-muted-foreground",
  suspended: "bg-destructive",
};

const STATE_TONE: Record<SubscriptionState, string> = {
  free: "border-border text-muted-foreground",
  trialing: "border-primary/40 text-primary",
  active: "border-primary/40 text-primary",
  past_due: "border-amber-400/40 text-amber-400",
  payment_failed: "border-destructive/50 text-destructive",
  canceling: "border-amber-400/40 text-amber-400",
  canceled: "border-border text-muted-foreground",
  expired: "border-border text-muted-foreground",
  suspended: "border-destructive/50 text-destructive",
};

function StateChip({ state }: { state: SubscriptionState }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        STATE_TONE[state]
      )}
    >
      <span className={cn("size-1.5 rounded-full", STATE_DOT[state])} aria-hidden />
      {SUBSCRIPTION_STATE_LABELS[state]}
    </span>
  );
}

function Panel({
  title,
  meta,
  children,
  className,
  bodyClassName,
}: {
  title: string;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("overflow-hidden rounded-xl border bg-card", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5">
        <h2 className="text-sm font-medium">{title}</h2>
        {meta}
      </div>
      <div className={cn("p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

function Included({ on }: { on: boolean }) {
  if (on) {
    return (
      <>
        <Check className="size-4 text-primary" aria-hidden />
        <span className="sr-only">Included</span>
      </>
    );
  }
  return (
    <>
      <Minus className="size-4 text-muted-foreground/40" aria-hidden />
      <span className="sr-only">Not included</span>
    </>
  );
}

function scheduleLabel(def: PlanDefinition) {
  if (def.maxActiveSchedules === 0) return "None";
  if (def.slug === "starter") return "1 weekly";
  return `Up to ${def.maxActiveSchedules}`;
}

type FeatureRow = {
  label: string;
  value: (slug: PublicPlanSlug, def: PlanDefinition) => ReactNode;
};

const FEATURE_ROWS: FeatureRow[] = [
  { label: "Monthly search credits", value: (_s, def) => <span className="tabular-nums">{def.monthlyCredits}</span> },
  { label: "Leads per search", value: (_s, def) => <span className="tabular-nums">Up to {def.maxLeadsPerSearch}</span> },
  { label: "Businesses", value: (_s, def) => <span className="tabular-nums">{def.maxBusinesses}</span> },
  { label: "Team seats", value: (_s, def) => <span className="tabular-nums">{def.maxSeats}</span> },
  { label: "Scheduled runs", value: (_s, def) => scheduleLabel(def) },
  {
    label: "Connected apps",
    value: (_s, def) =>
      def.connectedAppsLimit === null ? "Unlimited" : def.connectedAppsLimit === 0 ? "None" : def.connectedAppsLimit,
  },
  {
    label: "Deep search",
    value: (_s, def) =>
      DEEP_SEARCH_ENABLED ? <Included on={def.features.deepSearch} /> : <span className="text-muted-foreground">Coming soon</span>,
  },
  { label: "Alerts", value: (_s, def) => <Included on={def.features.alerts} /> },
  { label: "CRM sync", value: (_s, def) => <Included on={def.features.crmSync} /> },
  { label: "Slack notifications", value: (_s, def) => <Included on={def.features.slack} /> },
  { label: "White-label exports", value: (_s, def) => <Included on={def.features.whiteLabelExports} /> },
  { label: "Priority processing", value: (_s, def) => <Included on={def.features.priorityProcessing} /> },
];

function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: T;
  onChange: (next: T) => void;
  options: { value: T; label: string; hint?: string }[];
  ariaLabel: string;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="inline-flex rounded-lg border bg-muted/40 p-0.5">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-[7px] px-3 py-1.5 text-left text-xs transition-colors",
              active ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <span className="block">{option.label}</span>
            {option.hint && <span className="mt-0.5 block text-[10px] font-normal text-muted-foreground">{option.hint}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function BillingConsole({
  usage,
  subscription,
  trialEligible,
  canTogglePlan,
  bachsConfigured,
  mobileMoneyEnabled,
  topupPacks,
  livePrices,
  payments,
  ledger,
  checkoutBanner,
  checkoutId,
  initialCheckout,
}: {
  usage: Usage;
  subscription: {
    hasCustomer: boolean;
    hasSubscription: boolean;
    billingInterval: BillingInterval | null;
    periodStart: string | null;
    periodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    pastDueSince: string | null;
    gracePeriodEndsAt: string | null;
  };
  trialEligible: { eligible: boolean; reason?: string };
  canTogglePlan: boolean;
  bachsConfigured: boolean;
  mobileMoneyEnabled: boolean;
  /** Every top-up pack, resolved server-side with its live price and availability. */
  topupPacks: Array<TopupPack & { configured: boolean }>;
  livePrices: Record<Exclude<PublicPlanSlug, "free">, LivePlanPrice>;
  payments: PaymentRow[];
  ledger: LedgerRow[];
  checkoutBanner: "success" | "cancelled" | null;
  checkoutId: string | null;
  initialCheckout: {
    checkoutId: string | null;
    status: string;
    message: string;
    plan: string | null;
    cadence: string | null;
    amountCents: number | null;
    currency: string;
    failureMessage: string | null;
  } | null;
}) {
  const router = useRouter();
  const [cadence, setCadence] = useState<BillingInterval>(subscription.billingInterval ?? "monthly");
  const [historyTab, setHistoryTab] = useState<"payments" | "credits">("payments");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "error" | "success"; text: string } | null>(null);
  // The top-up button opens the shared payment-method picker instead of
  // committing to card or mobile money up front.
  const [buyingTopup, setBuyingTopup] = useState(false);
  // Which of the three packs the picker will buy. Defaults to the featured
  // pack so the ladder is pre-anchored on the option we want most buyers to
  // take, without hiding the cheaper and dearer alternatives.
  const [selectedPackSlug, setSelectedPackSlug] = useState<TopupPackSlug>(
    TOPUP_PACKS.find((p) => p.featured)?.slug ?? DEFAULT_TOPUP_PACK_SLUG
  );
  const selectedPack =
    topupPacks.find((p) => p.slug === selectedPackSlug) ?? topupPacks[0] ?? null;

  const currentPlan = PLAN_CATALOG[usage.plan];
  const isPastDue = usage.subscriptionState === "past_due" || usage.subscriptionState === "payment_failed";
  const isTrialing = usage.subscriptionState === "trialing";
  // A mobile money plan is prepaid: no Bachs subscription, access ends at period end.
  const isPrepaid =
    usage.plan !== "free" &&
    !subscription.hasSubscription &&
    !isTrialing &&
    ["active", "canceling", "expired"].includes(usage.subscriptionState);
  const isPaidActive =
    (subscription.hasSubscription || isPrepaid) &&
    ["active", "trialing", "past_due", "payment_failed", "canceling"].includes(usage.subscriptionState);
  // A card subscription renews on its own; a prepaid mobile money period on top
  // of it would charge the customer twice.
  const hasActiveCardSubscription = subscription.hasSubscription && isPaidActive;
  const periodEndLabel = subscription.periodEnd ? dateFmt.format(new Date(subscription.periodEnd)) : null;
  const isCurrent = (slug: PublicPlanSlug) => usage.plan === slug && !isTrialing;

  async function startTrial() {
    setNotice(null);
    setBusy("trial");
    try {
      const res = await fetch("/api/billing/trial", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not start trial.");
      setNotice({
        type: "success",
        text: `7-day Growth trial activated with ${TRIAL_CONFIG.totalCredits} trial credits.`,
      });
      router.refresh();
    } catch (err) {
      setNotice({ type: "error", text: err instanceof Error ? err.message : "Could not start trial." });
    } finally {
      setBusy(null);
    }
  }

  // Bachs exposes no un-cancel or hosted receipt URLs, so resuming a pending
  // cancellation and opening an invoice both route through the Customer Portal.
  async function openPortal() {
    setNotice(null);
    setBusy("portal");
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not open billing portal.");
      window.location.assign(data.portalUrl);
    } catch (err) {
      setNotice({ type: "error", text: err instanceof Error ? err.message : "Could not open billing portal." });
      setBusy(null);
    }
  }

  async function reconcile() {
    setNotice(null);
    setBusy("reconcile");
    try {
      const res = await fetch("/api/billing/reconcile", { method: "POST" });
      const data = await res.json();
      setNotice({ type: res.ok ? "success" : "error", text: data.message || "Reconciliation completed." });
      router.refresh();
    } catch {
      setNotice({ type: "error", text: "Could not reach billing reconciliation." });
    } finally {
      setBusy(null);
    }
  }

  const currentPriceLabel =
    usage.plan === "free"
      ? "$0"
      : isTrialing
        ? "$0 during trial"
        : subscription.billingInterval === "yearly"
          ? `${formatUsdCents(currentPlan.annualTotalCents)}/yr`
          : `${formatUsdCents(currentPlan.monthlyPriceCents)}/mo`;

  const monthlyLimit = Math.max(1, usage.monthlyLimit);
  const remainingSegs = Math.max(0, Math.min(usage.monthlyRemaining, monthlyLimit));
  const segmentGap = monthlyLimit > 40 ? "gap-px" : "gap-[3px]";

  function renderPlanCta(slug: PublicPlanSlug) {
    const def = PLAN_CATALOG[slug];
    const current = isCurrent(slug);
    const canRenewPrepaid = isPrepaid && current;
    const isFree = slug === "free";
    const live = slug === "free" ? null : livePrices[slug];
    const monthlyCents = live?.monthlyCents ?? def.monthlyPriceCents;
    const annualTotalCents = live?.annualTotalCents ?? def.annualTotalCents;
    const productConfigured =
      isFree || (cadence === "monthly" ? Boolean(live?.configuredMonthly) : Boolean(live?.configuredYearly));

    const isUpgrade = PLAN_RANK[slug] > PLAN_RANK[usage.plan];
    const isIntervalSwitch =
      usage.plan === slug &&
      isPaidActive &&
      subscription.billingInterval !== null &&
      subscription.billingInterval !== cadence;
    const isDowngrade = PLAN_RANK[slug] < PLAN_RANK[usage.plan] && !isFree;

    if (current && !isIntervalSwitch && !canRenewPrepaid) {
      return <p className="text-xs text-muted-foreground">Your current plan</p>;
    }

    if (canTogglePlan && !current) {
      return <PlanChangeForm plan={slug} />;
    }

    if (isFree) return <p className="text-xs text-muted-foreground">Included with every workspace</p>;

    if (!bachsConfigured) {
      return (
        <p className="text-xs text-muted-foreground">
          Checkout is unavailable until billing is configured for this environment.
        </p>
      );
    }

    if (!productConfigured && !mobileMoneyEnabled) {
      return (
        <p className="text-xs text-muted-foreground">
          {def.name} ({cadence}) is not available for checkout yet.
        </p>
      );
    }

    if (isDowngrade && isPaidActive && subscription.hasSubscription) {
      return (
        <p className="text-xs leading-5 text-muted-foreground">
          Bachs does not support automated mid-cycle downgrades via API. Schedule cancellation at period end, then choose{" "}
          {def.name} when your current period ends.
        </p>
      );
    }

    return (
      <BachsBillingActions
        plan={slug}
        cadence={cadence}
        checkoutLabel={
          isIntervalSwitch
            ? `Switch to ${cadence === "yearly" ? "annual" : "monthly"}`
            : canRenewPrepaid
              ? `Renew ${def.name}`
              : isUpgrade || isTrialing
                ? `Upgrade to ${def.name}`
                : `Choose ${def.name}`
        }
        showCheckout
        showPortal={false}
        highlight={slug === "growth"}
        fullWidth
        amountCents={cadence === "monthly" ? monthlyCents : annualTotalCents}
        currency={live?.currency ?? "USD"}
        cardEnabled={productConfigured}
        cardDisabledReason={
          !productConfigured
            ? `Card checkout for ${def.name} (${cadence}) isn't configured yet.`
            : isDowngrade && isPaidActive
              ? "Bachs does not support automated mid-cycle downgrades via API. Choose mobile money, or schedule cancellation at period end first."
              : null
        }
        mobileMoneyEnabled={mobileMoneyEnabled && !hasActiveCardSubscription}
        mobileMoneyDisabledReason={
          hasActiveCardSubscription
            ? "You already have a card subscription. Cancel it in Manage billing before you pay with mobile money."
            : !mobileMoneyEnabled
              ? "Mobile money checkout is temporarily unavailable."
              : null
        }
      />
    );
  }

  const columns = PUBLIC_PLAN_SLUGS;

  return (
    <div className="space-y-5">
      {/* Checkout state, read from the provider through /api/billing/status */}
      <CheckoutStatus banner={checkoutBanner} checkoutId={checkoutId} initialCheckout={initialCheckout} />

      {isPastDue && (
        <div
          role="alert"
          className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-destructive/40 bg-destructive/[0.06] p-4 text-sm"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div>
              <p className="font-medium text-destructive">
                {usage.paidFeaturesRestricted
                  ? "Your subscription is past due and paid features are temporarily restricted."
                  : `Your payment didn't go through. Update your payment method to keep your ${currentPlan.name} plan active.`}
              </p>
              <p className="mt-1 text-muted-foreground">
                Your leads, businesses, and saved schedules are safe.
                {subscription.gracePeriodEndsAt
                  ? ` The grace period ends on ${dateFmt.format(new Date(subscription.gracePeriodEndsAt))}.`
                  : ""}
              </p>
            </div>
          </div>
          {subscription.hasCustomer && <BachsBillingActions showCheckout={false} showPortal />}
        </div>
      )}

      {usage.suspended && (
        <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/[0.06] p-4 text-sm">
          <p className="font-medium text-destructive">Your account is suspended</p>
          <p className="mt-1 text-muted-foreground">
            New searches and integrations are paused. Contact support to restore access.
          </p>
        </div>
      )}

      {isTrialing && usage.trialExpiresAt && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary/30 bg-primary/[0.05] p-4 text-sm">
          <div>
            <p className="font-medium">Growth trial · {usage.trialRemaining} of {usage.trialGranted} trial credits left</p>
            <p className="mt-0.5 text-muted-foreground">
              Ends {dateFmt.format(new Date(usage.trialExpiresAt))}. Nothing converts automatically — pick a plan below
              to keep Growth after the trial.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 px-2.5 py-1 text-xs font-medium text-primary">
            <span className="size-1.5 rounded-full bg-primary" aria-hidden />
            Trialing Growth
          </span>
        </div>
      )}

      {usage.subscriptionState === "expired" && (
        <div className="rounded-xl border bg-muted/40 p-4 text-sm">
          <p className="font-medium">Your paid plan ended — this workspace is on Free</p>
          <p className="mt-1 text-muted-foreground">
            Your businesses, leads, and history are preserved. Choose a plan below to restore higher credit limits and
            scheduled runs.
          </p>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={cn(
            "rounded-xl border px-4 py-3 text-sm",
            notice.type === "error"
              ? "border-destructive/40 bg-destructive/5 text-destructive"
              : "border-primary/30 bg-primary/[0.06] text-foreground"
          )}
        >
          {notice.text}
        </div>
      )}

      {/* Where you are: current plan + credit balance */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel
          title="Current plan"
          className="lg:col-span-2"
          meta={
            <div className="flex items-center gap-2">
              <StateChip state={usage.subscriptionState} />
            </div>
          }
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <div>
              <p className="text-[32px] leading-none font-semibold tracking-[-0.02em]">{currentPlan.name}</p>
              <p className="mt-2.5 text-sm text-muted-foreground">
                <span className="font-medium text-foreground tabular-nums">{currentPriceLabel}</span>
                {subscription.billingInterval && usage.plan !== "free" && !isTrialing && (
                  <span> · billed {subscription.billingInterval}</span>
                )}
              </p>
              {subscription.hasSubscription && (
                <PaymentLogos
                  logos={CARD_NETWORK_LOGOS}
                  ariaLabel="Accepted card networks"
                  size="sm"
                  className="mt-3"
                />
              )}
              {isPrepaid && (
                <PaymentLogos
                  logos={PREPAID_NETWORK_LOGOS}
                  ariaLabel="Supported mobile money networks"
                  size="sm"
                  className="mt-3"
                />
              )}
            </div>
            <p className="max-w-xs text-xs leading-5 text-muted-foreground">{currentPlan.tagline}</p>
          </div>

          <dl className="mt-5 grid gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70 sm:grid-cols-3">
            <div className="bg-card px-4 py-3">
              <dt className="text-[11px] text-muted-foreground">Current period</dt>
              <dd className="mt-1 text-[13px] font-medium tabular-nums">
                {subscription.periodStart && subscription.periodEnd
                  ? `${dateFmt.format(new Date(subscription.periodStart))} – ${dateFmt.format(new Date(subscription.periodEnd))}`
                  : `${dateFmt.format(new Date())} – ${dateFmt.format(new Date(usage.resetsAt))}`}
              </dd>
            </div>
            <div className="bg-card px-4 py-3">
              <dt className="text-[11px] text-muted-foreground">
                {subscription.cancelAtPeriodEnd ? "Access ends" : "Next renewal"}
              </dt>
              <dd className="mt-1 text-[13px] font-medium tabular-nums">
                {isPaidActive ? periodEndLabel ?? "Pending confirmation" : "—"}
              </dd>
            </div>
            <div className="bg-card px-4 py-3">
              <dt className="text-[11px] text-muted-foreground">Credits reset</dt>
              <dd className="mt-1 text-[13px] font-medium tabular-nums">{dateFmt.format(new Date(usage.resetsAt))}</dd>
            </div>
          </dl>

          {subscription.cancelAtPeriodEnd && isPaidActive && (
            <div className="mt-4 rounded-lg border border-border/70 bg-muted/40 p-3.5 text-[13px] leading-5 text-muted-foreground">
              <p>
                Cancellation scheduled for {periodEndLabel ?? "the end of your billing period"}. You keep{" "}
                {currentPlan.name} until then and will not be charged again.
              </p>
              {subscription.hasSubscription && subscription.hasCustomer ? (
                <>
                  <p className="mt-1.5">
                    Changed your mind? Resume it from the Bachs Customer Portal, where you can also manage other pending
                    changes.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2.5 gap-1.5"
                    disabled={busy !== null}
                    onClick={openPortal}
                  >
                    <RotateCcw className="size-3.5" />
                    Resume subscription
                  </Button>
                </>
              ) : (
                <p className="mt-1.5">Manage this period in the Bachs Customer Portal.</p>
              )}
            </div>
          )}

          {isPrepaid && (
            <p className="mt-4 rounded-lg border border-border/70 bg-muted/40 p-3.5 text-[13px] leading-5 text-muted-foreground">
              This plan was paid in advance with mobile money, so it does not renew on its own.
              {periodEndLabel ? ` Access ends on ${periodEndLabel}.` : ""} Renew with mobile money from the plan table
              below.
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t pt-4">
            {subscription.hasCustomer && <BachsBillingActions showCheckout={false} showPortal />}
            {isPaidActive && !subscription.cancelAtPeriodEnd && (
              <CancelSubscriptionButton periodEndLabel={periodEndLabel} planName={currentPlan.name} />
            )}
            {trialEligible.eligible && (
              <Button onClick={startTrial} disabled={busy !== null} className="gap-1.5">
                <Sparkles className="size-3.5" />
                {busy === "trial" ? "Starting trial…" : "Start 7-day Growth trial"}
              </Button>
            )}
            {subscription.hasCustomer && (
              <Button variant="ghost" size="sm" onClick={reconcile} disabled={busy === "reconcile"} className="gap-1.5">
                <RefreshCw className={cn("size-3.5", busy === "reconcile" && "animate-spin")} />
                Sync with Bachs
              </Button>
            )}
          </div>
          {trialEligible.eligible && (
            <p className="mt-2 text-[11px] text-muted-foreground">
              {TRIAL_CONFIG.totalCredits} trial credits · no card · nothing converts automatically.
            </p>
          )}
        </Panel>

        <Panel
          title="Search credits"
          meta={<span className="text-[11px] text-muted-foreground">Quick 1 · Deep 3</span>}
          className="flex flex-col"
          bodyClassName="flex flex-1 flex-col"
        >
          <div className="flex-1">
            <p className="text-[40px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
              {usage.creditsRemaining}
              <span className="ml-2 text-[13px] font-normal text-muted-foreground">available now</span>
            </p>

            <div className={cn("mt-5 flex h-10 items-stretch", segmentGap)} aria-hidden>
              {Array.from({ length: monthlyLimit }, (_, index) => (
                <span
                  key={index}
                  className={cn(
                    "min-w-[3px] flex-1 rounded-[2px] transition-colors",
                    index < remainingSegs ? "bg-primary" : "bg-white/[0.09]"
                  )}
                />
              ))}
            </div>

            <div className="mt-2.5 flex items-baseline justify-between text-[11px] text-muted-foreground">
              <span>Monthly plan credits</span>
              <span className="tabular-nums">
                {usage.monthlyRemaining} of {usage.monthlyLimit} left
              </span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {usage.monthlyUsed} used this cycle · resets {dateFmt.format(new Date(usage.resetsAt))}
            </p>

            <dl className="mt-4 divide-y divide-border/70 border-t border-border/70 text-[13px]">
              {usage.trialGranted > 0 && (
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-muted-foreground">Trial credits</dt>
                  <dd className="font-medium tabular-nums">
                    {usage.trialRemaining} of {usage.trialGranted}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-muted-foreground">Purchased top-ups</dt>
                <dd className="font-medium tabular-nums">{usage.purchasedRemaining}</dd>
              </div>
              {usage.activeTopups.length > 0 && (
                <div className="pb-2.5 text-[11px] text-muted-foreground">
                  <ul className="space-y-1">
                    {usage.activeTopups.map((t) => (
                      <li key={t.id} className="flex justify-between gap-3">
                        <span>
                          {t.creditsRemaining} of {t.creditsGranted} left
                        </span>
                        <span>Expires {dateFmt.format(new Date(t.expiresAt))}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {usage.activeTopups.length === 0 && (
                <div className="pb-2.5 pt-1 text-[11px] text-muted-foreground">
                  Top-ups are used after monthly credits and expire {TOPUP_EXPIRY_MONTHS} months after purchase.
                </div>
              )}
            </dl>
          </div>

          <div className="mt-4 space-y-3 border-t border-border/70 pt-4">
            <fieldset>
              <legend className="text-[11px] font-medium text-muted-foreground">
                One-time credit packs
              </legend>
              <div className="mt-2 grid gap-2">
                {topupPacks.map((pack) => {
                  const isSelected = selectedPack?.slug === pack.slug;
                  const unavailable = !pack.configured && !mobileMoneyEnabled;
                  return (
                    <button
                      key={pack.slug}
                      type="button"
                      aria-pressed={isSelected}
                      disabled={busy !== null || unavailable}
                      onClick={() => setSelectedPackSlug(pack.slug)}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                        isSelected
                          ? "border-primary bg-primary/[0.05] ring-1 ring-primary/40"
                          : "border-border hover:border-border-strong hover:bg-muted/40",
                        (busy !== null || unavailable) && "cursor-not-allowed opacity-60"
                      )}
                    >
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[13px] font-medium tabular-nums">
                            {pack.credits} credits
                          </span>
                          {pack.featured && (
                            <span className="rounded-full bg-primary/10 px-1.5 py-px text-[10px] font-medium text-primary">
                              Best value
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block text-[11px] tabular-nums text-muted-foreground">
                          {formatTopupUnitPrice(pack)}/credit · valid {TOPUP_EXPIRY_MONTHS} months
                        </span>
                      </span>
                      <span className="shrink-0 text-[13px] font-semibold tabular-nums">
                        {formatUsdCents(pack.priceCents)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <Button
              variant="outline"
              className="w-full justify-center gap-1.5"
              disabled={busy !== null || !selectedPack || (!selectedPack.configured && !mobileMoneyEnabled)}
              onClick={() => setBuyingTopup(true)}
            >
              <Zap className="size-3.5 text-primary" />
              {selectedPack
                ? `Buy ${selectedPack.credits} credits · ${formatUsdCents(selectedPack.priceCents)}`
                : "Buy credits"}
            </Button>
            <p className="text-center text-[11px] text-muted-foreground">
              {selectedPack && !selectedPack.configured && !mobileMoneyEnabled
                ? "Top-ups aren't available right now."
                : selectedPack?.configured
                  ? "One-time purchase. No recurring charges."
                  : "One-time mobile money payment. No renewal."}
              {selectedPack?.configured && !mobileMoneyEnabled &&
                " Mobile money checkout is temporarily unavailable — choose card or try again later."}
              {!selectedPack?.configured && mobileMoneyEnabled && " Card checkout for top-ups isn't available right now."}
            </p>
            {usage.plan === "free" && (
              <p className="rounded-lg bg-muted/40 px-3 py-2 text-[11px] leading-[1.5] text-muted-foreground">
                Need credits every month? Growth includes 30 credits for $79 — cheaper per credit than
                any pack, plus schedules, CRM sync and more leads per search.
              </p>
            )}
            <PaymentMethodDialog
              open={buyingTopup}
              onOpenChange={setBuyingTopup}
              kind="topup"
              pack={selectedPack?.slug}
              amountCents={selectedPack?.priceCents ?? 0}
              cardEnabled={Boolean(selectedPack?.configured)}
              cardDisabledReason={selectedPack?.configured ? null : "This pack isn't available right now."}
              mobileMoneyEnabled={mobileMoneyEnabled}
              mobileMoneyDisabledReason={
                mobileMoneyEnabled ? null : "Mobile money checkout is temporarily unavailable."
              }
            />
          </div>
        </Panel>
      </div>

      {/* Plans */}
      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5">
          <div>
            <h2 className="text-sm font-medium">Plans &amp; limits</h2>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Credits reset monthly. Annual plans are prepaid for 12 months and save 20%.
            </p>
          </div>
          <Segmented
            ariaLabel="Billing cycle"
            value={cadence}
            onChange={setCadence}
            options={[
              { value: "monthly", label: "Monthly" },
              { value: "yearly", label: "Annual · save 20%" },
            ]}
          />
        </div>

        <p className="border-b border-border/70 px-5 py-3 text-[12px] leading-[1.5] text-muted-foreground">
          Subscribing opens a payment-method picker. Cards renew automatically; mobile money prepays one period and never
          renews on its own.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-left">
            <thead>
              <tr className="border-b border-border/70">
                <th scope="col" className="sticky left-0 z-10 w-[24%] bg-card px-5 pb-5 pt-5 align-bottom">
                  <span className="text-[11px] font-normal text-muted-foreground">Compare plans</span>
                </th>
                {columns.map((slug) => {
                  const def = PLAN_CATALOG[slug];
                  const current = isCurrent(slug);
                  const featured = def.featured && !current;
                  const live = slug === "free" ? null : livePrices[slug];
                  const monthlyCents = live?.monthlyCents ?? def.monthlyPriceCents;
                  const annualTotalCents = live?.annualTotalCents ?? def.annualTotalCents;
                  const displayMonthly =
                    slug === "free"
                      ? "$0"
                      : cadence === "monthly"
                        ? formatUsdCents(monthlyCents)
                        : formatUsdCents(Math.round(annualTotalCents / 12));

                  return (
                    <th
                      key={slug}
                      scope="col"
                      className={cn(
                        "border-l border-border/70 px-4 pb-5 pt-5 align-bottom font-normal",
                        current && "bg-primary/[0.05]",
                        featured && "bg-white/[0.02]"
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[15px] font-semibold tracking-[-0.01em]">{def.name}</span>
                        {current && (
                          <span className="rounded-full border border-primary/40 px-2 py-0.5 text-[10px] font-medium text-primary">
                            Current plan
                          </span>
                        )}
                        {!current && featured && (
                          <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                            Most popular
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 min-h-8 text-[11px] leading-4 text-muted-foreground">{def.tagline}</p>
                      <p className="mt-2 text-[30px] leading-none font-semibold tracking-[-0.02em] tabular-nums">
                        {displayMonthly}
                        <span className="text-[11px] font-normal text-muted-foreground">/mo</span>
                      </p>
                      <p className="mt-1.5 text-[11px] text-muted-foreground">
                        {slug === "free"
                          ? "No card required"
                          : cadence === "yearly"
                            ? `${formatUsdCents(annualTotalCents)}/yr prepaid`
                            : "Billed monthly"}
                      </p>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {FEATURE_ROWS.map((row) => (
                <tr key={row.label} className="border-b border-border/50">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-card px-5 py-2.5 text-[13px] font-normal text-muted-foreground"
                  >
                    {row.label}
                  </th>
                  {columns.map((slug) => (
                    <td
                      key={slug}
                      className={cn(
                        "border-l border-border/50 px-4 py-2.5 text-[13px] text-foreground/90",
                        isCurrent(slug) && "bg-primary/[0.05]",
                        PLAN_CATALOG[slug].featured && !isCurrent(slug) && "bg-white/[0.02]"
                      )}
                    >
                      {row.value(slug, PLAN_CATALOG[slug])}
                    </td>
                  ))}
                </tr>
              ))}
              <tr>
                <th scope="row" className="sticky left-0 z-10 bg-card px-5 pt-5 text-[11px] font-normal text-muted-foreground">
                  All plans include quick search, lead export, and full history.
                </th>
                {columns.map((slug) => (
                  <td
                    key={slug}
                    className={cn(
                      "border-l border-border/70 px-4 pb-5 pt-5 align-top",
                      isCurrent(slug) && "bg-primary/[0.05]",
                      PLAN_CATALOG[slug].featured && !isCurrent(slug) && "bg-white/[0.02]"
                    )}
                  >
                    {renderPlanCta(slug)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="border-t border-border/70 px-5 py-3 text-[11px] text-muted-foreground lg:hidden">
          Swipe sideways to compare every plan.
        </p>
      </section>

      {/* Payment history & credit ledger */}
      <Panel
        title={historyTab === "payments" ? "Payment history" : "Credit activity"}
        meta={
          <Segmented
            ariaLabel="Billing history"
            value={historyTab}
            onChange={setHistoryTab}
            options={[
              { value: "payments", label: "Payments" },
              { value: "credits", label: "Credit activity" },
            ]}
          />
        }
        bodyClassName="p-0"
      >
        {historyTab === "payments" ? (
          payments.length === 0 ? (
            <div className="grid min-h-40 place-items-center px-5 py-8 text-center text-[13px] text-muted-foreground">
              <p className="max-w-sm">
                No payments yet. Receipts for plan renewals and credit top-ups appear here after your first payment.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto" data-replay-block="true">
              <table className="w-full min-w-[560px] border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-border/70 text-[11px] text-muted-foreground">
                    <th scope="col" className="px-5 py-2.5 font-normal">Date</th>
                    <th scope="col" className="px-3 py-2.5 font-normal">Description</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-normal">Amount</th>
                    <th scope="col" className="px-5 py-2.5 text-right font-normal">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id} className="border-b border-border/50 last:border-0">
                      <td className="px-5 py-3 whitespace-nowrap tabular-nums text-muted-foreground">
                        {dateFmt.format(new Date(p.createdAt))}
                      </td>
                      <td className="px-3 py-3">
                        <span className="capitalize">{p.kind}</span>
                        {p.billingReason && (
                          <span className="ml-1.5 text-muted-foreground">· {p.billingReason.replace(/_/g, " ")}</span>
                        )}
                        {p.failureMessage && (
                          <span className="mt-0.5 block text-[11px] text-destructive">{p.failureMessage}</span>
                        )}
                        {p.invoiceId && (
                          <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                            Invoice <span className="font-mono">{p.invoiceId}</span>
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-medium whitespace-nowrap tabular-nums">
                        {formatUsdCents(p.amountCents, { showZeroDecimals: false })}{" "}
                        <span className="font-normal text-muted-foreground">{p.currency.toUpperCase()}</span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {["succeeded", "refunded", "partially_refunded"].includes(p.status) && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="gap-1.5"
                              disabled={busy !== null}
                              onClick={openPortal}
                            >
                              <ExternalLink className="size-3.5" />
                              Receipt
                            </Button>
                          )}
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize",
                              p.status === "succeeded"
                                ? "border-primary/30 bg-primary/10 text-primary"
                                : p.status === "failed" || p.status === "disputed"
                                  ? "border-destructive/40 text-destructive"
                                  : "border-border text-muted-foreground"
                            )}
                          >
                            {p.status}
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : ledger.length === 0 ? (
          <div className="grid min-h-40 place-items-center px-5 py-8 text-center text-[13px] text-muted-foreground">
            <p className="max-w-sm">
              Credit grants, search reservations, refunds, and top-ups are recorded here as soon as you run a search.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto" data-replay-block="true">
            <table className="w-full min-w-[560px] border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-border/70 text-[11px] text-muted-foreground">
                  <th scope="col" className="px-5 py-2.5 font-normal">Date</th>
                  <th scope="col" className="px-3 py-2.5 font-normal">Activity</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-normal">Credits</th>
                  <th scope="col" className="px-5 py-2.5 text-right font-normal">Balance</th>
                </tr>
              </thead>
              <tbody>
                {ledger.map((entry) => (
                  <tr key={entry.id} className="border-b border-border/50 last:border-0">
                    <td className="px-5 py-3 whitespace-nowrap tabular-nums text-muted-foreground">
                      {dateFmt.format(new Date(entry.createdAt))}
                    </td>
                    <td className="px-3 py-3">
                      <span className="block truncate">{entry.reason}</span>
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">{entry.bucket}</span>
                    </td>
                    <td
                      className={cn(
                        "px-3 py-3 text-right font-medium whitespace-nowrap tabular-nums",
                        entry.amount > 0 ? "text-primary" : "text-muted-foreground"
                      )}
                    >
                      {entry.amount > 0 ? `+${entry.amount}` : entry.amount}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap tabular-nums text-muted-foreground">
                      {entry.balanceAfter}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
