"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import {
  Archive, Check, Copy, ExternalLink, Link2, Mail, RotateCw, Sparkles,
} from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button, buttonVariants } from "@/components/ui/button";
import { PlatformIcon, ScoreBadge, platformMeta } from "@/components/app/brand";
import { toast } from "@/components/ui/toast";
import { bulkUpdateLeadLifecycleAction } from "@/app/actions/leads";
import { DRAFT_TONES, gmailComposeUrl, mailtoComposeUrl, type DraftChannel, type DraftTone } from "@/lib/draft-tones";
import type { Lead, LeadDrafts } from "@/db/schema";
import { cn } from "@/lib/utils";

const lifecycleOptions: { value: string; label: string }[] = [
  { value: "new", label: "New" },
  { value: "drafted", label: "Drafted" },
  { value: "contacted", label: "Contacted" },
  { value: "replied", label: "Replied" },
  { value: "won", label: "Won" },
  { value: "not_a_fit", label: "Not a fit" },
];

export function displayName(lead: Lead) {
  return lead.personName || lead.username || lead.company || "Anonymous";
}

/** "Today", "Yesterday", "3d ago", then a short date. Always relative to discovery. */
export function freshnessLabel(date: Date | string) {
  const value = new Date(date);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  if (value >= startOfToday) return "Today";
  const days = Math.floor((startOfToday.getTime() - value.getTime()) / 86_400_000);
  if (days <= 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return value.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function ScoreMeter({ label, weight, value }: { label: string; weight: string; value: number }) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12px] font-medium text-foreground">{label}</span>
        <span className="text-[11px] text-ink-tertiary">
          {weight} · <span className="text-foreground tabular-nums">{value}</span>
        </span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-secondary">
        <div
          className="h-full rounded-full bg-primary/80"
          style={{ width: `${Math.max(2, Math.min(100, value))}%` }}
        />
      </div>
    </div>
  );
}

export function LeadDrawer({
  lead,
  open,
  onOpenChange,
}: {
  lead: Lead | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!lead) return null;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 overflow-hidden p-0 sm:max-w-[560px]">
        <LeadDrawerBody key={lead.id} lead={lead} onClose={() => onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  );
}

