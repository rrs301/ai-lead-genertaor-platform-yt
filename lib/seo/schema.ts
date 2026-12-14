import { PLAN_CATALOG, PUBLIC_PLAN_SLUGS } from "@/lib/plans-config";
import { CONTACT_EMAIL, SITE_DESCRIPTION, SITE_NAME, SITE_URL, absoluteUrl } from "./site";

type FaqItem = { question: string; answer: string };

export function organizationSchema() {
  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    url: SITE_URL,
    logo: absoluteUrl("/opengraph-image"),
    description: SITE_DESCRIPTION,
  };
  if (CONTACT_EMAIL) {
    schema.email = CONTACT_EMAIL;
    schema.contactPoint = [
      {
        "@type": "ContactPoint",
        email: CONTACT_EMAIL,
        contactType: "customer support",
        availableLanguage: ["en"],
      },
    ];
  }
  return schema;
}

export function websiteSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: SITE_URL,
    description: SITE_DESCRIPTION,
  };
}

export function softwareApplicationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: SITE_NAME,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    // Generated from the live plan catalog so search/AI engines never see stale limits.
    offers: PUBLIC_PLAN_SLUGS.map((slug) => {
      const plan = PLAN_CATALOG[slug];
      return {
        "@type": "Offer",
        name: plan.name,
        price: String(plan.monthlyPriceCents / 100),
        priceCurrency: "USD",
        description: `${plan.monthlyCredits} search credits per month, up to ${plan.maxLeadsPerSearch} leads per search.`,
        url: absoluteUrl("/pricing"),
      };
    }),
  };
}

export function faqSchema(items: FaqItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

export function breadcrumbSchema(items: Array<{ name: string; path: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}
