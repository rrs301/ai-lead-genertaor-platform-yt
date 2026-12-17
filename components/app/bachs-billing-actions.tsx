"use client";

import { useState } from "react";
import Link from "next/link";
import { ExternalLink, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { BillingInterval } from "@/lib/plans-config";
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
}: {
  plan?: PaidPlanSlug;
  cadence?: BillingInterval;
  checkoutLabel?: string;
  showCheckout: boolean;
  showPortal: boolean;
  highlight?: boolean;
  fullWidth?: boolean;
}) {
  const [pending, setPending] = useState<"checkout" | "portal" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Card collection is not available on every Bachs account. When it is off,
  // point the customer at the prepaid mobile money path in one click.
  const [cardUnavailable, setCardUnavailable] = useState(false);

  async function startCheckout() {
    setError(null);
    setPending("checkout");
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ plan, cadence }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not start checkout.");
      window.location.assign(result.checkoutUrl);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not start checkout.";
      setCardUnavailable(/card payments are not enabled/i.test(message));
      setError(message);
      setPending(null);
    }
  }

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

  return (
    <div className="space-y-2">
      <div className={fullWidth ? "flex" : "flex flex-wrap gap-2"}>
        {showCheckout && (
          <Button
            disabled={pending !== null}
            onClick={startCheckout}
            className={cn(highlight && "bg-primary text-primary-foreground hover:bg-primary/80", fullWidth && "w-full")}
          >
            <Sparkles className="size-3.5" />
            {pending === "checkout" ? "Opening checkout…" : checkoutLabel ?? `Subscribe (${cadence})`}
          </Button>
        )}
        {showPortal && (
          <Button variant="outline" disabled={pending !== null} onClick={openPortal} className="gap-1.5">
            <ExternalLink className="size-3.5" />
            {pending === "portal" ? "Opening portal…" : "Manage billing & card"}
          </Button>
        )}
      </div>
      {error && (
        <div className="space-y-1">
          <p role="alert" className="text-sm text-destructive">{error}</p>
          {cardUnavailable && (
            <Link href="/billing#mobile-money" className="text-sm font-medium text-primary underline">
              Pay one period with mobile money instead
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
