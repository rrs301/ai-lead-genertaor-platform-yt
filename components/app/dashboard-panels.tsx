"use client";

import Link from "next/link";
import { ArrowRight, ArrowUpRight, Plus } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PlatformIcon, platformMeta, scoreTone } from "@/components/app/brand";
import { cn } from "@/lib/utils";
import type { DashboardData } from "@/lib/leads";

export function Panel({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <section
      className={cn(
        "relative overflow-hidden rounded-[14px] border border-border bg-card shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05),0_1px_2px_rgba(0,0,0,0.08)]",
        className
      )}
    >
      {children}
    </section>
  );
}

/* ---------- Leads over time ---------- */

type PerDay = DashboardData["perDay"][number];

function LeadsTip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload?: PerDay }[];
}) {
  const day = payload?.[0]?.payload;
  if (!active || !day) return null;
  return (
    <div className="rounded-[10px] border border-border-strong bg-popover/95 px-3.5 py-2.5 shadow-2xl shadow-black/30 backdrop-blur-md">
      <p className="text-[11.5px] font-medium text-ink-tertiary">
        {new Date(`${day.date}T00:00:00`).toLocaleDateString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
        })}
      </p>
      <p className="mt-1 flex items-center gap-2 text-[13.5px] font-semibold tabular-nums text-foreground">
        <span className="size-2 rounded-full bg-brand-bright" />
        {day.leads} new lead{day.leads === 1 ? "" : "s"}
      </p>
    </div>
  );
}

