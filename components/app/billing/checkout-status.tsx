"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { track } from "@databuddy/sdk";
import { AlertTriangle, CheckCircle2, Clock3, Info, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type CheckoutState = {
  checkoutId: string | null;
  status: string;
  message: string;
  plan?: string | null;
  cadence?: string | null;
  amountCents?: number | null;
  currency?: string | null;
  failureMessage?: string | null;
};

const OPEN_STATES = ["created", "initiated", "pending", "processing", "requires_action"];

function amountLabel(cents?: number | null, currency?: string | null) {
  if (cents == null) return null;
  const code = (currency ?? "USD").toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${code}`;
  }
}

function planLabel(plan?: string | null, cadence?: string | null) {
  if (!plan) return null;
  const name = plan.charAt(0).toUpperCase() + plan.slice(1);
  if (!cadence) return name;
  return `${name} · ${cadence === "yearly" ? "annual" : "monthly"}`;
}

function idFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  return params.get("checkout_id") || params.get("checkoutId");
}

/**
 * Shows the real state of a checkout after the customer comes back from Bachs.
 * The server is the only source of truth: this never decides success from the
 * URL. A pending payment stays pending until the provider confirms it, and the
 * checkout reference stays in the address bar, so a refresh or a later visit
 * brings the same payment back instead of a blank page.
 */
export function CheckoutStatus({
  banner,
  checkoutId: initialCheckoutId,
  initialCheckout = null,
}: {
  banner: "success" | "cancelled" | null;
  checkoutId: string | null;
  initialCheckout?: CheckoutState | null;
}) {
  const [activeId, setActiveId] = useState<string | null>(initialCheckout?.checkoutId ?? initialCheckoutId ?? null);
  // Server-rendered state first, so the card is correct before any JavaScript
  // runs and the page never shows a blank checkout area.
  const [checkout, setCheckout] = useState<CheckoutState | null>(initialCheckout);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);

  const load = useCallback(
    async (options: { announce?: boolean } = {}) => {
      if (options.announce) setChecking(true);
      else setLoading(true);
      setProblem(null);
      try {
        const id = activeId ?? idFromUrl();
        const url = id ? `/api/billing/status?checkout=${encodeURIComponent(id)}` : "/api/billing/status";
        const response = await fetch(url, { cache: "no-store" });
        // A signed-out session redirects to the sign-in page, which is HTML.
        const isJson = response.headers.get("content-type")?.includes("application/json") ?? false;
        const data = isJson ? await response.json().catch(() => null) : null;

        if (response.redirected || !isJson) {
          setProblem("Please sign in again to check this payment.");
          return;
        }

        if (!response.ok) {
          setProblem(
            response.status === 401
              ? "Please sign in again to check this payment."
              : "We could not read this payment right now. Your payment is not lost; try again in a moment."
          );
          return;
        }

        if (id) {
          setCheckout({
            checkoutId: data.checkoutId ?? id,
            status: data.status ?? "pending",
            message: data.message ?? "We are checking this payment.",
            plan: data.plan ?? null,
            cadence: data.cadence ?? null,
            amountCents: data.amountCents ?? null,
            currency: data.currency ?? null,
            failureMessage: data.failureMessage ?? null,
          });
          setCheckedAt(new Date());
          return;
        }

        // No reference in the URL (for example the customer pressed Back).
        // Find the newest payment that is still open and follow it.
        const open = (Array.isArray(data.checkouts) ? data.checkouts : []).find(
          (row: { open?: boolean; checkoutId?: string | null }) => row.open && row.checkoutId
        );
        if (open?.checkoutId) {
          setActiveId(open.checkoutId);
          return;
        }
        const latest = (Array.isArray(data.checkouts) ? data.checkouts : [])[0];
        if (latest?.checkoutId) {
          setCheckout({
            checkoutId: latest.checkoutId,
            status: latest.status,
            message: latest.message,
            plan: latest.plan,
            cadence: latest.cadence,
            amountCents: latest.amountCents,
            currency: latest.currency,
            failureMessage: latest.failureMessage ?? null,
          });
        }
        setCheckedAt(new Date());
      } catch {
        setProblem("We could not reach FlowMuse. Check your connection and try again. Your payment is not affected.");
      } finally {
        setLoading(false);
        setChecking(false);
      }
    },
    [activeId]
  );

  useEffect(() => {
    if (!banner && !activeId && !idFromUrl()) return;
    // Run outside the effect body so the first fetch never sets state during render.
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [banner, activeId, load]);

  const status = checkout?.status;
  const isOpen = status ? OPEN_STATES.includes(status) : false;
  const isReview = status === "requires_review";

  // While the provider has not answered, ask again quietly. Stop at any
  // terminal state, so a finished payment is never checked forever.
  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => void load(), 20_000);
    return () => clearInterval(timer);
  }, [isOpen, load]);

  // The provider confirmed the payment. Fire exactly once per checkout: the
  // poll re-renders with a fresh state object, and a page refresh brings the
  // same reference back from the URL.
  const trackedCheckout = useRef<string | null>(null);
  useEffect(() => {
    if (status !== "succeeded") return;
    const id = checkout?.checkoutId;
    if (!id || trackedCheckout.current === id) return;
    trackedCheckout.current = id;
    try {
      if (window.sessionStorage.getItem(`flowmuse_checkout:${id}`)) return;
      window.sessionStorage.setItem(`flowmuse_checkout:${id}`, "1");
    } catch {
      // Storage blocked: the ref above still prevents duplicates per mount.
    }
    track("checkout_completed", {
      plan: checkout?.plan ?? null,
      cadence: checkout?.cadence ?? null,
      amount_cents: checkout?.amountCents ?? null,
      currency: checkout?.currency ?? null,
    });
  }, [status, checkout]);

  const showInterrupted =
    !status && (banner === "cancelled" || banner === "success" || Boolean(problem));
  const showSomething = Boolean(banner) || Boolean(checkout) || Boolean(problem) || loading;
  if (!showSomething) return null;

  const amount = amountLabel(checkout?.amountCents, checkout?.currency);
  const plan = planLabel(checkout?.plan, checkout?.cadence);

  const tone =
    status === "succeeded"
      ? "border-primary/30 bg-primary/[0.07]"
      : status === "failed" || isReview
        ? "border-destructive/40 bg-destructive/5"
        : "border-border bg-card";

  const title =
    status === "succeeded"
      ? "Payment confirmed"
      : isReview
        ? "We are reviewing this payment"
        : status === "failed"
          ? "Payment did not go through"
          : status === "expired"
            ? "This checkout expired"
            : status === "cancelled"
              ? "Checkout closed"
              : isOpen
                ? "Payment pending"
                : showInterrupted
                  ? "Checkout interrupted"
                  : banner === "success"
                    ? "Checking your payment"
                    : "Checkout closed";

  return (
    <section aria-live="polite" aria-label="Checkout status" className={cn("rounded-xl border p-4 text-sm", tone)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          {status === "succeeded" ? (
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" />
          ) : status === "failed" || isReview ? (
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive" />
          ) : isOpen ? (
            <Clock3 className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
          ) : (
            <Info className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
          )}

          <div className="min-w-0 space-y-1">
            <p className="font-medium">{title}</p>

            <p className="text-muted-foreground">
              {problem ??
                (status === "failed" && checkout?.failureMessage ? checkout.failureMessage : null) ??
                checkout?.message ??
                (loading
                  ? "We are asking the payment provider for the latest status."
                  : "No charges were made. Your current plan is unchanged. If you paid with mobile money, the payment may still be processing.")}
            </p>

            {(plan || amount || checkout?.checkoutId) && (
              <p className="text-xs text-muted-foreground">
                {[plan, amount, checkout?.checkoutId ? `Reference ${checkout.checkoutId}` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}

            {isOpen && (
              <p className="text-xs text-muted-foreground">
                You can leave this page. The payment continues without the browser open, and your plan updates when
                the provider confirms it.
              </p>
            )}

            {isReview && (
              <p className="text-xs text-muted-foreground">
                Please do not pay again. Our team will check this payment and contact you.
              </p>
            )}

            {status === "succeeded" && (
              <p className="text-xs text-muted-foreground">Your plan and credits are updated.</p>
            )}

            {status === "failed" && (
              <p className="text-xs text-muted-foreground">
                Your current plan is unchanged. You can try again with a different payment method.
              </p>
            )}

            {checkedAt && (
              <p className="text-xs text-muted-foreground">
                Last checked {checkedAt.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2">
          {!isReview && (
            <Button size="sm" variant="outline" onClick={() => void load({ announce: true })} disabled={checking || loading}>
              <RefreshCw className={cn("size-3.5", (checking || loading) && "animate-spin")} />
              Check payment status
            </Button>
          )}
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/dashboard" />}>
            Return to dashboard
          </Button>
          {status === "failed" && (
            <Button size="sm" variant="ghost" nativeButton={false} render={<Link href="/pricing" />}>
              Choose a plan
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
