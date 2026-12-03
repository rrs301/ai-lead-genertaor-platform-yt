"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function BachsBillingActions({
  showCheckout,
  showPortal,
}: {
  showCheckout: boolean;
  showPortal: boolean;
}) {
  const [pending, setPending] = useState<"monthly" | "yearly" | "portal" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function startCheckout(cadence: "monthly" | "yearly") {
    setError(null);
    setPending(cadence);
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ cadence }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not start checkout.");
      window.location.assign(result.checkoutUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start checkout.");
      setPending(null);
    }
  }

  async function openPortal() {
    setError(null);
    setPending("portal");
    try {
      const response = await fetch("/api/billing/portal", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not open billing.");
      window.location.assign(result.portalUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open billing.");
      setPending(null);
    }
  }

  if (!showCheckout && !showPortal) return null;

  return (
    <div className="space-y-2">
      {showCheckout && (
        <div className="flex flex-wrap gap-2">
          <Button disabled={pending !== null} onClick={() => startCheckout("monthly")}>
            {pending === "monthly" ? "Opening checkout…" : "Monthly"}
          </Button>
          <Button variant="outline" disabled={pending !== null} onClick={() => startCheckout("yearly")}>
            {pending === "yearly" ? "Opening checkout…" : "Yearly"}
          </Button>
        </div>
      )}
      {showPortal && (
        <Button variant="outline" disabled={pending !== null} onClick={openPortal}>
          {pending === "portal" ? "Opening billing…" : "Manage billing"}
        </Button>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
