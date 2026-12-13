"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import {
  CalendarClock,
  ChevronDown,
  CreditCard,
  Inbox,
  LayoutDashboard,
  LogOut,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Settings,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useLeadRun } from "@/components/app/lead-run-provider";
import { Logo } from "@/components/app/brand";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { openFeedback } from "@/components/app/sentry-feedback";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/app/actions/auth";
import { BusinessSwitcher, type SwitcherBusiness } from "@/components/app/business-switcher";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const workspaceNav = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/leads", label: "Leads", icon: Users },
  { href: "/inbox", label: "Outreach inbox", icon: Inbox },
  { href: "/schedules", label: "Schedules", icon: CalendarClock },
];

const connectionsNav = [
  { href: "/apps", label: "Connected apps", icon: Plug },
];

const accountNav = [
  { href: "/billing", label: "Plans", icon: CreditCard },
  { href: "/settings", label: "Settings", icon: Settings },
];

const initialsOf = (user: { name: string | null; email: string }) => {
  const source = user.name?.trim() || user.email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return (parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "");
};

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppSidebar({
  user,
  businesses,
  activeBusinessId,
  feedbackEnabled = false,
}: {
  user: { name: string | null; email: string };
  businesses: SwitcherBusiness[];
  activeBusinessId: string | null;
  feedbackEnabled?: boolean;
}) {
  const pathname = usePathname();
  const { usage, resetCountdown } = useLeadRun();
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem("flowmuse-sidebar-collapsed") === "true";
  });
  const signOutForm = useRef<HTMLFormElement>(null);

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    window.localStorage.setItem("flowmuse-sidebar-collapsed", String(next));
  }

  const navLink = (href: string, label: string, Icon: typeof Inbox) => {
    const active = isActive(pathname, href);
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        aria-label={label}
        title={collapsed ? label : undefined}
        className={cn(
          "relative flex items-center gap-2.5 rounded-[9px] px-3 py-2 text-[14px] leading-5 transition-all duration-150",
          active
            ? "bg-surface-raised/90 font-medium text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_1px_2px_rgba(0,0,0,0.12)] ring-1 ring-border"
            : "text-muted-foreground hover:bg-sidebar-accent/75 hover:text-foreground",
          collapsed && "justify-center px-0"
        )}
      >
        {active && (
          <span className="absolute top-1/2 left-0 h-4 w-[2.5px] -translate-y-1/2 rounded-full bg-brand-bright" />
        )}
        <Icon className={cn("size-4 shrink-0", active ? "text-brand-bright" : "text-ink-tertiary")} strokeWidth={1.6} />
        {!collapsed && label}
      </Link>
    );
  };

  return (
    <>
      <nav
        aria-label="Main navigation"
        className="flex flex-wrap items-center gap-1 border-b border-border px-4 py-3 text-sm sm:px-6 md:hidden"
      >
        {[...connectionsNav, ...accountNav].map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(pathname, href) ? "page" : undefined}
            className={cn(
              "rounded-[8px] px-3 py-1.5 text-[13.5px] text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground",
              isActive(pathname, href) && "bg-brand/10 font-medium text-foreground"
            )}
          >
            {label}
          </Link>
        ))}
        {feedbackEnabled && (
          <button
            type="button"
            onClick={() => void openFeedback()}
            className="rounded-[8px] px-3 py-1.5 text-[13.5px] text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
          >
            Feedback
          </button>
        )}
        <ThemeToggle className="ml-auto" />
      </nav>

      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-sidebar-border bg-sidebar px-3 py-4 transition-[width] duration-200 md:flex",
          collapsed ? "w-[4.75rem]" : "w-[17rem]"
        )}
      >
        <div className={cn("mb-5 flex items-center px-1", collapsed ? "flex-col gap-2" : "justify-between")}>
          <Logo compact={collapsed} />
          <div className={cn("flex items-center", collapsed ? "flex-col" : "gap-0.5")}>
            <ThemeToggle className="text-ink-tertiary" />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-ink-tertiary"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-expanded={!collapsed}
              onClick={toggleCollapsed}
            >
              {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
            </Button>
          </div>
        </div>

        <div className="pb-5">
          <BusinessSwitcher businesses={businesses} activeId={activeBusinessId} collapsed={collapsed} />
        </div>

        <p
          className={cn(
            "mb-1.5 px-3 text-[11px] font-medium tracking-[0.14em] text-ink-tertiary uppercase",
            collapsed && "sr-only"
          )}
        >
          Workspace
        </p>
        <nav aria-label="Workspace" className="flex flex-col gap-0.5">
          {workspaceNav.map(({ href, label, icon }) => navLink(href, label, icon))}
        </nav>

        <p
          className={cn(
            "mt-6 mb-1.5 px-3 text-[11px] font-medium tracking-[0.14em] text-ink-tertiary uppercase",
            collapsed && "sr-only"
          )}
        >
          Connections
        </p>
        <nav aria-label="Connections" className="flex flex-col gap-0.5">
          {connectionsNav.map(({ href, label, icon }) => navLink(href, label, icon))}
        </nav>

        <p
          className={cn(
            "mt-6 mb-1.5 px-3 text-[11px] font-medium tracking-[0.14em] text-ink-tertiary uppercase",
            collapsed && "sr-only"
          )}
        >
          Account
        </p>
        <nav aria-label="Account" className="flex flex-col gap-0.5">
          {accountNav.map(({ href, label, icon }) => navLink(href, label, icon))}
          {feedbackEnabled && (
            <button
              type="button"
              onClick={() => void openFeedback()}
              aria-label="Send feedback"
              title={collapsed ? "Feedback" : undefined}
              className={cn(
                "relative flex items-center gap-2.5 rounded-[9px] px-3 py-2 text-left text-[14px] leading-5 text-muted-foreground transition-all duration-150 hover:bg-sidebar-accent/75 hover:text-foreground",
                collapsed && "justify-center px-0"
              )}
            >
              <MessageSquarePlus className="size-4 shrink-0 text-ink-tertiary" strokeWidth={1.6} />
              {!collapsed && "Feedback"}
            </button>
          )}
        </nav>

        <div className="mt-auto space-y-2 pt-6">
          {usage && (
            <Link
              href="/billing"
              title={collapsed ? `${usage.planName} plan` : undefined}
              aria-label={`${usage.planName} plan, ${usage.creditsRemaining} credits remaining`}
              className={cn(
                "block rounded-[12px] border border-border bg-card/85 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-colors duration-150 hover:border-border-strong hover:bg-surface-raised",
                (usage.subscriptionState === "past_due" || usage.subscriptionState === "payment_failed") &&
                  "border-destructive/50 bg-destructive/[0.04]",
                collapsed && "px-1.5 py-2"
              )}
            >
              {!collapsed ? (
                <>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[13px] font-medium text-foreground">
                      {usage.planName}
                      {usage.subscriptionState === "trialing" ? " Trial" : ""}
                    </span>
                    <span className="text-[12px] tabular-nums text-muted-foreground">
                      {usage.creditsRemaining} credits left
                    </span>
                  </div>
                  <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-secondary">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-brand to-brand-bright transition-[width] duration-500"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (usage.monthlyRemaining / Math.max(1, usage.monthlyLimit)) * 100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className="text-[11.5px] text-ink-tertiary">
                      {usage.subscriptionState === "past_due" || usage.subscriptionState === "payment_failed"
                        ? "Payment overdue"
                        : usage.purchasedRemaining > 0
                          ? `${usage.monthlyRemaining} mo · ${usage.purchasedRemaining} top-up`
                          : resetCountdown
                            ? `Resets in ${resetCountdown}`
                            : "Monthly cycle"}
                    </span>
                    {(usage.plan === "free" || usage.subscriptionState === "trialing") && (
                      <span className="rounded-md bg-brand/15 px-1.5 py-0.5 text-[11px] font-medium text-brand-ink ring-1 ring-brand/25 dark:text-brand-bright">
                        Upgrade
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <span className="mx-auto block size-1.5 rounded-full bg-brand" aria-hidden />
              )}
            </Link>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                "flex w-full items-center gap-2.5 rounded-[10px] px-1 py-1.5 text-left outline-none transition-colors duration-150 hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring",
                collapsed && "justify-center"
              )}
              aria-label="Account menu"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand/10 text-[11px] font-semibold text-brand uppercase ring-1 ring-inset ring-brand/20">
                {initialsOf(user)}
              </span>
              {!collapsed && (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium">{user.name ?? user.email.split("@")[0]}</span>
                    <span className="block truncate text-[12px] text-ink-tertiary">{user.email}</span>
                  </span>
                  <ChevronDown className="size-3.5 shrink-0 text-ink-tertiary" />
                </>
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top" sideOffset={8} className="w-60">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="truncate">{user.email}</DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem render={<Link href="/settings" />} className="gap-2">
                <Settings className="size-3.5 text-ink-tertiary" strokeWidth={1.5} /> Account settings
              </DropdownMenuItem>
              <DropdownMenuItem render={<Link href="/billing" />} className="gap-2">
                <CreditCard className="size-3.5 text-ink-tertiary" strokeWidth={1.5} /> Plan & billing
              </DropdownMenuItem>
              {feedbackEnabled && (
                <DropdownMenuItem className="gap-2" onClick={() => void openFeedback()}>
                  <MessageSquarePlus className="size-3.5 text-ink-tertiary" strokeWidth={1.5} /> Send feedback
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="gap-2"
                onClick={() => signOutForm.current?.requestSubmit()}
              >
                <LogOut className="size-3.5 text-ink-tertiary" strokeWidth={1.5} /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <form ref={signOutForm} action={signOutAction} className="hidden" />
        </div>
      </aside>
    </>
  );
}