function LeadDrawerBody({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [lifecycle, setLifecycle] = useState(lead.outreachStatus);
  const [drafts, setDrafts] = useState<LeadDrafts | null>(lead.drafts);
  const [tone, setTone] = useState<DraftTone>("helpful");
  const [regenChannel, setRegenChannel] = useState<DraftChannel | "both" | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);

  const meta = platformMeta[lead.platform];
  const formulaMatches = Math.round(lead.intentScore * 0.6 + lead.fitScore * 0.4) === lead.score;
  const identity = [lead.role, lead.company, lead.location].filter(Boolean).join(" · ");

  const moveTo = (status: string) => {
    const previous = lifecycle;
    setLifecycle(status);
    startTransition(async () => {
      const result = await bulkUpdateLeadLifecycleAction([lead.id], status);
      if ("error" in result) {
        setLifecycle(previous);
        toast.add({ type: "error", title: "Could not update the lead", description: result.error });
        return;
      }
      router.refresh();
    });
  };

  async function regenerate(channel: DraftChannel | "both") {
    if (regenChannel) return;
    setDraftError(null);
    setRegenChannel(channel);
    try {
      const response = await fetch(`/api/leads/${lead.id}/draft`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ channel, tone }),
      });
      const result = (await response.json().catch(() => ({}))) as { drafts?: LeadDrafts; error?: string };
      if (!response.ok || !result.drafts) throw new Error(result.error || "Could not generate a draft.");
      setDrafts(result.drafts);
      router.refresh();
    } catch (error) {
      setDraftError(error instanceof Error ? error.message : "Could not generate a draft.");
    } finally {
      setRegenChannel(null);
    }
  }


  const copy = (value: string, label: string) => {
    navigator.clipboard?.writeText(value).then(
      () => toast.add({ title: `${label} copied` }),
      () => toast.add({ type: "error", title: "Could not copy" })
    );
  };

  return (
    <>
      <SheetHeader className="gap-0 border-b px-5 py-4 pr-12">
        <div className="flex items-start gap-3">
          <PlatformIcon platform={lead.platform} size="md" />
          <div className="min-w-0 flex-1">
            <SheetTitle className="truncate text-[17px] leading-tight">{displayName(lead)}</SheetTitle>
            <SheetDescription className="mt-0.5 truncate text-[12.5px]">
              {identity || meta?.label}
            </SheetDescription>
          </div>
          <ScoreBadge score={lead.score} />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          <span className="rounded-md border border-border bg-surface-raised px-1.5 py-0.5">{meta?.label}</span>
          <span className="rounded-md border border-border bg-surface-raised px-1.5 py-0.5">
            Found {freshnessLabel(lead.createdAt)} · {formatDistanceToNow(new Date(lead.createdAt), { addSuffix: true })}
          </span>
          {lead.isEvergreen && (
            <span className="rounded-md border border-brand/30 bg-brand/10 px-1.5 py-0.5 font-medium text-brand-bright">
              Evergreen signal
            </span>
          )}
        </div>
      </SheetHeader>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <section className="space-y-2.5">
          <h3 className="text-[11px] font-medium tracking-[0.12em] text-ink-tertiary uppercase">Why the agent picked it</h3>
          <p className="text-[13.5px] leading-6">{lead.reason || "No reason was recorded for this lead."}</p>
          {lead.postExcerpt && (
            <blockquote className="rounded-md border-l-2 border-brand/40 bg-surface-raised/60 py-2 pr-2 pl-3 text-[13px] leading-6 text-muted-foreground italic">
              {lead.postExcerpt}
            </blockquote>
          )}
        </section>

        <section className="space-y-2.5 rounded-lg border bg-surface-raised/40 p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-medium tracking-[0.12em] text-ink-tertiary uppercase">How the score was made</h3>
            <span className="text-[11px] text-muted-foreground tabular-nums">total {lead.score}</span>
          </div>
          <ScoreMeter label="Buyer intent" weight="60% weight" value={lead.intentScore} />
          <ScoreMeter label="ICP fit" weight="40% weight" value={lead.fitScore} />
          <p className="text-[11.5px] leading-5 text-muted-foreground">
            {formulaMatches
              ? "Combined score = 60% buying intent + 40% fit, rated by the lead agent when it found this post."
              : "Saved score from an earlier scoring run; the intent and fit ratings above are what the agent stored."}
          </p>
        </section>

        <section className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[12.5px]">
          <div>
            <p className="text-[11px] tracking-[0.08em] text-ink-tertiary uppercase">Signal freshness</p>
            <p className="mt-0.5">Found {formatDistanceToNow(new Date(lead.createdAt), { addSuffix: true })}</p>
          </div>
          <div>
            <p className="text-[11px] tracking-[0.08em] text-ink-tertiary uppercase">Post date</p>
            <p className="mt-0.5">
              {lead.postedAt ? formatDistanceToNow(new Date(lead.postedAt), { addSuffix: true }) : "Not stated by the source"}
            </p>
          </div>
          <div>
            <p className="text-[11px] tracking-[0.08em] text-ink-tertiary uppercase">Discovered by</p>
            <p className="mt-0.5 capitalize">{lead.source === "computer" ? "Cloud computer" : "Web search"}</p>
          </div>
          <div>
            <p className="text-[11px] tracking-[0.08em] text-ink-tertiary uppercase">Outreach status</p>
            <NativeSelect
              size="sm"
              value={lifecycle}
              disabled={pending}
              aria-label="Outreach status"
              onChange={(event) => moveTo(event.target.value)}
              className="mt-1"
            >
              {lifecycleOptions.map((option) => (
                <NativeSelectOption key={option.value} value={option.value}>
                  {option.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </section>

        {lead.email ? (
          <section className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2">
            <Mail className="size-3.5 shrink-0 text-ink-tertiary" />
            <span className="font-mono text-[12.5px]">{lead.email}</span>
            <span className="text-[11px] text-muted-foreground">
              {lead.emailSource === "post" ? "from their post" : lead.emailSource === "hunter" ? "Hunter.io" : "company website"}
              {lead.emailConfidence != null && ` · ${lead.emailConfidence}% confidence`}
            </span>
            <button
              type="button"
              onClick={() => copy(lead.email!, "Email")}
              className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <Copy className="size-3" /> Copy
            </button>
          </section>
        ) : (
          <p className="rounded-lg border border-dashed px-3 py-2 text-[12px] text-muted-foreground">
            No verified email yet — reach out on {meta?.label} instead.
          </p>
        )}

        <div className="flex flex-wrap gap-1.5">
          <a
            href={lead.postUrl}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}
          >
            Open original <ExternalLink className="size-3" />
          </a>
          {lead.profileUrl && (
            <a
              href={lead.profileUrl}
              target="_blank"
              rel="noreferrer"
              className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "gap-1.5")}
            >
              Profile <ExternalLink className="size-3" />
            </a>
          )}
          <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => copy(lead.postUrl, "Source link")}>
            <Link2 className="size-3" /> Copy link
          </Button>
          {confirmArchive ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-destructive/30 bg-destructive/5 px-1.5 text-[12px]">
              Archive this lead?
              <Button
                variant="destructive"
                size="xs"
                onClick={() => {
                  startTransition(async () => {
                    const result = await bulkUpdateLeadLifecycleAction([lead.id], "not_a_fit");
                    if ("error" in result) {
                      toast.add({ type: "error", title: "Could not archive", description: result.error });
                      return;
                    }
                    toast.add({ title: "Lead archived" });
                    onClose();
                    router.refresh();
                  });
                }}
              >
                Archive
              </Button>
              <Button variant="ghost" size="xs" onClick={() => setConfirmArchive(false)}>
                Cancel
              </Button>
            </span>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto gap-1.5 text-muted-foreground"
              onClick={() => setConfirmArchive(true)}
            >
              <Archive className="size-3" /> Archive
            </Button>
          )}
        </div>

        <section className="space-y-3 border-t pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-medium tracking-[0.12em] text-ink-tertiary uppercase">Outreach drafts</h3>
            {drafts && (
              <div className="flex flex-wrap gap-0.5">
                {DRAFT_TONES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTone(item.id)}
                    className={cn(
                      "rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-colors",
                      tone === item.id ? "bg-primary/15 text-primary ring-1 ring-primary/30" : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {draftError && <p role="alert" className="text-xs text-destructive">{draftError}</p>}

          {drafts ? (
            <div className="space-y-2.5">
              {drafts.replyComment && (
                <DraftBlock label="Reply comment" text={drafts.replyComment} regenerating={regenChannel === "replyComment"} onRegenerate={() => regenerate("replyComment")} />
              )}
              {drafts.directMessage && (
                <DraftBlock label="Direct message" text={drafts.directMessage} regenerating={regenChannel === "directMessage"} onRegenerate={() => regenerate("directMessage")} />
              )}
              {drafts.coldEmail && (
                <DraftBlock
                  label="Cold email"
                  text={`Subject: ${drafts.coldEmail.subject}\n\n${drafts.coldEmail.body}`}
                  regenerating={regenChannel === "coldEmail"}
                  onRegenerate={() => regenerate("coldEmail")}
                  emailCompose={lead.email ? { email: lead.email, subject: drafts.coldEmail.subject, body: drafts.coldEmail.body } : undefined}
                />
              )}
              {!drafts.replyComment && !drafts.directMessage && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed p-3 text-[12.5px] text-muted-foreground">
                  <span>No drafts yet for this lead.</span>
                  <Button type="button" size="xs" variant="outline" disabled={!!regenChannel} onClick={() => regenerate("both")} className="gap-1">
                    {regenChannel ? <RotateCw className="size-3 animate-spin" /> : <Sparkles className="size-3" />}
                    Write a reply
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed p-3 text-[12.5px] text-muted-foreground">
              <span>No drafts yet for this lead.</span>
              <Button type="button" size="xs" variant="outline" disabled={!!regenChannel} onClick={() => regenerate("both")} className="gap-1">
                {regenChannel ? <RotateCw className="size-3 animate-spin" /> : <Sparkles className="size-3" />}
                Write a reply
              </Button>
            </div>
          )}

          {drafts && (
            <p className="rounded-md border border-chart-2/25 bg-chart-2/5 p-2.5 text-[11px] leading-5 text-muted-foreground">
              Suggestions only — Flowmuse never posts or sends for you. Check the platform’s rules and applicable marketing law
              before reaching out; a public post is not consent to receive marketing.
            </p>
          )}
        </section>
      </div>
    </>
  );
}

function DraftBlock({
  label,
  text,
  regenerating,
  onRegenerate,
  emailCompose,
}: {
  label: string;
  text: string;
  regenerating?: boolean;
  onRegenerate?: () => void;
  emailCompose?: { email: string; subject: string; body: string };
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-lg border bg-background/40">
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b px-2.5 py-1.5">
        <span className="text-[11.5px] font-medium text-muted-foreground">{label}</span>
        <div className="flex flex-wrap items-center gap-1">
          {emailCompose && (
            <>
              <a
                href={gmailComposeUrl(emailCompose.email, emailCompose.subject, emailCompose.body)}
                target="_blank"
                rel="noreferrer"
                className={cn(buttonVariants({ variant: "ghost", size: "xs" }), "gap-1 text-[11px]")}
              >
                <Mail className="size-3" /> Gmail
              </a>
              <a
                href={mailtoComposeUrl(emailCompose.email, emailCompose.subject, emailCompose.body)}
                className={cn(buttonVariants({ variant: "ghost", size: "xs" }), "gap-1 text-[11px]")}
              >
                <ExternalLink className="size-3" /> Mail
              </a>
            </>
          )}
          {onRegenerate && (
            <button
              type="button"
              disabled={regenerating}
              onClick={onRegenerate}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"
            >
              <RotateCw className={cn("size-3", regenerating && "animate-spin")} />
              {regenerating ? "Writing…" : "Regenerate"}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(text).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
      <p className="px-2.5 py-2 text-[12.5px] leading-6 whitespace-pre-wrap">{text}</p>
    </div>
  );
}
