"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Check, ChevronRight, Copy, ExternalLink, Mail, RotateCw, Sparkles } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { bulkUpdateLeadLifecycleAction } from "@/app/actions/leads";
import { PlatformIcon, ScoreBadge, platformMeta } from "@/components/app/brand";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { IntegrationProvider, LeadDrafts } from "@/db/schema";
import type { getOutreachLead, listInboxBusinesses, listOutreachLeads, OutreachStage } from "@/lib/outreach";
import { cn } from "@/lib/utils";

type LeadRow = Awaited<ReturnType<typeof listOutreachLeads>>["rows"][number];
type SelectedLead = NonNullable<Awaited<ReturnType<typeof getOutreachLead>>>;
type Business = Awaited<ReturnType<typeof listInboxBusinesses>>[number];

const stages: { id: OutreachStage; label: string; color: string }[] = [
  { id: "new", label: "New", color: "bg-sky-500" },
  { id: "drafted", label: "Drafted", color: "bg-violet-500" },
  { id: "contacted", label: "Contacted", color: "bg-amber-500" },
  { id: "replied", label: "Replied", color: "bg-blue-500" },
  { id: "won", label: "Won", color: "bg-emerald-500" },
  { id: "not_a_fit", label: "Not a fit", color: "bg-stone-400" },
];

function LeadRowItem({ row, selected, href, now }: { row: LeadRow; selected: boolean; href: string; now: number }) {
  const stage = stages.find((item) => item.id === row.outreachStatus) ?? stages[0];
  const name = row.personName || row.username || row.company || "Anonymous lead";
  const due = row.followUpAt ? row.followUpAt.getTime() <= now : false;
  return <Link href={href} aria-current={selected ? "true" : undefined} className={cn(
    "block border-b border-border/60 p-4 transition-colors last:border-0 hover:bg-muted/45",
    selected && "bg-primary/[0.045] shadow-[inset_2px_0_0_var(--primary)]",
  )}>
    <div className="flex items-start gap-3">
      <PlatformIcon platform={row.platform} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2"><p className="truncate text-sm font-medium">{name}</p><ScoreBadge score={row.score} /></div>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{[row.role, row.company, row.businessName].filter(Boolean).join(" · ") || platformMeta[row.platform]?.label}</p>
        <p className="mt-2 line-clamp-2 text-xs leading-5 text-muted-foreground">{row.reason || row.postExcerpt || "No qualification note."}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-[10px] font-medium text-muted-foreground"><span className={`size-1.5 rounded-full ${stage.color}`} />{stage.label}</span>
          {row.followUpAt && <span className={cn("inline-flex items-center gap-1 text-[10px]", due ? "font-semibold text-primary" : "text-muted-foreground")}>{due ? "Follow-up due" : formatDistanceToNow(row.followUpAt, { addSuffix: true })}</span>}
          <span className="ml-auto text-[10px] text-muted-foreground">{formatDistanceToNow(row.createdAt, { addSuffix: true })}</span>
        </div>
      </div>
      <ChevronRight className={cn("mt-1 size-4 shrink-0 text-muted-foreground/50 transition-transform", selected && "translate-x-0.5 text-primary")} />
    </div>
  </Link>;
}

export function OutreachInbox({
  rows,
  selected,
  baseQuery,
}: {
  rows: LeadRow[];
  selected: SelectedLead | null;
  businesses: Business[];
  baseQuery: string;
  connectedProviders?: IntegrationProvider[];
}) {
  const [now] = useState(() => Date.now());
  const query = new URLSearchParams(baseQuery);
  const hrefFor = (id: string) => {
    const next = new URLSearchParams(query);
    next.set("lead", id);
    return `/inbox?${next.toString()}`;
  };
  return <div className="grid min-h-[620px] overflow-hidden rounded-2xl border bg-card shadow-sm shadow-black/[0.025] xl:grid-cols-[370px_minmax(0,1fr)]">
    <section aria-label="Lead list" className="min-w-0 border-b xl:border-b-0 xl:border-r">
      <div className="flex items-center justify-between border-b px-4 py-3.5"><div><p className="text-sm font-semibold">Prospects</p><p className="mt-0.5 text-xs text-muted-foreground">Ranked by next action</p></div><span className="rounded-md border bg-background px-2 py-1 text-[10px] font-medium tabular-nums text-muted-foreground">{rows.length} shown</span></div>
      <div className="max-h-[70vh] overflow-y-auto xl:max-h-[780px]">
        {rows.map((row) => <LeadRowItem key={row.id} row={row} selected={selected?.id === row.id} href={hrefFor(row.id)} now={now} />)}
      </div>
    </section>
    <section className="min-w-0">
      {selected ? <LeadWorkspace key={selected.id} lead={selected} /> : <div className="grid min-h-[420px] place-items-center p-8 text-center xl:min-h-full">
        <div className="max-w-sm"><span className="mx-auto grid size-12 place-items-center rounded-2xl border bg-background text-primary"><Sparkles className="size-5" /></span><h2 className="mt-4 font-semibold tracking-tight">Make the next conversation count</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Choose a prospect to review the evidence, refine a draft, and set a follow-up—all in one place.</p></div>
      </div>}
    </section>
  </div>;
}

