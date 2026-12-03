import type { Platform } from "@/lib/social-platforms";

export const NAV_LINKS = [
  { href: "/how-it-works", label: "How it works" },
  { href: "/ai-lead-generation", label: "Solutions" },
  { href: "/pricing", label: "Pricing" },
  { href: "/blog", label: "Blog" },
  { href: "/about", label: "About" },
] as const;

export const SOURCES: {
  platform: Platform;
  label: string;
  scope: string;
  channel: string;
}[] = [
  { platform: "reddit", label: "Reddit", scope: "Subreddit threads, comparisons & comments", channel: "Threads" },
  { platform: "hackernews", label: "Hacker News", scope: "Ask HN, launches & founder discussions", channel: "API + Threads" },
  { platform: "x", label: "X", scope: "Public posts, pain points & tool asks", channel: "Indexed" },
  { platform: "linkedin", label: "LinkedIn", scope: "B2B posts, hiring signals & vendor reviews", channel: "Indexed" },
  { platform: "bluesky", label: "Bluesky", scope: "Real-time public posts & replies", channel: "Live Feed" },
  { platform: "github", label: "GitHub", scope: "Open issues, alternatives & feature requests", channel: "Issues API" },
  { platform: "instagram", label: "Instagram", scope: "Public creator & brand intent posts", channel: "Indexed" },
  { platform: "facebook", label: "Facebook", scope: "Public groups, pages & community asks", channel: "Indexed" },
  { platform: "web", label: "The web", scope: "Indie Hackers, G2, Quora, forums & blogs", channel: "Deep Web" },
];

export const TRADITIONAL_POINTS = [
  {
    title: "Searching manually",
    detail: "Guessing keywords in multiple search bars and sifting through noise.",
  },
  {
    title: "Guessing who might need a product",
    detail: "Cold lists built from job titles rather than active, expressed need.",
  },
  {
    title: "Switching between platforms",
    detail: "Checking Reddit, Hacker News, GitHub, and forums in separate tabs.",
  },
  {
    title: "Qualifying irrelevant people",
    detail: "Reading entire threads only to realize the post is months old or off-target.",
  },
] as const;

export const FLOWMUSE_POINTS = [
  {
    title: "Understanding the business",
    detail: "Reads your site and product description to model your buyers and pain points.",
  },
  {
    title: "Identifying buyer-style searches",
    detail: "Generates targeted queries modeled on how real buyers ask for help.",
  },
  {
    title: "Discovering public conversations",
    detail: "Searches Reddit, Hacker News, Bluesky, GitHub, and the web in one run.",
  },
  {
    title: "Evaluating intent and relevance",
    detail: "Scores intent, business fit, and recency with the source post attached.",
  },
  {
    title: "Preparing contextual outreach",
    detail: "Drafts a reply, DM, or email when a public address is found—for your review.",
  },
] as const;

export const STAGES = [
  {
    number: "01",
    id: "understand",
    eyebrow: "Stage 01 — Understand the business",
    title: "Start with your product, not a blank keyword box.",
    body: "Share your website or describe what you build. Flowmuse studies your positioning, target audience, buyer roles, pain points, and competitors to build a working Ideal Customer Profile before searching.",
    highlights: ["Crawls your public site & pricing", "Maps buyer roles & pain points", "Generates buyer-intent search phrases"],
  },
  {
    number: "02",
    id: "discover",
    eyebrow: "Stage 02 — Discover conversations",
    title: "Search the way your buyers actually ask for help.",
    body: "Instead of generic brand mentions, Flowmuse plans buyer-style queries—looking for people comparing tools, describing workflow bottlenecks, or asking for recommendations across supported public sources.",
    highlights: ["Searches Reddit, HN, Bluesky, GitHub & web", "Fresh 30-day & Evergreen SEO modes", "Covers X, LinkedIn, Instagram & Facebook"],
  },
  {
    number: "03",
    id: "qualify",
    eyebrow: "Stage 03 — Qualify opportunities",
    title: "Every lead arrives with a score and a source.",
    body: "Flowmuse evaluates buying intent, business fit, and recency, then attaches the original quote and a plain-language explanation of why the conversation matched—so you never guess why a lead is in your queue.",
    highlights: ["Intent & fit scores (0–100)", "Original post & direct source link", "Public contact info only when genuinely present"],
  },
  {
    number: "04",
    id: "prepare",
    eyebrow: "Stage 04 — Prepare conversations",
    title: "Context-first drafts that stay in your hands.",
    body: "For each qualified conversation, Flowmuse prepares a reply, direct message, or email draft when a public email address is available. Nothing is sent automatically—you edit and send from your own account.",
    highlights: ["Reply, DM & email draft formats", "Grounded in the author's exact words", "Zero auto-sending or spam"],
  },
] as const;

export type ShowcaseTabId = "icp" | "discovery" | "qualification" | "outreach";

export const SHOWCASE_TABS: {
  id: ShowcaseTabId;
  label: string;
  headline: string;
  benefit: string;
}[] = [
  {
    id: "icp",
    label: "Business intelligence",
    headline: "Your ICP, extracted from your actual product.",
    benefit: "Add your website once. Flowmuse turns your positioning into structured buyer roles, pain points, competitors, and search phrases.",
  },
  {
    id: "discovery",
    label: "Buyer-intent discovery",
    headline: "Multi-source search runs you can inspect.",
    benefit: "Watch Flowmuse plan buyer-style queries and scan public discussions across Reddit, Hacker News, Bluesky, GitHub, and the web.",
  },
  {
    id: "qualification",
    label: "Evidence & scoring",
    headline: "Intent, fit, and the exact quote side by side.",
    benefit: "Every qualified lead links back to the original conversation with an intent score, fit score, and clear match rationale.",
  },
  {
    id: "outreach",
    label: "Outreach drafts",
    headline: "Relevant first messages, ready for your review.",
    benefit: "Switch between a public reply, direct message, or email draft when a public address is discovered—and send it yourself.",
  },
];

