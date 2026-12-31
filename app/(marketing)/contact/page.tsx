import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo/metadata";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { CONTACT_EMAIL } from "@/lib/seo/site";

export const metadata: Metadata = createPageMetadata({
  title: "Contact",
  description: "Contact Flowmuse for product questions, support, or privacy inquiries.",
  path: "/contact",
});

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Contact", path: "/contact" }])} />
      <h1 className="text-4xl font-semibold tracking-tight">Contact</h1>
      <p className="mt-5 max-w-2xl leading-7 text-muted-foreground">Ask about the product, your plan, or a privacy request. We reply on business days.</p>
      <div className="mt-8 rounded-xl border bg-card p-6">
        <h2 className="text-lg font-semibold">Email</h2>
        <p className="mt-2 text-muted-foreground"><a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline-offset-4 hover:underline">{CONTACT_EMAIL}</a></p>
        <p className="mt-2 text-sm text-muted-foreground">Include your workspace email so we can find your account faster.</p>
      </div>
      <div className="mt-6 rounded-xl border bg-card p-6">
        <h2 className="text-lg font-semibold">Billing and refunds</h2>
        <p className="mt-2 leading-7 text-muted-foreground">Send the receipt number and the email on the account. Read the <a href="/terms" className="text-primary underline-offset-4 hover:underline">Terms of Service</a> for the billing rules.</p>
      </div>
    </div>
  );
}
