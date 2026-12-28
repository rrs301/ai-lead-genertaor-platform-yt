import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const isProd = process.env.NODE_ENV === "production";

/**
 * Content Security Policy.
 *
 * Next.js injects the RSC payload and bootstrap scripts as inline tags, so
 * `script-src` has to allow inline execution unless every request goes through
 * a nonce pipeline (see proxy.ts). The policy therefore buys the properties
 * that do not need a nonce: no plugins, no base-uri hijack, no form hijack, no
 * framing by third parties, and no script origin except our own bundle and the
 * Sentry CDN. `img-src` stays broad because brand logos and business favicons
 * are loaded from customer sites.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  // Databuddy loads its pinned tracker from its own CDN.
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://*.sentry.io https://browser.sentry-cdn.com https://cdn.databuddy.cc",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  // Databuddy batches events to its ingestion endpoint.
  "connect-src 'self' https://*.sentry.io https://*.ingest.sentry.io https://basket.databuddy.cc",
  // The deep-search preview embeds a cloud-computer session in an iframe whose
  // origin is chosen by the provider, not by us.
  "frame-src 'self' https:",
  "media-src 'self' data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isProd ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: [
      "camera=()",
      "microphone=()",
      "geolocation=()",
      "payment=()",
      "usb=()",
      "autoplay=()",
      "display-capture=()",
    ].join(", "),
  },
  ...(isProd
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
    : []),
  { key: "X-DNS-Prefetch-Control", value: "on" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Do not advertise the framework version in every response header.
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        // API responses are never cacheable and must not be framed or sniffed.
        source: "/api/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "X-Robots-Tag", value: "noindex" },
        ],
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,

  // Source map upload only runs when SENTRY_AUTH_TOKEN is present; keep build logs quiet otherwise.
  silent: !process.env.SENTRY_AUTH_TOKEN,
  widenClientFileUpload: true,

  bundleSizeOptimizations: {
    excludeDebugStatements: true,
  },
});
