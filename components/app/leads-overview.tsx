import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { LeadsOverview } from "@/lib/leads";
import { cn } from "@/lib/utils";

type Metric = {
  label: string;
  value: number;
  hint: string;
  href?: string;
};

/**
 * Compact, single-row overview of the leads workspace. Every number comes from
 * getLeadsOverview() — no invented analytics. Metrics that link filter the list
 * with the same URL parameters the filter bar uses.
 */
export function LeadsOverviewStrip({ overview }: { overview: LeadsOverview }) {
  const metrics: Metric[] = [
    {
      label: "Leads found",
      value: overview.total,
      hint: overview.addedToday > 0 ? `${overview.addedToday} new today` : "All time",
      href: "/leads",
    },
    { label: "Hot leads", value: overview.hot, hint: "Fit score 80+", href: "/leads?tier=hot" },
    {
      label: "Ready to contact",
      value: overview.readyToContact,
      hint: "Has email · not contacted",
      href: "/leads?email=1&stage=new",
    },
    {
      label: "Drafts written",
      value: overview.drafts,
      hint: "Outreach copy saved",
      href: "/leads?stage=drafted",
    },
  ];

  return (
    <div className="grid grid-cols-2 divide-border rounded-xl border bg-card md:grid-cols-4 md:divide-x">
      {metrics.map((metric, index) => (
        <Link
          key={metric.label}
          href={metric.href ?? "/leads"}
          className={cn(
            "group relative flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-surface-raised/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            index < 2 && "border-b md:border-b-0",
            index % 2 === 0 && "border-r md:border-r-0"
          )}
        >
          <span className="flex items-center gap-1 text-[11px] font-medium tracking-[0.12em] text-ink-tertiary uppercase">
            {metric.label}
            <ArrowUpRight className="size-3 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
          </span>
          <span className="text-[22px] leading-none font-semibold tracking-[-0.01em] tabular-nums">{metric.value}</span>
          <span className="text-[11.5px] text-muted-foreground">{metric.hint}</span>
        </Link>
      ))}
    </div>
  );
}
