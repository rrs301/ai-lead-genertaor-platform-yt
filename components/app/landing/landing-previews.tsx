"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  Globe,
  Mail,
  MessageSquare,
  Search,
  Sparkles,
  Target,
} from "lucide-react";
import { PlatformIcon, ScoreBadge } from "@/components/app/brand";
import { SHOWCASE_TABS, type ShowcaseTabId } from "@/components/app/landing/landing-data";
import {
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_EASE_QUICK,
  RevealBlock,
} from "@/components/app/landing/motion-system";
import { cn } from "@/lib/utils";
import type { Platform } from "@/lib/social-platforms";

/* ---------- Hero Layered Product Preview ---------- */

const HERO_LEADS: {
  id: string;
  platform: Platform;
  sourceLabel: string;
  author: string;
  age: string;
  score: number;
  fit: string;
  quote: string;
  signal: string;
  email?: string;
  selected?: boolean;
}[] = [
  {
    id: "1",
    platform: "reddit",
    sourceLabel: "r/smallbusiness",
    author: "u/mchen_ops",
    age: "4h ago",
    score: 94,
    fit: "Strong fit",
    quote: "“Our 8-person team has outgrown spreadsheets. Looking for a CRM that doesn’t take a month to configure.”",
    signal: "Asking for alternatives · Team size match",
    email: "maya@oakridgeops.com",
    selected: true,
  },
  {
    id: "2",
    platform: "hackernews",
    sourceLabel: "Ask HN",
    author: "j_alvarez",
    age: "1d ago",
    score: 86,
    fit: "Strong fit",
    quote: "“What lightweight CRM are early B2B teams using when HubSpot feels too heavy?”",
    signal: "Evaluating competitors · Active thread",
  },
  {
    id: "3",
    platform: "github",
    sourceLabel: "Issue #412",
    author: "dev-keller",
    age: "3d ago",
    score: 74,
    fit: "Good fit",
    quote: "“Need a simple API-first way to sync customer conversations without building an internal tool.”",
    signal: "Workflow friction · Technical buyer",
  },
];

