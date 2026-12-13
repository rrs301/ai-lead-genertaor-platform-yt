"use client";

import { useState } from "react";
import { Smartphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  formatUsdCents,
  MOBILE_MONEY_MARKETS,
  PLAN_CATALOG,
  type BillingInterval,
  type PublicPlanSlug,
} from "@/lib/plans-config";

const PAID_PLANS = ["starter", "growth", "agency"] as const;

export function MobileMoneyPanel({
  cadence,
  currentPlan,
  enabled,
}: {
  cadence: BillingInterval;
  currentPlan: PublicPlanSlug;
  enabled: boolean;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function startMobileMoney(plan: (typeof PAID_PLANS)[number]) {
    setError(null);
    setPending(plan);
    try {
      const response = await fetch("/api/billing/mobile-money", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ plan, cadence }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not start mobile money checkout.");
      window.location.assign(result.checkoutUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start mobile money checkout.");
      setPending(null);
    }
  }

  return (
    <section className="rounded-2xl border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Smartphone className="mt-0.5 size-5 text-brand-ink dark:text-[#C3F432]" />
          <div>
            <h2 className="text-base font-semibold">Pay with mobile money</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Pay for one {cadence === "monthly" ? "month" : "year"} in your local currency with
              M-Pesa, MTN MoMo, Airtel Money or Orange Money. No card needed.
            </p>
          </div>
        </div>
        <Badge variant="outline">One-time payment</Badge>
      </div>

      <p className="mt-3 rounded-xl border bg-muted/40 p-3 text-xs text-muted-foreground">
        This buys one prepaid {cadence === "monthly" ? "month" : "year"}. It does not renew on its
        own. Pay again when the period ends.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {PAID_PLANS.map((slug) => {
          const def = PLAN_CATALOG[slug];
          const price = cadence === "monthly" ? def.monthlyPriceCents : def.annualTotalCents;
          const isCurrent = currentPlan === slug;
          return (
            <div key={slug} className="rounded-xl border p-4">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-medium">{def.name}</p>
                <p className="font-mono text-sm tabular-nums">
                  {formatUsdCents(price)}
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    /{cadence === "monthly" ? "mo" : "yr"}
                  </span>
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mt-3 w-full"
                disabled={!enabled || pending !== null || isCurrent}
                onClick={() => startMobileMoney(slug)}
              >
                {isCurrent
                  ? "Current plan"
                  : pending === slug
                    ? "Opening checkout…"
                    : `Pay for ${def.name}`}
              </Button>
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-[11px] text-muted-foreground">
        Checkout shows the exact local amount. Markets:{" "}
        {MOBILE_MONEY_MARKETS.map((m) => `${m.country} (${m.method})`).join(" · ")}.
      </p>

      {!enabled && (
        <p className="mt-2 text-xs text-destructive">
          Mobile money is not configured yet. Add the Bachs API key to enable it.
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </section>
  );
}
