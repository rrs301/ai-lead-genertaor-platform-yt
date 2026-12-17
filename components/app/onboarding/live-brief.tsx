"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  targetSignalOptions,
  targetSourceOptions,
  type TargetingPreferences,
} from "@/lib/targeting";
import { cn } from "@/lib/utils";
import { QUESTION_IDS, type QuestionId } from "./types";

export type ScanStatus = {
  percent: number;
  activity: string;
  pagesRead: number;
  error: string | null;
};

export type LiveBriefPanelProps = {
  name: string;
  website: string;
  preferences: TargetingPreferences;
  /** Index of the current question. Pass QUESTION_IDS.length for research. */
  activeIndex: number;
  stage: "question" | "research" | "review";
  resolved: ReadonlySet<QuestionId>;
  scan?: ScanStatus | null;
  className?: string;
};

const ROW_LABEL: Record<QuestionId, string> = {
  product: "Company",
  customerType: "Buyer type",
  roles: "Buyer roles",
  companySize: "Company size",
  signals: "Buying signals",
  channels: "Channels",
  focus: "Focus",
};

const EMPTY_COPY: Record<QuestionId, string> = {
  product: "Add your website",
  customerType: "Choose one on the left",
  roles: "Select roles or skip",
  companySize: "Select sizes or skip",
  signals: "Select buying moments",
  channels: "Select at least one channel",
  focus: "Add focus or skip",
};

const CUSTOMER_TYPE_LABEL: Record<TargetingPreferences["customerType"], string> = {
  B2B: "Businesses (B2B)",
  B2C: "Consumers (B2C)",
  both: "Both (B2B and B2C)",
};

function shortenList(items: string[], max: number) {
  if (items.length === 0) return "";
  if (items.length <= max) return items.join(", ");
  return `${items.slice(0, max).join(", ")} +${items.length - max} more`;
}

function displayDomain(raw: string) {
  const value = raw.trim();
  if (!value) return "";
  try {
    return new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).hostname.replace(/^www\./i, "");
  } catch {
    return value;
  }
}

function buildRows({
  name,
  website,
  preferences,
  activeIndex,
  stage,
  resolved,
}: Pick<LiveBriefPanelProps, "name" | "website" | "preferences" | "activeIndex" | "stage" | "resolved">) {
  const rows: { id: QuestionId; label: string; text: string | null }[] = [];

  for (let index = 0; index < QUESTION_IDS.length; index++) {
    const id = QUESTION_IDS[index];
    const past = stage !== "question" || index < activeIndex;
    if (stage === "question" && index > activeIndex) continue;

    let text: string | null = null;

    if (id === "product") {
      const businessName = name.trim();
      const domain = displayDomain(website);
      if (businessName && domain) text = `${businessName} · ${domain}`;
      else if (businessName) text = businessName;
      else if (domain) text = domain;
    } else if (id === "customerType") {
      if (past || resolved.has(id)) text = CUSTOMER_TYPE_LABEL[preferences.customerType];
    } else if (id === "roles") {
      if (preferences.buyerRoles.length > 0) text = shortenList(preferences.buyerRoles, 3);
      else if (past) text = "Let Flowmuse infer";
    } else if (id === "companySize") {
      if (preferences.companySizes.length > 0) text = shortenList(preferences.companySizes, 3);
      else if (past) text = "Any size";
    } else if (id === "signals") {
      if (preferences.signals.length > 0) {
        text = shortenList(
          preferences.signals.map((signal) => targetSignalOptions.find((option) => option.id === signal)?.label ?? signal),
          2
        );
      }
    } else if (id === "channels") {
      if (preferences.sources.length > 0) {
        text = shortenList(
          preferences.sources.map((source) => targetSourceOptions.find((option) => option.id === source)?.label ?? source),
          2
        );
      }
    } else if (id === "focus") {
      const parts: string[] = [];
      if (preferences.industries.length > 0) parts.push(shortenList(preferences.industries, 2));
      if (preferences.locations.length > 0) parts.push(shortenList(preferences.locations, 2));
      if (preferences.excludeTerms.length > 0) parts.push(`Avoid ${shortenList(preferences.excludeTerms, 2)}`);
      if (parts.length > 0) text = parts.join(" · ");
      else if (past) text = "Open focus";
    }

    rows.push({ id, label: ROW_LABEL[id], text });
  }

  return rows;
}