export function HeroWorkspacePreview() {
  const prefersReduced = useReducedMotion();

  return (
    <figure className="relative mx-auto w-full max-w-2xl lg:max-w-none">
      {/* Ambient branded glow behind frosted workspace shell */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 -z-10 rounded-3xl bg-[radial-gradient(60%_55%_at_65%_28%,color-mix(in_srgb,var(--brand)_22%,transparent),transparent_72%)] blur-2xl dark:bg-[radial-gradient(60%_55%_at_65%_28%,color-mix(in_srgb,var(--brand)_18%,transparent),transparent_72%)]"
      />

      <div className="content-enter content-enter-delay-1 mb-3 flex items-center justify-between px-1 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-2 font-mono uppercase tracking-[0.14em]">
          <span className="relative flex size-2" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-70" />
            <span className="relative inline-flex size-2 rounded-full bg-primary" />
          </span>
          Live workspace preview
        </span>
        <span className="rounded-full border border-border/70 bg-background/60 px-2.5 py-0.5 font-mono text-[10px] backdrop-blur-md">
          Sample run
        </span>
      </div>

      <div className="relative">
        {/* 1. Main frosted glass application shell */}
        <div className="hero-scale-enter content-enter-delay-2 glass-panel overflow-hidden rounded-2xl border border-border/80 dark:border-white/12">
          {/* Translucent application header */}
          <div className="flex h-11 items-center justify-between border-b border-border/70 bg-background/45 px-3.5 backdrop-blur-md sm:px-4 dark:border-white/10 dark:bg-white/[0.03]">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground shadow-xs">
                <Target className="size-3.5" aria-hidden="true" />
              </span>
              <span className="text-xs font-semibold tracking-tight">Flowmuse</span>
              <span className="h-3.5 w-px bg-border/80" aria-hidden="true" />
              <span className="truncate text-xs text-muted-foreground">Northstar CRM · Buyer signals</span>
            </div>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="rounded-full border border-border/80 bg-background/60 px-2.5 py-0.5 font-mono text-[10px] text-muted-foreground dark:border-white/12 dark:bg-white/[0.04]">
                14 qualified
              </span>
              <span className="rounded-full bg-primary/15 px-2.5 py-0.5 font-mono text-[10px] font-medium text-brand-ink">
                Live intent
              </span>
            </div>
          </div>

          <div className="grid sm:grid-cols-[152px_1fr]">
            {/* 2. Frosted navigation sidebar */}
            <aside className="content-enter content-enter-delay-3 hidden border-r border-border/60 bg-background/30 p-3 sm:flex sm:flex-col sm:justify-between dark:border-white/8 dark:bg-white/[0.015]">
              <div>
                <p className="px-2 font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Workspace
                </p>
                <div className="mt-2 space-y-1 text-[11px]">
                  <div className="flex items-center justify-between rounded-lg border border-primary/25 bg-primary/12 px-2.5 py-1.5 font-medium text-foreground">
                    <span>Buyer signals</span>
                    <span className="font-mono text-[10px] text-brand-ink">14</span>
                  </div>
                  <div className="px-2.5 py-1.5 text-muted-foreground">Search runs</div>
                  <div className="px-2.5 py-1.5 text-muted-foreground">Schedules</div>
                  <div className="px-2.5 py-1.5 text-muted-foreground">Business profile</div>
                </div>
              </div>

              <div className="mt-6 rounded-xl border border-border/70 bg-background/60 p-2.5 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03]">
                <p className="font-mono text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">Active ICP</p>
                <p className="mt-1 text-xs font-medium">Northstar CRM</p>
                <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">northstarcrm.io</p>
              </div>
            </aside>

            {/* Main lead feed */}
            <div className="min-w-0 p-3.5 sm:p-4">
              {/* 3. Translucent search query bar */}
              <div className="content-enter content-enter-delay-4 flex items-center gap-2 rounded-xl border border-border/75 bg-background/65 px-3 py-2 text-xs backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.035]">
                <Search className="size-3.5 shrink-0 text-brand-ink" aria-hidden="true" />
                <span className="truncate font-mono text-[11px] text-foreground/90">
                  &ldquo;outgrown spreadsheets&rdquo; OR &ldquo;lightweight CRM&rdquo;
                </span>
                <span className="ml-auto hidden shrink-0 rounded-full border border-border/60 bg-background/60 px-2 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline dark:border-white/10">
                  &lt; 30d
                </span>
              </div>

              {/* 4. Example buyer conversations & 5. Intent indicators */}
              <div className="mt-3 divide-y divide-border/60 overflow-hidden rounded-xl border border-border/75 bg-background/55 backdrop-blur-sm dark:divide-white/8 dark:border-white/10 dark:bg-white/[0.025]">
                {HERO_LEADS.map((lead, idx) => (
                  <article
                    key={lead.id}
                    className={cn(
                      "content-enter p-3 transition-colors duration-150 hover:bg-foreground/[0.03] dark:hover:bg-white/[0.035]",
                      idx === 0 && "content-enter-delay-4",
                      idx === 1 && "content-enter-delay-5",
                      idx === 2 && "content-enter-delay-6",
                      lead.selected && "bg-primary/[0.06] dark:bg-primary/[0.045]"
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <PlatformIcon platform={lead.platform} />
                      <span className="text-[11px] font-medium text-foreground">{lead.sourceLabel}</span>
                      <span className="font-mono text-[10px] text-muted-foreground">{lead.author}</span>
                      <span className="font-mono text-[10px] text-muted-foreground">· {lead.age}</span>
                      <div className="ml-auto flex items-center gap-2">
                        <ScoreBadge score={lead.score} />
                      </div>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-foreground/90">{lead.quote}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="size-3 text-brand-ink" aria-hidden="true" />
                        {lead.signal}
                      </span>
                      {lead.email && (
                        <span className="inline-flex items-center gap-1 font-mono text-foreground/85">
                          <Mail className="size-3 text-chart-4" aria-hidden="true" />
                          {lead.email}
                        </span>
                      )}
                      <span className="ml-auto inline-flex items-center gap-0.5 text-foreground/75">
                        Source <ArrowUpRight className="size-2.5" aria-hidden="true" />
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Layered floating frosted glass outreach card */}
        <div className="content-enter content-enter-delay-7 mt-3 sm:ml-auto sm:mt-0 sm:w-[348px] sm:-translate-y-7 sm:translate-x-2 lg:translate-x-4">
          <motion.div
            animate={prefersReduced ? undefined : { y: [0, -3, 0] }}
            transition={prefersReduced ? undefined : { duration: 6, repeat: Infinity, ease: "easeInOut" }}
            className="glass-panel rounded-2xl border border-primary/30 p-3.5 backdrop-blur-2xl transition-all duration-200 hover:border-primary/45 dark:border-white/16"
          >
            <div className="flex items-center justify-between border-b border-border/60 pb-2 dark:border-white/10">
              <div className="flex items-center gap-1.5">
                <MessageSquare className="size-3.5 text-brand-ink" aria-hidden="true" />
                <span className="text-[11px] font-semibold">Prepared reply · u/mchen_ops</span>
              </div>
              <span className="rounded-full border border-border/70 bg-background/60 px-2 py-0.5 font-mono text-[9px] text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
                Draft · not sent
              </span>
            </div>
            <p className="mt-2.5 text-[11px] leading-relaxed text-foreground/90">
              &ldquo;Congrats on growing past spreadsheets—most teams hit that wall around 8 people. Happy to share a lightweight setup checklist if useful.&rdquo;
            </p>
            <div className="mt-2.5 flex items-center justify-between text-[10px] text-muted-foreground">
              <span>Review &amp; send from your account</span>
              <span className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-background/70 px-2.5 py-0.5 font-medium text-foreground dark:border-white/12 dark:bg-white/[0.05]">
                <Copy className="size-2.5" aria-hidden="true" /> Copy
              </span>
            </div>
          </motion.div>
        </div>
      </div>
    </figure>
  );
}

/* ---------- Stage Previews (How It Works) ---------- */

export function StageBusinessPreview() {
  return (
    <div className="glass-panel overflow-hidden rounded-2xl border border-border/80 transition-all duration-200 hover:border-border-strong dark:border-white/12">
      <div className="flex items-center justify-between border-b border-border/70 bg-background/45 px-4 py-2.5 backdrop-blur-md dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex items-center gap-2 text-xs font-medium">
          <Globe className="size-3.5 text-brand-ink" aria-hidden="true" />
          <span>northstarcrm.io</span>
        </div>
        <span className="font-mono text-[10px] text-muted-foreground">Business profile · Extracted</span>
      </div>
      <div className="space-y-4 p-4 sm:p-5">
        <div>
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Summary</p>
          <p className="mt-1 text-xs leading-5 text-foreground/90">
            Lightweight CRM for 5–25 person B2B teams replacing spreadsheets without enterprise setup overhead.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-border/70 bg-background/55 p-3 dark:border-white/10 dark:bg-white/[0.025]">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Buyer roles</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {["Founder", "Head of Ops", "Sales Lead"].map((role) => (
                <span key={role} className="rounded-full border border-border/60 bg-background/70 px-2.5 py-0.5 text-[11px] font-medium dark:border-white/10 dark:bg-white/[0.04]">
                  {role}
                </span>
              ))}
            </div>
          </div>
          <div className="rounded-xl border border-border/70 bg-background/55 p-3 dark:border-white/10 dark:bg-white/[0.025]">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Pain points</p>
            <ul className="mt-1.5 space-y-1 text-[11px] text-muted-foreground">
              <li>• Outgrowing shared spreadsheets</li>
              <li>• Heavy enterprise CRM onboarding</li>
            </ul>
          </div>
        </div>
        <div>
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Buying-intent phrases</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {["alternative to HubSpot", "simple CRM for small team", "outgrown spreadsheets"].map((phrase) => (
              <span key={phrase} className="rounded-full border border-primary/30 bg-primary/12 px-2.5 py-0.5 font-mono text-[10px] text-brand-ink">
                {phrase}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function StageDiscoveryPreview() {
  const queries = [
    { q: "site:reddit.com \"outgrown spreadsheets\" CRM", platform: "reddit" as Platform, hits: "6 threads" },
    { q: "\"Ask HN\" lightweight CRM small team", platform: "hackernews" as Platform, hits: "4 threads" },
    { q: "CRM recommendation B2B founder", platform: "bluesky" as Platform, hits: "3 posts" },
    { q: "customer tracking lightweight API", platform: "github" as Platform, hits: "2 issues" },
  ];

  return (
    <div className="glass-panel overflow-hidden rounded-2xl border border-border/80 transition-all duration-200 hover:border-border-strong dark:border-white/12">
      <div className="flex items-center justify-between border-b border-border/70 bg-background/45 px-4 py-2.5 backdrop-blur-md dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex items-center gap-2 text-xs font-medium">
          <Search className="size-3.5 text-brand-ink" aria-hidden="true" />
          <span>Buyer-style search run</span>
        </div>
        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted-foreground">
          <Clock className="size-3" aria-hidden="true" /> Last 30 days
        </span>
      </div>
      <div className="divide-y divide-border/60 p-2 sm:p-3 dark:divide-white/8">
        {queries.map((item, idx) => (
          <div key={item.q} className="contents">
            <RevealBlock
              delay={idx * 0.05}
              distance={8}
              className="flex items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors duration-150 hover:bg-foreground/[0.03] dark:hover:bg-white/[0.035]"
            >
              <PlatformIcon platform={item.platform} />
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-foreground/90">{item.q}</span>
              <span className="shrink-0 rounded-full border border-border/70 bg-background/60 px-2.5 py-0.5 font-mono text-[10px] text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
                {item.hits}
              </span>
            </RevealBlock>
          </div>
        ))}
      </div>
      <div className="border-t border-border/60 bg-background/35 px-4 py-2.5 text-[11px] text-muted-foreground dark:border-white/10 dark:bg-white/[0.02]">
        Deep Search can also inspect additional public results via a connected browser.
      </div>
    </div>
  );
}

export function StageQualifyPreview() {
  return (
    <div className="glass-panel overflow-hidden rounded-2xl border border-border/80 transition-all duration-200 hover:border-border-strong dark:border-white/12">
      <div className="flex items-center justify-between border-b border-border/70 bg-background/45 px-4 py-2.5 backdrop-blur-md dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex items-center gap-2">
          <PlatformIcon platform="reddit" />
          <span className="text-xs font-medium">r/smallbusiness · u/mchen_ops</span>
        </div>
        <ScoreBadge score={94} />
      </div>
      <div className="space-y-3.5 p-4 sm:p-5">
        <blockquote className="rounded-xl border border-border/70 bg-background/55 p-3 text-xs leading-5 text-foreground/90 dark:border-white/10 dark:bg-white/[0.025]">
          &ldquo;Our 8-person team has outgrown spreadsheets. Looking for a CRM that doesn&rsquo;t take a month to configure.&rdquo;
        </blockquote>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-border/70 bg-background/55 p-2.5 dark:border-white/10 dark:bg-white/[0.025]">
            <p className="font-mono text-sm font-semibold text-brand-ink">94</p>
            <p className="text-[10px] text-muted-foreground">Intent score</p>
          </div>
          <div className="rounded-xl border border-border/70 bg-background/55 p-2.5 dark:border-white/10 dark:bg-white/[0.025]">
            <p className="font-mono text-sm font-semibold">91</p>
            <p className="text-[10px] text-muted-foreground">Fit score</p>
          </div>
          <div className="rounded-xl border border-border/70 bg-background/55 p-2.5 dark:border-white/10 dark:bg-white/[0.025]">
            <p className="font-mono text-sm font-semibold">4h</p>
            <p className="text-[10px] text-muted-foreground">Recency</p>
          </div>
        </div>
        <div className="space-y-1.5 text-[11px] text-muted-foreground">
          <p className="font-medium text-foreground">Why it matched</p>
          <p className="flex items-center gap-1.5">
            <Check className="size-3.5 shrink-0 text-brand-ink" aria-hidden="true" />
            Explicitly asking for a CRM recommendation
          </p>
          <p className="flex items-center gap-1.5">
            <Check className="size-3.5 shrink-0 text-brand-ink" aria-hidden="true" />
            Team size (8 people) matches target ICP (5–25)
          </p>
        </div>
      </div>
    </div>
  );
}

export function StageOutreachPreview({ layoutPrefix = "stage" }: { layoutPrefix?: string }) {
  const [channel, setChannel] = useState<"reply" | "dm" | "email">("reply");
  const drafts = {
    reply:
      "Congrats on growing past spreadsheets—most teams hit that wall around 8 people. If you want a lightweight setup checklist for migrating without heavy admin work, happy to share.",
    dm:
      "Hey Maya—saw your post in r/smallbusiness about moving off spreadsheets for an 8-person team. We built Northstar specifically for fast setup without enterprise bloat. Happy to send a 2-min walkthrough if helpful.",
    email:
      "Subject: Moving your 8-person team off spreadsheets\n\nHi Maya — saw your thread on outgrowing spreadsheets. If you're still comparing lightweight CRMs, I'd be glad to share how teams your size set up Northstar in an afternoon.",
  };

  return (
    <div className="glass-panel overflow-hidden rounded-2xl border border-border/80 transition-all duration-200 hover:border-border-strong dark:border-white/12">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-background/45 px-4 py-2.5 backdrop-blur-md dark:border-white/10 dark:bg-white/[0.03]">
        <div className="relative flex items-center gap-1 rounded-full border border-border/75 bg-background/60 p-0.5 text-[11px] dark:border-white/10 dark:bg-white/[0.04]">
          {(["reply", "dm", "email"] as const).map((tab) => {
            const active = channel === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setChannel(tab)}
                className={cn(
                  "relative z-10 rounded-full px-3 py-1 font-medium capitalize transition-colors duration-150",
                  active ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {active && (
                  <motion.span
                    layoutId={`${layoutPrefix}-outreach-pill`}
                    transition={{ duration: MOTION_DURATION.control, ease: MOTION_EASE }}
                    className="absolute inset-0 -z-10 rounded-full bg-primary"
                  />
                )}
                {tab === "dm" ? "DM" : tab}
              </button>
            );
          })}
        </div>
        <span className="font-mono text-[10px] text-muted-foreground">Draft · not sent</span>
      </div>
      <div className="space-y-3 p-4 sm:p-5">
        <AnimatePresence initial={false}>
          {channel === "email" && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: MOTION_DURATION.control, ease: MOTION_EASE }}
              className="overflow-hidden"
            >
              <div className="flex items-center justify-between rounded-xl border border-border/70 bg-background/55 px-3 py-2 text-[11px] dark:border-white/10 dark:bg-white/[0.025]">
                <span className="inline-flex items-center gap-1.5 font-mono text-foreground/90">
                  <Mail className="size-3.5 text-chart-4" aria-hidden="true" />
                  maya@oakridgeops.com
                </span>
                <span className="text-[10px] text-muted-foreground">Public profile</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={channel}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE_QUICK }}
            className="min-h-[108px] whitespace-pre-line rounded-xl border border-border/70 bg-background/55 p-3.5 text-xs leading-6 text-foreground/90 dark:border-white/10 dark:bg-white/[0.025]"
          >
            {drafts[channel]}
          </motion.div>
        </AnimatePresence>

        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>You review, edit, and send yourself</span>
          <span className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-background/70 px-3 py-1 font-medium text-foreground dark:border-white/12 dark:bg-white/[0.04]">
            <Copy className="size-3" aria-hidden="true" /> Copy draft
          </span>
        </div>
      </div>
    </div>
  );
}

/* ---------- Interactive Product Showcase ---------- */

export function ProductShowcaseInteractive() {
  const [activeTab, setActiveTab] = useState<ShowcaseTabId>("icp");
  const current = SHOWCASE_TABS.find((t) => t.id === activeTab) ?? SHOWCASE_TABS[0];

  return (
    <div className="grid gap-8 lg:grid-cols-[0.86fr_1.14fr] lg:items-start lg:gap-12">
      <div className="space-y-2.5">
        {SHOWCASE_TABS.map((tab, idx) => {
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-pressed={isActive}
              className={cn(
                "relative w-full rounded-2xl border p-4 text-left transition-all duration-200",
                isActive
                  ? "glass-card border-primary/40"
                  : "border-transparent bg-transparent hover:border-border/75 hover:bg-card/45 dark:hover:border-white/10 dark:hover:bg-white/[0.025]"
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="showcase-active-bar"
                  transition={{ duration: MOTION_DURATION.control, ease: MOTION_EASE }}
                  aria-hidden="true"
                  className="absolute left-0 top-3.5 bottom-3.5 w-0.5 rounded-full bg-primary shadow-[0_0_10px_var(--brand)]"
                />
              )}
              <div className="flex items-center gap-3">
                <span className={cn(
                  "font-mono text-xs transition-colors",
                  isActive ? "font-semibold text-brand-ink" : "text-muted-foreground"
                )}>
                  0{idx + 1}
                </span>
                <span className={cn("text-sm font-semibold", !isActive && "text-foreground/80")}>
                  {tab.label}
                </span>
              </div>
              <AnimatePresence initial={false}>
                {isActive && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: MOTION_DURATION.control, ease: MOTION_EASE }}
                    className="overflow-hidden"
                  >
                    <div className="mt-2.5 pl-7">
                      <p className="text-sm font-medium text-foreground">{tab.headline}</p>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">{tab.benefit}</p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </button>
          );
        })}
      </div>

      <div className="relative overflow-hidden rounded-3xl border border-border/80 bg-card/45 p-3 backdrop-blur-xl sm:p-5 dark:border-white/12 dark:bg-white/[0.02]">
        <div aria-hidden="true" className="brand-aura-center pointer-events-none absolute inset-x-0 top-0 h-44 opacity-60" />

        <div className="relative mb-3 flex items-center justify-between px-1 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground/85">
            <Sparkles className="size-3.5 text-brand-ink" aria-hidden="true" />
            {current.label}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-background/60 px-2.5 py-0.5 font-mono text-[10px] dark:border-white/10 dark:bg-white/[0.04]">
            <FileText className="size-3" aria-hidden="true" /> Interactive UI
          </span>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ duration: 0.28, ease: MOTION_EASE }}
            className="relative"
          >
            {activeTab === "icp" && <StageBusinessPreview />}
            {activeTab === "discovery" && <StageDiscoveryPreview />}
            {activeTab === "qualification" && <StageQualifyPreview />}
            {activeTab === "outreach" && <StageOutreachPreview layoutPrefix="showcase" />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
