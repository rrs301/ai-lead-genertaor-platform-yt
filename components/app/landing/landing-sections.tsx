"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring } from "motion/react";
import {
  ArrowRight,
  CalendarClock,
  Check,
  ChevronDown,
  Globe,
  MailCheck,
  Menu,
  MessageSquareText,
  Minus,
  Radar,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  Workflow,
  X,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Logo, PlatformIcon } from "@/components/app/brand";
import { ThemeToggle } from "@/components/app/theme-toggle";
import {
  CAPABILITIES,
  FAQ_ITEMS,
  NAV_LINKS,
  PRICING_PLANS,
  FLOWMUSE_POINTS,
  SOURCES,
  STAGES,
  TRADITIONAL_POINTS,
} from "@/components/app/landing/landing-data";
import {
  HeroWorkspacePreview,
  ProductShowcaseInteractive,
  StageBusinessPreview,
  StageDiscoveryPreview,
  StageOutreachPreview,
  StageQualifyPreview,
} from "@/components/app/landing/landing-previews";
import {
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_EASE_QUICK,
  MotionButtonWrap,
  RevealBlock,
} from "@/components/app/landing/motion-system";
import { cn } from "@/lib/utils";

type AuthProps = {
  signedIn: boolean;
  primaryHref: string;
  primaryLabel: string;
};

/* ---------- 1. Navigation (Floating Frosted Pill) ---------- */

