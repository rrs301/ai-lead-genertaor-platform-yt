import { ArrowUpRight, Check, Copy, Sparkles } from "lucide-react";
import { PlatformIcon } from "@/components/app/brand";
import { cn } from "@/lib/utils";

/* Quiet, flat product mocks for the marketing page. Purely decorative. */

function Score({ value }: { value: number }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-medium",
        value >= 80 ? "bg-primary/30 text-brand-ink" : "bg-secondary text-foreground/65"
      )}
    >
      {value}
    </span>
  );
}

export function MockFrame({
  label,
  meta,
  children,
  className,
}: {
  label: string;
  meta?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <figure
      aria-hidden="true"
      className={cn(
        "overflow-hidden rounded-2xl border border-black/[0.06] bg-card shadow-[0_1px_2px_rgba(16,18,12,0.04),0_24px_60px_-48px_rgba(16,18,12,0.45)] dark:border-white/10",
        className
      )}
    >
      <div className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex shrink-0 gap-1" aria-hidden="true">
            <span className="size-1.5 rounded-full bg-border-strong" />
            <span className="size-1.5 rounded-full bg-border-strong" />
            <span className="size-1.5 rounded-full bg-border-strong" />
          </span>
          <span className="truncate text-[11px] font-medium text-foreground/80">{label}</span>
        </div>
        {meta && <span className="shrink-0 font-mono text-[9.5px] uppercase tracking-[0.12em] text-foreground/65">{meta}</span>}
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </figure>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-foreground/65">{children}</p>;
}

/* ---------- Feature mock: business profile ---------- */

export function ProfileMock() {
  return (
    <MockFrame label="northstarcrm.io" meta="Profile extracted">
      <div className="space-y-4">
        <div>
          <Eyebrow>Positioning</Eyebrow>
          <p className="mt-1.5 text-[12.5px] leading-5 text-foreground/85">
            Lightweight CRM for 5–25 person B2B teams replacing spreadsheets without enterprise setup overhead.
          </p>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl bg-secondary/70 p-3 dark:bg-white/[0.04]">
            <Eyebrow>Buyer roles</Eyebrow>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {["Founder", "Head of Ops", "Sales lead"].map((role) => (
                <span
                  key={role}
                  className="rounded-full border border-black/[0.06] bg-card px-2.5 py-0.5 text-[10.5px] font-medium dark:border-white/10"
                >
                  {role}
                </span>
              ))}
            </div>
          </div>
          <div className="rounded-xl bg-secondary/70 p-3 dark:bg-white/[0.04]">
            <Eyebrow>Pain points</Eyebrow>
            <ul className="mt-1.5 space-y-1 text-[11px] leading-4 text-foreground/75">
              <li>Outgrowing shared spreadsheets</li>
              <li>Heavy enterprise CRM onboarding</li>
            </ul>
          </div>
        </div>

        <div className="rounded-xl border border-dashed border-border-strong/70 p-3">
          <div className="flex items-center gap-1.5">
            <Sparkles className="size-3 text-brand-ink" aria-hidden="true" />
            <Eyebrow>Generated buyer queries</Eyebrow>
          </div>
          <div className="mt-2 space-y-1.5 font-mono text-[10.5px] leading-4 text-foreground/75">
            <p>&ldquo;outgrown spreadsheets&rdquo; crm</p>
            <p>&ldquo;lightweight crm&rdquo; for small teams</p>
            <p>hubspot too heavy alternative</p>
          </div>
        </div>
      </div>
    </MockFrame>
  );
}

/* ---------- Feature mock: qualified conversation ---------- */

export function SignalMock() {
  return (
    <MockFrame label="Discovery run · 14 qualified" meta="< 30 days">
      <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-secondary/60 px-3 py-2 dark:bg-white/[0.04]">
        <span className="font-mono text-[10px] text-foreground/65">query</span>
        <span className="truncate font-mono text-[10.5px] text-foreground/85">&ldquo;outgrown spreadsheets&rdquo; OR &ldquo;lightweight crm&rdquo;</span>
      </div>

      <div className="mt-3 divide-y divide-border/60">
        {[
          {
            platform: "reddit" as const,
            source: "r/smallbusiness",
            age: "4h",
            score: 94,
            quote: "Our 8-person team has outgrown spreadsheets. Looking for a CRM that doesn't take a month to configure.",
          },
          {
            platform: "hackernews" as const,
            source: "Ask HN",
            age: "1d",
            score: 86,
            quote: "What lightweight CRM are early B2B teams using when HubSpot feels too heavy?",
          },
        ].map((lead) => (
          <article key={lead.source} className="py-3 first:pt-2.5 last:pb-1">
            <div className="flex items-center gap-2">
              <PlatformIcon platform={lead.platform} size="xs" />
              <span className="text-[11px] font-medium">{lead.source}</span>
              <span className="font-mono text-[10px] text-foreground/65">· {lead.age} ago</span>
              <span className="ml-auto">
                <Score value={lead.score} />
              </span>
            </div>
            <p className="mt-2 text-[11.5px] leading-5 text-foreground/85">{lead.quote}</p>
            <p className="mt-1.5 inline-flex items-center gap-1 text-[10px] text-foreground/65">
              Asking for alternatives
              <span className="mx-1 opacity-40">·</span>
              <span className="inline-flex items-center gap-0.5 text-foreground/60">
                Source <ArrowUpRight className="size-2.5" aria-hidden="true" />
              </span>
            </p>
          </article>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-3">
        <span className="text-[10px] text-foreground/65">Intent 94 · Fit 88 · Recent</span>
        <span className="inline-flex items-center gap-1 rounded-md bg-primary/25 px-2 py-0.5 text-[10px] font-medium text-brand-ink">
          <Check className="size-2.5" aria-hidden="true" /> Qualified
        </span>
      </div>
    </MockFrame>
  );
}

/* ---------- Feature mock: outreach draft ---------- */

export function DraftMock() {
  return (
    <MockFrame label="Prepared for u/mchen_ops" meta="Draft">
      <div className="mb-3 flex gap-1 text-[10.5px]">
        {["Reply", "DM", "Email"].map((tab, i) => (
          <span
            key={tab}
            className={cn(
              "rounded-md px-2.5 py-1 font-medium",
              i === 0 ? "bg-foreground text-background" : "text-foreground/65"
            )}
          >
            {tab}
          </span>
        ))}
      </div>

      <div className="rounded-xl border border-border/70 bg-secondary/40 p-3.5 dark:bg-white/[0.035]">
        <p className="text-[11.5px] leading-[1.65] text-foreground/85">
          &ldquo;Congrats on growing past spreadsheets — most teams hit that wall around eight people. Happy to share the setup
          checklist we use for lightweight CRMs if it&rsquo;s useful.&rdquo;
        </p>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10px] text-foreground/65">
          <span className="size-1.5 rounded-full bg-border-strong" aria-hidden="true" />
          Not sent · You review every word
        </span>
        <span className="inline-flex items-center gap-1 rounded-md border border-border/80 px-2 py-1 text-[10px] font-medium">
          <Copy className="size-2.5" aria-hidden="true" /> Copy
        </span>
      </div>
    </MockFrame>
  );
}

/* ---------- Hero cards ---------- */

export function MiniSignals() {
  return (
    <div className="space-y-2" aria-hidden="true">
      {[
        { platform: "reddit" as const, source: "r/smallbusiness", score: 94 },
        { platform: "hackernews" as const, source: "Ask HN", score: 86 },
      ].map((lead) => (
        <div key={lead.source} className="flex items-center gap-2 rounded-lg bg-secondary/60 px-2.5 py-2 dark:bg-white/[0.04]">
          <PlatformIcon platform={lead.platform} size="xs" />
          <span className="truncate text-[10.5px] font-medium">{lead.source}</span>
          <span className="ml-auto">
            <Score value={lead.score} />
          </span>
        </div>
      ))}
      <p className="truncate text-[10.5px] text-foreground/65">+ 12 more this run</p>
    </div>
  );
}

export function MiniEvidence() {
  return (
    <div className="space-y-2.5" aria-hidden="true">
      <p className="text-[11px] leading-[1.6] text-foreground/80">
        &ldquo;Our 8-person team has outgrown spreadsheets.&rdquo;
      </p>
      <div className="flex flex-wrap gap-1.5">
        {["Asking for alternatives", "Team size match"].map((tag) => (
          <span key={tag} className="rounded-full border border-black/[0.06] bg-card px-2 py-0.5 text-[10px] dark:border-white/10">
            {tag}
          </span>
        ))}
      </div>
      <div className="space-y-1.5">
        {[
          { label: "Intent", value: 94 },
          { label: "Fit", value: 88 },
        ].map((row) => (
          <div key={row.label} className="flex items-center gap-2">
            <span className="w-9 text-[10px] text-foreground/65">{row.label}</span>
            <span className="h-1 flex-1 overflow-hidden rounded-full bg-border/70">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${row.value}%` }} />
            </span>
            <span className="w-5 text-right font-mono text-[10px]">{row.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MiniDraft() {
  return (
    <div className="space-y-2" aria-hidden="true">
      <div className="rounded-lg border border-border/70 bg-secondary/40 p-2.5 text-[11px] leading-[1.6] text-foreground/85">
        &ldquo;Congrats on growing past spreadsheets — happy to share what worked at that size.&rdquo;
      </div>
      <div className="flex items-center gap-1.5 text-[10px] text-foreground/65">
        <span className="size-1.5 rounded-full bg-border-strong" />
        Draft · not sent
      </div>
    </div>
  );
}
