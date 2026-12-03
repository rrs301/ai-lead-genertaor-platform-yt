"use client";

import Link from "next/link";
import { ChevronDown, Globe, Sparkles, TrendingUp } from "lucide-react";
import { useLeadRun, type RunMode, type RunOptions } from "@/components/app/lead-run-provider";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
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

/** "Generate leads" button with Quick / Evergreen SEO / Deep choices. */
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
  if (usage?.runsRemaining === 0) {
    const reset = resetCountdown ? `Resets in ${resetCountdown}` : "Resets at midnight UTC";
    return (
      <div className={cn("flex flex-col items-start gap-1.5", className)}>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger render={<span tabIndex={0} aria-label={reset} />}>
              <Button
                size={size}
                disabled
                className="pointer-events-none h-10 gap-2 rounded-[10px] px-4"
              >
                {children}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{reset}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
        <p className="text-xs text-muted-foreground">
          {reset}
          {usage.plan === "free" && <> · <Link href="/billing" className="text-primary underline underline-offset-2">Upgrade</Link></>}
        </p>
      </div>
    );
  }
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
      <DropdownMenuContent align="end" className="w-80 p-1.5">
        <DropdownMenuItem onClick={() => onStart("quick")} className="items-start gap-3 p-2.5">
          <Globe className="mt-0.5 size-4 text-muted-foreground" />
          <span className="min-w-0">
            <span className="block font-medium">Quick search</span>
            <span className="block text-xs text-muted-foreground">Fresh buyer-intent posts from the last 30 days across your selected sources</span>
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onStart("quick", { evergreen: true })} className="items-start gap-3 p-2.5">
          <TrendingUp className="mt-0.5 size-4 text-brand-bright" />
          <span className="min-w-0">
            <span className="block font-medium">Evergreen SEO threads</span>
            <span className="block text-xs text-muted-foreground">Google-ranking Reddit, HN &amp; forum comparison threads that drive ongoing traffic</span>
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
