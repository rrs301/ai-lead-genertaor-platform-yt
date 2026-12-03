"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { Check, Copy, ExternalLink, Mail, RotateCw } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button, buttonVariants } from "@/components/ui/button";
import { PlatformIcon, ScoreBadge, platformMeta } from "@/components/app/brand";
import { useLeadRun } from "@/components/app/lead-run-provider";
import { updateLeadStatusAction } from "@/app/actions/leads";
import { DRAFT_TONES, gmailComposeUrl, mailtoComposeUrl, type DraftChannel, type DraftTone } from "@/lib/draft-tones";
import type { Lead, LeadDrafts } from "@/db/schema";
import { cn } from "@/lib/utils";

const statusTone: Record<Lead["status"], string> = {
  new: "text-muted-foreground bg-secondary",
  contacted: "text-chart-2 bg-chart-2/10",
  replied: "text-primary bg-primary/10",
  ignored: "text-muted-foreground bg-secondary",
};
const statusLabel: Record<Lead["status"], string> = { new: "New", contacted: "Contacted", replied: "Replied", ignored: "Ignored" };
const stageLabel: Record<string, string> = { new: "New", drafted: "Drafted", contacted: "Contacted", replied: "Replied", won: "Won", not_a_fit: "Not a fit" };
const stageTone: Record<string, string> = { new: statusTone.new, drafted: "text-violet-700 bg-violet-500/10 dark:text-violet-300", contacted: statusTone.contacted, replied: statusTone.replied, won: "text-emerald-700 bg-emerald-500/10 dark:text-emerald-300", not_a_fit: statusTone.ignored };

const displayName = (l: Lead) => l.personName || l.username || l.company || "Anonymous";