export function LiveBriefPanel({
  name,
  website,
  preferences,
  activeIndex,
  stage,
  resolved,
  scan,
  className,
}: LiveBriefPanelProps) {
  const prefersReduced = useReducedMotion();
  const rows = buildRows({ name, website, preferences, activeIndex, stage, resolved });
  const isResearch = stage === "research";
  const isPaused = isResearch && Boolean(scan?.error);
  const statusLabel = isResearch ? (isPaused ? "Paused" : "Researching") : "Draft";
  const nextLabel =
    activeIndex >= QUESTION_IDS.length - 1 ? "Research" : ROW_LABEL[QUESTION_IDS[activeIndex + 1]];
  const percent = isResearch && scan ? Math.max(0, Math.min(100, scan.percent)) : 0;

  return (
    <div className={cn("flex h-full min-h-0 flex-col p-6 xl:p-7", className)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[13px] font-medium tracking-[-0.01em] text-white">Buyer brief</h2>
          <p className="mt-1 text-[12.5px] leading-relaxed text-white/45">
            {isResearch ? "Reading public pages to fill in the rest." : "Builds as you answer."}
          </p>
        </div>
        <span
          className={cn(
            "mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium",
            isPaused
              ? "border-amber-300/20 bg-amber-300/[0.06] text-amber-200/80"
              : isResearch
                ? "border-[#C3F432]/20 bg-[#C3F432]/[0.06] text-[#C3F432]"
                : "border-white/[0.09] bg-white/[0.03] text-white/55"
          )}
        >
          <span
            className={cn(
              "size-1.5 rounded-full",
              isPaused ? "bg-amber-300/80" : isResearch ? "animate-pulse bg-[#C3F432]" : "bg-white/35"
            )}
            aria-hidden="true"
          />
          {statusLabel}
        </span>
      </div>

      {isResearch && !isPaused && (
        <div className="mt-4 h-1 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden="true">
          <div
            className="h-full rounded-full bg-[#C3F432] transition-[width] duration-500 ease-out"
            style={{ width: `${Math.max(percent, 3)}%` }}
          />
        </div>
      )}

      <div className="mt-7 flex-1">
        <ol className="space-y-5" aria-label="Buyer brief answers">
          <AnimatePresence initial={false}>
            {rows.map((row, index) => {
              const past = stage !== "question" || index < activeIndex;
              const isCurrent = stage === "question" && index === activeIndex;
              const hasValue = Boolean(row.text);
              const displayText = row.text ?? EMPTY_COPY[row.id];

              return (
                <motion.li
                  key={row.id}
                  initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? undefined : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="relative flex gap-3"
                >
                  <span className="relative flex w-2 shrink-0 justify-center">
                    {index < rows.length - 1 && (
                      <span
                        className="absolute top-[11px] -bottom-[26px] w-px bg-white/[0.08]"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={cn(
                        "relative z-10 mt-[5px] size-2 rounded-full border transition-colors duration-200",
                        hasValue
                          ? "border-[#C3F432] bg-[#C3F432] shadow-[0_0_0_3px_rgba(195,244,50,0.08)]"
                          : isCurrent || past
                            ? "border-[#C3F432]/70 bg-[#070807]"
                            : "border-white/20 bg-[#070807]"
                      )}
                      aria-hidden="true"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11.5px] font-medium text-white/45">{row.label}</p>
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.p
                        key={displayText}
                        initial={prefersReduced ? false : { opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReduced ? undefined : { opacity: 0, y: -3 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        className={cn(
                          "mt-1 text-[13px] leading-[1.45] break-words",
                          hasValue ? "text-white/85" : "text-white/35"
                        )}
                      >
                        {displayText}
                      </motion.p>
                    </AnimatePresence>
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ol>
      </div>

      <div className="mt-7">
        {stage === "question" && (
          <p className="mb-4 flex items-center gap-2 text-[12px] text-white/40">
            <span className="h-px w-4 bg-white/15" aria-hidden="true" />
            Next: {nextLabel}
          </p>
        )}

        {isResearch && scan && !scan.error && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3">
            <span className="mt-[5px] size-1.5 shrink-0 animate-pulse rounded-full bg-[#C3F432]" aria-hidden="true" />
            <div className="min-w-0">
              <p className="line-clamp-2 text-[12px] leading-relaxed text-white/55">{scan.activity}</p>
              {scan.pagesRead > 0 && (
                <p className="mt-0.5 text-[11.5px] text-white/35">
                  {scan.pagesRead} page{scan.pagesRead === 1 ? "" : "s"} read
                </p>
              )}
            </div>
          </div>
        )}

        <p className="border-t border-white/[0.07] pt-4 text-[11.5px] leading-relaxed text-white/35">
          You can change these answers later in Settings.
        </p>
      </div>
    </div>
  );
}
