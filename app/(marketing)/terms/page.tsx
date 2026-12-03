import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo/metadata";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { JsonLd } from "@/components/seo/json-ld";
import { CONTACT_EMAIL } from "@/lib/seo/site";

export const metadata: Metadata = createPageMetadata({ title: "Terms of Service", description: "Terms for using Flowmuse responsibly.", path: "/terms" });

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Terms of Service", path: "/terms" }])} />
      <h1 className="text-4xl font-semibold tracking-tight">Terms of Service</h1>
      <div className="mt-6 space-y-6 leading-7 text-muted-foreground">
        <p>Flowmuse provides AI-assisted customer discovery and outreach draft preparation. You are responsible for reviewing leads, verifying information, and complying with applicable laws, platform rules, and anti-spam requirements before contacting anyone.</p>
        <p>Flowmuse does not guarantee lead quality, response rates, conversions, or availability of third-party data sources. Public data sources may change, limit access, or become unavailable.</p>
        <p>You may not use Flowmuse to send unsolicited spam, misuse personal data, or violate third-party platform terms. For questions, contact <a className="text-primary underline-offset-4 hover:underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
      </div>
    </div>
  );
}
