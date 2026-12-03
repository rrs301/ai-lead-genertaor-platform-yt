import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo/metadata";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbSchema } from "@/lib/seo/schema";

export const metadata: Metadata = createPageMetadata({
  title: "About Flowmuse",
  description: "Learn what Flowmuse is, who it serves, and how it approaches public customer discovery responsibly.",
  path: "/about",
});

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "About", path: "/about" }])} />
      <h1 className="text-4xl font-semibold tracking-tight">About Flowmuse</h1>
      <div className="mt-6 space-y-5 leading-7 text-muted-foreground">
        <p>Flowmuse is an AI-powered customer discovery platform built to help businesses find potential customers through public conversations. It focuses on buyer intent: people asking for recommendations, comparing tools, or describing problems a product can solve.</p>
        <p>The platform is designed for founders, marketers, agencies, and sales teams who want evidence-backed prospect research without relying only on static lead lists. Flowmuse analyzes your business, discovers relevant public discussions, qualifies leads, and prepares outreach drafts for human review.</p>
        <p>Flowmuse is built around transparency and control. It does not auto-send messages, does not fabricate contact information, and does not promise guaranteed conversions. Users review leads and decide how to engage.</p>
      </div>
    </div>
  );
}
