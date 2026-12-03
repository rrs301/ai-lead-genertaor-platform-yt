import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo/metadata";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { JsonLd } from "@/components/seo/json-ld";
import { CONTACT_EMAIL } from "@/lib/seo/site";

export const metadata: Metadata = createPageMetadata({ title: "Privacy Policy", description: "How Flowmuse handles account, usage, and public lead discovery data.", path: "/privacy" });

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Privacy Policy", path: "/privacy" }])} />
      <h1 className="text-4xl font-semibold tracking-tight">Privacy Policy</h1>
      <div className="mt-6 space-y-6 leading-7 text-muted-foreground">
        <p>Flowmuse collects account information you provide, such as name and email, and product data needed to operate the service, such as businesses, searches, leads, and schedules. Authentication is handled through configured auth providers.</p>
        <p>Flowmuse discovers leads from public sources and user-authorized connected sessions where applicable. It stores source evidence and lead details to display them in your workspace. Flowmuse does not sell private user dashboards or lead data to public search engines.</p>
        <p>Public marketing pages may be crawled by search engines and AI search crawlers according to robots.txt. Private app areas, APIs, and user data are not intended for indexing.</p>
        <p>For privacy requests, contact <a className="text-primary underline-offset-4 hover:underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
      </div>
    </div>
  );
}
