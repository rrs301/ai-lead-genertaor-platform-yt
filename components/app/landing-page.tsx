"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import { motion } from "motion/react";
import { CountUp, DepthLayer, ScrollProgress, Tilt3D, usePrefersReducedMotion, useSpotlight } from "@/components/app/landing/motion-system";
import Link from "next/link";
import { siFacebook, siInstagram } from "simple-icons/icons";
import { PenLine, Quote, Zap } from "lucide-react";
import styles from "@/components/app/landing/stitch-landing.module.css";
import { Logo } from "@/components/app/brand";
import { SOURCES } from "@/components/app/landing/landing-data";
import {
  ANNUAL_DISCOUNT_PERCENT,
  DEEP_SEARCH_ENABLED,
  formatUsdCents,
  PLAN_CATALOG,
  PUBLIC_PLAN_SLUGS,
  TOPUP_PACK,
  TRIAL_CONFIG,
  type BillingInterval,
  type PublicPlanSlug,
} from "@/lib/plans-config";

type LandingPageProps = { signedIn: boolean };

/** One word of the hero headline, rising in with a soft blur-to-sharp settle. */
function HeroWord({ children, delay, accent = false }: { children: ReactNode; delay: number; accent?: boolean }) {
  const reduced = usePrefersReducedMotion();
  return (
    <motion.span
      className="inline-block"
      initial={reduced ? false : { opacity: 0, y: 16, filter: "blur(6px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: 0.65, delay, ease: [0.16, 1, 0.3, 1] }}
      style={
        accent
          ? {
              fontFamily: "var(--font-display), 'Instrument Serif', serif",
              fontStyle: "italic",
              fontWeight: 400,
              letterSpacing: "-0.01em",
              fontSize: "1.06em",
              color: "#BEF264",
              WebkitTextFillColor: "#BEF264",
            }
          : { fontFamily: "inherit", fontStyle: "normal", WebkitTextFillColor: "transparent" }
      }
    >
      {children}
    </motion.span>
  );
}

const sourceLogos: Record<(typeof SOURCES)[number]["platform"], string | null> = {
  reddit: "/brands/reddit.svg",
  hackernews: "/brands/hackernews.svg",
  x: "/brands/x.svg",
  linkedin: null,
  bluesky: "/brands/bluesky.svg",
  github: "/brands/github.svg",
  instagram: "/brands/instagram.svg",
  facebook: "/brands/facebook.svg",
  web: null,
};

const sources = SOURCES.map(({ platform, label }) => ({
  platform,
  label: platform === "web" ? "The wider web" : label,
  logo: sourceLogos[platform],
}));

const inlineSourceIcons = {
  facebook: siFacebook,
  instagram: siInstagram,
} as const;

const leads = [
  { source: "Reddit", intent: "High intent", quote: "Anyone using something lighter than Asana for client approvals?", age: "2 days ago", selected: true },
  { source: "Bluesky", intent: "Medium intent", quote: "Our client sign-offs live in five different threads", age: "4 days ago" },
  { source: "Hacker News", intent: "Medium intent", quote: "Ask HN: How do small studios track feedback rounds?", age: "6 days ago" },
];

const evidence = [
  "Original quote, unedited",
  "Link to the source conversation",
  "A clear explanation of why it matched",
  "Intent, fit, and recency signals",
  "A draft you can change or discard",
];

const steps = ["Add your website", "Search public sources", "Review the evidence", "Reply in your own voice"];

const categories = [
  ["Founders", "Find people describing a problem your product can solve."],
  ["SaaS teams", "See where buyers are comparing tools and alternatives."],
  ["Agencies", "Research conversations relevant to each client."],
  ["Growth teams", "Review fresh public signals in one workspace."],
];

const stats = [
  { value: "9", label: "Supported public sources" },
  { value: "0–100", label: "Intent & fit scoring" },
  { value: "3", label: "Drafts prepared per lead" },
  { value: "0", label: "Messages sent automatically" },
];

const integrations = [
  { name: "HubSpot", logo: "/brands/hubspot.svg" },
  { name: "Google Sheets", logo: "/brands/googlesheets.svg" },
  { name: "Notion", logo: "/brands/notion.svg" },
  { name: "Slack", logo: "/brands/slack.svg" },
  { name: "Gmail", logo: "/brands/gmail.svg" },
];

const faqs = [
  {
    question: "Does Flowmuse send messages for me?",
    answer: "No. Flowmuse prepares a reply comment, a DM, and — when a public email exists — a cold email draft. You review, edit, and send everything yourself from the outreach inbox.",
  },
  {
    question: "Where do the leads come from?",
    answer: "From public conversations on supported sources such as Reddit, Hacker News, Bluesky, GitHub, X, LinkedIn, Instagram, Facebook, and the wider web. Flowmuse never reads private or gated content, and never sells a purchased contact list.",
  },
  {
    question: "How is each lead scored?",
    answer: "Every lead carries intent, fit, and recency signals, the original quote, and an explanation of why it matched — so you can judge the evidence before you reach out.",
  },
  {
    question: "What does the free plan include?",
    answer: `The free plan includes ${PLAN_CATALOG.free.monthlyCredits} search credits a month and up to ${PLAN_CATALOG.free.maxLeadsPerSearch} leads per search, with no card required. Paid plans add more credits, recurring schedules, and connected apps.${DEEP_SEARCH_ENABLED ? "" : " Deep search is coming soon."}`,
  },
  {
    question: "Can I cancel anytime?",
    answer: "Yes. Manage or cancel your subscription from the billing portal at any time. Your businesses, leads, and history remain available on the free plan after you cancel.",
  },
];

const heroSources = ["Reddit", "Hacker News", "Bluesky", "GitHub", "X", "LinkedIn", "Instagram", "Facebook", "the wider web"];

const signalTabs = [
  {
    tab: "Asking for recommendations",
    pill: "“What do you use for…”",
    detail: "People looking for a tool or a better way to do the work.",
    source: "Reddit",
    age: "2 days ago",
    quote: "Anyone using something lighter than Asana for client approvals?",
    matches: ["Asks for a recommendation", "Names a workflow problem", "Compares with an incumbent"],
  },
  {
    tab: "Comparing alternatives",
    pill: "“X vs Y for a small team”",
    detail: "People weighing familiar products against a different fit.",
    source: "Hacker News",
    age: "6 days ago",
    quote: "Weighing two tools for a six-person team — which handles client approvals without the bloat?",
    matches: ["Comparing alternatives", "Clear team-size fit", "Decision in progress"],
  },
  {
    tab: "Describing a workflow problem",
    pill: "“We keep losing track of…”",
    detail: "People sharing the friction your product may address.",
    source: "Bluesky",
    age: "4 days ago",
    quote: "We keep losing track of approvals across spreadsheets, threads, and email. It eats hours every week.",
    matches: ["Describes a workflow problem", "Quantifiable pain", "No incumbent named yet"],
  },
];

export function LandingPage({ signedIn }: LandingPageProps) {
  const startHref = signedIn ? "/dashboard" : "/sign-up";
  const startLabel = signedIn ? "Open dashboard" : "Start free";
  const [cadence, setCadence] = useState<BillingInterval>("monthly");
  const [activeSignal, setActiveSignal] = useState(0);
  const activeSignalData = signalTabs[activeSignal];
  const signalSpotlight = useSpotlight();

  return (
    <div className={styles.site}>
      <ScrollProgress />
      <header className={styles.header}>
        <nav className={`${styles.container} ${styles.nav}`} aria-label="Main navigation">
          <Link href="/" className={styles.wordmark} aria-label="Flowmuse home"><Logo /></Link>
          <div className={styles.navLinks}>
            <a href="#how">How it works</a><a href="#evidence">Evidence</a><a href="#sources">Sources</a><a href="#plans">Plans</a><a href="#faq">FAQ</a>
          </div>
          <div className={styles.navActions}>
            {!signedIn && <Link className={styles.ghostButton} href="/sign-in">Sign in</Link>}
            <Link className={styles.button} href={startHref}>{startLabel}</Link>
          </div>
        </nav>
      </header>

      <main>
        <section className={styles.hero}>
          <div className={styles.heroGrid} aria-hidden="true" />
          <div className={`${styles.container} ${styles.heroContent}`}>
            <p className={`${styles.eyebrowPill} ${styles.enterOne}`}><span className={styles.pulseDot} aria-hidden="true" />Buyer-intent research from public conversations</p>
            <h1 className={styles.heroTitle} style={{ animation: "none" }}>
              <HeroWord delay={0.05}>Find</HeroWord>{" "}
              <HeroWord delay={0.12}>the</HeroWord>{" "}
              <HeroWord delay={0.19}>people</HeroWord>{" "}
              <HeroWord delay={0.26} accent>already</HeroWord>{" "}
              <HeroWord delay={0.33} accent>asking</HeroWord>{" "}
              <HeroWord delay={0.4}>for</HeroWord>{" "}
              <HeroWord delay={0.47}>what</HeroWord>{" "}
              <HeroWord delay={0.54}>you</HeroWord>{" "}
              <HeroWord delay={0.61}>sell.</HeroWord>
            </h1>
            <p className={`${styles.heroLead} ${styles.enterThree}`}>Flowmuse searches public discussions for buying signals, keeps the original quote and source attached to every lead, and drafts a reply for you to review and send yourself.</p>
            <div className={`${styles.heroActions} ${styles.segmentedCta} ${styles.enterFour}`}>
              <Link className={styles.button} href={startHref}>{startLabel}</Link>
              <a className={styles.secondaryButton} href="#how">See how it works</a>
            </div>
            <p className={`${styles.heroNote} ${styles.enterFive}`}>No card required · Public sources only · Nothing sent unless you send it</p>
            <p className={`${styles.sourceRow} ${styles.enterFive}`} aria-label="Supported sources">
              {heroSources.map((source) => <span key={source}>{source}</span>)}
            </p>
          </div>
        </section>

        <section className={`${styles.container} ${styles.productSection}`} aria-label="Sample Flowmuse workspace">
          <Tilt3D>
          <div className={styles.productFrame}>
            <div className={styles.productTopbar}>
              <div className={styles.runTitle}>
                <span className={styles.windowDots} aria-hidden="true"><span /><span /><span /></span>
                <span className={styles.pulseDot} aria-hidden="true" />Latest run <span className={styles.separator}>·</span> Client approval software
              </div>
              <span className={styles.topbarRight}>
                <span className={styles.urlPill}>app.flowmuse.com/leads</span>
                <span className={styles.sampleTag}>Sample data</span>
              </span>
            </div>
            <div className={styles.productBody}>
              <div className={styles.leadList} aria-label="Sample leads">
                {leads.map((lead, index) => (
                  <article key={lead.source} className={`${styles.leadRow} ${lead.selected ? styles.selectedLead : ""}`} style={{ animationDelay: `${0.18 + index * 0.1}s` }}>
                    <div className={styles.leadMeta}><span>{lead.source}</span><span className={lead.intent === "High intent" ? styles.highIntent : styles.mediumIntent}>{lead.intent}</span></div>
                    <p>{lead.quote}</p>
                    <span className={styles.leadAge}>{lead.age}</span>
                  </article>
                ))}
              </div>
              <LeadDetail />
            </div>
          </div>
          <DepthLayer decorative depth={55} drift={10} float className={`${styles.floatCard} ${styles.floatCardIntent}`}>
            <span className={styles.floatCardIcon} aria-hidden="true"><Zap size={14} /></span>
            <span>
              <span className={styles.floatCardTitle}>High intent</span>
              <span className={styles.floatCardBody}>&ldquo;Anyone using something lighter than Asana for client approvals?&rdquo;</span>
            </span>
          </DepthLayer>
          <DepthLayer decorative depth={85} drift={18} float floatDelay={0.7} className={`${styles.floatCard} ${styles.floatCardDraft}`}>
            <span className={styles.floatCardIcon} aria-hidden="true"><PenLine size={14} /></span>
            <span>
              <span className={styles.floatCardTitle}>Draft ready</span>
              <span className={styles.floatCardBody}>A reply is prepared for your review — nothing is sent automatically.</span>
            </span>
          </DepthLayer>
          <DepthLayer decorative depth={35} drift={7} float floatDelay={1.3} className={`${styles.floatCard} ${styles.floatCardQuote}`}>
            <span className={styles.floatCardIcon} aria-hidden="true"><Quote size={14} /></span>
            <span>
              <span className={styles.floatCardTitle}>Evidence attached</span>
              <span className={styles.floatCardBody}>Original quote and source link stay with every lead.</span>
            </span>
          </DepthLayer>
          </Tilt3D>
        </section>

        <section className={styles.statsSection} aria-label="Flowmuse at a glance">
          <div className={`${styles.container} ${styles.statsGrid}`}>
            {stats.map((stat) => (
              <div className={styles.stat} key={stat.label}>
                <p className={styles.statValue}><CountUp value={stat.value} /></p>
                <p className={styles.statLabel}>{stat.label}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="sources" className={styles.sourcesSection}>
          <div className={`${styles.container} ${styles.sourcesInner}`}>
            <div><p className={styles.label}>Sources</p><h2 className={styles.sourcesTitle}>Searches supported public sources.</h2></div>
            <div className={styles.sourceViewport} aria-label="Supported public sources">
              <div className={styles.sourceTrack}>
                <SourceLogoGroup />
                <SourceLogoGroup duplicate />
              </div>
            </div>
            <p className={styles.sourceNote}>Coverage differs by source and depends on what search surfaces. Flowmuse never reads private content.</p>
          </div>
        </section>

        <section className={`${styles.container} ${styles.section}`}>
          <div className={styles.sectionIntro}>
            <p className={styles.label}>What it finds</p>
            <h2 className={styles.heading}>Conversations that sound like buyers.</h2>
            <p className={styles.sectionLead}>Flowmuse writes buyer-style queries, not keyword alerts, so it looks for the moments people describe a need before they have picked a tool.</p>
          </div>
          <div className={styles.signalShowcase}>
            <div className={styles.signalTabsList} role="tablist" aria-label="Buyer intent signals">
              {signalTabs.map((signal, index) => (
                <button
                  key={signal.tab}
                  type="button"
                  role="tab"
                  aria-selected={activeSignal === index}
                  className={`${styles.signalTab} ${activeSignal === index ? styles.signalTabActive : ""}`}
                  onClick={() => setActiveSignal(index)}
                >
                  <span className={styles.quotePill}>{signal.pill}</span>
                  <span className={styles.signalTabTitle}>{signal.tab}</span>
                  <span className={styles.signalTabDetail}>{signal.detail}</span>
                </button>
              ))}
            </div>
            <div className={`${styles.signalPanel} group relative`} role="tabpanel" onMouseMove={signalSpotlight.onMouseMove}>
              <motion.div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 rounded-[inherit] opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ background: signalSpotlight.background }} />
              <div className={styles.signalPanelMeta}><span className={styles.sourcePill}>{activeSignalData.source}</span><span>{activeSignalData.age}</span></div>
              <p className={styles.signalQuoteBig}>&ldquo;{activeSignalData.quote}&rdquo;</p>
              <p className={styles.label}>Why it sounds like a buyer</p>
              <div className={styles.matchPills}>
                {activeSignalData.matches.map((match) => <span key={match}>{match}</span>)}
              </div>
            </div>
          </div>
        </section>

        <section id="how" className={styles.howSection}>
          <div className={`${styles.container} ${styles.section}`}>
            <div className={styles.sectionIntro}><p className={styles.label}>How it works</p><h2 className={styles.heading}>From your website to a reviewed reply.</h2></div>
            <div className={styles.stepsGrid}>
              {steps.map((step, index) => <div className={styles.step} key={step}><span className={styles.stepNumber}>0{index + 1}</span><h3>{step}</h3></div>)}
            </div>
          </div>
        </section>

        <section id="evidence" className={`${styles.container} ${styles.section} ${styles.evidenceSection}`}>
          <div className={styles.sectionIntro}><p className={styles.label}>Evidence first</p><h2 className={styles.heading}>Every lead shows its work.</h2>
            <ul className={styles.evidenceList}>{evidence.map((item) => <li key={item}><span aria-hidden="true" />{item}</li>)}</ul>
          </div>
          <div className={styles.qualificationCard}>
            <div className={styles.qualificationHead}><div><p className={styles.label}>Qualification</p><h3>Why this conversation matched</h3></div><span className={styles.sampleTag}>Sample data</span></div>
            <Signal label="Intent" value="High" reason="Asks for a lighter approval tool." />
            <Signal label="Fit" value="Strong" reason="Small team with a clear workflow need." />
            <Signal label="Recency" value="2 days ago" reason="The conversation is recent." />
            <p className={styles.qualificationNote}>Signals help you decide. They don’t guarantee a sale.</p>
          </div>
        </section>

        <section className={styles.contextSection}>
          <div className={`${styles.container} ${styles.section}`}>
            <div className={styles.sectionIntro}><p className={styles.label}>Built for context</p><h2 className={styles.heading}>Research, not a contact list.</h2></div>
            <div className={styles.contextGrid}>
              <div className={styles.contextCard}><h3>Flowmuse is</h3><ul><li>A way to find relevant public conversations</li><li>Evidence you can check before you reach out</li><li>Drafts that stay under your control</li></ul></div>
              <div className={`${styles.contextCard} ${styles.contextCardNegative}`}><h3>Flowmuse isn’t</h3><ul><li>A purchased cold lead list</li><li>An autonomous outreach bot</li><li>A way to see private messages or gated content</li></ul></div>
            </div>
          </div>
        </section>

        <section id="workspace" className={`${styles.container} ${styles.section} ${styles.workspaceSection}`}>
          <div className={styles.sectionIntro}><p className={styles.label}>Lead workspace</p><h2 className={styles.heading}>One place to review what it finds.</h2><p className={styles.sectionLead}>Background search runs and scheduled discovery are available depending on plan.</p></div>
          <div className={styles.audienceList}>{categories.map(([name, description]) => <div className={styles.audienceRow} key={name}><h3>{name}</h3><p>{description}</p></div>)}</div>
        </section>

        <section id="integrations" className={`${styles.container} ${styles.section}`}>
          <div className={styles.sectionIntro}>
            <p className={styles.label}>Integrations</p>
            <h2 className={styles.heading}>Qualified leads, where your team works.</h2>
            <p className={styles.sectionLead}>Sync reviewed leads to your CRM, docs, chat, and inbox — with the source conversation and draft attached.</p>
          </div>
          <div className={styles.integrationGrid}>
            {integrations.map((integration) => (
              <span className={styles.integrationChip} key={integration.name}>
                <span className={styles.sourceLogo} aria-hidden="true"><Image src={integration.logo} alt="" width={20} height={20} unoptimized /></span>
                {integration.name}
              </span>
            ))}
          </div>
          <p className={styles.integrationNote}>Connected app availability varies by plan.</p>
        </section>

        <section id="plans" className={styles.plansSection}>
          <div className={`${styles.container} ${styles.section}`}>
            <div className={styles.plansHeading}>
              <div className={styles.sectionIntro}><p className={styles.label}>Plans</p><h2 className={styles.heading}>Start free. Compare plans when you need more.</h2></div>
              <div className={styles.cadenceWrap}>
                <div className={styles.cadenceSwitch} role="group" aria-label="Billing interval">
                  {(["monthly", "yearly"] as const).map((interval) => <button key={interval} type="button" aria-pressed={cadence === interval} onClick={() => setCadence(interval)}>{interval === "monthly" ? "Monthly" : "Annual"}{interval === "yearly" && <span>Save {ANNUAL_DISCOUNT_PERCENT}%</span>}</button>)}
                </div>
                {cadence === "yearly" && <p className={styles.cadenceNote}>Annual billing is prepaid for 12 months. Search credits still reset monthly.</p>}
              </div>
            </div>
            <div className={styles.plansGrid}>
              {PUBLIC_PLAN_SLUGS.map((slug) => <PlanCard key={slug} slug={slug} cadence={cadence} signedIn={signedIn} />)}
            </div>
            <p className={styles.trialNote}>Eligible accounts can activate a {TRIAL_CONFIG.durationDays}-day Growth trial with {TRIAL_CONFIG.totalCredits} trial credits. No card is required, and the trial does not automatically convert to a paid plan. Extra credits are available as a one-time {TOPUP_PACK.credits}-credit pack for {TOPUP_PACK.priceLabel}, valid for {TOPUP_PACK.expiryMonths} months.</p>
          </div>
        </section>

        <section id="faq" className={styles.faqSection}>
          <div className={`${styles.container} ${styles.section} ${styles.faqInner}`}>
            <div className={styles.sectionIntro}>
              <p className={styles.label}>FAQ</p>
              <h2 className={styles.heading}>Questions, answered.</h2>
              <p className={styles.sectionLead}>Everything about how Flowmuse finds leads — and what it deliberately never does.</p>
            </div>
            <div className={styles.faqList}>
              {faqs.map((faq) => (
                <details className={styles.faqItem} key={faq.question}>
                  <summary>{faq.question}</summary>
                  <p>{faq.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className={`${styles.container} ${styles.finalCta}`}>
          <div className={styles.ctaSweep} aria-hidden="true" />
          <p className={styles.label}>Start with what you know</p>
          <h2 className={styles.heading}>Start with your website. See what people are asking.</h2>
          <p className={styles.ctaCopy}>Review the conversation and its context before you decide what to do next.</p>
          <div className={styles.heroActions}><Link className={styles.button} href={startHref}>{startLabel}</Link><a className={styles.secondaryButton} href="#how">See how it works</a></div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

function LeadDetail() {
  const [draft, setDraft] = useState("Totally get it. We hit the same wall with approvals scattered across spreadsheets and threads. If you want something lighter than Asana, [PRODUCT] keeps client sign-off in one place. Happy to share how it's set up.");
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copyDraft() {
    await navigator.clipboard.writeText(draft);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <article className={styles.leadDetail}>
      <div className={styles.detailMeta}><span className={styles.sourcePill}>Reddit</span><a href="https://www.reddit.com/" target="_blank" rel="noreferrer">Open thread ↗</a><span>Posted 2 days ago</span></div>
      <div className={styles.detailBlock}><p className={styles.label}>Original quote</p><blockquote>“We&apos;ve outgrown spreadsheets for client approvals. Anyone using something lighter than Asana that doesn&apos;t need a week of setup?”</blockquote></div>
      <div className={styles.detailBlock}><p className={styles.label}>Why it matched</p><div className={styles.matchPills}><span>Asks for a recommendation</span><span>Names a workflow problem</span><span>Compares with an incumbent</span></div></div>
      <div className={styles.draftPanel}>
        <div className={styles.draftHead}><p className={styles.label}>Draft reply</p><span className={styles.reviewTag}>Not sent · review first</span></div>
        {editing ? <textarea className={styles.draftEditor} value={draft} onChange={(event) => setDraft(event.target.value)} aria-label="Edit sample outreach draft" /> : <p className={styles.draftText}>{draft}<span className={styles.caret} aria-hidden="true" /></p>}
        <div className={styles.draftActions}><button type="button" onClick={copyDraft}>{copied ? "Copied" : "Copy draft"}</button><button type="button" onClick={() => setEditing((value) => !value)}>{editing ? "Done editing" : "Edit"}</button></div>
      </div>
    </article>
  );
}

function Signal({ label, value, reason }: { label: string; value: string; reason: string }) {
  return <div className={styles.signalRow}><div><span className={styles.signalLabel}>{label}</span><p>{reason}</p></div><span className={styles.signalValue}>{value}</span></div>;
}

function PlanCard({ slug, cadence, signedIn }: { slug: PublicPlanSlug; cadence: BillingInterval; signedIn: boolean }) {
  const spotlight = useSpotlight();
  const plan = PLAN_CATALOG[slug];
  const isFree = slug === "free";
  const featured = plan.featured;
  const monthlyCents = plan.monthlyPriceCents;
  const annualTotalCents = plan.annualTotalCents;
  const shownCents = isFree ? 0 : cadence === "monthly" ? monthlyCents : Math.round(annualTotalCents / 12);
  const priceLabel = formatUsdCents(shownCents);
  const checkoutHref = signedIn ? isFree ? "/dashboard" : "/billing" : isFree ? "/sign-up" : `/sign-up?plan=${slug}&cadence=${cadence}`;
  const actionLabel = signedIn ? isFree ? "Open dashboard" : `Select ${plan.name}` : isFree ? "Start free" : featured ? "Start 7-day trial or subscribe" : `Choose ${plan.name}`;
  const featureLines = [
    `${plan.monthlyCredits} search credits per month`,
    `Up to ${plan.maxLeadsPerSearch} leads per search`,
    `${plan.maxBusinesses} ${plan.maxBusinesses === 1 ? "business" : "businesses"} · ${plan.maxSeats} ${plan.maxSeats === 1 ? "user seat" : "user seats"}`,
    DEEP_SEARCH_ENABLED && plan.features.deepSearch ? "Quick and deep search" : "Quick search",
    ...(!DEEP_SEARCH_ENABLED && plan.features.deepSearch ? ["Deep search — coming soon"] : []),
    plan.maxActiveSchedules === 0 ? "No scheduled searches" : plan.maxActiveSchedules === 1 ? "1 weekly schedule" : `Up to ${plan.maxActiveSchedules} active schedules`,
    plan.features.crmSync ? "CRM sync, Slack, webhooks, and API access" : plan.features.basicIntegrations ? plan.connectedAppsLimit === null ? "Alerts and connected apps" : `Alerts and up to ${plan.connectedAppsLimit} connected apps` : "Lead management and outreach drafts",
    plan.features.whiteLabelExports ? "White-label exports and priority processing" : null,
  ].filter((feature): feature is string => Boolean(feature));

  return (
    <article className={`${styles.planCard} ${featured ? styles.featuredPlan : ""} group relative overflow-hidden`} onMouseMove={spotlight.onMouseMove}>
      <motion.div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ background: spotlight.background }} />
      <div className={styles.planTitleRow}><div><p className={styles.label}>{plan.name}</p><p className={styles.planTagline}>{plan.tagline}</p></div>{featured && <span className={styles.popularTag}>Most popular</span>}</div>
      <div className={styles.planPriceBlock}>
        <p className={styles.planPrice}>{priceLabel}<span>/month</span></p>
        <p className={styles.planPriceNote}>{isFree ? "No card required" : cadence === "yearly" ? `Billed annually at ${formatUsdCents(annualTotalCents)}/yr (prepaid)` : "Billed monthly · Cancel anytime"}</p>
      </div>
      <ul className={styles.planFeatures}>{featureLines.map((feature) => <li key={feature}>{feature}</li>)}</ul>
      <Link className={featured ? styles.button : styles.secondaryButton} href={checkoutHref}>{actionLabel}</Link>
    </article>
  );
}

function SiteFooter() {
  return <footer className={styles.footer}>
    <div className={`${styles.container} ${styles.footerLinks}`}>
      <FooterColumn title="Product" links={[["How it works", "#how"], ["Evidence", "#evidence"], ["Integrations", "#integrations"], ["Plans", "#plans"], ["FAQ", "#faq"]]} />
      <FooterColumn title="Who it’s for" links={[["Founders", "#workspace"], ["SaaS teams", "#workspace"], ["Agencies", "#workspace"], ["Growth teams", "#workspace"]]} />
      <FooterColumn title="Sources" links={[["Reddit", "#sources"], ["Hacker News", "#sources"], ["Bluesky", "#sources"], ["GitHub", "#sources"]]} />
      <FooterColumn title="Company" links={[["About", "/about"], ["Contact", "/contact"], ["Privacy Policy", "/privacy"], ["Terms of service", "/terms"]]} />
      <FooterColumn title="Follow" links={[["Product updates", "/blog"]]} />
    </div>
    <div className={`${styles.container} ${styles.legalRow}`}><Link href="/privacy">Privacy Policy</Link><Link href="/terms">Terms of service</Link><Link href="/privacy">Cookie Policy</Link><span>© 2026 Flowmuse · Public sources only. Results vary by source coverage.</span></div>
    <div className={styles.footerWord} aria-hidden="true">Flowmuse</div>
  </footer>;
}

function FooterColumn({ title, links }: { title: string; links: [string, string][] }) {
  return <div className={styles.footerColumn}><h2>{title}</h2><ul>{links.map(([label, href]) => <li key={label}><Link href={href}>{label}</Link></li>)}</ul></div>;
}

function SourceLogoGroup({ duplicate = false }: { duplicate?: boolean }) {
  return (
    <div className={styles.sourceGroup} aria-hidden={duplicate || undefined}>
      {sources.map((source) => (
        <span className={styles.sourceChip} key={source.label}>
          <span className={styles.sourceLogo} aria-hidden="true">
            {source.platform === "web" ? (
              <span className={styles.webMark} aria-hidden="true" />
            ) : source.platform in inlineSourceIcons ? (
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill={`#${inlineSourceIcons[source.platform as keyof typeof inlineSourceIcons].hex}`}
                focusable="false"
              >
                <path d={inlineSourceIcons[source.platform as keyof typeof inlineSourceIcons].path} />
              </svg>
            ) : source.logo ? (
              <Image src={source.logo} alt="" width={20} height={20} unoptimized />
            ) : (
              <span className={styles.linkedinMark}>in</span>
            )}
          </span>
          {source.label}
        </span>
      ))}
    </div>
  );
}