function LeadWorkspace({ lead }: { lead: SelectedLead }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<OutreachStage>((lead.outreachStatus as OutreachStage) || "new");
  const [drafts, setDrafts] = useState<LeadDrafts | null>(lead.drafts);
  const [generating, setGenerating] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const name = lead.personName || lead.username || lead.company || "Anonymous lead";
  const identity = [lead.role, lead.company, lead.location].filter(Boolean).join(" · ");
  const found = formatDistanceToNow(lead.createdAt, { addSuffix: true });
  const subtitle = identity ? `${identity} · ${found}` : found;
  const emailSourceLabel = lead.emailSource === "post" ? "from their post" : lead.emailSource === "hunter" ? "Hunter.io" : "company website";

  function moveTo(next: string) {
    const previous = status;
    setStatus(next as OutreachStage);
    setFeedback(null);
    startTransition(async () => {
      const result = await bulkUpdateLeadLifecycleAction([lead.id], next);
      if ("error" in result) {
        setStatus(previous);
        setFeedback(result.error ?? "Could not update the status.");
        return;
      }
      router.refresh();
    });
  }

  async function generateBoth() {
    if (generating) return;
    setFeedback(null);
    setGenerating(true);
    try {
      const response = await fetch(`/api/leads/${lead.id}/draft`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ channel: "both", tone: "helpful" }),
      });
      const result = (await response.json().catch(() => ({}))) as { drafts?: LeadDrafts; error?: string };
      if (!response.ok || !result.drafts) throw new Error(result.error || "Could not generate a draft.");
      setDrafts(result.drafts);
      router.refresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not generate a draft.");
    } finally {
      setGenerating(false);
    }
  }

  return <div className="min-w-0">
    <div className="border-b px-5 py-5 sm:px-7">
      <div className="flex items-start gap-3">
        <PlatformIcon platform={lead.platform} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[17px] font-semibold tracking-[-0.025em]">{name}</h2>
          <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">{subtitle}</p>
        </div>
        <ScoreBadge score={lead.score} />
      </div>
    </div>

    <div className="max-w-[760px] space-y-4 px-5 py-5 sm:px-7">
      <div className="space-y-3">
        <p className="text-[13.5px] leading-6">{lead.reason || "The agent did not add a separate qualification note."}</p>
        {lead.postExcerpt && (
          <blockquote className="border-l-2 border-border pl-3 text-[13px] leading-6 text-muted-foreground italic">{lead.postExcerpt}</blockquote>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-[12.5px]">
          <a href={lead.postUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-bright hover:underline">
            Open post <ExternalLink className="size-3" />
          </a>
          <span className="text-muted-foreground">Intent {lead.intentScore} · Fit {lead.fitScore}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-muted-foreground">Status</span>
          <select
            value={status}
            onChange={(event) => moveTo(event.target.value)}
            disabled={pending}
            aria-label="Outreach status"
            className="h-7 rounded-md border border-input bg-background px-2 text-[12px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            {stages.map((stage) => <option key={stage.id} value={stage.id}>{stage.label}</option>)}
          </select>
        </div>
      </div>

      {lead.email ? (
        <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
          <Mail className="size-3.5 shrink-0 text-ink-tertiary" />
          <a href={`mailto:${lead.email}`} className="font-medium text-foreground hover:underline">{lead.email}</a>
          <span className="text-muted-foreground">
            ({emailSourceLabel}{lead.emailConfidence != null ? ` · ${lead.emailConfidence}% confidence` : ""})
          </span>
        </div>
      ) : (
        <p className="text-[12px] text-muted-foreground">No verified email yet — reach out on {platformMeta[lead.platform]?.label} instead.</p>
      )}

      <div className="space-y-3 pt-1">
        {drafts ? (
          <>
            {drafts.replyComment && <DraftBlock label="Reply comment" text={drafts.replyComment} />}
            {drafts.directMessage && <DraftBlock label="Direct message" text={drafts.directMessage} />}
            {drafts.coldEmail && <DraftBlock label="Cold email" text={`Subject: ${drafts.coldEmail.subject}\n\n${drafts.coldEmail.body}`} />}
            {!drafts.replyComment && !drafts.directMessage && !drafts.coldEmail && (
              <EmptyDrafts generating={generating} onGenerate={generateBoth} />
            )}
          </>
        ) : (
          <EmptyDrafts generating={generating} onGenerate={generateBoth} />
        )}
      </div>

      {feedback && <p role="status" className="text-xs text-destructive">{feedback}</p>}
    </div>
  </div>;
}

function EmptyDrafts({ generating, onGenerate }: { generating: boolean; onGenerate: () => void }) {
  return <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed p-3 text-[12.5px] text-muted-foreground">
    <span>No drafts yet for this lead.</span>
    <Button type="button" size="xs" variant="outline" disabled={generating} onClick={onGenerate} className="gap-1">
      {generating ? <RotateCw className="size-3 animate-spin" /> : <Sparkles className="size-3" />}
      Write a reply
    </Button>
  </div>;
}

function DraftBlock({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timeout = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timeout);
  }, [copied]);

  return <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-2">
      <span className="text-[12px] font-medium text-muted-foreground">{label}</span>
      <button
        type="button"
        onClick={() => {
          if (!navigator.clipboard) {
            toast.add({ type: "error", title: "Could not copy" });
            return;
          }
          navigator.clipboard.writeText(text).then(() => setCopied(true), () => toast.add({ type: "error", title: "Could not copy" }));
        }}
        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
    <div className="rounded-lg border bg-muted/35 px-3 py-2.5 text-[12.5px] leading-6 whitespace-pre-wrap">{text}</div>
  </div>;
}
