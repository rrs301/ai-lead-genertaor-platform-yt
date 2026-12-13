"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Download, Mail } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { PlatformIcon, ScoreBadge, platformMeta } from "@/components/app/brand";
import { useLeadRun } from "@/components/app/lead-run-provider";
import { toast } from "@/components/ui/toast";
import { bulkUpdateLeadLifecycleAction } from "@/app/actions/leads";
import type { Lead } from "@/db/schema";
import { cn } from "@/lib/utils";

const lifecycleLabel: Record<string, string> = {
  new: "New",
  drafted: "Drafted",
  contacted: "Contacted",
  replied: "Replied",
  won: "Won",
  not_a_fit: "Not a fit",
};

const lifecycleTone: Record<string, string> = {
  new: "text-muted-foreground bg-secondary",
  drafted: "text-violet-700 bg-violet-500/10 dark:text-violet-300",
  contacted: "text-chart-2 bg-chart-2/10",
  replied: "text-primary bg-primary/10",
  won: "text-emerald-700 bg-emerald-500/10 dark:text-emerald-300",
  not_a_fit: "text-muted-foreground bg-secondary",
};

const bulkActions: { status: string; label: string }[] = [
  { status: "contacted", label: "Contacted" },
  { status: "replied", label: "Replied" },
  { status: "won", label: "Won" },
];

const displayName = (lead: Lead) => lead.personName || lead.username || lead.company || "Anonymous";

