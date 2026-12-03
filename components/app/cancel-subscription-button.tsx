"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function CancelSubscriptionButton({ periodEndLabel }: { periodEndLabel: string | null }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // Kept for the lifetime of one confirmation attempt, so retrying after a network
  // error reuses the same key, while a new attempt gets a new one.
  const attemptKey = useRef<string | null>(null);

  function startConfirming() {
    attemptKey.current = crypto.randomUUID();
    setConfirming(true);
  }

  function keepPlan() {
    attemptKey.current = null;
    setConfirming(false);
  }

  async function cancel() {
    setError(null);
    setPending(true);
    attemptKey.current ??= crypto.randomUUID();
    try {
      const response = await fetch("/api/billing/cancel", {
        method: "POST",
        headers: { "idempotency-key": attemptKey.current },
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not schedule the cancellation.");
      attemptKey.current = null;
      setDone(true);
      setConfirming(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not schedule the cancellation.");
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <p role="status" className="rounded-lg border bg-muted/40 p-3 text-sm">
        Cancellation scheduled. Pro stays on until{" "}
        {periodEndLabel ?? "the end of this billing period"}.
      </p>
    );
  }

  if (!confirming) {
    return (
      <div className="space-y-2">
        <Button variant="outline" onClick={startConfirming}>
          Cancel at period end
        </Button>
        <p className="text-xs text-muted-foreground">
          Keep Pro until {periodEndLabel ?? "the end of this billing period"}, then move to Free.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4">
      <p className="text-sm">
        Cancel your subscription at the end of this period? You keep Pro until{" "}
        {periodEndLabel ?? "the end of this billing period"} and will not be charged again. You can
        resume any time before then from Manage billing.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="destructive" onClick={cancel} disabled={pending}>
          {pending ? "Scheduling…" : "Yes, cancel at period end"}
        </Button>
        <Button variant="ghost" onClick={keepPlan} disabled={pending}>
          Keep my plan
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
