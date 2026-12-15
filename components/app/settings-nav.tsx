"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  Bell,
  Building2,
  CreditCard,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

type SettingsTab = {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
};

const tabs: SettingsTab[] = [
  {
    href: "/settings",
    label: "Account",
    description: "Profile, sign-in and security",
    icon: UserRound,
  },
  {
    href: "/settings/business",
    label: "Business & targeting",
    description: "Keywords, competitors and buyer signals",
    icon: Building2,
  },
  {
    href: "/settings/notifications",
    label: "Notifications",
    description: "Alerts, email digests and webhooks",
    icon: Bell,
  },
  {
    href: "/settings/team",
    label: "Team",
    description: "Workspaces, members and seats",
    icon: Users,
  },
];

function isActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  return href === "/settings" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

export function SettingsNav() {
  const pathname = usePathname();

  return (
    <div className="min-w-0">
      {/* Mobile / tablet: horizontally scrollable pills */}
      <div className="no-scrollbar -mx-1 flex overflow-x-auto px-1 lg:hidden">
        <nav aria-label="Settings" className="inline-flex shrink-0 rounded-full border bg-muted/60 p-0.5">
          {tabs.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground",
                  active && "bg-card font-medium text-foreground shadow-sm shadow-black/[0.06]",
                )}
              >
                <Icon aria-hidden="true" className="size-3.5" />
                {label}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Desktop: sticky rail */}
      <div className="hidden lg:sticky lg:top-6 lg:block">
        <nav
          aria-label="Settings"
          className="space-y-0.5 rounded-xl border border-border bg-card p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
        >
          {tabs.map(({ href, label, description, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                  active
                    ? "bg-secondary text-foreground"
                    : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
                )}
              >
                <Icon
                  aria-hidden="true"
                  className={cn("mt-0.5 size-4 shrink-0", active ? "text-primary" : "text-muted-foreground/80")}
                />
                <span className="min-w-0">
                  <span className={cn("block text-[13px] leading-5", active ? "font-medium" : "font-normal")}>
                    {label}
                  </span>
                  <span className="block text-[11.5px] leading-4 text-muted-foreground">{description}</span>
                </span>
              </Link>
            );
          })}
        </nav>

        <Link
          href="/billing"
          className="group mt-3 flex items-start gap-3 rounded-xl border border-border bg-card px-4 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg border border-border bg-surface-raised text-muted-foreground">
            <CreditCard aria-hidden="true" className="size-3.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-medium text-foreground">Billing &amp; plans</span>
            <span className="mt-0.5 block text-[11.5px] leading-4 text-muted-foreground">
              Subscription, search credits and invoices.
            </span>
          </span>
          <ArrowUpRight
            aria-hidden="true"
            className="mt-1 size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
          />
        </Link>
      </div>
    </div>
  );
}
