import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketingPage } from "@/components/seo/marketing-page";
import { createPageMetadata } from "@/lib/seo/metadata";
import { getMarketingPage } from "@/lib/seo/marketing-pages";

const page = getMarketingPage("/social-listening-for-sales");
export const metadata: Metadata = page ? createPageMetadata({ title: page.title, description: page.description, path: page.path }) : {};

export default function Page() {
  if (!page) notFound();
  return <MarketingPage page={page} related={[{ href: "/reddit-lead-generation", label: "Reddit lead generation" }, { href: "/ai-prospect-research", label: "AI prospect research" }, { href: "/how-it-works", label: "How Flowmuse works" }]} />;
}
