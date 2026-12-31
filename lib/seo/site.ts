export const SITE_NAME = "Flowmuse";
export const SITE_LEGAL_NAME = "Flowmuse";
export const SITE_DESCRIPTION =
  "Flowmuse is an AI lead generator and buyer-intent customer discovery platform. It finds potential customers through public conversations, qualifies intent, and prepares personalized outreach drafts for review.";
export const SITE_TAGLINE = "AI-powered buyer-intent lead discovery";
export const SITE_TWITTER = "@flowmuse";
/** Public support address. Override with NEXT_PUBLIC_CONTACT_EMAIL if it changes. */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "support@flowmuse.app";

const rawSiteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.APP_URL ||
  "http://localhost:3000";

export const SITE_URL = rawSiteUrl.replace(/\/+$/, "");
export const SITE_LOCALE = "en_US";

export const PUBLIC_ROUTES = [
  "/",
  "/ai-lead-generation",
  "/ai-lead-finder",
  "/ai-lead-generation-tools",
  "/buyer-intent-lead-generation",
  "/reddit-lead-generation",
  "/social-listening-for-sales",
  "/customer-discovery",
  "/ai-prospect-research",
  "/how-it-works",
  "/pricing",
  "/about",
  "/contact",
  "/privacy",
  "/terms",
  "/cookies",
  "/refunds",
  "/legal",
  "/ai-disclosure",
  "/acceptable-use",
  "/dpa",
  "/subprocessors",
  "/blog",
] as const;

export function absoluteUrl(path = "/") {
  const normalized = path === "/" ? "" : path.startsWith("/") ? path : `/${path}`;
  return `${SITE_URL}${normalized}`;
}
