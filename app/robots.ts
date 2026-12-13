import type { MetadataRoute } from "next";
import { absoluteUrl, SITE_URL } from "@/lib/seo/site";

export default function robots(): MetadataRoute.Robots {
  const sitemap = absoluteUrl("/sitemap.xml");
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/opengraph-image"],
        disallow: ["/api/", "/dashboard", "/leads", "/schedules", "/connect", "/apps", "/billing", "/inbox", "/notifications", "/settings", "/admin", "/invite", "/sign-in", "/sign-up", "/forgot-password", "/reset-password"],
      },
      // AI search/retrieval crawlers: allow public marketing pages, block private app/API paths.
      { userAgent: "OAI-SearchBot", allow: "/", disallow: ["/api/", "/dashboard", "/leads", "/schedules", "/connect", "/billing", "/inbox", "/notifications", "/settings"] },
      { userAgent: "ChatGPT-User", allow: "/", disallow: ["/api/", "/dashboard", "/leads", "/schedules", "/connect", "/billing", "/inbox", "/notifications", "/settings"] },
      { userAgent: "PerplexityBot", allow: "/", disallow: ["/api/", "/dashboard", "/leads", "/schedules", "/connect", "/billing", "/inbox", "/notifications", "/settings"] },
      { userAgent: "Claude-SearchBot", allow: "/", disallow: ["/api/", "/dashboard", "/leads", "/schedules", "/connect", "/billing", "/inbox", "/notifications", "/settings"] },
      { userAgent: "Claude-User", allow: "/", disallow: ["/api/", "/dashboard", "/leads", "/schedules", "/connect", "/billing", "/inbox", "/notifications", "/settings"] },
      // Training crawlers are configured separately from search crawlers; keep private/app/API routes disallowed.
      { userAgent: "GPTBot", allow: "/", disallow: ["/api/", "/dashboard", "/leads", "/schedules", "/connect", "/billing", "/inbox", "/notifications", "/settings"] },
      { userAgent: "ClaudeBot", allow: "/", disallow: ["/api/", "/dashboard", "/leads", "/schedules", "/connect", "/billing", "/inbox", "/notifications", "/settings"] },
    ],
    sitemap,
    host: SITE_URL,
  };
}
