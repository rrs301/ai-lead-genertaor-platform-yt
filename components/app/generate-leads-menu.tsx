"use client";

import Link from "next/link";
import { ChevronDown, Globe, Lock, Sparkles, TrendingUp, MonitorSmartphone } from "lucide-react";
import { useLeadRun, type RunMode, type RunOptions } from "@/components/app/lead-run-provider";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { CREDIT_COSTS, DEEP_SEARCH_ENABLED, topupPackRangeLabel } from "@/lib/plans-config";
import { cn } from "@/lib/utils";

export function LeadsPageGenerate() {
  const { active, starting, startError, startRun } = useLeadRun();
  const busy = active || starting;
  return (
    <div className="space-y-2">
      <GenerateLeadsMenu onStart={startRun} disabled={busy}>
        {busy ? <Spinner /> : <Sparkles />}
        {starting ? "Starting agent…" : active ? "Agent running…" : "Generate leads"}
      </GenerateLeadsMenu>
      {startError && <p role="alert" className="text-sm text-destructive">{startError}</p>}
    </div>
  );
}

/** "Generate leads" button with transparent credit cost before execution. */
export function GenerateLeadsMenu({
  onStart,
  disabled,
  size = "lg",
  className,
  children,
}: {
  onStart: (mode: RunMode, options?: RunOptions) => void;
  disabled: boolean;
  size?: "default" | "lg";
  className?: string;
  children: React.ReactNode;
}) {
  const { usage, resetCountdown } = useLeadRun();
  const available = usage?.creditsRemaining ?? 0;

  if (usage && available < CREDIT_COSTS.quick) {
    const reset = resetCountdown ? `Resets in ${resetCountdown}` : "Resets next billing cycle";
    return (
      <div className={cn("flex flex-col items-start gap-1.5", className)}>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger render={<span tabIndex={0} aria-label="No search credits remaining" />}>
              <Button
                size={size}
                disabled
                className="pointer-events-none h-10 gap-2 rounded-[10px] px-4"
              >
                {children}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              You&apos;ve used all your search credits. {reset}.
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
        <p className="text-xs text-muted-foreground">
          0 credits left ({reset}) ·{" "}
          <Link href="/billing" className="text-primary underline underline-offset-2">
            Upgrade or buy credits ({topupPackRangeLabel()})
          </Link>
        </p>
      </div>
    );
  }

  const canDeep = usage?.features.deepSearch && !usage.paidFeaturesRestricted;
  const hasEnoughForDeep = available >= CREDIT_COSTS.deep;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            size={size}
            disabled={disabled}
            className={cn(
              "h-10 gap-2 rounded-[10px] bg-primary px-4 text-[13.5px] font-medium text-primary-foreground shadow-[0_1px_2px_rgba(0,0,0,0.3),0_8px_24px_-10px_color-mix(in_srgb,var(--brand)_45%,transparent)] hover:bg-primary/90",
              className
            )}
          />
        }
      >
        {children}
        <ChevronDown className="size-4 opacity-70" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-84 p-1.5">
        <DropdownMenuItem onClick={() => onStart("quick")} className="items-start gap-3 p-2.5">
          <Globe className="mt-0.5 size-4 text-muted-foreground" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center justify-between gap-2 font-medium">
              <span>Quick search</span>
              <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                {CREDIT_COSTS.quick} credit
              </span>
            </span>
            <span className="block text-xs text-muted-foreground">
              Fresh buyer-intent posts from the last 30 days across selected sources
            </span>
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onStart("quick", { evergreen: true })} className="items-start gap-3 p-2.5">
          <TrendingUp className="mt-0.5 size-4 text-brand-bright" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center justify-between gap-2 font-medium">
              <span>Evergreen SEO threads</span>
              <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                {CREDIT_COSTS.quick} credit
              </span>
            </span>
            <span className="block text-xs text-muted-foreground">
              Google-ranking Reddit, HN &amp; forum comparison threads
            </span>
          </span>
        </DropdownMenuItem>
        {!DEEP_SEARCH_ENABLED ? (
          <DropdownMenuItem disabled className="items-start gap-3 p-2.5 opacity-70">
            <MonitorSmartphone className="mt-0.5 size-4 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2 font-medium text-muted-foreground">
                <span>Deep search</span>
                <span className="rounded-full bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wide">
                  Coming Soon
                </span>
              </span>
              <span className="block text-xs text-muted-foreground">
                Public web + cloud browser session across connected social accounts — coming soon. Quick search is available now.
              </span>
            </span>
          </DropdownMenuItem>
        ) : canDeep && hasEnoughForDeep ? (
          <DropdownMenuItem onClick={() => onStart("deep")} className="items-start gap-3 p-2.5">
            <MonitorSmartphone className="mt-0.5 size-4 text-brand-bright" />
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2 font-medium">
                <span>Deep search</span>
                <span className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] text-brand-ink">
                  {CREDIT_COSTS.deep} credits
                </span>
              </span>
              <span className="block text-xs text-muted-foreground">
                Public web + cloud browser session across connected social accounts
              </span>
            </span>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem render={<Link href="/billing" />} className="items-start gap-3 p-2.5">
            <Lock className="mt-0.5 size-4 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2 font-medium text-muted-foreground">
                <span>Deep search</span>
                <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px]">
                  {CREDIT_COSTS.deep} credits
                </span>
              </span>
              <span className="block text-xs text-muted-foreground">
                {!canDeep
                  ? "Upgrade to Starter or higher to unlock Deep search."
                  : `Requires ${CREDIT_COSTS.deep} credits (${available} available).`}
              </span>
            </span>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