/** "Today", "Yesterday", "3d ago", then a short date. Always relative to discovery. */
function freshnessLabel(date: Date | string) {
  const value = new Date(date);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  if (value >= startOfToday) return "Today";
  const days = Math.floor((startOfToday.getTime() - value.getTime()) / 86_400_000);
  if (days <= 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return value.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function LeadsList({ leads }: { leads: Lead[] }) {
  const router = useRouter();
  const { dataVersion } = useLeadRun();
  const [rawSelected, setRawSelected] = useState<Set<string>>(new Set());
  const [pending, startTransition] = useTransition();
  const [confirmArchive, setConfirmArchive] = useState(false);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const ids = useMemo(() => leads.map((lead) => lead.id), [leads]);
  // Selections only apply to rows on this page — prune stale ids during render
  // instead of in an effect, so a page change can never act on a hidden lead.
  const visibleSelection = useMemo(() => {
    const live = new Set([...rawSelected].filter((id) => ids.includes(id)));
    return live.size === rawSelected.size ? rawSelected : live;
  }, [rawSelected, ids]);
  const selected = visibleSelection;
  const allSelected = leads.length > 0 && selected.size === leads.length;
  const someSelected = selected.size > 0 && !allSelected;

  // New leads arrive while a run is going — refresh the server-rendered list.
  useEffect(() => {
    if (dataVersion) router.refresh();
  }, [dataVersion, router]);

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected;
  }, [someSelected]);

  const toggle = (id: string) => {
    setRawSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setRawSelected(allSelected ? new Set() : new Set(ids));
  };

  const runBulk = (status: string) => {
    const chosen = [...selected];
    startTransition(async () => {
      const result = await bulkUpdateLeadLifecycleAction(chosen, status);
      if ("error" in result) {
        toast.add({ type: "error", title: "Bulk update failed", description: result.error });
        return;
      }
      toast.add({
        title: status === "not_a_fit" ? `${result.updated} lead${result.updated === 1 ? "" : "s"} archived` : "Status updated",
        description: status === "not_a_fit" ? undefined : `${result.updated} lead${result.updated === 1 ? "" : "s"} marked ${lifecycleLabel[status].toLowerCase()}.`,
      });
      setRawSelected(new Set());
      setConfirmArchive(false);
      router.refresh();
    });
  };

  return (
    <>
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b bg-surface-raised px-4 py-2 text-[12.5px]">
          <span className="font-medium tabular-nums">{selected.size} selected</span>
          <span className="hidden h-3.5 w-px bg-border sm:block" aria-hidden="true" />
          {confirmArchive ? (
            <>
              <span className="text-muted-foreground">Archive {selected.size} lead{selected.size === 1 ? "" : "s"}?</span>
              <Button size="xs" variant="destructive" disabled={pending} onClick={() => runBulk("not_a_fit")}>
                Archive
              </Button>
              <Button size="xs" variant="ghost" onClick={() => setConfirmArchive(false)}>
                Cancel
              </Button>
            </>
          ) : (
            <>
              {bulkActions.map((action) => (
                <Button key={action.status} size="xs" variant="outline" disabled={pending} onClick={() => runBulk(action.status)}>
                  {action.label}
                </Button>
              ))}
              <Button size="xs" variant="outline" disabled={pending} onClick={() => setConfirmArchive(true)}>
                Archive
              </Button>
              <a
                href={`/api/leads/export?ids=${[...selected].join(",")}`}
                className={cn(buttonVariants({ variant: "outline", size: "xs" }), "gap-1")}
              >
                <Download className="size-3" /> Export
              </a>
            </>
          )}
          <Button size="xs" variant="ghost" className="ml-auto text-muted-foreground" onClick={() => setRawSelected(new Set())}>
            Clear
          </Button>
        </div>
      )}

      {/* Desktop table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[860px] text-[13px]">
          <thead>
            <tr className="border-b text-left text-[11px] tracking-[0.06em] text-ink-tertiary uppercase">
              <th className="w-10 px-3 py-2.5">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label="Select all leads on this page"
                  className="size-3.5 cursor-pointer accent-primary align-middle"
                />
              </th>
              <th className="px-3 py-2.5 font-medium">Lead</th>
              <th className="px-3 py-2.5 font-medium">Why picked</th>
              <th className="w-[104px] px-3 py-2.5 font-medium">Fit</th>
              <th className="w-[132px] px-3 py-2.5 font-medium">Outreach</th>
              <th className="w-[92px] px-3 py-2.5 font-medium">Found</th>
              <th className="w-9 px-2 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {leads.map((lead) => {
              const checked = selected.has(lead.id);
              return (
                <tr
                  key={lead.id}
                  onClick={() => router.push(`/inbox?lead=${lead.id}`)}
                  className={cn(
                    "group cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-surface-raised/70",
                    checked && "bg-brand/[0.045]"
                  )}
                >
                  <td className="px-3 py-2.5 align-middle" onClick={(event) => event.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(lead.id)}
                      aria-label={`Select ${displayName(lead)}`}
                      className="size-3.5 cursor-pointer accent-primary align-middle"
                    />
                  </td>
                  <td className="max-w-[260px] px-3 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <PlatformIcon platform={lead.platform} />
                      <div className="min-w-0">
                        <Link
                          href={`/inbox?lead=${lead.id}`}
                          onClick={(event) => event.stopPropagation()}
                          className="block max-w-[180px] truncate text-left font-medium hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {displayName(lead)}
                        </Link>
                        <p className="max-w-[210px] truncate text-[11.5px] text-ink-tertiary">
                          {[platformMeta[lead.platform]?.label, lead.role, lead.company].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="min-w-[220px] max-w-[380px] px-3 py-2.5">
                    <p className="line-clamp-2 leading-5 text-muted-foreground">{lead.reason}</p>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <ScoreBadge score={lead.score} />
                    <p className="mt-1 text-[10.5px] text-ink-tertiary tabular-nums">
                      intent {lead.intentScore} · fit {lead.fitScore}
                    </p>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className={cn("rounded-md px-1.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap", lifecycleTone[lead.outreachStatus] ?? lifecycleTone.new)}>
                        {lifecycleLabel[lead.outreachStatus] ?? "New"}
                      </span>
                      {lead.isEvergreen && (
                        <span className="rounded-md border border-brand/30 bg-brand/10 px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap text-brand-bright">
                          Evergreen
                        </span>
                      )}
                      {lead.email && <Mail className="size-3 text-ink-tertiary" aria-label="Has email" />}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-[12px] text-muted-foreground">
                    <time dateTime={new Date(lead.createdAt).toISOString()} title={new Date(lead.createdAt).toLocaleString()}>
                      {freshnessLabel(lead.createdAt)}
                    </time>
                  </td>
                  <td className="px-2 py-2.5">
                    <a
                      href={lead.postUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(event) => event.stopPropagation()}
                      aria-label={`Open original post from ${platformMeta[lead.platform]?.label}`}
                      className="inline-grid size-6 place-items-center rounded-md text-ink-tertiary opacity-0 transition-opacity group-hover:opacity-100 hover:bg-secondary hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <ArrowUpRight className="size-3.5" />
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <ul className="divide-y md:hidden">
        {leads.map((lead) => {
          const checked = selected.has(lead.id);
          return (
            <li key={lead.id} className={cn("flex gap-2.5 px-4 py-3", checked && "bg-brand/[0.045]")}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(lead.id)}
                aria-label={`Select ${displayName(lead)}`}
                className="mt-1 size-3.5 shrink-0 cursor-pointer accent-primary"
              />
              <Link href={`/inbox?lead=${lead.id}`} className="min-w-0 flex-1 text-left">
                <div className="flex items-start gap-2.5">
                  <PlatformIcon platform={lead.platform} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[14px] font-medium">{displayName(lead)}</span>
                      <ScoreBadge score={lead.score} />
                    </div>
                    <p className="mt-0.5 truncate text-[11.5px] text-ink-tertiary">
                      {[platformMeta[lead.platform]?.label, lead.role, lead.company].filter(Boolean).join(" · ")}
                    </p>
                    <p className="mt-1 line-clamp-2 text-[12.5px] leading-5 text-muted-foreground">{lead.reason}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className={cn("rounded-md px-1.5 py-0.5 font-medium", lifecycleTone[lead.outreachStatus] ?? lifecycleTone.new)}>
                        {lifecycleLabel[lead.outreachStatus] ?? "New"}
                      </span>
                      {lead.isEvergreen && (
                        <span className="rounded-md border border-brand/30 bg-brand/10 px-1.5 py-0.5 font-medium text-brand-bright">Evergreen</span>
                      )}
                      <span className="text-ink-tertiary">Found {freshnessLabel(lead.createdAt)}</span>
                    </div>
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
