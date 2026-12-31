"use client";

import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CheckCircle2 } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Logo, PlatformIcon, ScoreBadge } from "@/components/app/brand";
import { cn } from "@/lib/utils";

const ACCENT = "#C3F432";

/* ------------------------------------------------------------------ */
/* Shared class tokens                                                 */
/* ------------------------------------------------------------------ */

export const authInputClass =
  "h-12 rounded-xl border border-white/[0.08] bg-[#141517] pl-11 pr-3 text-[15px] text-white shadow-none transition-colors placeholder:text-white/30 focus-visible:border-[#C3F432]/60 focus-visible:ring-2 focus-visible:ring-[#C3F432]/15 aria-invalid:border-red-400/60 aria-invalid:ring-red-400/15";

export const authButtonClass =
  "group h-12 w-full gap-2 rounded-xl bg-[#C3F432] px-5 text-[15px] font-semibold text-black shadow-[0_14px_34px_-16px_rgba(195,244,50,0.6)] transition-[background-color,transform] duration-150 hover:bg-[#d3f95c] focus-visible:ring-2 focus-visible:ring-[#C3F432]/40 disabled:pointer-events-none disabled:opacity-55 active:not-aria-[haspopup]:scale-[0.99]";

/* ------------------------------------------------------------------ */
/* Flow visual (generated once at module load)                         */
/* ------------------------------------------------------------------ */

const FLOW_WIDTH = 800;
const FLOW_HEIGHT = 900;
const FLOW_STEPS = 16;

function waveY(x: number, yBase: number, amp: number, phase: number, freq: number, tilt: number) {
  const u = x / FLOW_WIDTH;
  return (
    yBase +
    tilt * (u - 0.5) +
    amp * Math.sin(u * Math.PI * 2 * freq + phase) +
    amp * 0.42 * Math.sin(u * Math.PI * 2 * freq * 2.15 + phase * 1.6 + 1.1)
  );
}

function waveSlope(x: number, yBase: number, amp: number, phase: number, freq: number, tilt: number) {
  return waveY(x + 0.5, yBase, amp, phase, freq, tilt) - waveY(x - 0.5, yBase, amp, phase, freq, tilt);
}

