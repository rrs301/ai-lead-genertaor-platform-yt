"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import styles from "@/components/app/landing/stitch-landing.module.css";
import { SOURCES } from "@/components/app/landing/landing-data";
import {
  ANNUAL_DISCOUNT_PERCENT,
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
  label: platform === "web" ? "The wider web" : label,
  logo: sourceLogos[platform],
}));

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

export function LandingPage({ signedIn }: LandingPageProps) {
  const startHref = signedIn ? "/dashboard" : "/sign-up";
  const startLabel = signedIn ? "Open dashboard" : "Start free";
  const [cadence, setCadence] = useState<BillingInterval>("monthly");

  return (
    <div className={styles.site}>
      <header className={styles.header}>
        <nav className={`${styles.container} ${styles.nav}`} aria-label="Main navigation">
          <Link href="/" className={styles.wordmark} aria-label="Flowmuse home">Flowmuse<span aria-hidden="true" /></Link>
          <div className={styles.navLinks}>
            <a href="#how">How it works</a><a href="#evidence">Evidence</a><a href="#sources">Sources</a><a href="#plans">Plans</a>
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
            <h1 className={`${styles.heroTitle} ${styles.enterTwo}`}>Find the people <span>already asking</span> for what you sell.</h1>
            <p className={`${styles.heroLead} ${styles.enterThree}`}>Flowmuse searches public discussions for buying signals, keeps the original quote and source attached to every lead, and drafts a reply for you to review and send yourself.</p>
            <div className={`${styles.heroActions} ${styles.enterFour}`}>
              <Link className={styles.button} href={startHref}>{startLabel}</Link>
              <a className={styles.secondaryButton} href="#how">See how it works</a>
            </div>
            <p className={`${styles.heroNote} ${styles.enterFive}`}>Public sources only. Nothing is sent unless you send it.</p>
          </div>
        </section>

        <section className={`${styles.container} ${styles.productSection}`} aria-label="Sample Flowmuse workspace">
          <div className={styles.productFrame}>
            <div className={styles.productTopbar}>
              <div className={styles.runTitle}><span className={styles.pulseDot} aria-hidden="true" />Latest run <span className={styles.separator}>·</span> Client approval software</div>
              <span className={styles.sampleTag}>Sample data</span>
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
          <div className={styles.intentGrid}>
            <IntentCard quote="“What do you use for…”" title="Asking for recommendations" detail="People looking for a tool or a better way to do the work." />
            <IntentCard quote="“X vs Y for a small team”" title="Comparing alternatives" detail="People weighing familiar products against a different fit." />
            <IntentCard quote="“We keep losing track of…”" title="Describing a workflow problem" detail="People sharing the friction your product may address." />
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
              <div className={styles.contextCard}><h3>Flowmuse isn’t</h3><ul><li>A purchased cold lead list</li><li>An autonomous outreach bot</li><li>A way to see private messages or gated content</li></ul></div>
            </div>
          </div>
        </section>

        <section id="workspace" className={`${styles.container} ${styles.section} ${styles.workspaceSection}`}>
          <div className={styles.sectionIntro}><p className={styles.label}>Lead workspace</p><h2 className={styles.heading}>One place to review what it finds.</h2><p className={styles.sectionLead}>Background search runs and scheduled discovery are available depending on plan.</p></div>
          <div className={styles.audienceList}>{categories.map(([name, description]) => <div className={styles.audienceRow} key={name}><h3>{name}</h3><p>{description}</p></div>)}</div>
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

function IntentCard({ quote, title, detail }: { quote: string; title: string; detail: string }) {
  return <article className={styles.intentCard}><span className={styles.quotePill}>{quote}</span><h3>{title}</h3><p>{detail}</p></article>;
}

function Signal({ label, value, reason }: { label: string; value: string; reason: string }) {
  return <div className={styles.signalRow}><div><span className={styles.signalLabel}>{label}</span><p>{reason}</p></div><span className={styles.signalValue}>{value}</span></div>;
}

function PlanCard({ slug, cadence, signedIn }: { slug: PublicPlanSlug; cadence: BillingInterval; signedIn: boolean }) {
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
    plan.features.deepSearch ? "Quick and deep search" : "Quick search",
    plan.maxActiveSchedules === 0 ? "No scheduled searches" : plan.maxActiveSchedules === 1 ? "1 weekly schedule" : `Up to ${plan.maxActiveSchedules} active schedules`,
    plan.features.crmSync ? "CRM sync, Slack, webhooks, and API access" : plan.features.basicIntegrations ? plan.connectedAppsLimit === null ? "Alerts and connected apps" : `Alerts and up to ${plan.connectedAppsLimit} connected apps` : "Lead management and outreach drafts",
    plan.features.whiteLabelExports ? "White-label exports and priority processing" : null,
  ].filter((feature): feature is string => Boolean(feature));

  return (
    <article className={`${styles.planCard} ${featured ? styles.featuredPlan : ""}`}>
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
  const letters = "Flowmuse".split("");
  return <footer className={styles.footer}>
    <div className={styles.footerWord} aria-label="Flowmuse" role="img">
      <div className={styles.streaks} aria-hidden="true">{Array.from({ length: 5 }, (_, i) => <span key={i} />)}</div>
      {letters.map((letter, index) => <span key={index} style={{ animationDelay: `${index * 0.11}s` }}>{letter}</span>)}
    </div>
    <div className={styles.footerWaves} aria-hidden="true"><span /><span /></div>
    <div className={`${styles.container} ${styles.footerLinks}`}>
      <FooterColumn title="Product" links={[["How it works", "#how"], ["Evidence", "#evidence"], ["Plans", "#plans"]]} />
      <FooterColumn title="Who it’s for" links={[["Founders", "#workspace"], ["SaaS teams", "#workspace"], ["Agencies", "#workspace"], ["Growth teams", "#workspace"]]} />
      <FooterColumn title="Sources" links={[["Reddit", "#sources"], ["Hacker News", "#sources"], ["Bluesky", "#sources"], ["GitHub", "#sources"]]} />
      <FooterColumn title="Company" links={[["About", "/about"], ["Contact", "/contact"], ["Privacy Policy", "/privacy"], ["Terms of service", "/terms"]]} />
      <FooterColumn title="Follow" links={[["Product updates", "/blog"]]} />
    </div>
    <div className={`${styles.container} ${styles.legalRow}`}><Link href="/privacy">Privacy Policy</Link><Link href="/terms">Terms of service</Link><Link href="/privacy">Cookie Policy</Link><span>© 2026 Flowmuse · Public sources only. Results vary by source coverage.</span></div>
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
          <span className={styles.sourceLogo} aria-hidden="true">{source.logo ? <Image src={source.logo} alt="" width={20} height={20} unoptimized /> : <span className={styles.linkedinMark}>in</span>}</span>
          {source.label}
        </span>
      ))}
      <span className={`${styles.sourceChip} ${styles.plainSourceChip}`}>The wider web</span>
    </div>
  );
}
