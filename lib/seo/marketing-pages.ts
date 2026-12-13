import type { MarketingPageData } from "@/components/seo/marketing-page";

export const MARKETING_PAGES: MarketingPageData[] = [
  {
    path: "/ai-lead-generation",
    eyebrow: "AI Lead Generation Software",
    title: "AI lead generation that starts with real buyer intent",
    description: "Flowmuse helps businesses find potential customers by analyzing public conversations where people describe problems, compare tools, or ask for recommendations. Instead of static lead lists, you get context, evidence, and outreach drafts you can review.",
    sections: [
      { title: "Find people already looking for solutions", body: "Traditional lead generation often starts with job titles or scraped databases. Flowmuse starts with public conversations that show need, urgency, or comparison behavior, then evaluates whether the person fits your business.", bullets: ["Buyer-intent conversation discovery", "Business-aware qualification", "Source links for every lead", "Human-reviewed outreach drafts"] },
      { title: "Built for responsible outreach", body: "Flowmuse does not auto-send messages, invent contact details, or claim guaranteed conversions. It gives your team evidence-backed leads and drafts so you can decide when and how to respond." },
    ],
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
