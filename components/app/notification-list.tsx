"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Bell, Check, CheckCheck, CircleAlert, CreditCard, Mail, RotateCw, Sparkles } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { Button } from "@/components/ui/button";
import { notificationAction } from "@/app/actions/notifications";
import type { listNotifications } from "@/lib/notifications";

type Rows = Awaited<ReturnType<typeof listNotifications>>;

const iconFor: Record<string, typeof Bell> = {
  lead: Sparkles,
  run_succeeded: Check,
  run_failed: CircleAlert,
  schedule_issue: CircleAlert,
  follow_up: Mail,
  billing_payment_failed: CreditCard,
  billing_payment_received: CreditCard,
};

export function NotificationList({ rows }: { rows: Rows }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const unread = rows.filter((row) => !row.notification.readAt).length;

  function runAction(payload: Parameters<typeof notificationAction>[0]) {
    setError(null);
    startTransition(async () => {
      const result = await notificationAction(payload);
      if ("error" in result) setError(result.error ?? "Could not complete that notification action.");
      else { window.dispatchEvent(new Event("flowmuse:notifications-changed")); router.refresh(); }
    });
  }

  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-sm shadow-black/[0.025]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 sm:px-6">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="grid size-7 place-items-center rounded-lg bg-secondary text-foreground"><Bell className="size-3.5" /></span>
          {unread ? `${unread} unread` : "You’re all caught up"}
        </div>
        {unread > 0 && <Button variant="ghost" size="sm" disabled={pending} onClick={() => runAction({ type: "read-all" })}><CheckCheck /> Mark all read</Button>}
      </div>
      {error && <p role="alert" className="border-b bg-destructive/5 px-6 py-3 text-sm text-destructive">{error}</p>}
      {rows.length ? <ul className="divide-y divide-border/70">
        {rows.map(({ notification: item, emailStatus, emailError }) => {
          const Icon = iconFor[item.kind] ?? Bell;
          return (
            <li key={item.id} className={`group flex gap-4 px-5 py-5 transition-colors hover:bg-muted/35 sm:px-6 ${!item.readAt ? "bg-primary/[0.025]" : ""}`}>
              <span className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl border ${!item.readAt ? "border-primary/20 bg-primary/8 text-primary" : "border-border bg-background text-muted-foreground"}`}><Icon className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Link href={item.href} onClick={(event) => {
                    if (item.readAt) return;
                    event.preventDefault();
                    setError(null);
                    startTransition(async () => {
                      const result = await notificationAction({ type: "read", id: item.id });
                      if ("error" in result) setError(result.error ?? "Could not mark that alert as read.");
                      else {
                        window.dispatchEvent(new Event("flowmuse:notifications-changed"));
                        router.push(item.href);
                        router.refresh();
                      }
                    });
                  }} className="font-medium tracking-[-0.01em] hover:text-primary">{item.title}</Link>
                  {!item.readAt && <span className="size-1.5 rounded-full bg-primary" aria-label="Unread" />}
                  <time className="ml-auto text-xs text-muted-foreground" dateTime={item.createdAt.toISOString()}>{formatDistanceToNow(item.createdAt, { addSuffix: true })}</time>
                </div>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{item.body}</p>
                {emailStatus && <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1"><Mail className="size-3" /> Email {emailStatus === "sent" ? "sent" : emailStatus === "failed" ? "not delivered" : "queued"}</span>
                  {emailStatus === "failed" && <>
                    {emailError && <span className="max-w-sm truncate" title={emailError}>{emailError}</span>}
                    <Button size="xs" variant="outline" disabled={pending} onClick={() => runAction({ type: "retry-email", id: item.id })}><RotateCw /> Retry</Button>
                  </>}
                </div>}
              </div>
              {!item.readAt && <Button className="mt-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100" size="icon-sm" variant="ghost" aria-label="Mark as read" disabled={pending} onClick={() => runAction({ type: "read", id: item.id })}><Check className="size-4" /></Button>}
            </li>
          );
        })}
      </ul> : <div className="grid min-h-64 place-items-center px-6 py-14 text-center">
        <div><span className="mx-auto grid size-11 place-items-center rounded-2xl border bg-background text-muted-foreground"><Bell className="size-5" /></span><p className="mt-4 font-medium">Nothing to catch up on</p><p className="mt-1 text-sm text-muted-foreground">Flowmuse will bring new buyer signals and search updates here.</p></div>
      </div>}
    </div>
  );
}
