import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketingPage } from "@/components/seo/marketing-page";
import { createPageMetadata } from "@/lib/seo/metadata";
import { getMarketingPage } from "@/lib/seo/marketing-pages";

const page = getMarketingPage("/ai-lead-generation-tools");
export const metadata: Metadata = page
  ? createPageMetadata({
      title: page.title,
      description: page.description,
      path: page.path,
      keywords: [
        "AI lead generation tools",
        "best AI lead generation tools",
        "AI lead generator tools",
        "AI lead finder tools",
        "AI prospecting tools",
        "AI sales tools",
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
        { href: "/ai-lead-finder", label: "AI lead finder" },
        { href: "/pricing", label: "Pricing" },
        { href: "/blog", label: "Blog" },
        { href: "/how-it-works", label: "How Flowmuse works" },
      ]}
    />
  );
}
