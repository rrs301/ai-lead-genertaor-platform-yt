import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketingPage } from "@/components/seo/marketing-page";
import { createPageMetadata } from "@/lib/seo/metadata";
import { getMarketingPage } from "@/lib/seo/marketing-pages";

const page = getMarketingPage("/customer-discovery");
export const metadata: Metadata = page ? createPageMetadata({ title: page.title, description: page.description, path: page.path }) : {};

export default function Page() {
  if (!page) notFound();
  return <MarketingPage page={page} related={[{ href: "/buyer-intent-lead-generation", label: "Buyer-intent lead generation" }, { href: "/ai-lead-generation", label: "AI lead generation" }, { href: "/blog/find-people-looking-for-your-product", label: "Find people looking for your product" }]} />;
}
