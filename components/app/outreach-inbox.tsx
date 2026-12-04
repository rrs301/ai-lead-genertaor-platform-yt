"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { CalendarClock, Check, ChevronRight, Copy, ExternalLink, FileText, Loader2, Mail, MessageCircle, Plug, RotateCw, Send, Sparkles } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { saveLeadToGmailDraftAction, syncLeadToIntegrationAction } from "@/app/actions/integrations";
import { saveLeadOutreachAction } from "@/app/actions/leads";
import { PlatformIcon, ScoreBadge, platformMeta } from "@/components/app/brand";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { IntegrationProvider, LeadDrafts } from "@/db/schema";
import { INTEGRATION_PROVIDER_MAP } from "@/lib/integrations/providers";
import { DRAFT_TONES, gmailComposeUrl, mailtoComposeUrl, type DraftTone } from "@/lib/draft-tones";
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

function localDateTime(value: Date | null) {
  if (!value) return "";
  const offset = value.getTimezoneOffset() * 60_000;
  return new Date(value.getTime() - offset).toISOString().slice(0, 16);
}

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
          {row.followUpAt && <span className={cn("inline-flex items-center gap-1 text-[10px]", due ? "font-semibold text-primary" : "text-muted-foreground")}><CalendarClock className="size-3" />{due ? "Follow-up due" : formatDistanceToNow(row.followUpAt, { addSuffix: true })}</span>}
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
  businesses,
  baseQuery,
  connectedProviders = [],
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
      {selected ? <LeadWorkspace key={selected.id} lead={selected} businesses={businesses} connectedProviders={connectedProviders} /> : <div className="grid min-h-[420px] place-items-center p-8 text-center xl:min-h-full">
        <div className="max-w-sm"><span className="mx-auto grid size-12 place-items-center rounded-2xl border bg-background text-primary"><Sparkles className="size-5" /></span><h2 className="mt-4 font-semibold tracking-tight">Make the next conversation count</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Choose a prospect to review the evidence, refine a draft, and set a follow-up—all in one place.</p></div>
      </div>}
    </section>
  </div>;
}

