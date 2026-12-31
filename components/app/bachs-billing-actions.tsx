"use client";

import { useState } from "react";
import { ExternalLink, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PaymentMethodDialog } from "@/components/app/billing/payment-method-dialog";
import { PLAN_CATALOG, type BillingInterval } from "@/lib/plans-config";
import type { PaidPlanSlug } from "@/lib/billing/bachs";
import { cn } from "@/lib/utils";

export function BachsBillingActions({
  plan = "growth",
  cadence = "monthly",
  checkoutLabel,
  showCheckout,
  showPortal,
  highlight = false,
  fullWidth = false,
  amountCents,
  currency = "USD",
  cardEnabled = true,
  cardDisabledReason = null,
  mobileMoneyEnabled = true,
  mobileMoneyDisabledReason = null,
}: {
  plan?: PaidPlanSlug;
  cadence?: BillingInterval;
  checkoutLabel?: string;
  showCheckout: boolean;
  showPortal: boolean;
  highlight?: boolean;
  fullWidth?: boolean;
  /** Display price for the checkout summary; the server re-reads the real price. */
  amountCents?: number;
  currency?: string;
  cardEnabled?: boolean;
  cardDisabledReason?: string | null;
  mobileMoneyEnabled?: boolean;
  mobileMoneyDisabledReason?: string | null;
}) {
  const [selecting, setSelecting] = useState(false);
  const [pending, setPending] = useState<"portal" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function openPortal() {
    setError(null);
    setPending("portal");
    try {
      const response = await fetch("/api/billing/portal", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not open billing portal.");
      window.location.assign(result.portalUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open billing portal.");
      setPending(null);
    }
  }

  if (!showCheckout && !showPortal) return null;

  const definition = PLAN_CATALOG[plan];
  const summaryCents =
    amountCents ?? (cadence === "monthly" ? definition.monthlyPriceCents : definition.annualTotalCents);

  return (
    <div className="space-y-2">
      <div className={fullWidth ? "flex" : "flex flex-wrap gap-2"}>
        {showCheckout && (
          <>
            <Button
              disabled={pending !== null}
              onClick={() => setSelecting(true)}
              className={cn(highlight && "bg-primary text-primary-foreground hover:bg-primary/80", fullWidth && "w-full")}
            >
              <Sparkles className="size-3.5" />
              {checkoutLabel ?? `Subscribe (${cadence})`}
            </Button>
            <PaymentMethodDialog
              open={selecting}
              onOpenChange={setSelecting}
              plan={plan}
              cadence={cadence}
              amountCents={summaryCents}
              currency={currency}
              cardEnabled={cardEnabled}
              cardDisabledReason={cardDisabledReason}
              mobileMoneyEnabled={mobileMoneyEnabled}
              mobileMoneyDisabledReason={mobileMoneyDisabledReason}
            />
          </>
        )}
        {showPortal && (
          <Button variant="outline" disabled={pending !== null} onClick={openPortal} className="gap-1.5">
            <ExternalLink className="size-3.5" />
            {pending === "portal" ? "Opening portal…" : "Manage billing & card"}
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">{error}</p>
      )}
    </div>
  );
}
