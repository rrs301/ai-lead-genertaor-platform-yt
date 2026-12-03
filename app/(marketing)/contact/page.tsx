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
      <p className="mt-5 max-w-2xl leading-7 text-muted-foreground">For product questions, support, or privacy inquiries, use the contact channel configured by your Flowmuse deployment.</p>
      <div className="mt-8 rounded-xl border bg-card p-6">
        <h2 className="text-lg font-semibold">Email</h2>
        {CONTACT_EMAIL ? (
          <p className="mt-2 text-muted-foreground"><a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline-offset-4 hover:underline">{CONTACT_EMAIL}</a></p>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">Support inquiries can be submitted after signing into your Flowmuse workspace.</p>
        )}
      </div>
    </div>
  );
}
