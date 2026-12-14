import type { MetadataRoute } from "next";
import { absoluteUrl, SITE_URL } from "@/lib/seo/site";

// Private/app paths: never for any crawler (search, AI retrieval, or training).
const PRIVATE_PATHS = [
  "/api/",
  "/dashboard",
  "/leads",
  "/schedules",
  "/connect",
  "/apps",
  "/billing",
  "/inbox",
  "/notifications",
  "/settings",
  "/admin",
  "/invite",
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/reset-password",
];

// AI search, retrieval, assistant, and training crawlers. Allowing them on
// public marketing pages is what lets AI agents (ChatGPT, Claude, Perplexity,
// Gemini, Copilot, Apple Intelligence, Meta AI...) crawl, cite, and recommend
// Flowmuse. Private paths stay blocked for every one of them.
const AI_CRAWLERS = [
  // OpenAI
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  // Anthropic
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "anthropic-ai",
  // Perplexity
  "PerplexityBot",
  "Perplexity-User",
  // Google AI (Gemini) + Apple Intelligence
  "Google-Extended",
  "Applebot-Extended",
  // Meta AI
  "Meta-ExternalAgent",
  "Meta-ExternalFetcher",
  // Other major AI search/training crawlers
  "cohere-ai",
  "Amazonbot",
  "DuckAssistBot",
  "YouBot",
  "MistralAI-User",
  "CCBot",
  "IAArchiver",
] as const;

export default function robots(): MetadataRoute.Robots {
  const sitemap = absoluteUrl("/sitemap.xml");
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/opengraph-image"],
        disallow: PRIVATE_PATHS,
      },
      ...AI_CRAWLERS.map((userAgent) => ({
        userAgent,
        allow: "/",
        disallow: PRIVATE_PATHS,
      })),
    ],
    sitemap,
    host: SITE_URL,
  };
}
