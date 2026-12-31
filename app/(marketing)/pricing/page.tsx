import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo/metadata";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { PricingExperience } from "@/components/app/pricing-experience";
import { getAuthoritativePlanPrice } from "@/lib/billing/bachs";
import { getSignedIn } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = createPageMetadata({
  title: "Pricing",
  description:
    "Compare FlowMuse Free, Starter, Growth, and Agency plans for AI-powered buyer-intent lead discovery, qualification, and outreach draft preparation.",
  path: "/pricing",
});

export default async function PricingPage() {
  const [signedIn, starterM, starterY, growthM, growthY, agencyM, agencyY] = await Promise.all([
    getSignedIn(),
    getAuthoritativePlanPrice("starter", "monthly"),
    getAuthoritativePlanPrice("starter", "yearly"),
    getAuthoritativePlanPrice("growth", "monthly"),
    getAuthoritativePlanPrice("growth", "yearly"),
    getAuthoritativePlanPrice("agency", "monthly"),
    getAuthoritativePlanPrice("agency", "yearly"),
  ]);

  const livePrices = {
    starter: {
      monthlyCents: starterM.amountCents,
      annualTotalCents: starterY.amountCents,
      currency: starterM.currency,
      source: starterM.source,
    },
    growth: {
      monthlyCents: growthM.amountCents,
      annualTotalCents: growthY.amountCents,
      currency: growthM.currency,
      source: growthM.source,
    },
    agency: {
      monthlyCents: agencyM.amountCents,
      annualTotalCents: agencyY.amountCents,
      currency: agencyM.currency,
      source: agencyM.source,
    },
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Pricing", path: "/pricing" }])} />
      <PricingExperience signedIn={signedIn} livePrices={livePrices} />
    </div>
  );
}
