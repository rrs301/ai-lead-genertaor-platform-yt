"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function CancelSubscriptionButton({
  periodEndLabel,
  planName = "your plan",
}: {
  periodEndLabel: string | null;
  planName?: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "period_end" | "immediate">("idle");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const attemptKey = useRef<string | null>(null);

  function startConfirm(nextMode: "period_end" | "immediate") {
    attemptKey.current = crypto.randomUUID();
    setError(null);
    setMode(nextMode);
  }

  function reset() {
    attemptKey.current = null;
    setError(null);
    setMode("idle");
  }

  async function confirmCancel(immediate: boolean) {
    setError(null);
    setPending(true);
    attemptKey.current ??= crypto.randomUUID();
    try {
      const response = await fetch("/api/billing/cancel", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": attemptKey.current,
        },
        body: JSON.stringify({ immediate }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not process cancellation.");
      attemptKey.current = null;
      setMode("idle");
      setDoneMessage(
        immediate
          ? "Your subscription has been canceled immediately and your account is now on Free."
          : `Cancellation scheduled. ${planName} stays active until ${periodEndLabel ?? "the end of this billing period"}.`
      );
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not process cancellation.");
    } finally {
      setPending(false);
    }
  }

  if (doneMessage) {
    return (
      <p role="status" className="rounded-lg border bg-muted/40 p-3 text-sm">
        {doneMessage}
      </p>
    );
  }

  if (mode === "idle") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => startConfirm("period_end")}>
          Cancel at period end
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground hover:text-destructive"
          onClick={() => startConfirm("immediate")}
        >
          Cancel immediately
        </Button>
      </div>
    );
  }

  const isImmediate = mode === "immediate";
  return (
    <div className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4">
      <p className="text-sm">
        {isImmediate
          ? `Cancel ${planName} immediately? Your subscription ends right now with no future renewals, and your account returns to Free. Unused purchased top-up credits and all historical leads remain preserved.`
          : `Schedule cancellation at period end? You keep ${planName} until ${periodEndLabel ?? "the end of this billing period"} and will not be billed again.`}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="destructive" size="sm" onClick={() => confirmCancel(isImmediate)} disabled={pending}>
          {pending ? "Processing…" : isImmediate ? "Yes, cancel immediately" : "Yes, cancel at period end"}
        </Button>
        <Button variant="ghost" size="sm" onClick={reset} disabled={pending}>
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
