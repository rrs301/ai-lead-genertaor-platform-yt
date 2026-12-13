import Link from "next/link";
import { redirect } from "next/navigation";
import { Download } from "lucide-react";
import { PageHeader, PageShell, Section } from "@/components/app/page-placeholder";
import { LeadsPageGenerate } from "@/components/app/generate-leads-menu";
import { LeadsTableEmpty } from "@/components/app/leads-table-empty";
import { LeadsList } from "@/components/app/leads-list";
import { LeadsOverviewStrip } from "@/components/app/leads-overview";
import { LeadsFilters, type LeadFilterState } from "@/components/app/leads-filters";
import { platformMeta } from "@/components/app/brand";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getBusinessSwitcherData, getDbUser } from "@/lib/businesses";
import {
  getLatestRun, getLeadsOverview, listBusinessRuns, listFilteredLeads, type LeadFilterOptions,
} from "@/lib/leads";
import { resolveUserEntitlements } from "@/lib/entitlements";
import { PLAN_CATALOG } from "@/lib/plans-config";
import { cn } from "@/lib/utils";
import { getWorkspaceOwnerId } from "@/lib/workspaces";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{
  q?: string;
  platform?: string;
  tier?: string;
  stage?: string;
  email?: string;
  evergreen?: string;
  freshness?: string;
  page?: string;
  lead?: string;
}>;

export default async function LeadsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  if (params.lead) redirect(`/inbox?lead=${encodeURIComponent(params.lead)}`);
  const dbUser = await getDbUser();
  const ownerId = dbUser ? await getWorkspaceOwnerId(dbUser.id) : null;
  const { activeId } = dbUser ? await getBusinessSwitcherData(dbUser.id) : { activeId: null };

  const tier = params.tier === "hot" || params.tier === "warm" || params.tier === "cool" ? params.tier : undefined;
  const freshness =
    params.freshness === "today" || params.freshness === "7d" || params.freshness === "30d" ? params.freshness : undefined;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const filters: LeadFilterOptions = {
    query: params.q?.trim() || undefined,
    platform: params.platform && params.platform !== "all" ? params.platform : undefined,
    tier,
    stage: params.stage && params.stage !== "all" ? params.stage : undefined,
    hasEmail: params.email === "1",
    evergreen: params.evergreen === "1",
    freshness,
    page,
    pageSize: 30,
  };

  const [leadPage, overview, latest, runs, ent] =
    activeId && dbUser
      ? await Promise.all([
          listFilteredLeads(activeId, filters),
          getLeadsOverview(activeId),
          getLatestRun(activeId),
          listBusinessRuns(dbUser.id, activeId),
          resolveUserEntitlements(ownerId!),
        ])
      : [{ rows: [], total: 0, page: 1, maxPage: 1 }, { total: 0, hot: 0, readyToContact: 0, drafts: 0, addedToday: 0 }, null, [], null];

  const capped =
    ent &&
    ent.effectivePlan === "free" &&
    latest?.status === "succeeded" &&
    latest.leadCap !== null &&
    latest.leadsFound >= latest.leadCap;

  const hasActiveFilter = !!(
    filters.query ||
    filters.platform ||
    filters.tier ||
    filters.stage ||
    filters.hasEmail ||
    filters.evergreen ||
    filters.freshness
  );

  const buildQuery = (overrides: Record<string, string | undefined> = {}) => {
    const query = new URLSearchParams();
    if (filters.query) query.set("q", filters.query);
    if (filters.platform) query.set("platform", filters.platform);
    if (filters.tier) query.set("tier", filters.tier);
    if (filters.stage) query.set("stage", filters.stage);
    if (filters.hasEmail) query.set("email", "1");
    if (filters.evergreen) query.set("evergreen", "1");
    if (filters.freshness) query.set("freshness", filters.freshness);
    if (leadPage.page > 1) query.set("page", String(leadPage.page));
    for (const [key, value] of Object.entries(overrides)) {
      if (value) query.set(key, value);
      else query.delete(key);
    }
    return query.toString();
  };

  const exportQuery = buildQuery({ page: undefined, ...(activeId ? { businessId: activeId } : {}) });
  const exportHref = `/api/leads/export${exportQuery ? `?${exportQuery}` : ""}`;
  const whitelabelHref = `/api/leads/export?format=whitelabel${exportQuery ? `&${exportQuery}` : ""}`;

  const filterState: LeadFilterState = {
    q: filters.query,
    platform: filters.platform,
    tier: filters.tier,
    stage: filters.stage,
    email: filters.hasEmail,
    evergreen: filters.evergreen,
    freshness: filters.freshness,
  };

  return (
    <PageShell>
      <PageHeader
        title="Leads"
        description="Buyer-intent signals your agent found, scored and attributed. Open a lead to see why it matters and draft outreach."
      >
        {activeId && overview.total > 0 && (
          <div className="flex items-center gap-2">
            <a href={exportHref} className={cn(buttonVariants({ variant: "outline" }), "h-9 gap-1.5")}>
              <Download className="size-4" />
              Export
            </a>
            {ent?.limits.features.whiteLabelExports && !ent.paidFeaturesRestricted && (
              <a href={whitelabelHref} className={cn(buttonVariants({ variant: "outline" }), "h-9 gap-1.5")}>
                <Download className="size-4" />
                White-label export
              </a>
            )}
          </div>
        )}
        {activeId && <LeadsPageGenerate />}
      </PageHeader>

      {activeId && <LeadsOverviewStrip overview={overview} />}

      {activeId && (
        <LeadsFilters
          initial={filterState}
          total={leadPage.total}
          platforms={Object.entries(platformMeta).map(([value, meta]) => ({ value, label: meta.label }))}
        />
      )}

      <Section>
        {leadPage.rows.length ? (
          <>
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
            <span>Showing {latest.leadCap} leads from your latest search, the {PLAN_CATALOG[ent.effectivePlan].name} plan limit.</span>
            <Link href="/billing" className="font-medium text-primary underline underline-offset-2">Upgrade for higher lead caps</Link>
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
