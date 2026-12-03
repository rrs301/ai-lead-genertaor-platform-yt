import type { Metadata } from "next";
import Link from "next/link";
import { createPageMetadata } from "@/lib/seo/metadata";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbSchema } from "@/lib/seo/schema";

export const metadata: Metadata = createPageMetadata({
  title: "How Flowmuse Works",
  description: "Learn how Flowmuse analyzes your business, finds buyer-intent public conversations, qualifies leads, and prepares outreach drafts for review.",
  path: "/how-it-works",
});

const steps = [
  { title: "1. Understand your business", body: "Add your website or product description. Flowmuse analyzes your offering, audience, pain points, and competitors to build a working ideal customer profile." },
  { title: "2. Discover public conversations", body: "Flowmuse generates buyer-style queries and searches supported public sources such as Reddit, Hacker News, Bluesky, GitHub issues, and the web." },
  { title: "3. Qualify opportunities", body: "Each conversation is evaluated for intent, fit, and recency. Leads include source evidence and a clear reason they matched." },
  { title: "4. Prepare outreach drafts", body: "Flowmuse drafts replies, DMs, or emails when public contact information is available. You review and send messages yourself." },
];

export default function HowItWorksPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "How it works", path: "/how-it-works" }])} />
      <p className="text-sm font-medium text-primary">Product</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">How Flowmuse works</h1>
      <p className="mt-5 max-w-3xl text-lg leading-8 text-muted-foreground">Flowmuse helps you find potential customers in public conversations by combining business context, buyer-intent discovery, lead qualification, and human-reviewed outreach drafts.</p>
      <div className="mt-12 space-y-6">
        {steps.map((step) => (
          <section key={step.title} className="rounded-xl border bg-card p-6">
            <h2 className="text-xl font-semibold">{step.title}</h2>
            <p className="mt-2 leading-7 text-muted-foreground">{step.body}</p>
          </section>
        ))}
      </div>
      <p className="mt-10 text-sm text-muted-foreground">Flowmuse does not guarantee conversions and does not auto-send messages. It provides evidence-backed lead discovery for human review. See <Link href="/pricing" className="text-primary underline-offset-4 hover:underline">pricing</Link> or <Link href="/ai-lead-generation" className="text-primary underline-offset-4 hover:underline">AI lead generation</Link>.</p>
    </div>
  );
}
