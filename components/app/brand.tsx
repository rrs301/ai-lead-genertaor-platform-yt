import { Globe } from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandGlyph } from "@/components/app/brand-icons";
import type { Platform } from "@/lib/social-platforms";

const SKULL_CRANIUM_PATH =
  "M10.5 31.4L8.5 23C8 20.5 9.8 18.8 9.8 18.8L17.8 11.4Q20.2 9.2 23.5 9.6L39 11.8Q43.2 12.4 46.8 14.5L53.8 18.8Q57.5 21.1 57.5 25.4V28.4Q57.5 30.6 55.3 31.3L46.8 33.8Q43.5 34.8 40.2 33.5L33.8 31Q30.5 29.8 27 30.6L22.8 31.6Q20.5 32.2 18 32.2H11.6Q10.6 32.2 10.5 31.4ZM23.5 16.5Q22.3 16.7 22 18L21.2 21.6Q20.8 23.5 22.4 24.5L25.4 26.4Q27.2 27.5 29 26.5L33.1 24.1Q34.7 23.1 34.4 21.2L33.8 17.6Q33.4 15.4 31.2 15.6L23.5 16.5ZM50.2 20.6C49.5 20.6 49 21.1 48.8 22C48.5 23.3 49 24.6 50.3 25C51.6 25.4 52.8 24.8 53 23.5C53.2 21.9 52 20.6 50.2 20.6Z";

const SKULL_JAW_AND_TEETH_PATH =
  "M11.6 35.2H24.2Q26 35.2 27 36.7L31.4 43.2L34.4 39.4L35.6 45.6L39.2 46.7L42 40.2L43.6 47.9L46.8 48.1L49.4 41L50.8 47.4Q51.5 47.6 50.8 48.9L48.8 52.4Q47.2 55 43.8 54.4L24.5 50.6Q21.5 50 19.2 48L11.2 41.2Q9.6 39.8 10 37.6L10.4 36Q10.6 35.2 11.6 35.2ZM50.8 32L55.4 30.8L52.6 39.4L50.8 32ZM43.4 33.4L48 32.4L45 40.2L43.4 33.4ZM36.2 31.6L40.2 33L37.4 38.4L36.2 31.6Z";

export function FlowmuseMark({
  className,
  variant = "duotone",
}: {
  className?: string;
  variant?: "duotone" | "lime" | "current";
}) {
  const topFill = variant === "current" ? "currentColor" : "#A3E635";
  const bottomFill = variant === "duotone" ? "#ffffff" : variant === "lime" ? "#A3E635" : "currentColor";

  return (
    <svg viewBox="0 0 64 64" className={cn("shrink-0", className)} fill="none" aria-hidden="true">
      <path d={SKULL_CRANIUM_PATH} fill={topFill} fillRule="evenodd" />
      <path d={SKULL_JAW_AND_TEETH_PATH} fill={bottomFill} />
    </svg>
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5", compact && "justify-center", className)}>
      <div className="relative grid size-9 shrink-0 place-items-center rounded-lg bg-[#0a0a0c] ring-1 ring-black/10 dark:ring-white/15">
        <FlowmuseMark className="size-7" variant="duotone" />
      </div>
      {!compact && (
        <span className="inline-flex items-baseline text-[19px] leading-none font-semibold tracking-tight text-foreground">
          <span className="sr-only">Flowmuse</span>
          <svg
            viewBox="0 0 15 20"
            className="mr-[0.04em] h-[0.72em] w-auto shrink-0"
            fill="none"
            aria-hidden="true"
          >
            <rect x="0" y="0" width="14.2" height="2.8" rx="0.5" className="fill-[#65A30D] dark:fill-[#A3E635]" />
            <path d="M0 7.6H12V10.4H2.9V20H0V7.6Z" fill="currentColor" />
          </svg>
          <span aria-hidden="true">lowmuse</span>
        </span>
      )}
    </div>
  );
}

export const platformMeta: Record<Platform, { label: string; className: string }> = {
  x: { label: "X", className: "bg-[#0d1117] text-white ring-1 ring-white/10" },
  linkedin: { label: "LinkedIn", className: "bg-[#0a66c2] text-white" },
  instagram: { label: "Instagram", className: "bg-gradient-to-br from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white" },
  facebook: { label: "Facebook", className: "bg-[#1877f2] text-white" },
  reddit: { label: "Reddit", className: "bg-[#ff4500] text-white" },
  hackernews: { label: "Hacker News", className: "bg-[#ff6600] text-white" },
  bluesky: { label: "Bluesky", className: "bg-[#1185fe] text-white" },
  github: { label: "GitHub", className: "bg-[#24292f] text-white ring-1 ring-white/15" },
  web: { label: "Web", className: "bg-secondary text-foreground ring-1 ring-border" },
};

export function PlatformIcon({ platform, size = "sm" }: { platform: Platform; size?: "xs" | "sm" | "md" | "lg" }) {
  const meta = platformMeta[platform] ?? platformMeta.web;
  const iconSize =
    size === "xs"
      ? "size-2.5"
      : size === "sm"
        ? "size-3.5"
        : size === "md"
          ? "size-[18px]"
          : "size-5";

  return (
    <span
      title={meta.label}
      className={cn(
        "inline-grid shrink-0 place-items-center",
        size === "xs" && "size-[18px] rounded-[5px]",
        size === "sm" && "size-6 rounded-[7px]",
        size === "md" && "size-9 rounded-[10px]",
        size === "lg" && "size-11 rounded-xl",
        meta.className
      )}
    >
      {platform === "web" ? (
        <Globe className={iconSize} strokeWidth={1.75} />
      ) : (
        <BrandGlyph name={platform} className={iconSize} />
      )}
    </span>
  );
}

/** Score tone tokens: coral for hot, amber for warm, slate for everything else. */
export function scoreTone(score: number) {
  if (score >= 80) return { label: "Hot", color: "var(--score-hot)" };
  if (score >= 60) return { label: "Warm", color: "var(--score-warm)" };
  return { label: "Cool", color: "var(--score-cool)" };
}

export function ScoreBadge({ score }: { score: number }) {
  const { label, color } = scoreTone(score);
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-[6px] px-2 py-0.5 text-[12px] font-medium whitespace-nowrap"
      style={{
        color,
        backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)`,
        boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color} 26%, transparent)`,
      }}
    >
      <span className="size-1.5 rounded-full" style={{ background: color }} />
      {label} · {score}
    </span>
  );
}