export function LandingNavbar({ signedIn, primaryHref }: Pick<AuthProps, "signedIn" | "primaryHref">) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { scrollY } = useScroll();

  useMotionValueEvent(scrollY, "change", (latest) => {
    const next = latest > 16;
    if (next !== scrolled) setScrolled(next);
  });

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-6 lg:px-8">
      <nav
        aria-label="Main navigation"
        className={cn(
          "mx-auto flex h-13 max-w-6xl items-center justify-between gap-4 rounded-full border px-3.5 backdrop-blur-xl transition-[background-color,border-color,box-shadow] duration-200 sm:px-4",
          scrolled
            ? "glass-panel border-border/90 dark:border-white/14"
            : "border-border/70 bg-background/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] dark:border-white/10 dark:bg-[#0d0e11]/65 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
        )}
      >
        <Link
          href="/"
          aria-label="Flowmuse home"
          className="shrink-0 rounded-full pl-1 transition-opacity duration-150 hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Logo />
        </Link>

        <div className="hidden items-center gap-1 text-[13px] font-medium md:flex">
          {NAV_LINKS.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className="rounded-full px-3.5 py-1.5 text-muted-foreground transition-colors duration-150 hover:bg-foreground/[0.06] hover:text-foreground focus-visible:text-foreground focus-visible:outline-none dark:hover:bg-white/[0.08]"
            >
              {label}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {!signedIn && (
            <MotionButtonWrap className="hidden sm:inline-flex">
              <Link
                href="/sign-in"
                className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-8 rounded-full px-3.5 text-[13px]")}
              >
                Sign in
              </Link>
            </MotionButtonWrap>
          )}
          <ThemeToggle className="rounded-full" />
          <MotionButtonWrap>
            <Link
              href={primaryHref}
              className={cn(
                buttonVariants({ size: "sm" }),
                "h-8 rounded-full px-4 text-[13px] font-semibold shadow-[0_6px_20px_-6px_color-mix(in_srgb,var(--brand)_65%,transparent)]"
              )}
            >
              {signedIn ? "Dashboard" : "Get started"}
            </Link>
          </MotionButtonWrap>

          <button
            type="button"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="grid size-8 place-items-center rounded-full border border-border/80 bg-background/60 text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground md:hidden dark:border-white/12 dark:bg-white/[0.04]"
          >
            {mobileOpen ? <X className="size-4" aria-hidden="true" /> : <Menu className="size-4" aria-hidden="true" />}
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6, height: 0 }}
            animate={{ opacity: 1, y: 0, height: "auto" }}
            exit={{ opacity: 0, y: -6, height: 0 }}
            transition={{ duration: MOTION_DURATION.control, ease: MOTION_EASE }}
            className="mx-auto mt-2 max-w-6xl overflow-hidden rounded-2xl border border-border/80 glass-panel md:hidden dark:border-white/12"
          >
            <div className="grid gap-1 p-3">
              {NAV_LINKS.map(({ href, label }) => (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl px-3.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground dark:hover:bg-white/[0.06]"
                >
                  {label}
                </Link>
              ))}
              {!signedIn && (
                <Link
                  href="/sign-in"
                  onClick={() => setMobileOpen(false)}
                  className="mt-1 border-t border-border/70 px-3.5 pt-2.5 pb-1.5 text-sm font-medium text-foreground hover:text-brand-ink dark:border-white/10"
                >
                  Sign in
                </Link>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

/* ---------- 2. Hero ---------- */

export function HeroSection({ primaryHref, primaryLabel }: AuthProps) {
  return (
    <section className="relative -mt-16 overflow-hidden border-b border-border/60 pt-16 dark:border-white/8">
      {/* Ambient branded wash + masked linear grid */}
      <div aria-hidden="true" className="brand-aura pointer-events-none absolute inset-0" />
      <div
        aria-hidden="true"
        className="editorial-grid-bg pointer-events-none absolute inset-0 opacity-35 [mask-image:radial-gradient(ellipse_at_top,black_22%,transparent_74%)]"
      />

      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 pt-12 pb-16 sm:px-6 md:pt-16 md:pb-24 lg:grid-cols-[0.88fr_1.12fr] lg:gap-14 lg:px-8 lg:py-24">
        <div className="max-w-xl">
          <div className="content-enter inline-flex items-center gap-2 rounded-full border border-border/80 glass-card px-3.5 py-1 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground dark:border-white/12">
            <span className="size-1.5 rounded-full bg-primary shadow-[0_0_8px_var(--brand)]" aria-hidden="true" />
            Buyer-intent intelligence
          </div>

          <h1 className="mt-6 text-4xl font-semibold leading-[1.04] tracking-[-0.04em] sm:text-5xl lg:text-[3.5rem]">
            <span className="content-enter content-enter-delay-1 block">
              Find people already
            </span>
            <span className="content-enter content-enter-delay-2 block">
              <span className="font-display text-[1.1em] font-normal italic text-brand-ink">
                discussing
              </span>{" "}
              the problem you solve.
            </span>
          </h1>

          <p className="content-enter content-enter-delay-3 mt-5 max-w-lg text-base leading-7 text-muted-foreground sm:text-[17px]">
            Flowmuse studies your product, searches public conversations across communities and the web, qualifies each lead with source evidence, and prepares outreach drafts for your review.
          </p>

          <div className="content-enter content-enter-delay-4 mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <MotionButtonWrap>
              <Link
                href={primaryHref}
                className={cn(
                  buttonVariants(),
                  "h-11 w-full rounded-full px-6 text-sm font-semibold shadow-[0_10px_28px_-8px_color-mix(in_srgb,var(--brand)_65%,transparent)] sm:w-auto"
                )}
              >
                {primaryLabel}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </MotionButtonWrap>
            <MotionButtonWrap>
              <a
                href="#how"
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "glass-card h-11 w-full rounded-full border-border/80 px-5 text-sm hover:border-border-strong sm:w-auto dark:border-white/14 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
                )}
              >
                See how it works
              </a>
            </MotionButtonWrap>
          </div>

          <div className="content-enter content-enter-delay-5 mt-9 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border/60 pt-5 text-xs text-muted-foreground dark:border-white/8">
            <span className="inline-flex items-center gap-2">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
              Public conversations only
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
              Source-linked intent &amp; fit scores
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
              Drafts stay in your control
            </span>
          </div>
        </div>

        <HeroWorkspacePreview />
      </div>
    </section>
  );
}

