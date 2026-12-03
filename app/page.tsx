import type { Metadata } from "next";
import { LandingPage } from "@/components/app/landing-page";
import { getCurrentUser } from "@/lib/auth";
import { createPageMetadata } from "@/lib/seo/metadata";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbSchema, faqSchema } from "@/lib/seo/schema";
import { FAQ_ITEMS } from "@/components/app/landing/landing-data";

export const metadata: Metadata = createPageMetadata({
  title: "Flowmuse - AI-Powered Buyer-Intent Lead Discovery",
  description: "Flowmuse helps businesses find potential customers in public conversations across Reddit, Hacker News, Bluesky, GitHub, and the web. Qualify buyer intent and prepare outreach drafts for review.",
  path: "/",
});

export default async function Page() {
  const user = await getCurrentUser();
  return (
    <>
      <LandingPage signedIn={!!user} />
      <JsonLd
        data={[
          breadcrumbSchema([{ name: "Home", path: "/" }]),
          faqSchema(FAQ_ITEMS.map((item) => ({ question: item.q, answer: item.a }))),
        ]}
      />
    </>
  );
}
