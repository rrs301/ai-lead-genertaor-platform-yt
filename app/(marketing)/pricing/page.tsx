import type { Metadata } from "next";
import Link from "next/link";
import { createPageMetadata } from "@/lib/seo/metadata";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { PLANS, PRO_PRICING } from "@/lib/plans";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = createPageMetadata({
  title: "Pricing",
  description: "Compare Flowmuse Free and Pro plans for AI-powered buyer-intent lead discovery, qualification, and outreach draft preparation.",
  path: "/pricing",
});

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Pricing", path: "/pricing" }])} />
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Pricing</h1>
      <p className="mt-5 max-w-3xl text-lg leading-8 text-muted-foreground">Start free, then upgrade when you need more daily searches, larger lead limits, Slack/webhook alerts, and scheduled discovery.</p>
      <div className="mt-12 grid gap-6 md:grid-cols-2">
        {(["free", "pro"] as const).map((key) => {
          const plan = PLANS[key];
          return (
            <section key={key} className={cn("rounded-xl border bg-card p-6", key === "pro" && "border-primary/40 shadow-sm")}>
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-2xl font-semibold">{plan.name}</h2>
                <p className="text-3xl font-semibold tracking-tight tabular-nums">
                  {key === "free" ? "$0" : PRO_PRICING.monthly}
                  <span className="text-sm font-normal text-muted-foreground">/mo</span>
                </p>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                {key === "free"
                  ? "For testing Flowmuse on your business."
                  : `For teams building a repeatable pipeline · ${PRO_PRICING.yearly}/mo billed yearly.`}
              </p>
              <dl className="mt-6 space-y-3 text-sm">
                <div className="flex justify-between border-b pb-2"><dt>Searches per day</dt><dd>{plan.runsPerDay}</dd></div>
                <div className="flex justify-between border-b pb-2"><dt>Leads per search</dt><dd>{plan.leadsPerRun ?? "Unlimited (technical ceiling applies)"}</dd></div>
                <div className="flex justify-between border-b pb-2"><dt>Businesses</dt><dd>Up to {plan.businessesLimit}</dd></div>
                <div className="flex justify-between border-b pb-2"><dt>Active schedules</dt><dd>{plan.activeSchedules || "Unavailable"}</dd></div>
                <div className="flex justify-between border-b pb-2"><dt>Slack, Discord &amp; Webhooks</dt><dd>{key === "pro" ? "Included" : "Pro only"}</dd></div>
              </dl>
              <Link href="/sign-up" className={cn(buttonVariants({ variant: key === "pro" ? "default" : "outline" }), "mt-6 w-full")}>{key === "pro" ? "Start with Pro" : "Start free"}</Link>
            </section>
          );
        })}
      </div>
      <p className="mt-8 text-sm text-muted-foreground">Daily limits reset at midnight UTC. Flowmuse does not guarantee conversions; it provides evidence-backed lead discovery and draft preparation for human review.</p>
    </div>
  );
}
