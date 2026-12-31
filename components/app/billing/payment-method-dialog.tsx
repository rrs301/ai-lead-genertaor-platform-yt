"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Lock, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { PaymentLogos } from "@/components/app/billing/payment-logos";
import {
  formatUsdCents,
  getTopupPack,
  PLAN_CATALOG,
  type BillingInterval,
  type PublicPlanSlug,
  type TopupPackSlug,
} from "@/lib/plans-config";
import {
  CARD_PAYMENT_OPTION,
  PAYMENT_METHOD_OPTIONS,
  type PaymentMethodId,
  type PaymentMethodOption,
} from "@/lib/payment-methods";
import { cn } from "@/lib/utils";

type PaidPlanSlug = Exclude<PublicPlanSlug, "free">;

type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Which checkout this picker starts: a plan subscription (the default) or
   * the one-time credit top-up pack. The method options are the same either
   * way; only the summary and where Continue posts differ.
   */
  kind?: "plan" | "topup";
  /** Plan checkout only: the plan being bought. */
  plan?: PaidPlanSlug;
  /** Plan checkout only: the billing interval being bought. */
  cadence?: BillingInterval;
  /**
   * Top-up checkout only: which credit pack is being bought. Defaults to Boost,
   * the pack that has always existed, so an omitted value behaves exactly as
   * the single-pack flow did.
   */
  pack?: TopupPackSlug;
  /** Display only — the server always re-reads the authoritative price. */
  amountCents: number;
  currency?: string;
  cardEnabled?: boolean;
  cardDisabledReason?: string | null;
  mobileMoneyEnabled?: boolean;
  mobileMoneyDisabledReason?: string | null;
};

/**
 * Selection lives in the mounted form, so opening the dialog always starts a
 * clean session: no method preselected, one fresh idempotency key, no stale
 * error from a previous attempt.
 */
export function PaymentMethodDialog({
  open,
  onOpenChange,
  ...props
}: DialogProps) {
  const busyRef = useRef(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Ignore dismissal while the redirect to hosted checkout is in flight.
        if (!busyRef.current) onOpenChange(next);
      }}
    >
      {open && <PaymentMethodForm {...props} onOpenChange={onOpenChange} busyRef={busyRef} />}
    </Dialog>
  );
}

