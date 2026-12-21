"use client";

import { useState, type KeyboardEvent } from "react";
import Image from "next/image";
import { motion } from "motion/react";
import Link from "next/link";
import { siFacebook, siInstagram } from "simple-icons/icons";
import styles from "@/components/app/landing/stitch-landing.module.css";
import { Logo } from "@/components/app/brand";
import { WaitlistForm } from "@/components/app/landing/waitlist-form";
import { SOURCES } from "@/components/app/landing/landing-data";
import { ScrollProgress, useSpotlight } from "@/components/app/landing/motion-system";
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

const evidence = [
  "Original quote, unedited",
  "Link to the source conversation",
  "A clear explanation of why it matched",
  "Intent, fit, and recency signals",
  "A draft you can change or discard",
];

const steps = [
  { title: "Add your website", body: "Flowmuse reads your positioning to learn who buys from you and what they struggle with." },
  { title: "Search public sources", body: "It writes buyer-style queries and scans nine public sources for conversations that match." },
  { title: "Review the evidence", body: "Every lead arrives with its original quote, a link to the thread, and why it matched." },
  { title: "Reply in your own voice", body: "Edit the draft and send it yourself. Nothing goes out until you press send." },
];

const categories = [
  ["Founders", "Find people describing a problem your product can solve."],
  ["SaaS teams", "See where buyers are comparing tools and alternatives."],
  ["Agencies", "Research conversations relevant to each client."],
  ["Growth teams", "Review fresh public signals in one workspace."],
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

const signalTabs = [
  {
    tab: "Asking for recommendations",
    pill: "“What do you use for…”",
    detail: "People looking for a tool or a better way to do the work.",
    source: "Reddit",
    age: "2 days ago",
    quote: "Anyone using something lighter than Asana for client approvals?",
    highlight: "lighter than Asana",
    matches: ["Asks for a recommendation", "Names a workflow problem", "Compares with an incumbent"],
  },
  {
    tab: "Comparing alternatives",
    pill: "“X vs Y for a small team”",
    detail: "People weighing familiar products against a different fit.",
    source: "Hacker News",
    age: "6 days ago",
    quote: "Weighing two tools for a six-person team — which handles client approvals without the bloat?",
    highlight: "client approvals without the bloat",
    matches: ["Comparing alternatives", "Clear team-size fit", "Decision in progress"],
  },
  {
    tab: "Describing a workflow problem",
    pill: "“We keep losing track of…”",
    detail: "People sharing the friction your product may address.",
    source: "Bluesky",
    age: "4 days ago",
    quote: "We keep losing track of approvals across spreadsheets, threads, and email. It eats hours every week.",
    highlight: "losing track of approvals across spreadsheets, threads, and email",
    matches: ["Describes a workflow problem", "Quantifiable pain", "No incumbent named yet"],
  },
];

export function LandingPage({ signedIn }: LandingPageProps) {
  const startHref = signedIn ? "/dashboard" : "/sign-up";
  const startLabel = signedIn ? "Open dashboard" : "Start free";
  const [cadence, setCadence] = useState<BillingInterval>("monthly");
  const [activeSignal, setActiveSignal] = useState(0);
  const activeSignalData = signalTabs[activeSignal];

  return (
    <div className={styles.site}>
      <ScrollProgress />
      <a className={styles.skipLink} href="#main">Skip to main content</a>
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

      <main id="main">
        <section className={styles.hero}>
          <div className={styles.heroGrid} aria-hidden="true" />
          <div className={`${styles.container} ${styles.heroContent}`}>
            <p className={`${styles.heroKicker} ${styles.enterOne}`}>Buyer-intent research from public conversations</p>
            <h1 className={styles.heroTitle}>Find the people already asking for what you sell.</h1>
            <p className={`${styles.heroLead} ${styles.enterThree}`}>Flowmuse searches public discussions for buying signals. It keeps the original quote and source attached to every lead, and drafts a reply for you to review and send yourself.</p>
            <div className={`${styles.heroActions} ${styles.enterFour}`}>
              <Link className={styles.button} href={startHref}>{startLabel}</Link>
              <a className={styles.secondaryButton} href="#how">See how it works</a>
              <a className={styles.secondaryButton} href="#waitlist" onClick={() => { try { window.sessionStorage.setItem("flowmuse_waitlist_source", "hero"); } catch { /* Storage can be disabled. */ } }}>Get early access</a>
            </div>
            <p className={`${styles.heroNote} ${styles.enterFive}`}>No card required · Public sources only</p>
          </div>
          <div className={styles.container}>
            <StoryFlow />
          </div>
        </section>

        <section className={styles.statement} aria-label="You stay in control">
          <div className={`${styles.container} ${styles.statementInner}`}>
            <p className={styles.statementBig}>Nothing is sent without you.</p>
            <p className={styles.statementSub}>Flowmuse finds the conversation and writes the draft, then stops. You edit it and send from your own account — every time.</p>
          </div>
        </section>

        <section id="sources" className={styles.sourcesSection}>
          <div className={`${styles.container} ${styles.sourcesInner}`}>
            <h2 className={styles.sourcesTitle}>Where Flowmuse looks.</h2>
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
            <h2 className={styles.heading}>Conversations that sound like buyers.</h2>
            <p className={styles.sectionLead}>Flowmuse writes buyer-style queries, not keyword alerts, so it looks for the moments people describe a need before they have picked a tool.</p>
          </div>
          <div className={styles.signalShowcase}>
            <div className={styles.signalTabsList} role="tablist" aria-label="Buyer intent signals">
              {signalTabs.map((signal, index) => (
                <button
                  key={signal.tab}
                  id={`signal-tab-${index}`}
                  type="button"
                  role="tab"
                  aria-selected={activeSignal === index}
                  aria-controls="signal-panel"
                  tabIndex={activeSignal === index ? 0 : -1}
                  className={`${styles.signalTab} ${activeSignal === index ? styles.signalTabActive : ""}`}
                  onClick={() => setActiveSignal(index)}
                  onKeyDown={(event) => handleTabKey(event, index)}
                >
                  <span className={styles.quotePill}>{signal.pill}</span>
                  <span className={styles.signalTabTitle}>{signal.tab}</span>
                  <span className={styles.signalTabDetail}>{signal.detail}</span>
                </button>
              ))}
            </div>
            <div
              id="signal-panel"
              className={`${styles.signalPanel} group relative`}
              role="tabpanel"
              aria-labelledby={`signal-tab-${activeSignal}`}
              tabIndex={0}
            >
              <div className={styles.signalPanelMeta}><span className={styles.sourcePill}>{activeSignalData.source}</span><span>{activeSignalData.age}</span></div>
              <p className={styles.signalQuoteBig}>
                &ldquo;{splitOnHighlight(activeSignalData.quote, activeSignalData.highlight)}&rdquo;
              </p>
              <p className={styles.miniLabel}>Why it sounds like a buyer</p>
              <div className={styles.matchPills}>
                {activeSignalData.matches.map((match) => <span key={match}>{match}</span>)}
              </div>
            </div>
          </div>
        </section>

        <section id="how" className={styles.howSection}>
          <div className={`${styles.container} ${styles.section}`}>
            <div className={styles.sectionIntro}><h2 className={styles.heading}>From your website to a reviewed reply.</h2></div>
            <div className={styles.stepsGrid}>
              {steps.map((step, index) => (
                <div className={styles.step} key={step.title}>
                  <span className={styles.stepNumber} aria-hidden="true">{index + 1}</span>
                  <h3>{step.title}</h3>
                  <p className={styles.stepBody}>{step.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="evidence" className={`${styles.container} ${styles.section} ${styles.evidenceSection}`}>
          <div className={styles.sectionIntro}>
            <h2 className={styles.heading}>Every lead shows its work.</h2>
            <ul className={styles.evidenceList}>{evidence.map((item) => <li key={item}><span aria-hidden="true" />{item}</li>)}</ul>
          </div>
          <div className={styles.qualificationCard}>
            <div className={styles.qualificationHead}><h3>Why this conversation matched</h3><span className={styles.sampleTag}>Sample data</span></div>
            <Signal label="Intent" value="High" reason="Asks for a lighter approval tool." />
            <Signal label="Fit" value="Strong" reason="Small team with a clear workflow need." />
            <Signal label="Recency" value="2 days ago" reason="The conversation is recent." />
            <p className={styles.qualificationNote}>Signals help you decide. They don’t guarantee a sale.</p>
          </div>
        </section>

        <section className={styles.contextSection}>
          <div className={`${styles.container} ${styles.section}`}>
            <div className={styles.sectionIntro}><h2 className={styles.heading}>Research, not a contact list.</h2></div>
            <div className={styles.contextGrid}>
              <div className={styles.contextCard}><h3>Flowmuse is</h3><ul><li>A way to find relevant public conversations</li><li>Evidence you can check before you reach out</li><li>Drafts that stay under your control</li></ul></div>
              <div className={`${styles.contextCard} ${styles.contextCardNegative}`}><h3>Flowmuse isn’t</h3><ul><li>A purchased cold lead list</li><li>An autonomous outreach bot</li><li>A way to see private messages or gated content</li></ul></div>
            </div>
          </div>
        </section>

        <section id="who" className={`${styles.container} ${styles.section} ${styles.workspaceSection}`}>
          <div className={styles.sectionIntro}><h2 className={styles.heading}>Who it’s for.</h2></div>
          <div className={styles.audienceList}>{categories.map(([name, description]) => <div className={styles.audienceRow} key={name}><h3>{name}</h3><p>{description}</p></div>)}</div>
        </section>

        <section id="integrations" className={`${styles.container} ${styles.section}`}>
          <div className={styles.sectionIntro}>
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
              <div className={styles.sectionIntro}><h2 className={styles.heading}>Start free. Compare plans when you need more.</h2></div>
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
          <h2 className={styles.heading}>Start with your website. See what people are asking.</h2>
          <p className={styles.ctaCopy}>Review the conversation and its context before you decide what to do next.</p>
          <div className={styles.heroActions}><Link className={styles.button} href={startHref}>{startLabel}</Link><a className={styles.secondaryButton} href="#how">See how it works</a></div>
        </section>

        <section id="waitlist" className={`${styles.container} ${styles.waitlistSection}`}>
          <svg className={styles.waitlistSignal} viewBox="0 0 460 260" fill="none" aria-hidden="true">
            <path d="M460 36H344c-28 0-32 46-60 46H211c-24 0-31 36-56 36H98" />
            <path d="M460 130H322c-30 0-31-30-62-30h-48c-27 0-32 49-61 49H0" />
            <path d="M460 224H365c-27 0-34-46-63-46h-91c-25 0-31-28-56-28H0" />
            <circle cx="98" cy="118" r="3" /><circle cx="151" cy="165" r="3" /><circle cx="211" cy="82" r="3" /><circle cx="365" cy="224" r="3" />
          </svg>
          <div className={styles.waitlistContent}>
            <p className={styles.waitlistEyebrow}>FLOWMUSE · EARLY ACCESS</p>
            <h2 className={styles.waitlistTitle}>Be first to discover your <span>next customers.</span></h2>
            <p className={styles.waitlistDescription}>Discover the conversations that matter. Get early access to FlowMuse and be among the first to turn real customer conversations into opportunities.</p>
            <WaitlistForm />
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

/** Roving-focus arrow navigation for the signal tablist (ARIA tabs pattern). */
function handleTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
  const last = signalTabs.length - 1;
  let next: number | null = null;
  if (event.key === "ArrowRight" || event.key === "ArrowDown") next = index === last ? 0 : index + 1;
  else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = index === 0 ? last : index - 1;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = last;
  if (next === null) return;
  event.preventDefault();
  document.getElementById(`signal-tab-${next}`)?.focus();
}

/** Split a quote around its buying-signal phrase and wrap the phrase in a marker. */
function splitOnHighlight(text: string, highlight: string) {
  const index = text.indexOf(highlight);
  if (index === -1) return text;
  return (
    <>
      {text.slice(0, index)}
      <mark className={styles.marker}>{highlight}</mark>
      {text.slice(index + highlight.length)}
    </>
  );
}

const DEFAULT_DRAFT =
  "Totally get it — we hit the same wall with approvals scattered across spreadsheets and threads. If you want something lighter than Asana, [PRODUCT] keeps client sign-off in one place. Happy to share how it's set up.";

/**
 * The hero story: a real public conversation, the signal Flowmuse reads in it,
 * and the draft it prepares — three beats, in sequence. This is the page's
 * explainer: it shows what the product does without a dashboard screenshot.
 */
function StoryFlow() {
  const [draft, setDraft] = useState(DEFAULT_DRAFT);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable — the draft stays selectable in the panel */
    }
  }

  return (
    <section className={styles.story} aria-label="How a public conversation becomes a reviewed reply">
      <article className={`${styles.beat} ${styles.beatOne}`}>
        <p className={styles.beatLabel}><span aria-hidden="true">1</span>The conversation</p>
        <div className={styles.post}>
          <div className={styles.postStamp}>
            <span className={styles.postSource}>
              <Image src="/brands/reddit.svg" alt="" width={16} height={16} unoptimized />
              r/SaaS
            </span>
            <span aria-hidden="true">·</span>
            <span>2 days ago</span>
            <span className={styles.publicTag}>Public post</span>
          </div>
          <p className={styles.postTitle}>Client approvals are eating our week</p>
          <p className={styles.postBody}>
            We&apos;ve outgrown spreadsheets for client approvals. Anyone using{" "}
            <mark className={`${styles.marker} ${styles.markerSweep}`}>something lighter than Asana</mark> that doesn&apos;t need a week of setup?
          </p>
          <p className={styles.postMeta}>41 upvotes · 128 comments</p>
        </div>
      </article>

      <span className={styles.flowLink} aria-hidden="true" />

      <article className={`${styles.beat} ${styles.beatTwo}`}>
        <p className={styles.beatLabel}><span aria-hidden="true">2</span>What Flowmuse saw</p>
        <div className={styles.read}>
          <p className={styles.readEcho}>&ldquo;…something lighter than Asana…&rdquo;</p>
          <ul className={styles.readList}>
            <li>Asks for a recommendation</li>
            <li>Names a workflow problem</li>
            <li>Compares with an incumbent</li>
          </ul>
          <div className={styles.scores}>
            <span>Intent <b>High</b></span>
            <span>Fit <b>Strong</b></span>
            <span>Recency <b>2 days</b></span>
          </div>
        </div>
      </article>

      <span className={styles.flowLink} aria-hidden="true" />

      <article className={`${styles.beat} ${styles.beatThree}`}>
        <p className={styles.beatLabel}><span aria-hidden="true">3</span>The draft</p>
        <div className={styles.draft}>
          <div className={styles.draftHead}>
            <span className={styles.draftTitle}>Reply draft</span>
            <span className={styles.draftTag}>Not sent · review first</span>
          </div>
          {editing ? (
            <textarea className={styles.draftEditor} value={draft} onChange={(event) => setDraft(event.target.value)} aria-label="Edit the sample reply draft" />
          ) : (
            <p className={styles.draftBody}>{draft}</p>
          )}
          <div className={styles.draftActions}>
            <button type="button" onClick={() => setEditing((value) => !value)}>{editing ? "Done" : "Edit"}</button>
            <button type="button" onClick={copyDraft} aria-live="polite">{copied ? "Copied" : "Copy"}</button>
          </div>
        </div>
      </article>
    </section>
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
    plan.features.crmSync ? "CRM sync and connected apps" : plan.features.basicIntegrations ? plan.connectedAppsLimit === null ? "Alerts and connected apps" : `Alerts and up to ${plan.connectedAppsLimit} connected apps` : "Lead management and outreach drafts",
    plan.features.whiteLabelExports ? "White-label exports and priority processing" : null,
  ].filter((feature): feature is string => Boolean(feature));

  return (
    <article className={`${styles.planCard} ${featured ? styles.featuredPlan : ""} group relative overflow-hidden`} onMouseMove={spotlight.onMouseMove}>
      <motion.div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ background: spotlight.background }} />
      <div className={styles.planTitleRow}><p className={styles.planName}>{plan.name}</p>{featured && <span className={styles.popularTag}>Most popular</span>}</div>
      <p className={styles.planTagline}>{plan.tagline}</p>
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
      <FooterColumn title="Product" links={[["How it works", "/how-it-works"], ["Evidence", "#evidence"], ["Integrations", "#integrations"], ["Plans", "/pricing"], ["FAQ", "#faq"]]} />
      <FooterColumn title="Who it’s for" links={[["Founders", "#who"], ["SaaS teams", "#who"], ["Agencies", "#who"], ["Growth teams", "#who"]]} />
      <FooterColumn title="Sources" links={[["Reddit", "/reddit-lead-generation"], ["Hacker News", "#sources"], ["Bluesky", "#sources"], ["GitHub", "#sources"]]} />
      <FooterColumn title="Company" links={[["About", "/about"], ["Contact", "/contact"], ["Privacy Policy", "/privacy"], ["Terms of service", "/terms"]]} />
      <FooterColumn title="Follow" links={[["Product updates", "/blog"]]} />
    </div>
    <div className={`${styles.container} ${styles.legalRow}`}><Link href="/privacy">Privacy Policy</Link><Link href="/terms">Terms of service</Link><Link href="/privacy#cookies">Cookie Policy</Link><span>© 2026 Flowmuse · Public sources only. Results vary by source coverage.</span></div>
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