/* ---------- 3. Source Strip ---------- */

export function SourceStrip() {
  return (
    <section
      aria-label="Supported discovery sources"
      className="relative overflow-hidden border-b border-border/60 bg-background/40 dark:border-white/8"
    >
      <div aria-hidden="true" className="brand-glow pointer-events-none absolute inset-x-0 top-0 h-56 opacity-65" />
      <div className="relative mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <RevealBlock distance={10} className="max-w-xl">
            <span className="glass-card inline-flex items-center gap-2 rounded-full border border-border/80 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground dark:border-white/12">
              <span className="size-1.5 rounded-full bg-brand-bright" aria-hidden="true" />
              Supported sources · 9 channels
            </span>
            <h2 className="mt-3 text-xl font-semibold tracking-[-0.025em] text-foreground sm:text-2xl">
              Every high-intent conversation,{" "}
              <span className="font-display font-normal italic text-muted-foreground">
                across the public web.
              </span>
            </h2>
          </RevealBlock>

          <RevealBlock delay={0.08} distance={10} className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="glass-card rounded-full border border-border/75 px-3 py-1 font-medium text-foreground/90 dark:border-white/10">
              Last 30 days
            </span>
            <span className="glass-card rounded-full border border-border/75 px-3 py-1 font-medium text-foreground/90 dark:border-white/10">
              Evergreen SEO threads
            </span>
            <span className="glass-card rounded-full border border-border/75 px-3 py-1 dark:border-white/10">
              Zero logins required
            </span>
          </RevealBlock>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SOURCES.map((source, idx) => (
            <RevealBlock
              key={source.platform}
              delay={idx * 0.035}
              distance={8}
              className="group glass-card flex items-start gap-3.5 rounded-2xl border border-border/75 p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 dark:border-white/10 dark:hover:border-primary/35"
            >
              <span className="shrink-0 transition-transform duration-150 group-hover:scale-105">
                <PlatformIcon platform={source.platform} size="md" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">
                    {source.label}
                  </p>
                  <span className="shrink-0 rounded-full border border-border/70 bg-background/55 px-2.5 py-0.5 font-mono text-[10px] text-ink-tertiary dark:border-white/10 dark:bg-white/[0.04]">
                    {source.channel}
                  </span>
                </div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                  {source.scope}
                </p>
              </div>
            </RevealBlock>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- 4. Problem & Product Explanation ---------- */

export function ProblemComparison() {
  return (
    <section className="px-4 py-20 sm:px-6 md:py-24 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <RevealBlock className="max-w-2xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-brand-ink">Why Flowmuse</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
            Stop guessing who might need your product.{" "}
            <span className="font-display font-normal italic text-muted-foreground">
              Meet people already looking.
            </span>
          </h2>
        </RevealBlock>

        <div className="mt-12 grid gap-6 lg:grid-cols-2 lg:gap-8">
          <RevealBlock delay={0.06} className="glass-card rounded-3xl border border-border/75 p-6 opacity-90 transition-colors duration-200 hover:border-border-strong sm:p-8 dark:border-white/10">
            <div className="flex items-center justify-between border-b border-border/65 pb-4 dark:border-white/10">
              <h3 className="text-base font-semibold text-muted-foreground">Traditional prospecting</h3>
              <span className="rounded-full border border-border/70 bg-background/50 px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground dark:border-white/10">
                Manual
              </span>
            </div>
            <ul className="mt-6 space-y-5">
              {TRADITIONAL_POINTS.map((item) => (
                <li key={item.title} className="flex items-start gap-3">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-border/70 bg-background/50 text-muted-foreground/80 dark:border-white/10">
                    <Minus className="size-3" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-medium text-foreground/85">{item.title}</p>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">{item.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </RevealBlock>

          <RevealBlock delay={0.14} className="glass-panel relative overflow-hidden rounded-3xl border border-primary/40 p-6 transition-all duration-200 hover:border-primary/60 sm:p-8">
            <div aria-hidden="true" className="brand-aura-center pointer-events-none absolute inset-x-0 top-0 h-36 opacity-70" />
            <div className="relative flex items-center justify-between border-b border-border/70 pb-4 dark:border-white/10">
              <h3 className="text-base font-semibold text-foreground">With Flowmuse</h3>
              <span className="rounded-full border border-primary/35 bg-primary/15 px-3 py-0.5 font-mono text-[11px] font-medium text-brand-ink">
                Intent-first
              </span>
            </div>
            <ul className="relative mt-6 space-y-5">
              {FLOWMUSE_POINTS.map((item) => (
                <li key={item.title} className="flex items-start gap-3">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary/18 text-brand-ink">
                    <Check className="size-3" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-medium text-foreground">{item.title}</p>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">{item.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </RevealBlock>
        </div>
      </div>
    </section>
  );
}

/* ---------- 5. How It Works (4 Stages with Connected Progress Line) ---------- */

const STAGE_VISUALS = [
  StageBusinessPreview,
  StageDiscoveryPreview,
  StageQualifyPreview,
  StageOutreachPreview,
];

export function HowItWorksSection() {
  const journeyRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: journeyRef,
    offset: ["start 72%", "end 68%"],
  });
  const scaleY = useSpring(scrollYProgress, { stiffness: 220, damping: 32, restDelta: 0.001 });

  return (
    <section id="how" className="relative scroll-mt-20 overflow-hidden border-y border-border/60 bg-card/25 px-4 py-20 sm:px-6 md:py-24 lg:px-8 dark:border-white/8">
      <div aria-hidden="true" className="brand-glow pointer-events-none absolute inset-x-0 top-0 h-64 opacity-45" />
      <div className="relative mx-auto max-w-7xl">
        <RevealBlock className="max-w-2xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-brand-ink">How it works</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
            From your product page to a relevant first conversation.
          </h2>
          <p className="mt-4 text-base leading-7 text-muted-foreground">
            Four deliberate stages turn your positioning into qualified public leads with context attached.
          </p>
        </RevealBlock>

        <div ref={journeyRef} className="relative mt-14">
          {/* Connected vertical progress rail on desktop */}
          <div aria-hidden="true" className="pointer-events-none absolute top-4 bottom-4 left-1/2 hidden w-px -translate-x-1/2 bg-border/60 lg:block dark:bg-white/10">
            <motion.div
              style={{ scaleY }}
              className="h-full w-full origin-top bg-gradient-to-b from-primary/35 via-primary to-primary/80"
            />
          </div>

          <div className="space-y-16 md:space-y-24">
            {STAGES.map((stage, index) => {
              const Visual = STAGE_VISUALS[index];
              const reversed = index % 2 === 1;
              return (
                <div
                  key={stage.id}
                  className="relative grid items-center gap-8 lg:grid-cols-12 lg:gap-14"
                >
                  {/* Center node dot on desktop rail */}
                  <span
                    aria-hidden="true"
                    className="absolute top-1/2 left-1/2 hidden size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-primary/70 bg-background shadow-[0_0_12px_color-mix(in_srgb,var(--brand)_55%,transparent)] lg:block"
                  />

                  <RevealBlock
                    delay={0.04}
                    className={cn("lg:col-span-5", reversed && "lg:order-2")}
                  >
                    <div className="flex items-center gap-3">
                      <span className="rounded-full border border-primary/30 bg-primary/12 px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-ink">
                        {stage.number}
                      </span>
                      <span className="h-px w-8 bg-border/80" aria-hidden="true" />
                      <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                        {stage.eyebrow.replace(/^Stage \d+ — /, "")}
                      </span>
                    </div>
                    <h3 className="mt-4 text-2xl font-semibold tracking-tight sm:text-[1.75rem]">
                      {stage.title}
                    </h3>
                    <p className="mt-3 text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
                      {stage.body}
                    </p>
                    <ul className="mt-5 space-y-2 border-t border-border/65 pt-4 text-sm text-foreground/85 dark:border-white/10">
                      {stage.highlights.map((h) => (
                        <li key={h} className="flex items-center gap-2">
                          <Check className="size-3.5 shrink-0 text-brand-ink" aria-hidden="true" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </RevealBlock>

                  <RevealBlock
                    delay={0.1}
                    distance={18}
                    className={cn("lg:col-span-7", reversed && "lg:order-1")}
                  >
                    <Visual />
                  </RevealBlock>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- 6. Product Showcase ---------- */

export function ProductShowcaseSection() {
  return (
    <section id="showcase" className="scroll-mt-20 px-4 py-20 sm:px-6 md:py-24 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <RevealBlock className="mb-12 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="max-w-xl">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-brand-ink">Inside Flowmuse</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
              Built for inspection, not blind automation.
            </h2>
          </div>
          <p className="max-w-md text-sm leading-6 text-muted-foreground">
            Explore how Flowmuse models your business, surfaces public threads, scores intent, and prepares drafts.
          </p>
        </RevealBlock>

        <RevealBlock delay={0.08}>
          <ProductShowcaseInteractive />
        </RevealBlock>
      </div>
    </section>
  );
}

/* ---------- 7. Capabilities / Asymmetric Bento Grid ---------- */

const CAPABILITY_ICONS = [
  Radar,
  Sparkles,
  Globe,
  SearchCheck,
  MailCheck,
  MessageSquareText,
  Workflow,
  CalendarClock,
] as const;

export function CapabilitiesSection() {
  return (
    <section id="features" className="relative scroll-mt-20 overflow-hidden border-y border-border/60 bg-card/25 px-4 py-20 sm:px-6 md:py-24 lg:px-8 dark:border-white/8">
      <div aria-hidden="true" className="brand-glow pointer-events-none absolute inset-x-0 top-0 h-56 opacity-45" />
      <div className="relative mx-auto max-w-7xl">
        <RevealBlock className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr] lg:items-end">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-brand-ink">Capabilities</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
              A lead should come with a reason.
            </h2>
          </div>
          <p className="max-w-xl text-base leading-7 text-muted-foreground lg:justify-self-end">
            Every part of Flowmuse is designed to keep research grounded in real public conversations and keep outreach in your hands.
          </p>
        </RevealBlock>

        <div className="mt-12 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-6">
          {CAPABILITIES.map((cap, idx) => {
            const Icon = CAPABILITY_ICONS[idx] ?? Sparkles;
            const featured = idx < 2;
            return (
              <RevealBlock
                key={cap.title}
                delay={(idx % 3) * 0.05}
                distance={12}
                className={cn(
                  "group glass-card relative flex flex-col justify-between overflow-hidden rounded-2xl border border-border/75 p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 dark:border-white/10 dark:hover:border-primary/35",
                  featured ? "lg:col-span-3 sm:p-7" : "lg:col-span-2"
                )}
              >
                {featured && (
                  <div
                    aria-hidden="true"
                    className="brand-aura-center pointer-events-none absolute inset-x-0 top-0 h-28 opacity-40 transition-opacity duration-200 group-hover:opacity-75"
                  />
                )}
                <div className="relative">
                  <div className="flex items-center justify-between gap-3">
                    <span className="grid size-9 place-items-center rounded-xl border border-border/70 bg-background/65 text-brand-ink shadow-xs dark:border-white/12 dark:bg-white/[0.04]">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <span className="rounded-full border border-border/70 bg-background/55 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground dark:border-white/10 dark:bg-white/[0.03]">
                      {cap.tag}
                    </span>
                  </div>
                  <h3 className={cn("mt-5 font-semibold tracking-tight", featured ? "text-lg" : "text-base")}>
                    {cap.title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{cap.body}</p>
                </div>
              </RevealBlock>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ---------- 8. Pricing ---------- */

export function PricingSection({ signedIn, primaryHref }: AuthProps) {
  const [cadence, setCadence] = useState<"monthly" | "yearly">("monthly");

  return (
    <section id="pricing" className="scroll-mt-20 px-4 py-20 sm:px-6 md:py-24 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <RevealBlock className="mx-auto max-w-2xl text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-brand-ink">Pricing</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
            Start free. Upgrade when you want daily cadence.
          </h2>
          <p className="mt-4 text-base leading-7 text-muted-foreground">
            Validate Flowmuse on your own business with the Free plan. Move to Pro when you need more daily runs, uncapped leads per search, and scheduled discovery.
          </p>

          {/* Frosted billing cadence switcher */}
          <div className="glass-card mt-7 inline-flex items-center rounded-full border border-border/80 p-1 text-xs dark:border-white/12">
            {(["monthly", "yearly"] as const).map((option) => {
              const active = cadence === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => setCadence(option)}
                  aria-pressed={active}
                  className={cn(
                    "relative z-10 rounded-full px-4 py-1.5 font-medium capitalize transition-colors duration-150",
                    active ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="pricing-cadence-pill"
                      transition={{ duration: MOTION_DURATION.control, ease: MOTION_EASE }}
                      className="absolute inset-0 -z-10 rounded-full bg-primary"
                    />
                  )}
                  {option}
                </button>
              );
            })}
          </div>
        </RevealBlock>

        <div className="mx-auto mt-10 grid max-w-4xl gap-6 md:grid-cols-2">
          {PRICING_PLANS.map((plan, idx) => {
            const href = signedIn
              ? plan.key === "pro"
                ? "/billing"
                : "/dashboard"
              : primaryHref;

            const isPro = plan.key === "pro";

            return (
              <RevealBlock
                key={plan.key}
                delay={idx * 0.08}
                distance={16}
                className={cn(
                  "relative flex flex-col overflow-hidden rounded-3xl border p-6 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 sm:p-8",
                  plan.featured
                    ? "glass-panel border-primary/50 hover:border-primary/75"
                    : "glass-card border-border/80 hover:border-border-strong dark:border-white/12"
                )}
              >
                {plan.featured && (
                  <div aria-hidden="true" className="brand-aura-center pointer-events-none absolute inset-x-0 top-0 h-40 opacity-65" />
                )}

                <div className="relative flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-xl font-semibold tracking-tight">{plan.name}</h3>
                    <p className="mt-1.5 text-sm text-muted-foreground">{plan.summary}</p>
                  </div>
                  {plan.featured && (
                    <span className="shrink-0 rounded-full border border-primary/35 bg-primary/15 px-3 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-brand-ink">
                      Pro
                    </span>
                  )}
                </div>

                <div className="relative mt-6 border-y border-border/65 py-5 dark:border-white/10">
                  {isPro ? (
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={cadence}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE_QUICK }}
                      >
                        <p className="text-2xl font-semibold tracking-tight capitalize">
                          {cadence} billing
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Exact {cadence} price shown in Bachs before payment
                        </p>
                      </motion.div>
                    </AnimatePresence>
                  ) : (
                    <>
                      <p className="text-2xl font-semibold tracking-tight">{plan.priceLabel}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{plan.cadenceNote}</p>
                    </>
                  )}
                </div>

                <dl className="relative mt-5 space-y-2.5 text-sm">
                  {plan.limits.map((limit) => (
                    <div key={limit.label} className="flex items-center justify-between gap-3">
                      <dt className="text-muted-foreground">{limit.label}</dt>
                      <dd className="font-mono text-xs font-medium text-foreground">{limit.value}</dd>
                    </div>
                  ))}
                </dl>

                <ul className="relative mt-6 flex-1 space-y-2.5 border-t border-border/65 pt-5 text-sm dark:border-white/10">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 size-4 shrink-0 text-brand-ink" aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <MotionButtonWrap className="relative mt-8 w-full">
                  <Link
                    href={href}
                    className={cn(
                      buttonVariants({ variant: plan.featured ? "default" : "outline" }),
                      "h-10 w-full rounded-full font-semibold",
                      plan.featured &&
                        "shadow-[0_10px_24px_-8px_color-mix(in_srgb,var(--brand)_60%,transparent)]",
                      !plan.featured &&
                        "border-border/80 bg-background/60 dark:border-white/14 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
                    )}
                  >
                    {signedIn ? plan.ctaSignedIn : plan.ctaSignedOut}
                  </Link>
                </MotionButtonWrap>
              </RevealBlock>
            );
          })}
        </div>

        <p className="mx-auto mt-6 max-w-2xl text-center text-xs leading-5 text-muted-foreground">
          Daily search limits reset at midnight UTC. *Pro searches have a technical safety ceiling per run. Billing is handled via Bachs with the exact monthly or yearly price shown before payment.
        </p>
      </div>
    </section>
  );
}

/* ---------- 9. FAQ ---------- */

export function FaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section id="faq" className="scroll-mt-20 border-t border-border/60 bg-card/25 px-4 py-20 sm:px-6 md:py-24 lg:px-8 dark:border-white/8">
      <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.75fr_1.25fr] lg:gap-16">
        <RevealBlock>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-brand-ink">FAQ</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
            Questions before you start.
          </h2>
          <p className="mt-4 max-w-sm text-sm leading-6 text-muted-foreground">
            Clear answers about how Flowmuse searches public sources, qualifies leads, and handles outreach.
          </p>
        </RevealBlock>

        <div className="space-y-3">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIndex === idx;
            const panelId = `faq-panel-${idx}`;
            const triggerId = `faq-trigger-${idx}`;

            return (
              <div
                key={item.q}
                className={cn(
                  "glass-card rounded-2xl border px-5 transition-colors duration-200",
                  isOpen ? "border-primary/35" : "border-border/75 dark:border-white/10"
                )}
              >
                <button
                  id={triggerId}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 py-4 text-left text-base font-medium transition-colors duration-150 hover:text-brand-ink focus-visible:text-brand-ink focus-visible:outline-none"
                >
                  <span>{item.q}</span>
                  <motion.span
                    animate={{ rotate: isOpen ? 180 : 0 }}
                    transition={{ duration: MOTION_DURATION.control, ease: MOTION_EASE }}
                    className="grid size-7 shrink-0 place-items-center rounded-full border border-border/70 bg-background/60 text-muted-foreground dark:border-white/12 dark:bg-white/[0.04]"
                  >
                    <ChevronDown className="size-4" aria-hidden="true" />
                  </motion.span>
                </button>

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      id={panelId}
                      role="region"
                      aria-labelledby={triggerId}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: MOTION_DURATION.control, ease: MOTION_EASE }}
                      className="overflow-hidden"
                    >
                      <p className="max-w-2xl pb-5 pr-8 text-sm leading-6 text-muted-foreground">
                        {item.a}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ---------- 10. Final CTA ---------- */

export function FinalCtaSection({ primaryHref, primaryLabel }: AuthProps) {
  return (
    <section className="px-4 py-20 sm:px-6 md:py-24 lg:px-8">
      <RevealBlock className="glass-panel relative mx-auto max-w-7xl overflow-hidden rounded-3xl border border-primary/30 p-8 sm:p-12 lg:p-14">
        <div aria-hidden="true" className="brand-aura-center pointer-events-none absolute inset-x-0 top-0 h-56 opacity-75" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-12 bottom-0 h-40 bg-[radial-gradient(60%_100%_at_50%_100%,color-mix(in_srgb,var(--brand)_18%,transparent),transparent_72%)]"
        />

        <div className="relative flex flex-col justify-between gap-8 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/12 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.14em] text-brand-ink">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
              Ready when you are
            </p>
            <h2 className="mt-4 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
              Find the people already discussing the problems you solve.
            </h2>
            <p className="mt-4 max-w-xl text-base leading-7 text-muted-foreground">
              Add your website once. Inspect real public conversations, verify why each lead matched, and send thoughtful outreach on your own terms.
            </p>
            <p className="mt-5 inline-flex items-center gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="size-3.5 text-brand-ink" aria-hidden="true" />
              <span>Public conversations only · No auto-sending · No card required</span>
            </p>
          </div>
          <div className="flex shrink-0 flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row">
            <MotionButtonWrap>
              <Link
                href={primaryHref}
                className={cn(
                  buttonVariants(),
                  "h-11 w-full rounded-full px-6 text-sm font-semibold shadow-[0_10px_28px_-8px_color-mix(in_srgb,var(--brand)_65%,transparent)] sm:w-auto"
                )}
              >
                {primaryLabel}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </MotionButtonWrap>
            <MotionButtonWrap>
              <a
                href="#pricing"
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "glass-card h-11 w-full rounded-full border-border/80 px-5 text-sm sm:w-auto dark:border-white/14 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
                )}
              >
                Compare plans
              </a>
            </MotionButtonWrap>
          </div>
        </div>
      </RevealBlock>
    </section>
  );
}

/* ---------- 11. Footer ---------- */

export function LandingFooter({ signedIn }: { signedIn: boolean }) {
  return (
    <footer className="border-t border-border/70 bg-card/20 dark:border-white/8">
      <RevealBlock distance={10} className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-sm leading-6 text-muted-foreground">
              Buyer-intent lead research grounded in public conversations, source evidence, and human-reviewed outreach.
            </p>
          </div>

          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Product</p>
            <ul className="mt-3 space-y-2.5 text-sm">
              {[...NAV_LINKS, { href: "/contact", label: "Contact" }, { href: "/privacy", label: "Privacy" }, { href: "/terms", label: "Terms" }].map(({ href, label }) => (
                <li key={href}>
                  <Link href={href} className="text-muted-foreground transition-colors duration-150 hover:text-foreground">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Account</p>
            <ul className="mt-3 space-y-2.5 text-sm">
              {signedIn ? (
                <>
                  <li>
                    <Link href="/dashboard" className="text-muted-foreground transition-colors duration-150 hover:text-foreground">
                      Dashboard
                    </Link>
                  </li>
                  <li>
                    <Link href="/leads" className="text-muted-foreground transition-colors duration-150 hover:text-foreground">
                      Leads
                    </Link>
                  </li>
                  <li>
                    <Link href="/billing" className="text-muted-foreground transition-colors duration-150 hover:text-foreground">
                      Billing
                    </Link>
                  </li>
                </>
              ) : (
                <>
                  <li>
                    <Link href="/sign-up" className="text-muted-foreground transition-colors duration-150 hover:text-foreground">
                      Create account
                    </Link>
                  </li>
                  <li>
                    <Link href="/sign-in" className="text-muted-foreground transition-colors duration-150 hover:text-foreground">
                      Sign in
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>

          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Principles</p>
            <ul className="mt-3 space-y-2.5 text-sm text-muted-foreground">
              <li>Public sources only</li>
              <li>No auto-sending</li>
              <li>No guessed emails</li>
              <li>Daily UTC quota reset</li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-border/65 pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center dark:border-white/8">
          <p>© {new Date().getFullYear()} Flowmuse. All rights reserved.</p>
          <p>Public data. You review and send every message.</p>
        </div>
      </RevealBlock>
    </footer>
  );
}
