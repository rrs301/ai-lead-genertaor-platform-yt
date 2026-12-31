import type { MarketingPageData } from "@/components/seo/marketing-page";

export const MARKETING_PAGES: MarketingPageData[] = [
  {
    path: "/ai-lead-generation",
    eyebrow: "AI Lead Generator",
    title: "AI lead generator that finds buyers in public conversations",
    description:
      "Flowmuse is an AI lead generator for teams that want evidence, not a scraped list. It reads your website, finds people asking for tools or describing the problem you solve, and scores each lead for intent and fit.",
    sections: [
      {
        title: "What an AI lead generator should do",
        body: "A useful AI lead generator does more than return names. It should understand what you sell, find people with a current need, explain why each person fits, and keep a source you can check. Flowmuse is built around those four steps.",
        bullets: [
          "Reads your website or product description",
          "Finds public conversations with buying intent",
          "Scores intent, fit, and recency",
          "Keeps the original post and quote with every lead",
        ],
      },
      {
        title: "How Flowmuse finds AI leads",
        body: "Flowmuse analyses your offer and ideal customer, then generates buyer-style searches. It looks for people asking for recommendations, comparing alternatives, describing a painful workflow, or showing a growth trigger. Each result is qualified against your business before it becomes a lead.",
      },
      {
        title: "AI lead generator vs a contact database",
        body: "A contact database answers “who exists?” with job titles, emails, and firmographics. Flowmuse answers “who is asking for help now?” using public conversations. The two approaches work well together: use Flowmuse to find timely intent, then use a contact tool if you need a verified work email.",
      },
      {
        title: "Sources and coverage",
        body: "Flowmuse searches public pages and posts on Reddit, Hacker News, Bluesky, GitHub, X, LinkedIn, Instagram, Facebook, and the wider web. It does not log in to private accounts or bypass platform controls. Some sources are limited by each platform's public access rules.",
        bullets: [
          "Public conversations only",
          "No login-walled or private data",
          "Source link attached to every lead",
          "No guessed or invented email addresses",
        ],
      },
      {
        title: "Who should use it",
        body: "Flowmuse fits founders, agencies, consultants, and small B2B teams that sell a considered product and need to find relevant conversations without hours of manual searching. It is less useful if you only need a bulk list of phone numbers or a high-volume cold-email sender.",
      },
      {
        title: "Responsible outreach by design",
        body: "Flowmuse prepares reply, DM, and email drafts for you to review. It never posts, sends, or contacts anyone automatically. You decide whether a lead is relevant, edit the draft, and follow each community's rules.",
      },
    ],
    faqs: [
      {
        q: "What is an AI lead generator?",
        a: "An AI lead generator uses AI to find and qualify potential customers. Some tools search a contact database; Flowmuse searches public conversations for signs of current need, then scores each result for intent and fit.",
      },
      {
        q: "Is Flowmuse also an AI lead finder?",
        a: "Yes. “AI lead generator” and “AI lead finder” describe the same job here: find relevant people and explain why they may need your product. Flowmuse keeps a source link and the original quote with every lead.",
      },
      {
        q: "Does Flowmuse have a free plan?",
        a: "Yes. You can start with a free workspace and search credits. Paid plans add more credits and leads per search. Check the pricing page for the current limits.",
      },
      {
        q: "How is Flowmuse different from Apollo or Clay?",
        a: "Apollo is mainly a contact database with sequences. Clay is mainly an enrichment and research workflow builder. Flowmuse starts from public buying-intent conversations and keeps the evidence attached. Many teams use a finder for intent and a database for contact details.",
      },
      {
        q: "Which sources does the AI lead generator search?",
        a: "Flowmuse searches public Reddit, Hacker News, Bluesky, GitHub, X, LinkedIn, Instagram, Facebook, and web pages. Public access rules differ by platform, so coverage is not unlimited.",
      },
      {
        q: "Does Flowmuse send outreach for me?",
        a: "No. Flowmuse writes drafts that you review and send from your own account. It does not auto-send messages or post on your behalf.",
      },
    ],
    cta: { label: "Find your first leads", href: "/sign-up" },
  },
  {
    path: "/ai-lead-finder",
    eyebrow: "AI Lead Finder",
    title: "AI lead finder for people already looking for a solution",
    description:
      "Describe your business, and Flowmuse finds public conversations where people ask for recommendations, compare tools, or explain the problem you solve. Every lead comes with a source and a reason it matched.",
    sections: [
      {
        title: "What is an AI lead finder?",
        body: "An AI lead finder turns a description of your ideal customer into a search for real people and companies. A database-led finder searches a fixed contact index. Flowmuse searches live public conversations, so the signal is a current question or complaint rather than a stored job title.",
      },
      {
        title: "Find leads with AI from your website",
        body: "Paste your website and Flowmuse builds a buyer brief: what you sell, who needs it, the problems they describe, and the words they use. You can edit the brief before a search. This avoids a long filter form and keeps the search tied to your actual offer.",
        bullets: [
          "Website or idea-based onboarding",
          "Editable buyer profile and keywords",
          "Buyer-intent search queries",
          "Intent and fit scores for every lead",
        ],
      },
      {
        title: "AI lead finder vs a lead database",
        body: "A lead database is best when you already know the account or role and need contact details. An AI lead finder is best when you know the problem you solve but not who is talking about it. Flowmuse shows the conversation first; you can then enrich the contact in the tool you already use.",
      },
      {
        title: "What you get with every lead",
        body: "Each lead includes the platform, the original post or page, the author's public handle, and a short explanation of why it matched. Flowmuse also shows the quote that contains the buying signal. You can inspect the source before you spend time on outreach.",
        bullets: [
          "Source URL and original excerpt",
          "Intent, fit, and recency signals",
          "Public author profile where available",
          "Draft reply, DM, or email for review",
        ],
      },
      {
        title: "Where Flowmuse looks",
        body: "Flowmuse searches Reddit, Hacker News, Bluesky, GitHub, X, LinkedIn, Instagram, Facebook, and public web pages. It uses public access only. It does not claim complete coverage of LinkedIn or any platform that restricts automated access.",
      },
      {
        title: "Who gets the most value",
        body: "The best fit is a B2B product or service with a problem people discuss in public. Founders validating an idea, agencies finding clients, and sales teams researching a niche can all use the same workflow. If your buyers never talk publicly, a contact database may be a better first step.",
      },
    ],
    faqs: [
      {
        q: "What is the best AI lead finder?",
        a: "There is no single best tool. Judge an AI lead finder by where its data comes from, whether it shows evidence, how it qualifies fit, and what you pay per useful lead. Flowmuse is built for public buying-intent conversations with source evidence.",
      },
      {
        q: "Can Flowmuse find B2B leads?",
        a: "Yes. It is designed for B2B and considered-purchase products. It finds people and companies discussing a relevant problem in public, then scores each result against your buyer profile.",
      },
      {
        q: "Does the AI lead finder use LinkedIn?",
        a: "Flowmuse can surface public LinkedIn posts and pages that are available through web search. It does not log in to LinkedIn, scrape private profiles, or bypass access controls.",
      },
      {
        q: "How fast is a search?",
        a: "A quick search usually takes a few minutes. The time depends on the number of sources, how many queries the agent runs, and provider response times.",
      },
      {
        q: "Does Flowmuse find email addresses?",
        a: "It saves a public email only when one is genuinely available in the source. It does not guess addresses or buy contact data. For verified work emails, connect a dedicated contact tool.",
      },
      {
        q: "Can I try it without a card?",
        a: "Yes. Start with the free workspace and use the included credits. Paid plans and top-ups are optional.",
      },
    ],
    cta: { label: "Try the AI lead finder", href: "/sign-up" },
  },
  {
    path: "/ai-lead-generation-tools",
    eyebrow: "AI Lead Generation Tools Compared",
    title: "AI lead generation tools compared: where the leads come from",
    description:
      "AI lead generation tools do different jobs. Some sell contact data, some enrich lists, some send email, and some find public buying intent. Compare the main options before you pay for the wrong one.",
    sections: [
      {
        title: "How to compare AI lead generation tools",
        body: "Start with the source of the lead, not the length of the feature list. Ask where the people come from, whether the tool shows evidence, how it qualifies fit, and what happens after you export. A tool that is excellent at sending email may be poor at finding a timely reason to reach out.",
        bullets: [
          "Lead source: database, public web, or both",
          "Evidence: can you inspect the source?",
          "Qualification: intent, fit, and recency",
          "Contact data: verified email or public only",
          "Workflow: CRM sync, sequences, or drafts",
        ],
      },
      {
        title: "The three main categories",
        body: "Contact databases such as Apollo and Lusha sell access to people and company records. Enrichment tools such as Clay combine many data providers and AI research steps. Sending tools such as Instantly focus on cold email at volume. Flowmuse is a fourth category: public buying-intent research that produces evidence-backed leads.",
      },
      {
        title: "When Flowmuse is the right pick",
        body: "Choose Flowmuse when you need to find people describing a problem in public and want to verify why each lead matched. It is strongest for niche B2B offers, founder-led sales, agencies, and teams that prefer a thoughtful first message over a large cold list.",
        bullets: [
          "Buyer-intent conversations with source links",
          "Website-based buyer profile",
          "Public sources with no account logins",
          "Drafts for human review, never auto-send",
        ],
      },
      {
        title: "When another tool is the better pick",
        body: "Choose a contact database if you already know the accounts and roles you want and need verified emails or phone numbers at scale. Choose a sending tool if your main problem is deliverability and sequence management. Many teams combine a finder, a contact provider, and a CRM.",
      },
      {
        title: "How to test before you pay",
        body: "Run the same narrow brief through two or three tools. Check the first ten results by hand. Count how many have a real, recent, relevant signal and a source you can open. Then compare the credit cost of those useful leads, not the advertised database size.",
        bullets: [
          "Use one real niche, not a demo query",
          "Inspect the first ten leads",
          "Check dates and source links",
          "Measure cost per useful lead",
          "Confirm what the free plan includes",
        ],
      },
    ],
    comparison: {
      title: "AI lead generation tools at a glance",
      columns: ["Tool", "Main lead source", "Best for", "Free plan", "Outreach"],
      rows: [
        { tool: "Flowmuse", cells: ["Public conversations and website analysis", "Buyer-intent research with source evidence", "Yes, with credits", "Drafts only"], self: true },
        { tool: "Apollo.io", cells: ["B2B contact database and signals", "Contact data plus sequences", "Yes", "Email sequences"] },
        { tool: "Clay", cells: ["Many data providers plus AI research", "Custom enrichment workflows", "Yes", "Via integrations"] },
        { tool: "Lusha", cells: ["Contact database", "Quick email and phone lookup", "Yes, limited credits", "No"] },
        { tool: "Instantly", cells: ["Lead database plus sending", "High-volume cold email", "Varies", "Yes"] },
        { tool: "Findymail", cells: ["Company websites plus email lookup", "Verified emails for outbound", "Yes, limited credits", "No"] },
      ],
      note:
        "Based on public vendor pages and reviews checked in December 2026. Features and free-plan limits change. Flowmuse is our product, so treat this table as a starting point and verify each vendor's current terms.",
    },
    faqs: [
      {
        q: "What is the best AI lead generation tool?",
        a: "It depends on the job. Apollo and Lusha are strong for contact data, Clay for custom enrichment, and Instantly for sending. Flowmuse is the better fit when you need public buying-intent conversations with evidence.",
      },
      {
        q: "Is Flowmuse a lead database?",
        a: "No. Flowmuse does not sell a contact database. It finds public conversations, qualifies them, and saves the source. It only stores a public email when one is genuinely available.",
      },
      {
        q: "Which AI lead generation tool finds verified emails?",
        a: "Apollo, Lusha, and Findymail are built around contact and email data. Flowmuse focuses on intent and evidence, so pair it with one of those tools if you need verified work emails.",
      },
      {
        q: "Does Flowmuse replace Apollo or Clay?",
        a: "No. Flowmuse complements them. Use Flowmuse to find a timely reason to reach out, then use a contact or enrichment tool to complete the record.",
      },
      {
        q: "Are there free AI lead generation tools?",
        a: "Several tools offer a free tier with limited credits, including Flowmuse, Apollo, Clay, Lusha, and Findymail. Check each vendor's current limits before you rely on a free plan for production work.",
      },
      {
        q: "Does Flowmuse send cold email?",
        a: "No. Flowmuse prepares drafts and leaves sending to you. That keeps outreach human-reviewed and avoids automated spam.",
      },
    ],
    cta: { label: "Compare with Flowmuse", href: "/sign-up" },
  },
  {
    path: "/buyer-intent-lead-generation",
    eyebrow: "Buyer-Intent Discovery",
    title: "Turn buyer-intent signals into qualified leads",
    description: "Buyer intent appears in public questions, complaints, and recommendation requests. Flowmuse identifies those signals, scores relevance to your product, and organizes the evidence your team needs to follow up confidently.",
    sections: [
      { title: "Signals Flowmuse looks for", body: "The platform prioritizes conversations where people ask for recommendations, look for alternatives, describe pain points, or evaluate solutions similar to yours.", bullets: ["Recommendation requests", "Alternative comparisons", "Pain-point descriptions", "Tool evaluation questions"] },
      { title: "Qualification with context", body: "Each lead includes intent and fit scoring, the original source, and a plain-language reason it matched. That context helps you avoid irrelevant outreach." },
    ],
  },
  {
    path: "/reddit-lead-generation",
    eyebrow: "Reddit Lead Generation",
    title: "Find potential customers on Reddit without spamming communities",
    description: "Flowmuse can discover relevant public Reddit discussions where people ask for tools, compare options, or describe problems your business solves. You review the context and decide how to engage respectfully.",
    sections: [
      { title: "Discover relevant Reddit conversations", body: "Flowmuse searches public Reddit discussions as part of supported discovery sources and evaluates whether posts match your ideal customer profile and buyer intent.", bullets: ["Public subreddit discussions", "Recent intent-focused posts", "Evidence attached to leads", "Draft replies for human review"] },
      { title: "Respect community norms", body: "Reddit users value useful, honest participation. Flowmuse prepares drafts, but you should always review, personalize, and follow subreddit rules before posting." },
    ],
  },
  {
    path: "/social-listening-for-sales",
    eyebrow: "Social Listening for Sales",
    title: "Social listening focused on sales opportunities",
    description: "Flowmuse goes beyond brand mentions by looking for public conversations where people express needs your product can solve. It helps sales teams prioritize discussions with real buying intent.",
    sections: [
      { title: "From mentions to opportunities", body: "Many social listening tools track keywords. Flowmuse focuses on buyer-intent discovery: people asking for recommendations, comparing alternatives, or describing problems.", bullets: ["Intent-focused discovery", "Multi-source public monitoring", "Lead qualification and scoring", "Outreach draft preparation"] },
      { title: "Clear limits", body: "Flowmuse uses supported public sources. Deep search via user-connected browser sessions is coming soon. It does not claim unrestricted access to every private platform." },
    ],
  },
  {
    path: "/customer-discovery",
    eyebrow: "AI Customer Discovery",
    title: "Customer discovery powered by public conversations",
    description: "Flowmuse helps founders, marketers, and sales teams understand where potential customers discuss problems and evaluate solutions. It combines business analysis, conversation discovery, and lead qualification in one workflow.",
    sections: [
      { title: "Understand your market faster", body: "By analyzing your business and searching public discussions, Flowmuse surfaces the language customers use, the problems they describe, and the alternatives they consider.", bullets: ["Business and ICP analysis", "Public conversation evidence", "Intent and fit scoring", "Actionable lead records"] },
      { title: "Useful for early-stage and growing teams", body: "Whether you're validating a product or building a repeatable pipeline, Flowmuse helps you find relevant conversations without manual tab-switching." },
    ],
  },
  {
    path: "/ai-prospect-research",
    eyebrow: "AI Prospect Research",
    title: "AI prospect research with evidence you can trust",
    description: "Flowmuse helps teams research prospects by finding public conversations, evaluating relevance, and collecting available public context. Every lead includes source evidence so you can verify before acting.",
    sections: [
      { title: "Research grounded in sources", body: "Each prospect record can include the original post, platform, intent score, fit score, and reason for match. Public email discovery is only saved when genuinely found.", bullets: ["Source-linked leads", "Public contact discovery", "No fabricated emails", "Drafts grounded in context"] },
      { title: "Designed for human decision-making", body: "Flowmuse accelerates research, but it keeps humans in control. You review leads, edit drafts, and choose whether to engage." },
    ],
  },
];

export function getMarketingPage(path: string) {
  return MARKETING_PAGES.find((page) => page.path === path);
}
