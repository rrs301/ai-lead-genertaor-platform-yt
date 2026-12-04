import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Inbox as InboxIcon, Search } from "lucide-react";
import { getDbUser } from "@/lib/businesses";
import { Button } from "@/components/ui/button";
import {
  getOutreachLead,
  listConnectedIntegrationProviders,
  listInboxBusinesses,
  listOutreachLeads,
  OUTREACH_STAGES,
} from "@/lib/outreach";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { OutreachInbox } from "@/components/app/outreach-inbox";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ status?: string; business?: string; q?: string; page?: string; lead?: string }>;

export default async function InboxPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await getDbUser();
  if (!user) redirect("/sign-in");
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const filters = { status: params.status === "all" ? undefined : params.status, businessId: params.business === "all" ? undefined : params.business, query: params.q, page };
  const [{ rows, total }, businesses, selected, connectedProviders] = await Promise.all([
    listOutreachLeads(user.id, filters),
    listInboxBusinesses(user.id),
    params.lead ? getOutreachLead(user.id, params.lead) : Promise.resolve(null),
    listConnectedIntegrationProviders(user.id),
  ]);
  const maxPage = Math.max(1, Math.ceil(total / 30));
  const listHref = (next: Record<string, string | undefined>) => {
    const query = new URLSearchParams();
    if (filters.status) query.set("status", filters.status);
    if (filters.businessId) query.set("business", filters.businessId);
    if (filters.query) query.set("q", filters.query);
    if (page > 1) query.set("page", String(page));
    for (const [key, value] of Object.entries(next)) {
      if (value) query.set(key, value); else query.delete(key);
    }
    const suffix = query.toString();
    return `/inbox${suffix ? `?${suffix}` : ""}`;
  };
  const selectedLead = selected;
  const baseQuery = new URLSearchParams();
  if (filters.status) baseQuery.set("status", filters.status);
  if (filters.businessId) baseQuery.set("business", filters.businessId);
  if (filters.query) baseQuery.set("q", filters.query);
  if (page > 1) baseQuery.set("page", String(page));

  return <main className="min-h-screen">
    <div className="mx-auto max-w-[1480px] space-y-6 px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground"><span className="h-px w-6 bg-primary/50" /><InboxIcon className="size-3.5 text-primary" /> Relationship workspace</div>
          <h1 className="text-2xl font-semibold tracking-[-0.035em] sm:text-[28px]">Outreach inbox</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Turn public buyer signals into thoughtful, human-led conversations.</p>
        </div>
        <Link href="/leads" className={cn(buttonVariants({ variant: "outline" }))}><ArrowLeft /> All leads</Link>
      </header>

      <form action="/inbox" className="grid gap-2 rounded-2xl border bg-card p-3 shadow-sm shadow-black/[0.02] sm:grid-cols-2 lg:grid-cols-[minmax(200px,1fr)_180px_190px_auto]">
        <label className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input name="q" defaultValue={filters.query} placeholder="Search people, companies, evidence…" className="h-10 pl-9" aria-label="Search leads" /></label>
        <select name="status" defaultValue={filters.status ?? "all"} className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Filter by stage">
          <option value="all">All stages</option>{OUTREACH_STAGES.map((stage) => <option key={stage} value={stage}>{stage.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase())}</option>)}
        </select>
        <select name="business" defaultValue={filters.businessId ?? "all"} className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Filter by business">
          <option value="all">All businesses</option>{businesses.map((business) => <option key={business.id} value={business.id}>{business.name}</option>)}
        </select>
        <Button type="submit" className="h-10">Filter leads</Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>{total.toLocaleString()} {total === 1 ? "lead" : "leads"} in your workspace</span><span>Sorted by next follow-up and recent activity</span></div>

      {rows.length ? <OutreachInbox rows={rows} selected={selectedLead} businesses={businesses} baseQuery={baseQuery.toString()} connectedProviders={connectedProviders} /> : selectedLead ? <OutreachInbox rows={rows} selected={selectedLead} businesses={businesses} baseQuery={baseQuery.toString()} connectedProviders={connectedProviders} /> : <div className="grid min-h-72 place-items-center rounded-2xl border bg-card px-6 py-12 text-center">
        <div><span className="mx-auto grid size-12 place-items-center rounded-2xl border bg-background text-muted-foreground"><InboxIcon className="size-5" /></span><p className="mt-4 font-medium">No leads match this view</p><p className="mt-1 text-sm text-muted-foreground">Try clearing a filter, or run a search to find new buyer signals.</p><Link href="/leads" className={cn(buttonVariants({ variant: "outline" }), "mt-4")}>View leads</Link></div>
      </div>}

      {total > 30 && <nav aria-label="Inbox pages" className="flex items-center justify-between rounded-xl border bg-card px-4 py-3 text-sm">
        <span className="text-muted-foreground">Page {page} of {maxPage}</span>
        <div className="flex gap-2"><Link aria-disabled={page <= 1} tabIndex={page <= 1 ? -1 : 0} className={cn(buttonVariants({ size: "sm", variant: "outline" }), page <= 1 && "pointer-events-none opacity-50")} href={listHref({ page: String(Math.max(1, page - 1)) })}>Previous</Link><Link aria-disabled={page >= maxPage} tabIndex={page >= maxPage ? -1 : 0} className={cn(buttonVariants({ size: "sm", variant: "outline" }), page >= maxPage && "pointer-events-none opacity-50")} href={listHref({ page: String(Math.min(maxPage, page + 1)) })}>Next</Link></div>
      </nav>}
    </div>
  </main>;
}
