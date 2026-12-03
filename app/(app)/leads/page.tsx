import Link from "next/link";
import { Download, Search } from "lucide-react";
import { PageHeader, PageShell, Section } from "@/components/app/page-placeholder";
import { LeadsPageGenerate } from "@/components/app/generate-leads-menu";
import { LeadsTableEmpty } from "@/components/app/leads-table-empty";
import { LeadsList } from "@/components/app/leads-list";
import { platformMeta } from "@/components/app/brand";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getBusinessSwitcherData, getDbUser } from "@/lib/businesses";
import { getLatestRun, listBusinessRuns, listFilteredLeads, type LeadFilterOptions } from "@/lib/leads";
import { getPlan } from "@/lib/plans";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{
  q?: string;
  platform?: string;
  tier?: string;
  stage?: string;
  email?: string;
  evergreen?: string;
  page?: string;
}>;

const stageLabels: [string, string][] = [
  ["new", "New"],
  ["drafted", "Drafted"],
  ["contacted", "Contacted"],
  ["replied", "Replied"],
  ["won", "Won"],
  ["not_a_fit", "Not a fit"],
];

export default async function LeadsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const dbUser = await getDbUser();
  const { activeId } = dbUser ? await getBusinessSwitcherData(dbUser.id) : { activeId: null };

  const tier = params.tier === "hot" || params.tier === "warm" || params.tier === "cool" ? params.tier : undefined;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const filters: LeadFilterOptions = {
    query: params.q?.trim() || undefined,
    platform: params.platform && params.platform !== "all" ? params.platform : undefined,
    tier,
    stage: params.stage && params.stage !== "all" ? params.stage : undefined,
    hasEmail: params.email === "1",
    evergreen: params.evergreen === "1",
    page,
    pageSize: 30,
  };

  const [leadPage, latest, runs] =
    activeId && dbUser
      ? await Promise.all([listFilteredLeads(activeId, filters), getLatestRun(activeId), listBusinessRuns(dbUser.id, activeId)])
      : [{ rows: [], total: 0, page: 1, maxPage: 1 }, null, []];

  const capped =
    dbUser &&
    getPlan(dbUser) === "free" &&
    latest?.status === "succeeded" &&
    latest.leadCap !== null &&
    latest.leadsFound >= latest.leadCap;

  const hasActiveFilter = !!(
    filters.query ||
    filters.platform ||
    filters.tier ||
    filters.stage ||
    filters.hasEmail ||
    filters.evergreen
  );

  const buildQuery = (overrides: Record<string, string | undefined> = {}) => {
    const query = new URLSearchParams();
    if (filters.query) query.set("q", filters.query);
    if (filters.platform) query.set("platform", filters.platform);
    if (filters.tier) query.set("tier", filters.tier);
    if (filters.stage) query.set("stage", filters.stage);
    if (filters.hasEmail) query.set("email", "1");
    if (filters.evergreen) query.set("evergreen", "1");
    if (leadPage.page > 1) query.set("page", String(leadPage.page));
    for (const [k, v] of Object.entries(overrides)) {
      if (v) query.set(k, v);
      else query.delete(k);
    }
    return query.toString();
  };

  const exportQuery = buildQuery({ page: undefined, ...(activeId ? { businessId: activeId } : {}) });
  const exportHref = `/api/leads/export${exportQuery ? `?${exportQuery}` : ""}`;

  return (
    <PageShell>
      <PageHeader title="Leads" description="Every lead your agent found, scored by fit. Filter, export CSV, or open one to draft outreach.">
        {activeId && leadPage.total > 0 && (
          <a href={exportHref} className={cn(buttonVariants({ variant: "outline" }), "h-10 gap-2 rounded-[10px]")}>
            <Download className="size-4" />
            Export CSV
          </a>
        )}
        {activeId && <LeadsPageGenerate />}
      </PageHeader>

      {activeId && (
        <form
          action="/leads"
          className="flex flex-wrap items-center gap-2.5 rounded-xl border bg-card p-3"
        >
          <label className="relative min-w-[200px] flex-1 basis-full sm:basis-56">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              name="q"
              defaultValue={filters.query ?? ""}
              placeholder="Search name, company, reason, email…"
              className="h-9 w-full pl-9"
              aria-label="Search leads"
            />
          </label>
          <select
            name="platform"
            defaultValue={filters.platform ?? "all"}
            aria-label="Filter by source"
            className="h-9 min-w-[130px] flex-1 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none"
          >
            <option value="all">All sources</option>
            {Object.entries(platformMeta).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
          <select
            name="tier"
            defaultValue={filters.tier ?? "all"}
            aria-label="Filter by score tier"
            className="h-9 min-w-[125px] flex-1 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none"
          >
            <option value="all">All scores</option>
            <option value="hot">Hot (80+)</option>
            <option value="warm">Warm (60–79)</option>
            <option value="cool">Cool (&lt;60)</option>
          </select>
          <select
            name="stage"
            defaultValue={filters.stage ?? "all"}
            aria-label="Filter by outreach stage"
            className="h-9 min-w-[125px] flex-1 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none"
          >
            <option value="all">All stages</option>
            {stageLabels.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <label className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-input bg-background px-3 text-xs font-medium whitespace-nowrap">
            <input type="checkbox" name="email" value="1" defaultChecked={filters.hasEmail} className="accent-primary" />
            Has email
          </label>
          <label className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-input bg-background px-3 text-xs font-medium whitespace-nowrap">
            <input type="checkbox" name="evergreen" value="1" defaultChecked={filters.evergreen} className="accent-primary" />
            Evergreen SEO
          </label>
          <div className="flex shrink-0 items-center gap-2">
            <Button type="submit" size="sm" className="h-9 px-3.5">
              Apply
            </Button>
            {hasActiveFilter && (
              <Link href="/leads" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-9")}>
                Reset
              </Link>
            )}
          </div>
        </form>
      )}

      <Section>
        {leadPage.rows.length ? (
          <>
            <div className="flex items-center justify-between border-b px-4 py-2.5 text-xs text-muted-foreground">
              <span>
                Showing <strong className="font-medium text-foreground">{leadPage.rows.length}</strong> of{" "}
                <strong className="font-medium text-foreground">{leadPage.total}</strong> leads
              </span>
              <span>Page {leadPage.page} of {leadPage.maxPage}</span>
            </div>
            <LeadsList leads={leadPage.rows} />
            {leadPage.maxPage > 1 && (
              <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
                <Link
                  href={`/leads?${buildQuery({ page: leadPage.page > 2 ? String(leadPage.page - 1) : undefined })}`}
                  aria-disabled={leadPage.page <= 1}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    leadPage.page <= 1 && "pointer-events-none opacity-45"
                  )}
                >
                  Previous
                </Link>
                <span className="text-xs text-muted-foreground tabular-nums">
                  Page {leadPage.page} of {leadPage.maxPage}
                </span>
                <Link
                  href={`/leads?${buildQuery({ page: String(Math.min(leadPage.maxPage, leadPage.page + 1)) })}`}
                  aria-disabled={leadPage.page >= leadPage.maxPage}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    leadPage.page >= leadPage.maxPage && "pointer-events-none opacity-45"
                  )}
                >
                  Next
                </Link>
              </div>
            )}
          </>
        ) : hasActiveFilter ? (
          <div className="grid min-h-48 place-items-center p-6 text-center text-sm text-muted-foreground">
            <div className="space-y-2">
              <p>No leads match those filters.</p>
              <Link href="/leads" className="inline-block font-medium text-primary underline underline-offset-2">
                Clear filters
              </Link>
            </div>
          </div>
        ) : (
          <LeadsTableEmpty />
        )}

        {capped && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-sm">
            <span>Showing {latest.leadCap} leads from your latest search, the Free plan limit.</span>
            <Link href="/billing" className="font-medium text-primary underline underline-offset-2">Upgrade for unlimited</Link>
          </div>
        )}
      </Section>

      {runs.length > 0 && (
        <Section title="Search history">
          <ul className="divide-y">
            {runs.map((run: (typeof runs)[number]) => (
              <li key={run.id}>
                <Link href={`/leads/runs/${run.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-muted/50">
                  <span className="flex flex-wrap items-center gap-2">
                    {run.mode === "deep" ? "Deep search" : "Quick search"}
                    {run.evergreen && <Badge variant="outline">Evergreen SEO</Badge>}
                    {run.trigger === "schedule" && <Badge variant="secondary">Scheduled</Badge>}
                  </span>
                  <span className="text-muted-foreground">
                    <span className="capitalize">{run.status}</span> · {run.leadsFound} {run.leadsFound === 1 ? "lead" : "leads"}
                    {" · "}<time dateTime={run.createdAt.toISOString()}>{run.createdAt.toISOString().slice(0, 10)}</time>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </PageShell>
  );
}
