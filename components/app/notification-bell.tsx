"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { cn } from "@/lib/utils";

export function NotificationBell({ compact = false }: { compact?: boolean }) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      try {
        const response = await fetch("/api/notifications/unread-count", { cache: "no-store" });
        if (response.ok && alive) setCount(Number((await response.json()).count ?? 0));
      } catch { /* Keep the last known count while offline. */ }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    const changed = () => void refresh();
    window.addEventListener("flowmuse:notifications-changed", changed);
    return () => { alive = false; window.clearInterval(timer); window.removeEventListener("flowmuse:notifications-changed", changed); };
  }, []);

  return (
    <Link
      href="/notifications"
      aria-label={count ? `Notifications, ${count} unread` : "Notifications"}
      title={compact ? (count ? `${count} unread notifications` : "Notifications") : undefined}
      className={cn(
        "relative inline-flex size-10 items-center justify-center rounded-[10px] border border-border bg-card text-muted-foreground shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] transition-colors duration-150 hover:border-border-strong hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        compact && "size-8 rounded-lg",
      )}
    >
      <Bell className="size-4" />
      {count > 0 && <span className="absolute -right-1 -top-1 grid min-w-4 place-items-center rounded-full border-2 border-background bg-primary px-1 text-[9px] font-semibold leading-3 text-primary-foreground">{count > 99 ? "99+" : count}</span>}
    </Link>
  );
}
