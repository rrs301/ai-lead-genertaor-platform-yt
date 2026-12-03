import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketingPage } from "@/components/seo/marketing-page";
import { createPageMetadata } from "@/lib/seo/metadata";
import { getMarketingPage } from "@/lib/seo/marketing-pages";

const page = getMarketingPage("/reddit-lead-generation");
export const metadata: Metadata = page ? createPageMetadata({ title: page.title, description: page.description, path: page.path }) : {};

export default function Page() {
  if (!page) notFound();
  return <MarketingPage page={page} related={[{ href: "/social-listening-for-sales", label: "Social listening for sales" }, { href: "/blog/reddit-lead-generation-guide", label: "Reddit lead generation guide" }, { href: "/pricing", label: "Pricing" }]} />;
}