function PaymentMethodForm({
  onOpenChange,
  busyRef,
  kind = "plan",
  plan,
  cadence = "monthly",
  pack: packSlug,
  amountCents,
  currency = "USD",
  cardEnabled = true,
  cardDisabledReason = null,
  mobileMoneyEnabled = true,
  mobileMoneyDisabledReason = null,
}: Omit<DialogProps, "open"> & { busyRef: React.RefObject<boolean> }) {
  const [selected, setSelected] = useState<PaymentMethodId | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key per mounted session: a retried Continue reuses the same checkout
  // instead of creating a second one.
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  useEffect(() => {
    busyRef.current = submitting;
  }, [submitting, busyRef]);

  const option = selected ? PAYMENT_METHOD_OPTIONS.find((o) => o.id === selected) : undefined;
  const isTopup = kind === "topup";
  const topupPack = getTopupPack(packSlug);
  // Top-up mode never reads the plan; plan mode always receives one from
  // BachsBillingActions.
  const definition = plan ? PLAN_CATALOG[plan] : null;
  const monthlyEquivalent = cadence === "monthly" ? amountCents : Math.round(amountCents / 12);
  const summaryTitle = isTopup
    ? `${topupPack.credits}-credit ${topupPack.name} pack`
    : definition?.name ?? "";
  const summarySubtitle = isTopup
    ? "One-time purchase · no recurring charges"
    : cadence === "monthly"
      ? "Billed monthly · cancel anytime"
      : "Prepaid 12 months · billed annually";

  async function continueToCheckout() {
    if (!selected || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const isMobileMoney = selected !== CARD_PAYMENT_OPTION.id;
      // The top-up pack keeps its two existing routes: the card product
      // checkout and the raw-priced mobile money checkout. Both now carry the
      // pack slug so the server charges for, and later grants, the right size.
      const response = await fetch(
        isTopup ? (isMobileMoney ? "/api/billing/mobile-money" : "/api/billing/topup") : "/api/billing/checkout",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "idempotency-key": idempotencyKey,
          },
          body: JSON.stringify(
            isTopup
              ? { kind: "topup", pack: topupPack.slug }
              : { plan, cadence, paymentMethod: selected }
          ),
        }
      );
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error || "Could not start checkout.");
      if (!result?.checkoutUrl) throw new Error("Could not start checkout.");
      window.location.assign(result.checkoutUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start checkout.");
      setSubmitting(false);
    }
  }

  function select(method: PaymentMethodId) {
    setSelected(method);
    setError(null);
  }

  function renderCardOption() {
    const isSelected = selected === CARD_PAYMENT_OPTION.id;
    const disabled = !cardEnabled;
    return (
      <div>
        <button
          type="button"
          aria-pressed={isSelected}
          disabled={disabled || submitting}
          onClick={() => select(CARD_PAYMENT_OPTION.id)}
          className={cn(
            "flex w-full items-center gap-3.5 rounded-xl border px-4 py-3.5 text-left transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
            isSelected
              ? "border-primary bg-primary/[0.05] ring-1 ring-primary/40"
              : "border-border bg-card hover:border-border-strong hover:bg-muted/40",
            (disabled || submitting) && "cursor-not-allowed opacity-60 hover:bg-card"
          )}
        >
          <SelectionDot selected={isSelected} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">Card</span>
            <span className="mt-1 block truncate text-[12.5px] text-muted-foreground">
              {isTopup ? "One-time purchase. No recurring charges." : CARD_PAYMENT_OPTION.description}
            </span>
          </span>
          <PaymentLogos
            logos={CARD_PAYMENT_OPTION.logos}
            ariaLabel="Accepted card networks"
            size="sm"
            className="shrink-0"
          />
        </button>
        {disabled && cardDisabledReason && (
          <p className="mt-2 pl-1 text-xs leading-[1.5] text-muted-foreground">
            {cardDisabledReason}
          </p>
        )}
      </div>
    );
  }

  const mobileMoneyOptions = PAYMENT_METHOD_OPTIONS.filter((o) => o.category === "mobile_money");

  return (
    <DialogContent
      data-replay-block="true"
      className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl md:max-w-2xl lg:max-w-4xl"
    >
      <div className="px-6 pt-6 pb-4 sm:px-7 sm:pt-7">
        <DialogTitle className="text-lg leading-snug sm:text-xl">
          Choose a payment method
        </DialogTitle>
        <DialogDescription className="mt-2.5 text-[13px] leading-[1.6] sm:text-sm">
          Your {isTopup ? "top-up" : "plan"} and price stay attached to this checkout. You&apos;ll review and complete the
          payment on Bachs&apos;s secure hosted page.
        </DialogDescription>
      </div>

      {/* Scrollable body: stacked on small screens, summary + options side by side on wide ones */}
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-5 sm:px-7">
        <div className="grid gap-5 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-7">
          {/* Checkout summary */}
          <div className="rounded-xl border border-border bg-muted/40 px-4 py-4 lg:pr-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{summaryTitle}</p>
                <p className="mt-1 text-xs text-muted-foreground">{summarySubtitle}</p>
              </div>
              <p className="shrink-0 text-right">
                <span className="text-xl font-semibold tracking-tight tabular-nums">
                  {formatUsdCents(isTopup ? amountCents : monthlyEquivalent)}
                </span>
                {!isTopup && <span className="text-xs text-muted-foreground">/mo</span>}
                {!isTopup && cadence === "yearly" && (
                  <span className="mt-0.5 block text-[11.5px] text-muted-foreground tabular-nums">
                    {formatUsdCents(amountCents)}/yr
                  </span>
                )}
              </p>
            </div>
            <dl className="mt-4 space-y-2 border-t border-border pt-3.5 text-[13px]">
              {isTopup ? (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">Credits</dt>
                  <dd className="font-medium tabular-nums">{topupPack.credits}</dd>
                </div>
              ) : (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">Billing interval</dt>
                  <dd className="font-medium capitalize">{cadence}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted-foreground">Payment method</dt>
                <dd className={cn("font-medium", !option && "text-muted-foreground")}>
                  {option
                    ? option.category === "card"
                      ? "Card"
                      : `${option.label} mobile money`
                    : "Not selected yet"}
                </dd>
              </div>
            </dl>
            {option && option.category === "mobile_money" && (
              <p className="mt-3 text-xs leading-[1.5] text-muted-foreground">
                {isTopup ? (
                  "One-time mobile money payment. No renewal."
                ) : (
                  <>
                    One prepaid {cadence === "monthly" ? "month" : "year"} in your local currency. It
                    does not auto-renew — pay again when the period ends.
                  </>
                )}
              </p>
            )}
            <p className="mt-3 text-xs leading-[1.5] text-muted-foreground">
              Final price in {currency} is confirmed by Bachs before you pay.
            </p>
          </div>

          {/* Options */}
          <div className="min-w-0">
            <section aria-label="Card payment">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Card
              </h3>
              <div className="mt-2.5">{renderCardOption()}</div>
            </section>

            <section aria-label="Mobile money payment" className="mt-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Mobile money
                </h3>
                <span className="text-xs text-muted-foreground">
                  {isTopup ? "One-time payment · no renewal" : "One prepaid period · no auto-renewal"}
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 md:grid-cols-3">
                {mobileMoneyOptions.map((o) => (
                  <MarketOption
                    key={o.id}
                    option={o}
                    isSelected={selected === o.id}
                    disabled={!mobileMoneyEnabled}
                    submitting={submitting}
                    onSelect={() => select(o.id)}
                  />
                ))}
              </div>
              {!mobileMoneyEnabled && mobileMoneyDisabledReason && (
                <p className="mt-2.5 text-[13px] leading-[1.5] text-muted-foreground">
                  {mobileMoneyDisabledReason}
                </p>
              )}
            </section>

            {error && (
              <p
                role="alert"
                className="mt-5 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] text-destructive"
              >
                {error}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="border-t border-border bg-muted/30 px-6 py-4 sm:px-7 sm:py-5">
        <p className="flex items-start gap-2 text-xs leading-[1.5] text-muted-foreground">
          <Lock aria-hidden="true" className="mt-px size-4 shrink-0" />
          Payments are processed by Bachs on its hosted checkout. FlowMuse never sees or stores
          your card details or mobile money PIN.
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="ghost"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
            className="gap-2 text-muted-foreground"
          >
            <RotateCcw className="size-4" />
            {isTopup ? "Back to billing" : "Back to plans"}
          </Button>
          <Button
            type="button"
            disabled={!selected || submitting}
            onClick={continueToCheckout}
            className="min-w-[11rem] gap-2"
          >
            {submitting ? (
              <>
                <Spinner className="size-4" />
                Opening checkout…
              </>
            ) : (
              <>
                Continue
                <ArrowRight className="size-4" />
              </>
            )}
          </Button>
        </div>
      </div>
    </DialogContent>
  );
}

function SelectionDot({ selected }: { selected: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-4 shrink-0 place-items-center rounded-full border transition-colors",
        selected ? "border-primary bg-primary text-primary-foreground" : "border-border-strong"
      )}
    >
      {selected && <Check className="size-3" strokeWidth={3} />}
    </span>
  );
}

function MarketOption({
  option,
  isSelected,
  disabled,
  submitting,
  onSelect,
}: {
  option: PaymentMethodOption;
  isSelected: boolean;
  disabled: boolean;
  submitting: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      aria-label={`${option.label} mobile money — ${option.description}`}
      disabled={disabled || submitting}
      onClick={onSelect}
      className={cn(
        "flex min-h-[7.5rem] flex-col gap-2.5 rounded-xl border p-4 text-left transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
        isSelected
          ? "border-primary bg-primary/[0.05] ring-1 ring-primary/40"
          : "border-border bg-card hover:border-border-strong hover:bg-muted/40",
        (disabled || submitting) && "cursor-not-allowed opacity-60 hover:bg-card"
      )}
    >
      <span className="flex items-center justify-between gap-1.5">
        <span className="truncate text-[13.5px] font-medium">{option.label}</span>
        {isSelected && (
          <Check aria-hidden="true" className="size-4 shrink-0 text-primary" strokeWidth={3} />
        )}
      </span>
      <PaymentLogos
        logos={option.logos}
        ariaLabel={`${option.label} supported networks`}
        size="sm"
      />
      <span className="line-clamp-2 text-[12px] leading-[1.45] text-muted-foreground">
        {option.description}
      </span>
    </button>
  );
}
