"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const tabs = [
  { href: "/settings", label: "Account" },
  { href: "/settings/business", label: "Business & targeting" },
  { href: "/settings/notifications", label: "Notifications" },
  { href: "/settings/integrations", label: "Integrations" },
];

export function SettingsNav() {
  const pathname = usePathname();

  return (
    <div className="flex">
      <nav
        aria-label="Settings"
        className="inline-flex rounded-full border bg-muted/60 p-1"
      >
        {tabs.map(({ href, label }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "rounded-full px-4 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground",
                active &&
                  "bg-card font-medium text-foreground shadow-sm shadow-black/[0.06]"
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