export function LeadsList({ leads }: { leads: Lead[] }) {
  const router = useRouter();
  const { dataVersion } = useLeadRun();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = leads.find((l) => l.id === openId) ?? null;

  // New leads arrive while a run is going — refresh the server-rendered list.
  useEffect(() => {
    if (dataVersion) router.refresh();
  }, [dataVersion, router]);

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="px-4 py-3 font-medium">Lead</th>
              <th className="px-4 py-3 font-medium">Why picked</th>
              <th className="px-4 py-3 font-medium">Fit</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="hidden px-4 py-3 font-medium xl:table-cell">Email</th>
            </tr>
          </thead>
          <tbody>
            {leads.map((l) => (
              <tr
                key={l.id}
                onClick={() => setOpenId(l.id)}
                className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-secondary/40"
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <PlatformIcon platform={l.platform} />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setOpenId(l.id);
                        }}
                        className="max-w-48 truncate text-left font-medium hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {displayName(l)}
                      </button>
                      <p className="max-w-48 truncate text-xs text-muted-foreground">
                        {[l.role, l.company].filter(Boolean).join(" · ") || platformMeta[l.platform]?.label}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="max-w-80 px-4 py-3 text-muted-foreground">
                  <p className="line-clamp-2">{l.reason}</p>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <ScoreBadge score={l.score} />
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={cn("rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap", stageTone[l.outreachStatus] ?? statusTone[l.status])}>
                      {stageLabel[l.outreachStatus] ?? statusLabel[l.status]}
                    </span>
                    {l.isEvergreen && (
                      <span className="rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap text-primary">
                        Evergreen
                      </span>
                    )}
                  </div>
                </td>
                <td className="hidden px-4 py-3 xl:table-cell">
                  {l.email ? (
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                      <Mail className="size-3.5" />
                      {l.email}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={!!open} onOpenChange={(v) => !v && setOpenId(null)}>
        {open && <LeadDetail lead={open} />}
      </Dialog>
    </>
  );
}

function LeadDetail({ lead }: { lead: Lead }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState(lead.status);
  const [drafts, setDrafts] = useState<LeadDrafts | null>(lead.drafts);
  const [tone, setTone] = useState<DraftTone>("helpful");
  const [regenChannel, setRegenChannel] = useState<DraftChannel | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);

  const changeStatus = (next: Lead["status"]) => {
    setStatus(next);
    startTransition(async () => {
      const res = await updateLeadStatusAction(lead.id, next);
      if ("error" in res) setStatus(lead.status);
      router.refresh();
    });
  };

  async function regenerate(channel: DraftChannel) {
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
      if (!response.ok || !result.drafts) throw new Error(result.error || "Could not regenerate draft.");
      setDrafts(result.drafts);
      router.refresh();
    } catch (error) {
      setDraftError(error instanceof Error ? error.message : "Could not regenerate draft.");
    } finally {
      setRegenChannel(null);
    }
  }

  return (
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
      <DialogHeader>
        <div className="flex items-center gap-3">
          <PlatformIcon platform={lead.platform} size="lg" />
          <div className="min-w-0">
            <DialogTitle className="truncate">{displayName(lead)}</DialogTitle>
            <DialogDescription className="truncate">
              {[lead.role, lead.company, lead.location].filter(Boolean).join(" · ") || platformMeta[lead.platform]?.label}
              {lead.postedAt && ` · ${formatDistanceToNow(new Date(lead.postedAt), { addSuffix: true })}`}
            </DialogDescription>
          </div>
          <span className="ml-auto flex flex-wrap items-center gap-1.5">
            {lead.isEvergreen && (
              <span className="rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                Evergreen SEO
              </span>
            )}
            <ScoreBadge score={lead.score} />
          </span>
        </div>
      </DialogHeader>

      <div className="space-y-4">
        <p className="text-sm">{lead.reason}</p>
        {lead.postExcerpt && (
          <blockquote className="border-l-2 pl-3 text-sm text-muted-foreground italic">{lead.postExcerpt}</blockquote>
        )}

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <a href={lead.postUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
            Open post <ExternalLink className="size-3" />
          </a>
          {lead.profileUrl && (
            <a href={lead.profileUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
              Profile <ExternalLink className="size-3" />
            </a>
          )}
          <span className="text-muted-foreground">
            Intent {lead.intentScore} · Fit {lead.fitScore}
          </span>
          <span className="ml-auto inline-flex items-center gap-2">
            <span className="text-muted-foreground">Status</span>
            <NativeSelect
              size="sm"
              value={status}
              disabled={pending}
              onChange={(e) => changeStatus(e.target.value as Lead["status"])}
            >
              {Object.entries(statusLabel).map(([value, label]) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </span>
        </div>

        {lead.email && (
          <p className="inline-flex items-center gap-1.5 font-mono text-xs">
            <Mail className="size-3.5 text-muted-foreground" /> {lead.email}
            <span className="font-sans text-muted-foreground">
              ({lead.emailSource === "post" ? "from their post" : lead.emailSource === "hunter" ? "Hunter.io" : "company website"}
              {lead.emailConfidence != null && ` · ${lead.emailConfidence}% confidence`})
            </span>
          </p>
        )}

        {drafts ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2">
              <span className="text-xs font-medium text-muted-foreground">Draft tone</span>
              <div className="flex flex-wrap gap-1">
                {DRAFT_TONES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTone(item.id)}
                    className={cn(
                      "rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors",
                      tone === item.id ? "bg-primary/15 text-primary ring-1 ring-primary/30" : "text-muted-foreground hover:bg-background hover:text-foreground"
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            {draftError && <p role="alert" className="text-xs text-destructive">{draftError}</p>}
            <Draft
              label="Reply comment"
              text={drafts.replyComment}
              regenerating={regenChannel === "replyComment"}
              onRegenerate={() => regenerate("replyComment")}
            />
            <Draft
              label="Direct message"
              text={drafts.directMessage}
              regenerating={regenChannel === "directMessage"}
              onRegenerate={() => regenerate("directMessage")}
            />
            {drafts.coldEmail && (
              <Draft
                label="Cold email"
                text={`Subject: ${drafts.coldEmail.subject}\n\n${drafts.coldEmail.body}`}
                regenerating={regenChannel === "coldEmail"}
                onRegenerate={() => regenerate("coldEmail")}
                emailCompose={lead.email ? { email: lead.email, subject: drafts.coldEmail.subject, body: drafts.coldEmail.body } : undefined}
              />
            )}
            <div className="space-y-1 rounded-md border border-chart-2/25 bg-chart-2/5 p-3 text-xs text-muted-foreground">
              <p>These are suggestions only. Check the recipient platform’s rules and applicable marketing laws before sending. A public post or profile does not by itself mean the person agreed to receive outreach.</p>
              {drafts.coldEmail && <p>Before sending commercial email, verify the recipient type and location, use accurate sender details, include any required postal address and opt-out method, and honor prior objections.</p>}
              <p>Flowmuse never posts or sends messages for you. You decide whether to use each draft.</p>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-lg border p-3 text-xs text-muted-foreground">
            <span>No drafts for this lead yet.</span>
            <Button type="button" size="xs" variant="outline" disabled={!!regenChannel} onClick={() => regenerate("replyComment")} className="gap-1">
              <RotateCw className={cn("size-3", regenChannel && "animate-spin")} />
              Generate reply
            </Button>
          </div>
        )}
      </div>
    </DialogContent>
  );
}

function Draft({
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
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {emailCompose && (
            <>
              <a
                href={gmailComposeUrl(emailCompose.email, emailCompose.subject, emailCompose.body)}
                target="_blank"
                rel="noreferrer"
                className={cn(buttonVariants({ variant: "ghost", size: "xs" }), "gap-1 text-xs")}
              >
                <Mail className="size-3" />
                Gmail
              </a>
              <a
                href={mailtoComposeUrl(emailCompose.email, emailCompose.subject, emailCompose.body)}
                className={cn(buttonVariants({ variant: "ghost", size: "xs" }), "gap-1 text-xs")}
              >
                <ExternalLink className="size-3" />
                Mail
              </a>
            </>
          )}
          {onRegenerate && (
            <button
              type="button"
              disabled={regenerating}
              onClick={onRegenerate}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"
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
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
      <p className="px-3 py-2 text-sm whitespace-pre-wrap">{text}</p>
    </div>
  );
}
