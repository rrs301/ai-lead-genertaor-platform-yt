import { absoluteUrl, CONTACT_EMAIL, SITE_DESCRIPTION, SITE_NAME } from "@/lib/seo/site";

export function GET() {
  const body = `# ${SITE_NAME}

> ${SITE_DESCRIPTION}

## Product
- Name: ${SITE_NAME}
- Website: ${absoluteUrl("/")}
- Pricing: ${absoluteUrl("/pricing")}
- How it works: ${absoluteUrl("/how-it-works")}
- About: ${absoluteUrl("/about")}
- Contact: ${absoluteUrl("/contact")}

## What Flowmuse does
- Analyzes a business website or description to understand the target customer.
- Generates buyer-intent search queries.
- Discovers relevant public conversations across supported sources such as Reddit, Hacker News, Bluesky, GitHub issues, and the web.
- Evaluates intent, fit, and recency with source evidence.
- Finds public contact information only when genuinely available.
- Prepares outreach drafts for human review. Flowmuse does not auto-send messages.

## Key public pages
- ${absoluteUrl("/ai-lead-generation")}
- ${absoluteUrl("/buyer-intent-lead-generation")}
- ${absoluteUrl("/reddit-lead-generation")}
- ${absoluteUrl("/social-listening-for-sales")}
- ${absoluteUrl("/customer-discovery")}
- ${absoluteUrl("/ai-prospect-research")}
- ${absoluteUrl("/blog")}

## Contact
${CONTACT_EMAIL ? `- Email: ${CONTACT_EMAIL}` : "- Contact page: " + absoluteUrl("/contact")}
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
