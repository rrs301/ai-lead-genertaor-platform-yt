import {
  formatUsdCents,
  PLAN_CATALOG,
  PUBLIC_PLAN_SLUGS,
  TOPUP_EXPIRY_MONTHS,
  TOPUP_PACKS,
} from "@/lib/plans-config";
import { absoluteUrl, CONTACT_EMAIL, SITE_DESCRIPTION, PUBLIC_ROUTES } from "@/lib/seo/site";
import { getAllBlogPosts } from "@/lib/seo/blog";

export function GET() {
  const plans = PUBLIC_PLAN_SLUGS.map((slug) => {
    const p = PLAN_CATALOG[slug];
    return `- ${p.name}: ${formatUsdCents(p.monthlyPriceCents)}/month billed monthly (${formatUsdCents(p.annualMonthlyEquivalentCents)}/month billed annually), ${p.monthlyCredits} search credits/month, up to ${p.maxLeadsPerSearch} leads per search`;
  }).join("\n");

  const topupPacks = TOPUP_PACKS.map(
    (pack) =>
      `- ${pack.credits}-credit pack: ${formatUsdCents(pack.priceCents)} one-time (${formatUsdCents(
        Math.floor(pack.priceCents / pack.credits)
      )}/credit)`
  ).join("\n");

  const blogPosts = getAllBlogPosts()
    .map((post) => "- [" + post.title + "](" + absoluteUrl("/blog/" + post.slug) + ")")
    .join("\n");

  const body = `# Flowmuse

> ${SITE_DESCRIPTION}

## Product
- Name: Flowmuse
- Website: ${absoluteUrl("/")}
- Pricing: ${absoluteUrl("/pricing")}
- How it works: ${absoluteUrl("/how-it-works")}
- About: ${absoluteUrl("/about")}
- Contact: ${absoluteUrl("/contact")}

## What Flowmuse does
- Analyzes a business website or description to understand the ideal customer.
- Generates buyer-intent search queries and discovers relevant public conversations.
- Supported public sources include Reddit, Hacker News, Bluesky, GitHub, X, LinkedIn, Instagram, Facebook, and the wider web.
- Evaluates intent, fit, and recency, attaching the original evidence quote to every lead.
- Finds public contact information only when genuinely available.
- Prepares outreach drafts (reply, DM, email) for human review. Flowmuse never auto-sends messages or posts on behalf of users.
- Quick search costs 1 credit per run. Deep search (cloud-browser inspection of connected accounts) is coming soon and will cost 3 credits.

## Plans
${plans}
- A 7-day Growth trial with 10 trial credits is available with no credit card required.
- One-time credit top-up packs are available without a subscription and expire ${TOPUP_EXPIRY_MONTHS} months after purchase:
${topupPacks}

## Category pages
- ${absoluteUrl("/ai-lead-generation")}: AI lead generator for buyer-intent conversations
- ${absoluteUrl("/ai-lead-finder")}: AI lead finder for people already looking for a solution
- ${absoluteUrl("/ai-lead-generation-tools")}: comparison of AI lead generation tools and where their leads come from

## Key public pages
${PUBLIC_ROUTES.filter((r) => r !== "/").map((r) => `- ${absoluteUrl(r)}`).join("\n")}

## Blog
${blogPosts || `- ${absoluteUrl("/blog")}`}

## Legal
- Terms: ${absoluteUrl("/terms")}
- Privacy: ${absoluteUrl("/privacy")}
- Acceptable use: ${absoluteUrl("/acceptable-use")}
- DPA: ${absoluteUrl("/dpa")}
- Subprocessors: ${absoluteUrl("/subprocessors")}

## Contact
${CONTACT_EMAIL ? `- Email: ${CONTACT_EMAIL}` : `- Contact page: ${absoluteUrl("/contact")}`}
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
