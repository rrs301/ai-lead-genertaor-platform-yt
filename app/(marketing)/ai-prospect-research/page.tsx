import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketingPage } from "@/components/seo/marketing-page";
import { createPageMetadata } from "@/lib/seo/metadata";
import { getMarketingPage } from "@/lib/seo/marketing-pages";

const page = getMarketingPage("/ai-prospect-research");
export const metadata: Metadata = page ? createPageMetadata({ title: page.title, description: page.description, path: page.path }) : {};

export default function Page() {
  if (!page) notFound();
  return <MarketingPage page={page} related={[{ href: "/customer-discovery", label: "Customer discovery" }, { href: "/how-it-works", label: "How Flowmuse works" }, { href: "/pricing", label: "Pricing" }]} />;
}