export const CAPABILITIES = [
  {
    tag: "Context",
    title: "Business-aware AI research",
    body: "Flowmuse reads your website and product summary so every search is anchored to the specific problems your product solves.",
  },
  {
    tag: "Queries",
    title: "Buyer-intent discovery",
    body: "Finds people asking for recommendations, evaluating alternatives, or describing the exact workflow friction you fix.",
  },
  {
    tag: "Coverage",
    title: "Multi-source public discovery",
    body: "Searches Reddit, Hacker News, Bluesky, GitHub issues, X, LinkedIn, Instagram, Facebook, and the wider web—without requiring account logins.",
  },
  {
    tag: "Clarity",
    title: "Evidence-backed qualification",
    body: "Separates signal from noise with intent and fit scores, recency checks, and the original post linked directly.",
  },
  {
    tag: "Contacts",
    title: "Verified public contact discovery",
    body: "Saves an email address only when it genuinely appears in a public post, profile, company page, or configured finder—never guessed.",
  },
  {
    tag: "Messaging",
    title: "Personalized outreach drafts",
    body: "Prepares replies, DMs, and email drafts referencing the prospect's real context, ready for you to edit and send.",
  },
  {
    tag: "Workflow",
    title: "Background research",
    body: "Runs asynchronously in the background so you can trigger a search, close the tab, and review qualified leads when it finishes.",
  },
  {
    tag: "Cadence",
    title: "Scheduled searches",
    body: "On Pro, configure up to 5 active schedules to run daily, on weekdays, or weekly in your chosen time zone.",
  },
] as const;

export const PRICING_PLANS = [
  {
    key: "free" as const,
    name: "Free",
    priceLabel: "$0",
    cadenceNote: "No card required",
    summary: "Test Flowmuse against your own website and inspect real public buyer conversations.",
    limits: [
      { label: "Searches per day", value: "2" },
      { label: "Leads per search", value: "Up to 5" },
      { label: "Active schedules", value: "Unavailable" },
    ],
    features: [
      "Business profile & ICP extraction",
      "Fresh 30-day & Evergreen SEO search modes",
      "Intent & fit scoring with source links",
      "AI-drafted replies, DMs & emails",
    ],
    ctaSignedOut: "Start free",
    ctaSignedIn: "Open dashboard",
    featured: false,
  },
  {
    key: "pro" as const,
    name: "Pro",
    priceLabel: "$29/mo",
    cadenceNote: "$24/mo billed yearly · Cancel anytime",
    summary: "For founders and teams building a consistent, repeatable pipeline from buyer intent.",
    limits: [
      { label: "Searches per day", value: "10" },
      { label: "Leads per search", value: "Unlimited*" },
      { label: "Active schedules", value: "Up to 5" },
    ],
    features: [
      "Everything in Free",
      "5× daily search capacity",
      "No 5-lead per-search cap",
      "Slack, Discord & Webhook lead alerts",
      "Daily, weekday, or weekly schedules in your time zone",
    ],
    ctaSignedOut: "Start with Pro",
    ctaSignedIn: "Manage plan",
    featured: true,
  },
] as const;

export const FAQ_ITEMS = [
  {
    q: "How does Flowmuse find leads?",
    a: "Flowmuse starts by reading your website or product description to understand who you serve and what problems you solve. It then generates buyer-style search queries and scans public discussions from the last 30 days where people are actively asking for help, comparing alternatives, or describing that problem.",
  },
  {
    q: "Which sources does Flowmuse search?",
    a: "Flowmuse searches public conversations across Reddit, Hacker News, Bluesky, GitHub issues, X, LinkedIn, Instagram, Facebook, and the wider web—without requiring any social account logins.",
  },
  {
    q: "Does Flowmuse automatically send messages?",
    a: "No. Flowmuse never posts replies, sends DMs, or emails people on your behalf. It prepares contextual drafts grounded in the original conversation so you can review, edit, and send every message from your own account.",
  },
  {
    q: "How does lead qualification work?",
    a: "Each discovered conversation is evaluated for buying intent (0–100), business fit (0–100), and recency. Flowmuse attaches the original post quote, source URL, and a short explanation of why it matched your Ideal Customer Profile.",
  },
  {
    q: "Does Flowmuse guarantee conversions?",
    a: "No. Flowmuse helps you find relevant, recent public conversations with genuine buying intent and prepare thoughtful outreach. Reply rates and conversions depend on your product, offer, timing, and how you follow up.",
  },
  {
    q: "What happens when search limits are reached?",
    a: "Daily search limits (2/day on Free, 10/day on Pro) reset at midnight UTC. If a search fails unexpectedly, its quota slot is released automatically. On Pro, scheduled searches share your daily search allowance.",
  },
  {
    q: "How is public contact information discovered?",
    a: "Flowmuse only saves an email address when it genuinely finds one in a public post, author profile, linked company page, or configured email finder. It never guesses or fabricates email addresses.",
  },
] as const;
