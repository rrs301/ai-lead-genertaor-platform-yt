"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Radar, Sparkles } from "lucide-react";
import { PageShell } from "@/components/app/page-placeholder";
import { Panel, LeadSources, LeadsOverTime, RecentLeads } from "@/components/app/dashboard-panels";
import { StatGrid } from "@/components/app/dashboard-cards";
import { NotificationBell } from "@/components/app/notification-bell";
import { platformMeta } from "@/components/app/brand";
import { GenerateLeadsMenu } from "@/components/app/generate-leads-menu";
import { useLeadRun, type RunMode } from "@/components/app/lead-run-provider";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import type { DashboardData, DashboardRange } from "@/lib/leads";

const subscribe = () => () => {};
const mounted = () => true;
const notMounted = () => false;

const greetingFor = (hour: number) =>
  hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

const listWithAnd = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

export function LeadDashboard({
  business,
  initial,
  firstName,
}: {
  business: { id: string; name: string };
  initial: DashboardData;
  firstName: string;
}) {
  const { active, starting, startError, startRun, dataVersion } = useLeadRun();
  const [data, setData] = useState(initial);
  const [range, setRange] = useState<DashboardRange>(initial.range);
  const [loading, setLoading] = useState(false);
  const hydrated = useSyncExternalStore(subscribe, mounted, notMounted);

  // Refetch whenever the agent reports new leads or finishes.
  useEffect(() => {
    if (!dataVersion) return;
    const ctrl = new AbortController();
    fetch(`/api/dashboard?businessId=${business.id}&range=${range}`, { cache: "no-store", signal: ctrl.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((next: DashboardData | null) => next && setData(next))
      .catch(() => {});
    return () => ctrl.abort();
  }, [dataVersion, business.id, range]);

  const changeRange = async (next: DashboardRange) => {
    if (next === range) return;
    setRange(next);
    setLoading(true);
    try {
      const response = await fetch(`/api/dashboard?businessId=${business.id}&range=${next}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load that range.");
      setData((await response.json()) as DashboardData);
    } catch {
      setRange(data.range);
    } finally {
      setLoading(false);
    }
  };

  const hasLeads = data.stats.leadsFound > 0;
  const busy = active || starting;
  const newInRange = data.perDay.reduce((sum, day) => sum + day.leads, 0);
  const sources = data.perPlatform
    .slice(0, 3)
    .map((platform) => platformMeta[platform.platform]?.label ?? platform.platform);
  const monitoring = sources.length
    ? `Monitoring ${listWithAnd(sources)} for ${business.name}`
    : `Monitoring the public web for ${business.name}`;

  return (
    <PageShell>
      <header className="relative isolate">
        <div aria-hidden className="brand-glow pointer-events-none absolute -top-10 -right-10 -left-10 h-72" />
        <div className="relative flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
          <div className="min-w-0">
            <p className="text-[13.5px] font-medium text-muted-foreground">
              {hydrated ? `${greetingFor(new Date().getHours())}, ${firstName}` : `Welcome back, ${firstName}`}
            </p>
            <h1 className="mt-1.5 text-[30px] leading-[1.12] font-semibold tracking-[-0.025em] text-balance sm:text-[34px]">
              {hasLeads ? (
                <>
                  Your agent found{" "}
                  <span className="text-brand-bright">
                    {newInRange.toLocaleString()} new
                  </span>{" "}
                  {newInRange === 1 ? "lead" : "leads"} {range === 7 ? "this week" : "in 30 days"}
                </>
              ) : (
                <>Your agent is ready to hunt</>
              )}
            </h1>
            <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/85 px-3 py-1 text-[12.5px] text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
                <span className="relative flex size-2">
                  {busy && (
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand-bright opacity-75" />
                  )}
                  <span className="relative inline-flex size-2 rounded-full bg-brand-bright" />
                </span>
                {monitoring}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Date range"
              className="flex h-10 items-center gap-1 rounded-[10px] border border-border bg-card p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
            >
              {([7, 30] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => void changeRange(value)}
                  aria-pressed={range === value}
                  className={cn(
                    "h-8 rounded-[7px] px-3.5 text-[13px] font-medium transition-all duration-150",
                    range === value
                      ? "bg-surface-raised text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_1px_2px_rgba(0,0,0,0.2)] ring-1 ring-border-strong"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Last {value} days
                </button>
              ))}
            </div>

            <NotificationBell />

            {hasLeads && (
              <GenerateLeadsMenu onStart={startRun} disabled={busy}>
                {busy ? <Spinner /> : <Sparkles className="size-4" />}
                {starting ? "Starting agent…" : active ? "Agent running…" : "Generate more leads"}
              </GenerateLeadsMenu>
            )}
          </div>
        </div>
      </header>

      {startError && hasLeads && (
        <p role="alert" className="text-[13px] text-destructive">
          {startError}
        </p>
      )}

      <StatGrid data={data} />

      {hasLeads ? (
        <>
          <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
            <LeadsOverTime
              perDay={data.perDay}
              range={data.range}
              previousLeads={data.previousLeads}
              loading={loading}
            />
            <LeadSources perPlatform={data.perPlatform} />
          </div>

          {data.recent.length > 0 && <RecentLeads leads={data.recent} />}
        </>
      ) : (
        <FirstRunCard
          businessName={business.name}
          hasRuns={data.hasRuns}
          busy={busy}
          starting={starting}
          error={startError}
          onStart={startRun}
        />
      )}
    </PageShell>
  );
}

function FirstRunCard({
  businessName,
  hasRuns,
  busy,
  starting,
  error,
  onStart,
}: {
  businessName: string;
  hasRuns: boolean;
  busy: boolean;
  starting: boolean;
  error: string | null;
  onStart: (mode: RunMode) => void;
}) {
  const hunting = busy && !starting;

  return (
    <Panel className="grid min-h-[22rem] place-items-center p-8">
      <div className="flex max-w-md flex-col items-center text-center">
        {hunting ? (
          <>
            <span className="mb-4 grid size-12 place-items-center rounded-full bg-brand/10 ring-1 ring-brand/20">
              <Spinner className="size-5 text-brand" />
            </span>
            <h2 className="text-[18px] font-semibold tracking-[-0.01em]">Your agent is hunting for leads…</h2>
            <p className="mt-1.5 text-[14px] text-muted-foreground">
              You can keep using the app. Progress shows in the corner.
            </p>
          </>
        ) : (
          <>
            <span className="mb-4 grid size-12 place-items-center rounded-full bg-brand/10 text-brand ring-1 ring-brand/20">
              <Radar className="size-6" strokeWidth={1.6} />
            </span>
            <h2 className="text-[18px] font-semibold tracking-[-0.01em]">
              {hasRuns ? "Run lead generation again" : "Run your first lead generation"}
            </h2>
            <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
              Your agent will search Reddit, Hacker News, Bluesky and the web for people who need {businessName}.
            </p>
            <GenerateLeadsMenu onStart={onStart} disabled={busy} size="lg" className="mt-5">
              {starting ? <Spinner /> : <Sparkles />}
              {starting ? "Starting agent…" : "Generate leads"}
            </GenerateLeadsMenu>
            {error && <p className="mt-3 text-[13.5px] text-destructive">{error}</p>}
            <p className="mt-3 text-[12px] text-ink-tertiary">Powered by Kimi K3.1 Pro</p>
          </>
        )}
      </div>
    </Panel>
  );
}