function LeadWorkspace({ lead, businesses, connectedProviders }: { lead: SelectedLead; businesses: Business[]; connectedProviders: IntegrationProvider[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState((lead.outreachStatus as OutreachStage) || "new");
  const [notes, setNotes] = useState(lead.outreachNotes ?? "");
  const [followUpAt, setFollowUpAt] = useState(localDateTime(lead.followUpAt));
  const [drafts, setDrafts] = useState<LeadDrafts | null>(lead.drafts);
  const [draftTab, setDraftTab] = useState<"replyComment" | "directMessage" | "coldEmail">("replyComment");
  const [tone, setTone] = useState<DraftTone>("helpful");
  const [regenerating, setRegenerating] = useState(false);
  const [syncingProvider, setSyncingProvider] = useState<IntegrationProvider | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timeout = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timeout);
  }, [copied]);

  const name = lead.personName || lead.username || lead.company || "Anonymous lead";
  const selectedBusiness = useMemo(() => businesses.find((business) => business.id === lead.businessId), [businesses, lead.businessId]);
  const currentDraft = draftTab === "coldEmail"
    ? drafts?.coldEmail?.body ?? ""
    : drafts?.[draftTab] ?? "";
  const draftLabel = draftTab === "replyComment" ? "Reply" : draftTab === "directMessage" ? "Direct message" : "Email draft";

  function updateDraft(text: string) {
    setDrafts((current) => {
      const next = current ?? { replyComment: "", directMessage: "", coldEmail: null };
      if (draftTab === "coldEmail") return { ...next, coldEmail: { subject: next.coldEmail?.subject ?? "", body: text } };
      return { ...next, [draftTab]: text };
    });
    if (status === "new") setStatus("drafted");
  }

  function copyDraft() {
    const text = draftTab === "coldEmail" && drafts?.coldEmail
      ? `Subject: ${drafts.coldEmail.subject}\n\n${drafts.coldEmail.body}`
      : currentDraft;
    void navigator.clipboard.writeText(text).then(() => setCopied(true)).catch(() => setFeedback("Clipboard access was blocked. Select and copy the draft instead."));
  }

  async function regenerateDraft() {
    if (regenerating) return;
    setFeedback(null);
    setRegenerating(true);
    try {
      const response = await fetch(`/api/leads/${lead.id}/draft`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ channel: draftTab, tone }),
      });
      const result = (await response.json().catch(() => ({}))) as { drafts?: LeadDrafts; outreachStatus?: OutreachStage; error?: string };
      if (!response.ok || !result.drafts) {
        throw new Error(result.error || "Could not regenerate draft.");
      }
      setDrafts(result.drafts);
      if (result.outreachStatus) setStatus(result.outreachStatus);
      setFeedback(`Regenerated ${draftLabel.toLowerCase()} in ${DRAFT_TONES.find((t) => t.id === tone)?.label.toLowerCase()} tone.`);
      router.refresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not regenerate draft.");
    } finally {
      setRegenerating(false);
    }
  }

  function save() {
    setFeedback(null);
    const followUp = followUpAt ? new Date(followUpAt).toISOString() : null;
    startTransition(async () => {
      const result = await saveLeadOutreachAction(lead.id, { status, notes, followUpAt: followUp, drafts });
      if ("error" in result) setFeedback(result.error ?? "Could not save this lead.");
      else { setFeedback("Saved to your outreach history."); router.refresh(); }
    });
  }

  const syncTargets = connectedProviders.filter((p) => p !== "gmail");
  const gmailConnected = connectedProviders.includes("gmail");
  const syncMap = new Map(lead.integrationSyncs.map((s) => [s.provider, s]));

  async function syncToProvider(provider: IntegrationProvider) {
    if (syncingProvider) return;
    setFeedback(null);
    setSyncingProvider(provider);
    try {
      const result = await syncLeadToIntegrationAction(lead.id, provider);
      if ("error" in result) throw new Error(result.error ?? `Could not sync to ${INTEGRATION_PROVIDER_MAP[provider].name}.`);
      setFeedback(`Synced to ${INTEGRATION_PROVIDER_MAP[provider].name}.`);
      router.refresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not sync lead.");
    } finally {
      setSyncingProvider(null);
    }
  }

  async function saveGmailDraft() {
    if (syncingProvider || !lead.email || !drafts?.coldEmail) return;
    setFeedback(null);
    setSyncingProvider("gmail");
    try {
      const result = await saveLeadToGmailDraftAction({
        leadId: lead.id,
        subject: drafts.coldEmail.subject,
        body: drafts.coldEmail.body,
      });
      if ("error" in result) throw new Error(result.error ?? "Could not save draft to Gmail.");
      if (status === "new") setStatus("drafted");
      setFeedback("Saved cold email draft to your Gmail Drafts.");
      router.refresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not save draft to Gmail.");
    } finally {
      setSyncingProvider(null);
    }
  }

  return <div className="min-w-0">
    <div className="border-b px-5 py-5 sm:px-7 sm:py-6">
      <div className="flex items-start gap-3">
        <PlatformIcon platform={lead.platform} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><h2 className="truncate text-lg font-semibold tracking-[-0.025em]">{name}</h2><ScoreBadge score={lead.score} />{lead.isEvergreen && <span className="rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">Evergreen SEO</span>}</div>
          <p className="mt-1 truncate text-sm text-muted-foreground">{[lead.role, lead.company, lead.location].filter(Boolean).join(" · ") || platformMeta[lead.platform]?.label}</p>
          <p className="mt-1 text-xs text-muted-foreground">Found for {selectedBusiness?.name ?? lead.businessName} · {formatDistanceToNow(lead.createdAt, { addSuffix: true })}</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <a href={lead.postUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background px-2.5 text-xs font-medium transition-colors hover:bg-muted"><ExternalLink className="size-3.5" />Original conversation</a>
        {lead.profileUrl && <a href={lead.profileUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background px-2.5 text-xs font-medium transition-colors hover:bg-muted">Profile <ExternalLink className="size-3.5" /></a>}
        {lead.email && <a href={`mailto:${lead.email}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background px-2.5 text-xs font-medium transition-colors hover:bg-muted">{lead.email}</a>}
        <span className="ml-auto text-[11px] text-muted-foreground">Intent {lead.intentScore} · Fit {lead.fitScore}</span>
      </div>
      {syncTargets.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground"><Plug className="size-3" /> Sync:</span>
          {syncTargets.map((provider) => {
            const syncRecord = syncMap.get(provider);
            const synced = syncRecord?.status === "synced";
            const busy = syncingProvider === provider;
            return (
              <Button
                key={provider}
                type="button"
                size="xs"
                variant={synced ? "secondary" : "outline"}
                disabled={syncingProvider !== null}
                onClick={() => syncToProvider(provider)}
                className="gap-1"
              >
                {busy ? <Loader2 className="size-3 animate-spin" /> : synced ? <Check className="size-3 text-emerald-600" /> : null}
                {synced ? `${INTEGRATION_PROVIDER_MAP[provider].name} synced` : `Send to ${INTEGRATION_PROVIDER_MAP[provider].name}`}
              </Button>
            );
          })}
        </div>
      ) : (
        <div className="mt-3 flex items-center justify-between gap-2 border-t pt-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1"><Plug className="size-3" /> Connect HubSpot, Google Sheets, Notion, Slack, or Gmail</span>
          <Link href="/settings/integrations" className="font-medium text-primary hover:underline">Manage integrations</Link>
        </div>
      )}
    </div>

    <div className="grid gap-6 p-5 sm:p-7 2xl:grid-cols-[minmax(0,1fr)_250px]">
      <div className="min-w-0 space-y-6">
        <section>
          <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground"><span className="h-px w-5 bg-primary/60" />Signal evidence</div>
          <div className="rounded-xl border bg-muted/25 p-4"><p className="text-sm leading-6">{lead.reason || "The agent did not add a separate qualification note."}</p>{lead.postExcerpt && <blockquote className="mt-3 border-l-2 border-primary/40 pl-3 text-sm leading-6 text-muted-foreground">{lead.postExcerpt}</blockquote>}</div>
        </section>

        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground"><span className="h-px w-5 bg-primary/60" /><MessageCircle className="size-3.5 text-primary" />Message workshop</div><p className="mt-1 text-xs text-muted-foreground">Edit or regenerate the context-aware draft. Flowmuse will not send it.</p></div><div className="flex flex-wrap items-center gap-2">{draftTab === "coldEmail" && lead.email && drafts?.coldEmail && <>{gmailConnected && <Button type="button" size="sm" variant="default" disabled={syncingProvider !== null || !drafts.coldEmail.body.trim()} onClick={saveGmailDraft}>{syncingProvider === "gmail" ? <Loader2 className="animate-spin" /> : syncMap.get("gmail")?.status === "synced" ? <Check /> : <Mail />}{syncMap.get("gmail")?.status === "synced" ? "Update Gmail Draft" : "Save to Gmail Drafts"}</Button>}<a href={gmailComposeUrl(lead.email, drafts.coldEmail.subject, drafts.coldEmail.body)} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}><Mail /> Open in Gmail</a><a href={mailtoComposeUrl(lead.email, drafts.coldEmail.subject, drafts.coldEmail.body)} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}><ExternalLink /> Mail app</a></>}<Button type="button" size="sm" variant="outline" disabled={!currentDraft} onClick={copyDraft}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy draft"}</Button></div></div>
          <div className="overflow-hidden rounded-xl border">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/25 p-1">
              <div className="flex overflow-x-auto">
                {(["replyComment", "directMessage", "coldEmail"] as const).map((tab) => <button key={tab} type="button" disabled={tab === "coldEmail" && !lead.email} onClick={() => setDraftTab(tab)} className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40", draftTab === tab && "bg-background text-foreground shadow-sm")}>{tab === "coldEmail" ? <Send className="size-3.5" /> : <MessageCircle className="size-3.5" />}{tab === "replyComment" ? "Reply" : tab === "directMessage" ? "DM" : "Email"}</button>)}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 px-1.5 py-0.5">
                {DRAFT_TONES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTone(item.id)}
                    className={cn(
                      "rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                      tone === item.id ? "bg-primary/15 text-primary ring-1 ring-primary/30" : "text-muted-foreground hover:bg-background hover:text-foreground"
                    )}
                  >
                    {item.label}
                  </button>
                ))}
                <Button type="button" size="xs" variant="secondary" disabled={regenerating || (draftTab === "coldEmail" && !lead.email)} onClick={regenerateDraft} className="gap-1">
                  <RotateCw className={cn("size-3", regenerating && "animate-spin")} />
                  {regenerating ? "Writing…" : "Regenerate"}
                </Button>
              </div>
            </div>
            <div className="space-y-3 p-3 sm:p-4">
              {draftTab === "coldEmail" && <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">Subject <input value={drafts?.coldEmail?.subject ?? ""} onChange={(event) => { setDrafts((current) => ({ ...(current ?? { replyComment: "", directMessage: "", coldEmail: null }), coldEmail: { subject: event.target.value, body: current?.coldEmail?.body ?? "" } })); if (status === "new") setStatus("drafted"); }} className="h-9 rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring" placeholder="A useful subject line" /></label>}
              <label className="sr-only" htmlFor={`draft-${lead.id}`}>{draftLabel}</label>
              <Textarea id={`draft-${lead.id}`} value={currentDraft} onChange={(event) => updateDraft(event.target.value)} className="min-h-32 resize-y border-0 bg-transparent px-1 py-1 text-sm leading-6 shadow-none focus-visible:ring-0" placeholder={drafts ? `Refine the ${draftLabel.toLowerCase()} before you use it…` : "No draft was generated. You can write your own here…"} />
              <div className="flex items-center justify-between border-t pt-3 text-[10px] text-muted-foreground"><span>{currentDraft.length} characters</span><span>Human review required before sending</span></div>
            </div>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">Pipeline stage
            <select value={status} onChange={(event) => setStatus(event.target.value as OutreachStage)} className="h-10 rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">{stages.map((stage) => <option key={stage.id} value={stage.id}>{stage.label}</option>)}</select>
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">Next follow-up
            <input type="datetime-local" value={followUpAt} onChange={(event) => setFollowUpAt(event.target.value)} className="h-10 rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground sm:col-span-2">Private notes
            <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} className="min-h-20 resize-y text-sm leading-6" maxLength={5_000} placeholder="Capture context for your next conversation…" />
          </label>
        </section>
        {feedback && <p role="status" className="text-xs text-muted-foreground">{feedback}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"><p className="text-[11px] leading-5 text-muted-foreground">Save changes to update the stage, draft, notes, and reminder together.</p><Button onClick={save} disabled={pending}>{pending ? "Saving…" : "Save lead"}</Button></div>
      </div>

      <aside className="space-y-5">
        <section className="rounded-xl border bg-muted/20 p-4"><div className="flex items-center gap-2 text-xs font-semibold"><CalendarClock className="size-3.5 text-primary" />Next action</div><p className="mt-3 text-sm font-medium">{lead.followUpAt ? formatDistanceToNow(lead.followUpAt, { addSuffix: true }) : "Choose a follow-up date"}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Flowmuse will surface a reminder in your notification center when it’s due.</p></section>
        <section><div className="mb-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground"><span className="h-px w-5 bg-primary/60" /><FileText className="size-3.5 text-primary" />Activity</div>
          {lead.activities.length ? <ol className="space-y-0">{lead.activities.map((activity, index) => <li key={`${activity.createdAt.toISOString()}-${index}`} className="relative flex gap-3 pb-4 last:pb-0"><span className="relative z-10 mt-1.5 size-2 shrink-0 rounded-full border border-primary/40 bg-background" />{index < lead.activities.length - 1 && <span className="absolute bottom-0 left-[3px] top-3 w-px bg-border" />}<div className="min-w-0"><p className="text-xs leading-5">{activity.detail}</p><time className="mt-0.5 block text-[10px] text-muted-foreground" dateTime={activity.createdAt.toISOString()}>{formatDistanceToNow(activity.createdAt, { addSuffix: true })}</time></div></li>)}</ol> : <p className="text-xs leading-5 text-muted-foreground">Edits and follow-up changes will appear here.</p>}
        </section>
      </aside>
    </div>
  </div>;
}