export function LeadsOverTime({
  perDay,
  range,
  previousLeads,
  loading,
}: {
  perDay: PerDay[];
  range: DashboardData["range"];
  previousLeads: number;
  loading: boolean;
}) {
  const total = perDay.reduce((sum, day) => sum + day.leads, 0);
  const percent =
    previousLeads > 0 ? Math.round(((total - previousLeads) / previousLeads) * 100) : null;

  return (
    <Panel className="flex flex-col">
      <div className="flex items-start justify-between gap-3 px-6 pt-6">
        <div>
          <h2 className="text-[15.5px] font-semibold tracking-[-0.01em]">Leads over time</h2>
          <p className="mt-0.5 text-[12.5px] text-ink-tertiary">Daily discovery volume across active sources</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/60 px-2.5 py-1 text-[12px] font-medium text-muted-foreground">
          <span className="size-1.5 rounded-full bg-brand-bright" />
          New leads
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 px-6 pt-4">
        <p className="text-[28px] leading-none font-semibold tracking-[-0.02em] tabular-nums">
          {total.toLocaleString()}
          <span className="ml-2 text-[13.5px] font-normal text-muted-foreground">
            lead{total === 1 ? "" : "s"}
          </span>
        </p>
        {percent !== null ? (
          <span className="rounded-[6px] bg-brand/12 px-2 py-0.5 text-[12px] font-medium text-brand-bright tabular-nums ring-1 ring-brand/25">
            {percent > 0 ? `+${percent}%` : `${percent}%`} vs prior
          </span>
        ) : (
          <span className="rounded-[6px] border border-border bg-background/60 px-2 py-0.5 text-[11.5px] font-medium text-ink-tertiary">
            {range === 7 ? "7-day window" : "30-day window"}
          </span>
        )}
      </div>

      <div
        className={cn(
          "mt-3 h-[268px] w-full px-4 pb-5 transition-opacity duration-200",
          loading && "opacity-60"
        )}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={perDay}
            margin={{ top: 10, right: 8, left: 0, bottom: 2 }}
            barCategoryGap={range === 7 ? "26%" : "22%"}
          >
            <defs>
              <linearGradient id="fm-bar-brand" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--brand-bright)" stopOpacity={1} />
                <stop offset="100%" stopColor="var(--brand-deep)" stopOpacity={0.92} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tickMargin={10}
              interval={range === 30 ? 4 : 0}
              tick={{ fontSize: 12, fill: "var(--ink-tertiary)" }}
            />
            <YAxis
              width={28}
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: "var(--ink-tertiary)" }}
            />
            <Tooltip
              cursor={{ fill: "color-mix(in srgb, var(--foreground) 4%, transparent)", radius: 6 }}
              content={<LeadsTip />}
            />
            <Bar
              dataKey="leads"
              radius={[6, 6, 0, 0]}
              maxBarSize={range === 7 ? 52 : 16}
              minPointSize={3}
              background={{ fill: "color-mix(in srgb, var(--foreground) 2.5%, transparent)", radius: 6 }}
              animationDuration={600}
            >
              {perDay.map((day) => (
                <Cell
                  key={day.date}
                  fill={day.leads > 0 ? "url(#fm-bar-brand)" : "var(--border-strong)"}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

/* ---------- Lead sources ---------- */

type PlatformKey = keyof typeof platformMeta;
const CONNECT_SUGGESTIONS: PlatformKey[] = ["linkedin", "hackernews", "x", "bluesky", "github"];

const sliceColor = (index: number) => `var(--chart-${(index % 5) + 1})`;

export function LeadSources({ perPlatform }: { perPlatform: DashboardData["perPlatform"] }) {
  const total = perPlatform.reduce((sum, platform) => sum + platform.count, 0);
  const suggestions = CONNECT_SUGGESTIONS.filter(
    (platform) => !perPlatform.some((row) => row.platform === platform)
  ).slice(0, 2);

  return (
    <Panel className="flex flex-col">
      <div className="flex items-start justify-between gap-3 px-6 pt-6">
        <div>
          <h2 className="text-[15.5px] font-semibold tracking-[-0.01em]">Lead sources</h2>
          <p className="mt-0.5 text-[12.5px] text-ink-tertiary">Channel attribution</p>
        </div>
        <span className="rounded-full border border-border bg-background/60 px-2.5 py-0.5 text-[11.5px] font-medium text-muted-foreground tabular-nums">
          {perPlatform.length} active
        </span>
      </div>

      <div className="flex items-center gap-6 px-6 pt-5">
        <div className="relative size-[148px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={perPlatform}
                dataKey="count"
                nameKey="platform"
                innerRadius={50}
                outerRadius={69}
                paddingAngle={perPlatform.length > 1 ? 3 : 0}
                cornerRadius={4}
                stroke="none"
                startAngle={90}
                endAngle={-270}
                animationDuration={600}
              >
                {perPlatform.map((platform, index) => (
                  <Cell key={platform.platform} fill={sliceColor(index)} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
            <span className="text-[24px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{total}</span>
            <span className="mt-1 text-[10px] font-medium tracking-[0.14em] text-ink-tertiary uppercase">total</span>
          </div>
        </div>

        <ul className="min-w-0 flex-1 space-y-3">
          {perPlatform.slice(0, 4).map((platform, index) => (
            <li key={platform.platform} className="space-y-1.5">
              <div className="flex items-center gap-2 text-[13px]">
                <span className="size-2 shrink-0 rounded-full" style={{ background: sliceColor(index) }} />
                <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                  {platformMeta[platform.platform as PlatformKey]?.label ?? platform.platform}
                </span>
                <span className="font-medium tabular-nums text-muted-foreground">{platform.percent}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full transition-[width] duration-500"
                  style={{
                    width: `${Math.max(4, platform.percent)}%`,
                    background: sliceColor(index),
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      </div>

      <ul className="mt-5 border-t border-border px-3 py-2.5">
        {perPlatform.map((platform) => (
          <li key={platform.platform}>
            <Link
              href="/leads"
              className="group flex items-center gap-3 rounded-[9px] px-3 py-2.5 text-[13.5px] transition-colors duration-150 hover:bg-surface-raised"
            >
              <PlatformIcon platform={platform.platform} />
              <span className="min-w-0 flex-1 truncate font-medium">
                {platformMeta[platform.platform as PlatformKey]?.label ?? platform.platform}
              </span>
              <span className="tabular-nums text-muted-foreground">{platform.count}</span>
              <ArrowRight className="size-3.5 text-ink-tertiary opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:opacity-100" />
            </Link>
          </li>
        ))}
      </ul>

      {suggestions.length > 0 && (
        <div className="mt-auto border-t border-border/60 px-3 py-2.5">
          <p className="px-3 pb-1 text-[11px] font-medium tracking-[0.12em] text-ink-tertiary uppercase">
            Expand coverage
          </p>
          {suggestions.map((platform) => (
            <Link
              key={platform}
              href="/settings/business"
              className="group flex items-center gap-3 rounded-[9px] px-3 py-2 text-[13px] text-muted-foreground transition-colors duration-150 hover:bg-surface-raised hover:text-foreground"
            >
              <span className="grid size-6 shrink-0 place-items-center rounded-[7px] border border-dashed border-border-strong transition-colors group-hover:border-brand/50 group-hover:text-brand-bright">
                <Plus className="size-3.5" />
              </span>
              <span className="min-w-0 flex-1 truncate">Enable {platformMeta[platform].label}</span>
              <ArrowUpRight className="size-3.5 text-ink-tertiary opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
            </Link>
          ))}
        </div>
      )}
    </Panel>
  );
}

/* ---------- Recent leads ---------- */

/** Compact "2h ago" stamp for the recent list. */
function shortAgo(date: Date) {
  const seconds = Math.max(0, (Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

function RecentRow({ lead }: { lead: DashboardData["recent"][number] }) {
  const name = lead.personName || lead.username || lead.company || "Anonymous";
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "?";
  const platformLabel = platformMeta[lead.platform]?.label ?? "Web";
  const contextParts = [lead.role, lead.company].filter(Boolean);
  const subtitle = contextParts.length > 0 ? `${contextParts.join(" · ")} · ${shortAgo(new Date(lead.createdAt))}` : `${platformLabel} · ${shortAgo(new Date(lead.createdAt))}`;
  const { label, color } = scoreTone(lead.score);

  return (
    <li className="group relative">
      <Link
        href={`/inbox?lead=${lead.id}`}
        className="flex items-start gap-4 px-6 py-4 transition-colors duration-150 hover:bg-surface-raised/65 sm:items-center"
      >
        <div className="relative shrink-0">
          <span className="grid size-10 place-items-center rounded-full bg-secondary text-[12px] font-semibold text-foreground/80 ring-1 ring-border ring-inset">
            {initials}
          </span>
          <span className="absolute -right-1 -bottom-1 inline-flex rounded-[6px] ring-2 ring-card">
            <PlatformIcon platform={lead.platform} size="xs" />
          </span>
        </div>

        <div className="min-w-0 flex-1 sm:w-48 sm:flex-none">
          <p className="truncate text-[14.5px] font-medium text-foreground">{name}</p>
          <p className="mt-0.5 truncate text-[12.5px] text-ink-tertiary">{subtitle}</p>
        </div>

        <div className="hidden min-w-0 flex-1 sm:block">
          <p className="line-clamp-2 text-[13.5px] leading-relaxed text-muted-foreground transition-colors group-hover:text-foreground/90">
            {lead.reason || "Matched your ideal customer profile."}
          </p>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-3">
          <div className="flex w-[96px] flex-col items-end gap-1.5">
            <span
              className="inline-flex items-center gap-1.5 rounded-[6px] px-2 py-0.5 text-[12px] font-medium whitespace-nowrap tabular-nums"
              style={{
                color,
                backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)`,
                boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color} 28%, transparent)`,
              }}
            >
              <span className="size-1.5 rounded-full" style={{ background: color }} />
              {label} · {lead.score}
            </span>
            <span className="h-[3px] w-20 overflow-hidden rounded-full bg-secondary">
              <span
                className="block h-full rounded-full"
                style={{ width: `${Math.max(6, Math.min(100, lead.score))}%`, background: color }}
              />
            </span>
          </div>
          <ArrowUpRight className="hidden size-4 text-ink-tertiary opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground group-hover:opacity-100 sm:block" />
        </div>
      </Link>
    </li>
  );
}

export function RecentLeads({ leads }: { leads: DashboardData["recent"] }) {
  return (
    <Panel>
      <div className="flex items-center justify-between gap-3 border-b border-border px-6 py-4">
        <div className="flex items-center gap-2.5">
          <h2 className="text-[15.5px] font-semibold tracking-[-0.01em]">Recent leads</h2>
          <span className="rounded-full border border-border bg-background/60 px-2 py-0.5 text-[11.5px] font-medium text-ink-tertiary tabular-nums">
            Latest {leads.length}
          </span>
        </div>
        <Link
          href="/leads"
          className="group inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-[13px] font-medium text-muted-foreground transition-colors duration-150 hover:bg-surface-raised hover:text-foreground"
        >
          View all leads
          <ArrowRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
        </Link>
      </div>
      <ul className="divide-y divide-border">
        {leads.map((lead) => (
          <RecentRow key={lead.id} lead={lead} />
        ))}
      </ul>
    </Panel>
  );
}