function wavePath(yBase: number, amp: number, phase: number, freq: number, tilt: number) {
  const step = FLOW_WIDTH / FLOW_STEPS;
  const startX = -step;
  let d = `M ${startX} ${waveY(startX, yBase, amp, phase, freq, tilt).toFixed(1)}`;
  for (let i = 0; i <= FLOW_STEPS; i++) {
    const x1 = startX + i * step;
    const x2 = x1 + step;
    const y1 = waveY(x1, yBase, amp, phase, freq, tilt);
    const y2 = waveY(x2, yBase, amp, phase, freq, tilt);
    const m1 = waveSlope(x1, yBase, amp, phase, freq, tilt);
    const m2 = waveSlope(x2, yBase, amp, phase, freq, tilt);
    d += ` C ${(x1 + step / 3).toFixed(1)} ${(y1 + m1 * (step / 3)).toFixed(1)}, ${(x2 - step / 3).toFixed(1)} ${(y2 - m2 * (step / 3)).toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }
  return d;
}

const FLOW_CORE = wavePath(430, 70, 0.4, 1.08, 42);

const FLOW_LINES = Array.from({ length: 30 }, (_, k) => {
  const i = k - 14.5;
  const distance = Math.abs(i) / 14.5;
  return {
    d: wavePath(430 + i * 4.6 + Math.sin(i * 0.75) * 5, 66 + Math.cos(i * 0.38) * 22, i * 0.075, 1.08, 42 - i * 1.3),
    opacity: Number((0.05 + 0.38 * Math.pow(1 - distance, 2.1)).toFixed(3)),
    width: distance < 0.08 ? 1.3 : 0.75,
  };
});

const frac = (n: number) => n - Math.floor(n);

const FLOW_PARTICLES = Array.from({ length: 36 }, (_, i) => {
  const x = -40 + frac(Math.sin(i * 12.9898) * 43758.5453) * 880;
  const spread = (frac(Math.sin(i * 78.233) * 12543.21) - 0.5) * 190;
  const r = 0.8 + frac(Math.sin(i * 3.17) * 9111.3) * 1.6;
  const bright = r > 1.8 || i % 5 === 0;
  return {
    cx: Number(x.toFixed(1)),
    cy: Number((waveY(x, 430, 70, 0.4, 1.08, 42) + spread).toFixed(1)),
    r: Number(r.toFixed(2)),
    opacity: bright ? 0.9 : Number((0.32 + frac(i * 0.37) * 0.3).toFixed(2)),
    fill: bright ? "#D9FF66" : ACCENT,
    duration: Number((3.4 + frac(i * 0.61) * 4.2).toFixed(2)),
    delay: Number((-frac(i * 0.23) * 6).toFixed(2)),
  };
});

/* ------------------------------------------------------------------ */
/* Promotional rotation                                                */
/* ------------------------------------------------------------------ */

const PROMO_MESSAGES = [
  {
    before: "Find the conversations that move you ",
    highlight: "forward.",
    after: "",
    description: "Discover real people sharing problems your product can solve.",
    label: "Find the conversations that move you forward.",
  },
  {
    before: "Discover where your ",
    highlight: "future customers",
    after: " are talking.",
    description: "Buyer intent shows up in public posts, questions, and complaints.",
    label: "Discover where your future customers are talking.",
  },
  {
    before: "Turn real conversations into ",
    highlight: "opportunities.",
    after: "",
    description: "Every lead keeps its source, its context, and a draft you review.",
    label: "Turn real conversations into opportunities.",
  },
  {
    before: "Find ",
    highlight: "demand",
    after: " before you reach out.",
    description: "Spot people who need help now, before your competitors do.",
    label: "Find demand before you reach out.",
  },
];

/* ------------------------------------------------------------------ */
/* Product preview: one real intent signal, styled like the app's      */
/* own lead cards (same sample lead as the landing hero).              */
/* ------------------------------------------------------------------ */

const SIGNAL_PREVIEW = {
  platform: "reddit" as const,
  source: "r/smallbusiness",
  author: "u/mchen_ops",
  age: "4h ago",
  score: 94,
  quote: "“Our 8-person team has outgrown spreadsheets. Looking for a CRM that doesn’t take a month to configure.”",
  signal: "Asking for alternatives · Team size match",
};

function SignalCard() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute left-10 top-[28%] z-[1] w-[min(400px,78%)] xl:left-12"
    >
      <div className="auth-card-rise">
        <div className="auth-card-bob relative">
          <div
            className="absolute -inset-7 bg-[radial-gradient(closest-side,rgba(195,244,50,0.13),transparent_76%)] blur-lg"
          />
          <div className="relative rounded-2xl border border-white/[0.08] bg-[#0B0D0B]/85 p-4 shadow-[0_32px_64px_-28px_rgba(0,0,0,0.95)] backdrop-blur-xl">
            <div className="flex items-center gap-2">
              <PlatformIcon platform={SIGNAL_PREVIEW.platform} />
              <span className="text-[12.5px] font-medium text-white/85">{SIGNAL_PREVIEW.source}</span>
              <span className="truncate font-mono text-[11px] text-white/40">
                {SIGNAL_PREVIEW.author} · {SIGNAL_PREVIEW.age}
              </span>
              <span className="ml-auto shrink-0">
                <ScoreBadge score={SIGNAL_PREVIEW.score} />
              </span>
            </div>
            <p className="mt-3 text-[13.5px] leading-[1.55] text-white/75">{SIGNAL_PREVIEW.quote}</p>
            <div className="mt-3 flex items-center gap-1.5 text-[11.5px] text-white/50">
              <CheckCircle2 className="size-3.5 shrink-0 text-[#C3F432]" />
              <span className="truncate">{SIGNAL_PREVIEW.signal}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Shell + shared primitives                                           */
/* ------------------------------------------------------------------ */

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-[100dvh] bg-[#070807] lg:grid-cols-[1.08fr_0.92fr]">
      <BrandPanel />

      <div className="relative flex min-h-[100dvh] flex-col lg:min-h-0">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(55%_100%_at_50%_0%,rgba(195,244,50,0.05),transparent_72%)]"
        />

        <header className="relative flex items-center justify-between px-6 pt-6 sm:px-10 lg:px-12 lg:pt-8">
          <Link href="/" aria-label="Flowmuse home" className="lg:hidden">
            <Logo />
          </Link>
          <Link
            href="/"
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] text-white/40 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Home
          </Link>
        </header>

        <div className="relative flex flex-1 items-center justify-center px-6 py-10 sm:px-10 lg:px-12">
          <div className="w-full max-w-[420px] animate-rise">{children}</div>
        </div>

        <footer className="relative px-6 pb-6 sm:px-10 lg:px-12 lg:pb-8">
          <p className="mx-auto max-w-[420px] text-center text-[12px] leading-relaxed text-white/35">
            Public conversations only. Flowmuse never posts or messages on your behalf.
          </p>
        </footer>
      </div>
    </div>
  );
}

function BrandPanel() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => setActive((current) => (current + 1) % PROMO_MESSAGES.length), 6500);
    return () => window.clearTimeout(timer);
  }, [active, paused]);

  const message = PROMO_MESSAGES[active];

  return (
    <section aria-label="Flowmuse highlights" className="relative hidden overflow-hidden bg-[#040604] lg:flex lg:flex-col">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(58%_46%_at_52%_40%,rgba(195,244,50,0.09),transparent_72%)]" />

      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <svg
          viewBox={`0 0 ${FLOW_WIDTH} ${FLOW_HEIGHT}`}
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 h-full w-full"
        >
          <defs>
            <filter id="auth-flow-glow" x="-30%" y="-60%" width="160%" height="220%">
              <feGaussianBlur stdDeviation="9" />
            </filter>
            <linearGradient id="auth-flow-fade" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor={ACCENT} stopOpacity="0" />
              <stop offset="0.28" stopColor={ACCENT} stopOpacity="0.55" />
              <stop offset="0.62" stopColor={ACCENT} stopOpacity="0.95" />
              <stop offset="1" stopColor={ACCENT} stopOpacity="0.2" />
            </linearGradient>
          </defs>
          <g className="auth-flow-drift">
            <path d={FLOW_CORE} fill="none" stroke="url(#auth-flow-fade)" strokeWidth="7" opacity="0.32" filter="url(#auth-flow-glow)" />
            {FLOW_LINES.map((line, index) => (
              <path
                key={index}
                d={line.d}
                fill="none"
                stroke={ACCENT}
                strokeWidth={line.width}
                strokeOpacity={line.opacity}
              />
            ))}
            <path d={FLOW_CORE} fill="none" stroke="url(#auth-flow-fade)" strokeWidth="1.5" strokeOpacity="0.9" />
            {FLOW_PARTICLES.map((particle, index) => (
              <circle
                key={index}
                className="auth-particle"
                cx={particle.cx}
                cy={particle.cy}
                r={particle.r}
                fill={particle.fill}
                opacity={particle.opacity}
                style={{ animationDuration: `${particle.duration}s`, animationDelay: `${particle.delay}s` }}
              />
            ))}
          </g>
        </svg>

        <div className="absolute inset-0 bg-[radial-gradient(115%_85%_at_50%_45%,transparent_30%,rgba(0,0,0,0.55)_100%)]" />
        <div className="absolute inset-x-0 bottom-0 h-[46%] bg-gradient-to-t from-[#020302] via-[#020302]/80 to-transparent" />
      </div>

      <Link
        href="/"
        aria-label="Flowmuse home"
        className="relative z-10 m-10 w-fit rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50 xl:m-12"
      >
        <Logo className="origin-left scale-[1.18]" />
      </Link>

      <SignalCard />

      <div
        className="relative z-10 m-10 mt-auto max-w-[460px] xl:m-12 xl:mt-auto"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={() => setPaused(false)}
      >
        <div className="mb-5 flex items-center gap-2" role="group" aria-label="Promotional messages">
          {PROMO_MESSAGES.map((item, index) => (
            <button
              key={item.label}
              type="button"
              onClick={() => setActive(index)}
              aria-label={`Show message ${index + 1} of ${PROMO_MESSAGES.length}: ${item.label}`}
              aria-pressed={index === active}
              className={cn(
                "h-1.5 cursor-pointer rounded-full transition-all duration-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/60",
                index === active ? "w-6 bg-[#C3F432]" : "w-2.5 bg-white/20 hover:bg-white/40"
              )}
            />
          ))}
        </div>

        <div aria-live="polite" aria-atomic="true">
          <div key={active} className="auth-promo-enter">
            <h2 className="text-[clamp(31px,2.9vw,46px)] font-semibold leading-[1.06] tracking-[-0.04em] text-white">
              {message.before}
              <span className="text-[#C3F432]">{message.highlight}</span>
              {message.after}
            </h2>
            <p className="mt-4 max-w-[420px] text-[15.5px] leading-relaxed text-white/55">{message.description}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function AuthHeading({ title, description }: { title: string; description: ReactNode }) {
  return (
    <div>
      <h1 className="text-[32px] font-semibold leading-[1.1] tracking-[-0.04em] text-white sm:text-[36px]">{title}</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-white/50">{description}</p>
    </div>
  );
}

export function AuthField({
  id,
  label,
  icon: Icon,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label htmlFor={id} className="text-[13px] font-medium text-white/80">
          {label}
        </Label>
        {hint && <span className="text-[12px] text-white/35">{hint}</span>}
      </div>
      <div className="group relative">
        <Icon className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-[17px] -translate-y-1/2 text-white/35 transition-colors group-focus-within:text-[#C3F432]" />
        {children}
      </div>
      {error && (
        <p id={`${id}-error`} className="text-[12.5px] leading-snug text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}

export function AuthAlert({ tone, children }: { tone: "error" | "success"; children: ReactNode }) {
  const isError = tone === "error";
  return (
    <div
      role={isError ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[13px] leading-relaxed",
        isError
          ? "border-red-400/20 bg-red-400/[0.07] text-red-200"
          : "border-[#C3F432]/20 bg-[#C3F432]/[0.06] text-white/80"
      )}
    >
      {isError ? (
        <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-300" aria-hidden="true" />
      ) : (
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#C3F432]" aria-hidden="true" />
      )}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function AuthLoadState({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#141517] px-4 py-4 text-[14px] text-white/70"
    >
      <span className="size-4 animate-spin rounded-full border-2 border-white/20 border-t-[#C3F432]" aria-hidden="true" />
      {children}
    </div>
  );
}

/** Official 4-color Google "G" SVG mark for crisp rendering at any DPI. */
export function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}
