"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const tabs = [
  { href: "/settings", label: "Account" },
  { href: "/settings/business", label: "Business & targeting" },
  { href: "/settings/notifications", label: "Notifications" },
  { href: "/settings/team", label: "Team" },
];

export function SettingsNav() {
  const pathname = usePathname();

  return (
    <div className="no-scrollbar -mx-1 flex overflow-x-auto px-1">
      <nav
        aria-label="Settings"
        className="inline-flex shrink-0 rounded-full border bg-muted/60 p-0.5"
      >
        {tabs.map(({ href, label }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "rounded-full px-3 py-1 text-[12.5px] whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground",
                active && "bg-card font-medium text-foreground shadow-sm shadow-black/[0.06]"
              )}
            >
              {label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
