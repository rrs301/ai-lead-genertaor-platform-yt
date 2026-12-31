/* eslint react/no-unescaped-entities: off */
import type { Metadata } from "next";
import { LegalDocument, LegalSection } from "@/components/app/landing/legal-document";
import { createPageMetadata } from "@/lib/seo/metadata";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { JsonLd } from "@/components/seo/json-ld";

export const metadata: Metadata = createPageMetadata({ title: "Subprocessors and Data Sources", description: "Providers and source services Flowmuse may use to operate customer-requested features.", path: "/subprocessors" });

const providers = [
  ["Neon", "Account authentication and PostgreSQL application data", "Core"],
  ["Vercel", "Application hosting, deployment, and request delivery", "Core / deployment"],
  ["Google", "Sign-in identity when a user chooses Sign in with Google (OAuth)", "When Google sign-in is used"],
  ["Requesty and selected model provider (currently Kimi/Moonshot)", "AI routing and inference for research, qualification, summaries, and drafts", "Core AI feature; provider/model can vary"],
  ["CloudHike", "Scheduled job infrastructure; optional cloud browser/computer for deep research (currently paused)", "Core (jobs) / optional (browser, paused)"],
  ["Composio", "OAuth connection management and actions in customer-selected apps", "Optional; not currently enabled in production"],
  ["Bachs", "Subscription checkout, payment events, mobile-money and card payment processing", "When billing is used"],
  ["Resend", "Transactional product notifications and configured authentication email delivery", "When configured"],
  ["Sentry", "Application error and feedback reporting", "When monitoring is configured"],
  ["Hunter", "Optional professional email discovery/enrichment", "When configured and requested"],
  ["Tavily", "Optional web search provider", "When configured"],
  ["DuckDuckGo / SearXNG", "Web search fallback or customer-configured search provider", "Depending on configuration"],
  ["Jina AI Reader", "Optional retrieval of a public page requested by a search flow", "When configured/used"],
  ["Source platforms and public-data APIs", "Return public posts, threads, profiles, issues, discussions, or pages requested by the user", "Reddit, Hacker News/Algolia, Bluesky, GitHub, and open-web providers"],
] as const;

export default function SubprocessorsPage() {
  return <><JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Subprocessors", path: "/subprocessors" }])} /><LegalDocument title="Subprocessors and Data Sources">
    <p>This list reflects the providers used in the production environment and the optional providers available when a feature is configured or used. A provider receives information only when the relevant feature is configured or used.</p>
    <LegalSection title="Service providers"><div className="overflow-x-auto"><table className="w-full min-w-[38rem] border-collapse text-left text-sm"><thead><tr className="border-b border-border text-foreground"><th className="py-2 pr-4">Provider</th><th className="py-2 pr-4">Purpose</th><th className="py-2">Use</th></tr></thead><tbody>{providers.map(([provider, purpose, use]) => <tr key={provider} className="border-b border-border/70 align-top"><td className="py-3 pr-4 font-medium text-foreground">{provider}</td><td className="py-3 pr-4">{purpose}</td><td className="py-3">{use}</td></tr>)}</tbody></table></div><p>Provider public terms and privacy documents change. Review the linked <a href="https://neon.tech/legal/privacy-policy">Neon privacy notice</a>, <a href="https://vercel.com/legal/privacy-policy">Vercel privacy notice</a> and <a href="https://vercel.com/legal/dpa">Vercel DPA</a>, <a href="https://requesty.ai/privacy">Requesty privacy notice</a> and <a href="https://requesty.ai/dpa">DPA</a>, <a href="https://cloudhike.dev/legal/privacy">CloudHike privacy notice</a> and <a href="https://cloudhike.dev/legal/terms">terms</a>, <a href="https://composio.dev/legal/dpa">Composio DPA</a> and <a href="https://trust.composio.dev/subprocessors">subprocessor register</a>, <a href="https://hunter.io/privacy-policy">Hunter privacy policy</a> and <a href="https://hunter.io/data-processing-agreement">DPA</a>, and each selected AI model's own current terms. Bachs account-specific payment terms and data locations must be confirmed with Bachs.</p></LegalSection>
    <LegalSection title="Source services and restrictions"><p>Search may return public information from Reddit, Hacker News, Bluesky, GitHub, search engines, and third-party webpages. Examples of relevant provider rules include Reddit's <a href="https://redditinc.com/policies/user-agreement">User Agreement</a> and <a href="https://redditinc.com/policies/data-api-terms">Data API Terms</a>; LinkedIn's <a href="https://www.linkedin.com/legal/user-agreement">User Agreement</a> and <a href="https://www.linkedin.com/help/linkedin/answer/a1341387/prohibited-software-and-extensions">prohibited software guidance</a>; Meta's <a href="https://www.facebook.com/terms.php">Terms</a> and <a href="https://www.facebook.com/legal/terms">related legal terms</a>; <a href="https://docs.github.com/en/site-policy/github-terms/github-terms-of-service">GitHub Terms/API terms</a>; <a href="https://bsky.social/about/support/tos">Bluesky Terms</a>; and the <a href="https://github.com/HackerNews/API">Hacker News API documentation</a>. Some platforms restrict scraping or automated use without specific permission. “Public” means accessible, not unrestricted. See our <a href="/acceptable-use">Acceptable Use Policy</a>.</p></LegalSection>
    <LegalSection title="Changes and customer notice"><p>We may add, replace, or remove providers as the Service changes. For business customers, the Data Processing Addendum describes how provider changes are notified. Contact support@flowmuse.app for the current provider list or a vendor/security questionnaire. This page is not a representation that Flowmuse has executed a DPA, obtained a platform license, or enabled a particular provider's enhanced retention or region controls; verify those items for the relevant deployment.</p></LegalSection>
  </LegalDocument></>;
}
