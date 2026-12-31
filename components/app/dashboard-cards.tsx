"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { ArrowRight, Flame, Mail, Send, TrendingDown, TrendingUp, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DashboardData } from "@/lib/leads";

/* ---------- Motion ---------- */

/** Counts a stat up on first paint (and on range changes), unless motion is reduced. */
function useCountUp(value: number) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = reduced || value === 0 ? 0 : 600;
    let frame = 0;
    let start = 0;
    const tick = (now: number) => {
      if (!start) start = now;
      const progress = duration === 0 ? 1 : Math.min(1, (now - start) / duration);
      setDisplay(Math.round(value * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return display;
}

/* ---------- Smooth Sparkline ---------- */

function buildSmoothLine(points: readonly (readonly [number, number])[]) {
  if (points.length === 0) return "";
  if (points.length === 1) return `M${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`;
  let path = `M${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const cx = ((x0 + x1) / 2).toFixed(1);
    path += ` C${cx},${y0.toFixed(1)} ${cx},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return path;
}

function Sparkline({ values, tone }: { values: number[]; tone: string }) {
  const rawId = useId();
  const id = `spark-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const width = 260;
  const height = 56;
  const max = Math.max(0, ...values);
  const flat = max === 0;
  const count = Math.max(values.length, 2);
  const points = values.map((value, index) => {
    const x = (index / (count - 1)) * width;
    const y = height - 8 - (value / Math.max(1, max)) * (height - 20);
    return [x, y] as const;
  });
  const line = buildSmoothLine(points);
  const area = `${line} L${width},${height} L0,${height} Z`;
  const last = points.at(-1);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden className="h-14 w-full">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={tone} stopOpacity="0.28" />
          <stop offset="75%" stopColor={tone} stopOpacity="0.05" />
          <stop offset="100%" stopColor={tone} stopOpacity="0" />
        </linearGradient>
      </defs>
      {!flat && <path d={area} fill={`url(#${id})`} />}
      <path
        d={line}
        fill="none"
        stroke={tone}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity={flat ? 0.42 : 0.95}
        strokeDasharray={flat ? "3 5" : undefined}
        vectorEffect="non-scaling-stroke"
      />
      {!flat && last && (
        <circle cx={last[0]} cy={last[1]} r="2.5" fill={tone} vectorEffect="non-scaling-stroke" />
      )}
    </svg>
  );
}

/* ---------- Stat cards ---------- */

function StatCard({
  label,
  icon: Icon,
  value,
  series,
  tone,
  dot,
  footer,
}: {
  label: string;
  icon: typeof Users;
  value: number;
  series: number[];
  tone: string;
  dot?: string;
  footer: React.ReactNode;
}) {
  const display = useCountUp(value);

  return (
    <div className="group relative flex min-h-[178px] flex-col overflow-hidden rounded-[14px] border border-border bg-card p-5 pb-[66px] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05),0_1px_2px_rgba(0,0,0,0.08)] transition-all duration-200 hover:border-border-strong hover:bg-surface-raised/35 sm:p-6 sm:pb-[68px]">
      {value > 0 && (
        <div
          aria-hidden
          className="pointer-events-none absolute -top-12 -right-12 size-36 rounded-full opacity-25 blur-2xl transition-opacity duration-300 group-hover:opacity-45"
          style={{ background: tone }}
        />
      )}

      <div className="relative flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-[13.5px] font-medium text-muted-foreground">
          {dot && <span className="size-2 rounded-full" style={{ background: dot }} />}
          {label}
        </p>
        <span className="grid size-9 shrink-0 place-items-center rounded-[9px] border border-border/80 bg-background/60 text-ink-tertiary transition-colors duration-150 group-hover:border-border-strong group-hover:text-foreground">
          <Icon className="size-4" strokeWidth={1.65} />
        </span>
      </div>

      <p className="relative mt-3 text-[38px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
        <span aria-hidden>{display.toLocaleString()}</span>
        <span className="sr-only">{value.toLocaleString()}</span>
      </p>

      <div className="relative mt-3 text-[13px]">{footer}</div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0">
        <Sparkline values={series} tone={tone} />
      </div>
    </div>
  );
}

function Delta({ value, compare }: { value: number; compare: string }) {
  if (value === 0) {
    return <span className="text-[12.5px] text-ink-tertiary">No change {compare}</span>;
  }

  const positive = value > 0;
  return (
    <span className="inline-flex items-center gap-1.5 text-[12.5px]">
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-[6px] px-1.5 py-0.5 font-medium tabular-nums",
          positive
            ? "bg-brand/12 text-brand-bright ring-1 ring-brand/25"
            : "bg-score-hot/12 text-score-hot ring-1 ring-score-hot/25"
        )}
      >
        {positive ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
        {positive ? `+${value}` : value}
      </span>
      <span className="text-muted-foreground">{compare}</span>
    </span>
  );
}

export function StatGrid({ data }: { data: DashboardData }) {
  const compare = data.range === 7 ? "vs last week" : "vs previous 30 days";
  const { stats, changes, trend } = data;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
      <StatCard
        label="Leads found"
        icon={Users}
        value={stats.leadsFound}
        series={trend.leads}
        tone="var(--brand-bright)"
        footer={<Delta value={changes.leadsFound} compare={compare} />}
      />
      <StatCard
        label="Hot leads"
        icon={Flame}
        value={stats.hotLeads}
        series={trend.hot}
        tone="var(--score-hot)"
        dot="var(--score-hot)"
        footer={<Delta value={changes.hotLeads} compare={compare} />}
      />
      <StatCard
        label="Emails found"
        icon={Mail}
        value={stats.emailsFound}
        series={trend.emails}
        tone="var(--brand-bright)"
        footer={<Delta value={changes.emailsFound} compare={compare} />}
      />
      <StatCard
        label="Contacted"
        icon={Send}
        value={stats.contacted}
        series={trend.contacted}
        tone="var(--ink-tertiary)"
        footer={
          stats.contacted === 0 ? (
            <Link
              href="/inbox"
              className="group/link inline-flex items-center gap-1.5 font-medium text-muted-foreground transition-colors hover:text-brand-bright"
            >
              Start your first outreach
              <ArrowRight className="size-3.5 transition-transform duration-150 group-hover/link:translate-x-0.5" />
            </Link>
          ) : (
            <Delta value={changes.contacted} compare={compare} />
          )
        }
      />
    </div>
  );
}
