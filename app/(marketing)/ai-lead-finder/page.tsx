import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketingPage } from "@/components/seo/marketing-page";
import { createPageMetadata } from "@/lib/seo/metadata";
import { getMarketingPage } from "@/lib/seo/marketing-pages";

const page = getMarketingPage("/ai-lead-finder");
export const metadata: Metadata = page
  ? createPageMetadata({
      title: page.title,
      description: page.description,
      path: page.path,
      keywords: [
        "AI lead finder",
        "AI lead finder tool",
        "AI B2B lead finder",
        "find leads with AI",
        "AI prospect research",
        "buyer intent leads",
      ],
    })
  : {};

export default function Page() {
  if (!page) notFound();
  return (
    <MarketingPage
      page={page}
      related={[
        { href: "/ai-lead-generation", label: "AI lead generator" },
        { href: "/ai-lead-generation-tools", label: "Compare AI lead generation tools" },
        { href: "/how-it-works", label: "How Flowmuse works" },
        { href: "/pricing", label: "Pricing" },
        { href: "/blog/ai-lead-finder-vs-lead-database", label: "AI lead finder vs lead database" },
      ]}
    />
  );
}
