"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2, Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type LeadFilterState = {
  q?: string;
  platform?: string;
  tier?: string;
  stage?: string;
  email?: boolean;
  evergreen?: boolean;
  freshness?: string;
};

const tierOptions = [
  { value: "hot", label: "Hot (80+)" },
  { value: "warm", label: "Warm (60–79)" },
  { value: "cool", label: "Cool (<60)" },
];

const stageOptions = [
  { value: "new", label: "New" },
  { value: "drafted", label: "Drafted" },
  { value: "contacted", label: "Contacted" },
  { value: "replied", label: "Replied" },
  { value: "won", label: "Won" },
  { value: "not_a_fit", label: "Not a fit" },
];

const freshnessOptions = [
  { value: "today", label: "Found today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];

const selectClass =
  "h-9 w-full rounded-lg border border-input bg-background px-2.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:min-w-[135px]";

/**
 * Search + filters for the leads list. State lives in the URL so filters survive
 * navigation, refresh and export; typing debounces into a client-side replace
 * instead of a full page load.
 */
export function LeadsFilters({
  initial,
  platforms,
  total,
}: {
  initial: LeadFilterState;
  platforms: { value: string; label: string }[];
  total: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(initial.q ?? "");
  const [showFilters, setShowFilters] = useState(false);
  const lastPushed = useRef(initial.q ?? "");

  // Keep the field in sync when a chip, a link or the browser back button changes ?q.
  useEffect(() => {
    if ((initial.q ?? "") !== lastPushed.current) {
      lastPushed.current = initial.q ?? "";
      setQuery(initial.q ?? "");
    }
  }, [initial.q]);

  const navigate = (next: Partial<LeadFilterState>) => {
    const merged: LeadFilterState = { ...initial, ...next };
    const params = new URLSearchParams();
    if (merged.q) params.set("q", merged.q);
    if (merged.platform) params.set("platform", merged.platform);
    if (merged.tier) params.set("tier", merged.tier);
    if (merged.stage) params.set("stage", merged.stage);
    if (merged.email) params.set("email", "1");
    if (merged.evergreen) params.set("evergreen", "1");
    if (merged.freshness) params.set("freshness", merged.freshness);
    const qs = params.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };

  useEffect(() => {
    const value = query.trim();
    if (value === (initial.q ?? "")) return;
    const timer = setTimeout(() => {
      lastPushed.current = value;
      navigate({ q: value || undefined });
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- navigate reads the current filter state
  }, [query]);

  const chips: { key: keyof LeadFilterState; label: string }[] = [];
  if (initial.platform) chips.push({ key: "platform", label: platforms.find((p) => p.value === initial.platform)?.label ?? initial.platform });
  if (initial.tier) chips.push({ key: "tier", label: tierOptions.find((t) => t.value === initial.tier)?.label ?? initial.tier });
  if (initial.stage) chips.push({ key: "stage", label: stageOptions.find((s) => s.value === initial.stage)?.label ?? initial.stage });
  if (initial.freshness) chips.push({ key: "freshness", label: freshnessOptions.find((f) => f.value === initial.freshness)?.label ?? initial.freshness });
  if (initial.email) chips.push({ key: "email", label: "Has email" });
  if (initial.evergreen) chips.push({ key: "evergreen", label: "Evergreen only" });

  const hasFilters = chips.length > 0 || !!initial.q;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <form
          className="relative min-w-0 flex-1 basis-full sm:basis-auto"
          onSubmit={(event) => {
            event.preventDefault();
            lastPushed.current = query.trim();
            navigate({ q: query.trim() || undefined });
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-tertiary" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name, company, reason, excerpt or email…"
            className="h-9 w-full pr-9 pl-9"
            aria-label="Search leads"
          />
          {pending && (
            <Loader2 className="absolute top-1/2 right-3 size-3.5 -translate-y-1/2 animate-spin text-ink-tertiary" aria-hidden="true" />
          )}
        </form>

        <Button
          type="button"
          variant={showFilters || chips.length ? "secondary" : "outline"}
          size="lg"
          className="gap-1.5"
          aria-expanded={showFilters}
          onClick={() => setShowFilters((value) => !value)}
        >
          <SlidersHorizontal className="size-3.5" />
          Filters
          {chips.length > 0 && (
            <span className="rounded-full bg-primary/15 px-1.5 text-[11px] font-semibold text-primary tabular-nums">{chips.length}</span>
          )}
        </Button>
      </div>

      {showFilters && (
        <div className="grid gap-2 rounded-xl border bg-card p-3 sm:flex sm:flex-wrap sm:items-center">
          <select
            value={initial.platform ?? ""}
            aria-label="Filter by source platform"
            className={selectClass}
            onChange={(event) => navigate({ platform: event.target.value || undefined })}
          >
            <option value="">All sources</option>
            {platforms.map((platform) => (
              <option key={platform.value} value={platform.value}>
                {platform.label}
              </option>
            ))}
          </select>
          <select
            value={initial.tier ?? ""}
            aria-label="Filter by fit score"
            className={selectClass}
            onChange={(event) => navigate({ tier: event.target.value || undefined })}
          >
            <option value="">All scores</option>
            {tierOptions.map((tier) => (
              <option key={tier.value} value={tier.value}>
                {tier.label}
              </option>
            ))}
          </select>
          <select
            value={initial.stage ?? ""}
            aria-label="Filter by outreach status"
            className={selectClass}
            onChange={(event) => navigate({ stage: event.target.value || undefined })}
          >
            <option value="">All outreach statuses</option>
            {stageOptions.map((stage) => (
              <option key={stage.value} value={stage.value}>
                {stage.label}
              </option>
            ))}
          </select>
          <select
            value={initial.freshness ?? ""}
            aria-label="Filter by discovery date"
            className={selectClass}
            onChange={(event) => navigate({ freshness: event.target.value || undefined })}
          >
            <option value="">Any discovery date</option>
            {freshnessOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <label className={cn("inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-input px-2.5 text-xs font-medium whitespace-nowrap", initial.email ? "bg-secondary" : "")}>
            <input
              type="checkbox"
              checked={!!initial.email}
              onChange={(event) => navigate({ email: event.target.checked || undefined })}
              className="accent-primary"
            />
            Has email
          </label>
          <label className={cn("inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-input px-2.5 text-xs font-medium whitespace-nowrap", initial.evergreen ? "bg-secondary" : "")}>
            <input
              type="checkbox"
              checked={!!initial.evergreen}
              onChange={(event) => navigate({ evergreen: event.target.checked || undefined })}
              className="accent-primary"
            />
            Evergreen only
          </label>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span aria-live="polite">
          {pending ? "Updating…" : <><strong className="font-medium text-foreground tabular-nums">{total}</strong> {total === 1 ? "lead matches" : "leads match"}</>}
        </span>
        {chips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => navigate({ [chip.key]: undefined } as Partial<LeadFilterState>)}
            className="inline-flex h-6 items-center gap-1 rounded-md border border-border bg-surface-raised px-1.5 text-[11.5px] font-medium text-foreground transition-colors hover:border-border-strong hover:bg-secondary"
          >
            {chip.label}
            <X className="size-3 text-ink-tertiary" aria-hidden="true" />
            <span className="sr-only">Remove filter</span>
          </button>
        ))}
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              lastPushed.current = "";
              setQuery("");
              startTransition(() => router.replace(pathname, { scroll: false }));
            }}
            className="ml-0.5 text-[11.5px] font-medium text-primary underline-offset-2 hover:underline"
          >
            Clear all
          </button>
        )}
      </div>
    </div>
  );
}
