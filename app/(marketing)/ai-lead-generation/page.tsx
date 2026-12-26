import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketingPage } from "@/components/seo/marketing-page";
import { createPageMetadata } from "@/lib/seo/metadata";
import { getMarketingPage } from "@/lib/seo/marketing-pages";

const page = getMarketingPage("/ai-lead-generation");
export const metadata: Metadata = page
  ? createPageMetadata({
      title: page.title,
      description: page.description,
      path: page.path,
      keywords: [
        "AI lead generator",
        "AI lead generation software",
        "AI lead generation tool",
        "AI lead finder",
        "AI prospect research",
        "buyer intent lead generation",
      ],
    })
  : {};

export default function Page() {
  if (!page) notFound();
  return (
    <MarketingPage
      page={page}
      related={[
        { href: "/ai-lead-finder", label: "AI lead finder" },
        { href: "/ai-lead-generation-tools", label: "Compare AI lead generation tools" },
        { href: "/how-it-works", label: "How Flowmuse works" },
        { href: "/pricing", label: "Pricing" },
        { href: "/blog/ai-lead-finder-vs-lead-database", label: "AI lead finder vs lead database" },
      ]}
    />
  );
}
