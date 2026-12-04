import { Globe } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Platform } from "@/lib/social-platforms";

export function FlowmuseMark({
  className,
  variant = "duotone",
}: {
  className?: string;
  variant?: "duotone" | "lime" | "current";
}) {
  const topFill = variant === "current" ? "currentColor" : "#c3f432";
  const bottomFill = variant === "duotone" ? "#ffffff" : variant === "lime" ? "#c3f432" : "currentColor";

  return (
    <svg viewBox="0 0 64 64" className={cn("shrink-0", className)} fill="none" aria-hidden="true">
      <path
        d="M50.5 13H33C22 13 15.8 21.5 14.2 38.5C15.6 34.2 17.2 30.2 19 27C25.5 26.2 26.5 19.5 26.5 19.5C26.5 19.5 27.5 26.2 34 27C32.4 25.2 31.8 23.6 32.2 22H46.5L50.5 13Z"
        fill={topFill}
      />
      <path
        d="M19 27C25.5 27.8 26.5 34.5 26.5 34.5C26.5 34.5 27.5 27.8 34 27H44L40.5 35.5H29.8C27.6 35.5 26.2 38.5 24.5 51H12.5C12.9 46.2 13.5 42 14.2 38.5C15.6 34.2 17.2 30.2 19 27Z"
        fill={bottomFill}
      />
    </svg>
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5", compact && "justify-center", className)}>
      <div className="relative grid size-9 shrink-0 place-items-center rounded-lg bg-[#0a0a0c] ring-1 ring-black/10 dark:ring-white/15">
        <FlowmuseMark className="size-7" variant="duotone" />
      </div>
      {!compact && <span className="text-[19px] font-semibold tracking-tight">Flowmuse</span>}
    </div>
  );
}

const XIcon = ({ className = "size-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={cn("fill-current", className)} aria-hidden>
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

const LinkedInIcon = ({ className = "size-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={cn("fill-current", className)} aria-hidden>
    <path d="M6.94 8.5H3.56V19.5H6.94V8.5ZM5.25 3.5C4.14 3.5 3.25 4.39 3.25 5.5C3.25 6.6 4.14 7.5 5.25 7.5C6.35 7.5 7.25 6.6 7.25 5.5C7.25 4.39 6.35 3.5 5.25 3.5ZM20.44 13.02C20.44 9.88 18.76 8.22 16.16 8.22C14.37 8.22 13.48 9.2 13.02 9.93V8.5H9.65C9.7 9.48 9.65 19.5 9.65 19.5H13.02V13.36C13.02 13.02 13.05 12.69 13.15 12.45C13.42 11.78 14.03 11.09 15.07 11.09C16.41 11.09 17.06 12.11 17.06 13.6V19.5H20.44V13.02Z" />
  </svg>
);

const InstagramIcon = ({ className = "size-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={cn("fill-current", className)} aria-hidden>
    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z" />
  </svg>
);

const FacebookIcon = ({ className = "size-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={cn("fill-current", className)} aria-hidden>
    <path d="M15.12 5.32H17V2.14A26.11 26.11 0 0 0 14.26 2c-2.72 0-4.58 1.66-4.58 4.7v2.62H6.61v3.56h3.07V22h3.68v-9.12h3.06l.46-3.56h-3.52V7.05c0-1.05.28-1.73 1.76-1.73Z" />
  </svg>
);

const RedditIcon = ({ className = "size-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={cn("fill-current", className)} aria-hidden>
    <path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z" />
  </svg>
);

const HackerNewsIcon = ({ className = "size-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={cn("fill-current", className)} aria-hidden>
    <path d="M5.4 4h2.5l4.1 8.1L16.1 4h2.5l-5.35 10.15V20h-2.5v-5.85L5.4 4z" />
  </svg>
);

const BlueskyIcon = ({ className = "size-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={cn("fill-current", className)} aria-hidden>
    <path d="M5.2 3.3C7.6 5.1 10.2 8.8 11.2 10.8c1-2 3.6-5.7 6-7.5 1.7-1.3 4.5-2.3 4.5.9 0 .6-.4 5.3-.6 6-.7 2.6-3.4 3.2-5.7 2.8 4.1.7 5.1 3 2.9 5.3-4.3 4.4-6.1-1.1-6.6-2.5l-.1-.3-.1.3c-.5 1.4-2.3 6.9-6.6 2.5-2.2-2.3-1.2-4.6 2.9-5.3-2.3.4-5-.2-5.7-2.8-.2-.7-.6-5.4-.6-6 0-3.2 2.8-2.2 4.5-.9z" />
  </svg>
);

const GitHubIcon = ({ className = "size-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={cn("fill-current", className)} aria-hidden>
    <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
  </svg>
);

export const platformMeta: Record<Platform, { label: string; className: string }> = {
  x: { label: "X", className: "bg-white text-black ring-1 ring-black/10" },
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
      {platform === "x" && <XIcon className={iconSize} />}
      {platform === "linkedin" && <LinkedInIcon className={iconSize} />}
      {platform === "instagram" && <InstagramIcon className={iconSize} />}
      {platform === "facebook" && <FacebookIcon className={iconSize} />}
      {platform === "reddit" && <RedditIcon className={iconSize} />}
      {platform === "hackernews" && <HackerNewsIcon className={iconSize} />}
      {platform === "bluesky" && <BlueskyIcon className={iconSize} />}
      {platform === "github" && <GitHubIcon className={iconSize} />}
      {platform === "web" && <Globe className={iconSize} strokeWidth={1.75} />}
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
