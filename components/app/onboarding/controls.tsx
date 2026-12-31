"use client";

import { useRef, useState, type ReactNode, type RefObject } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { splitPreferenceText } from "@/lib/targeting";
import { cn } from "@/lib/utils";

export const primaryButtonClass =
  "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#C3F432] px-5 text-[14px] font-semibold text-black transition-[background-color,transform] duration-150 hover:bg-[#d3f95c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/45 focus-visible:ring-offset-2 focus-visible:ring-offset-black active:scale-[0.985] disabled:pointer-events-none disabled:opacity-40 disabled:active:scale-100";

export const quietButtonClass =
  "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-white/50 transition-colors duration-150 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50 disabled:pointer-events-none disabled:opacity-40";

export const footerClass =
  "sticky bottom-0 z-10 -mx-6 mt-8 flex items-center justify-between gap-3 border-t border-white/[0.08] bg-black/95 px-6 py-4 backdrop-blur-md sm:-mx-8 sm:px-8 lg:static lg:mx-0 lg:mt-9 lg:bg-transparent lg:px-0 lg:pb-0 lg:backdrop-blur-none";

export function QuestionHeading({
  headingRef,
  title,
  description,
}: {
  headingRef?: RefObject<HTMLHeadingElement | null>;
  title: string;
  description?: ReactNode;
}) {
  return (
    <div>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="text-[30px] leading-[1.08] font-semibold tracking-[-0.035em] text-balance text-white outline-none sm:text-[38px]"
      >
        {title}
      </h1>
      {description && (
        <p className="mt-3 max-w-[500px] text-[14.5px] leading-[1.65] text-white/50">{description}</p>
      )}
    </div>
  );
}

export function SelectionMark({ selected, square = false }: { selected: boolean; square?: boolean }) {
  return (
    <span
      className={cn(
        "grid size-[18px] shrink-0 place-items-center border transition-colors duration-150",
        square ? "rounded-[6px]" : "rounded-full",
        selected
          ? "border-[#C3F432] bg-[#C3F432] text-black"
          : "border-white/20 bg-white/[0.02] text-transparent"
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 12 12" className="size-3" fill="none">
        <path d="M2.5 6.2 4.9 8.6 9.5 3.6" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export function StepFooter({
  onBack,
  backLabel = "Back",
  backAriaLabel,
  onSkip,
  skipLabel = "Skip for now",
  primaryLabel,
  onPrimary,
  primaryType = "button",
  primaryDisabled = false,
  primaryBusy = false,
  primaryIcon,
  hint,
}: {
  onBack?: () => void;
  backLabel?: string;
  backAriaLabel?: string;
  onSkip?: () => void;
  skipLabel?: string;
  primaryLabel?: string;
  onPrimary?: () => void;
  primaryType?: "button" | "submit";
  primaryDisabled?: boolean;
  primaryBusy?: boolean;
  primaryIcon?: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className={footerClass}>
      <div className="flex min-w-0 items-center gap-1">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label={backAriaLabel ?? backLabel}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-white/60 transition-colors duration-150 hover:bg-white/[0.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">{backLabel}</span>
          </button>
        )}
        {onSkip && (
          <button type="button" onClick={onSkip} className={quietButtonClass}>
            {skipLabel}
          </button>
        )}
        {hint}
      </div>

      {primaryLabel && (
        <button
          type={primaryType}
          onClick={onPrimary}
          disabled={primaryDisabled || primaryBusy}
          aria-busy={primaryBusy || undefined}
          className={primaryButtonClass}
        >
          {primaryBusy ? <Spinner className="size-4" /> : primaryIcon}
          {primaryLabel}
          {!primaryBusy && !primaryIcon && <ArrowRight className="size-4" aria-hidden="true" />}
        </button>
      )}
    </div>
  );
}

export function TagInput({
  id,
  label,
  values,
  onChange,
  placeholder,
  max,
  helper,
  suggestions,
}: {
  id: string;
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  max: number;
  helper?: string;
  suggestions?: string[];
}) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const describedBy = helper ? `${id}-helper` : undefined;
  const full = values.length >= max;

  const addValues = (raw: string) => {
    const additions = splitPreferenceText(raw, max);
    if (additions.length === 0) return;
    const next = [...values];
    for (const value of additions) {
      if (next.length >= max) break;
      if (!next.some((item) => item.toLowerCase() === value.toLowerCase())) next.push(value);
    }
    onChange(next);
  };

  const commitDraft = () => {
    if (!draft.trim()) return;
    addValues(draft);
    setDraft("");
  };

  const handleDraftChange = (next: string) => {
    if (!/[,;\n]/.test(next)) {
      setDraft(next);
      return;
    }
    const parts = next.split(/[,;\n]/);
    const tail = parts.pop() ?? "";
    const committed = parts.join(",");
    if (committed.trim()) addValues(committed);
    setDraft(tail.replace(/^ +/, ""));
  };

  const addSuggestion = (value: string) => {
    addValues([draft, value].filter(Boolean).join(","));
    setDraft("");
    inputRef.current?.focus();
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-[13px] font-medium text-white/75">
          {label}
        </label>
        <span className="text-[12px] text-white/35">
          {values.length}/{max}
        </span>
      </div>
      <div
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest("button")) inputRef.current?.focus();
        }}
        className={cn(
          "flex min-h-[48px] w-full cursor-text flex-wrap items-center gap-1.5 rounded-xl border bg-[#121312] px-2.5 py-2 transition-[border-color,box-shadow] duration-150 focus-within:border-[#C3F432]/60 focus-within:ring-2 focus-within:ring-[#C3F432]/15",
          full ? "border-white/[0.08]" : "border-white/[0.1] hover:border-white/[0.18]"
        )}
      >
        {values.map((value) => (
          <span
            key={value}
            className="inline-flex max-w-full items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.05] py-1 pr-1 pl-2.5 text-[12.5px] leading-none text-white/85"
          >
            <span className="truncate">{value}</span>
            <button
              type="button"
              onClick={() => onChange(values.filter((item) => item !== value))}
              aria-label={`Remove ${value}`}
              className="grid size-5 shrink-0 place-items-center rounded-md text-white/40 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          id={id}
          value={draft}
          onChange={(event) => handleDraftChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === ",") {
              event.preventDefault();
              commitDraft();
            } else if (event.key === "Backspace" && draft === "" && values.length > 0) {
              onChange(values.slice(0, -1));
            }
          }}
          onBlur={commitDraft}
          disabled={full}
          placeholder={full ? "Limit reached" : values.length > 0 ? "Add another…" : placeholder}
          aria-describedby={describedBy}
          autoComplete="off"
          spellCheck={false}
          className="h-7 min-w-[110px] flex-1 bg-transparent px-1 text-[14px] text-white outline-none placeholder:text-white/30 disabled:cursor-not-allowed"
        />
      </div>
      {helper && (
        <p id={describedBy} className="mt-2 text-[12px] leading-relaxed text-white/40">
          {helper}
        </p>
      )}
      {suggestions && suggestions.length > 0 && !full && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {suggestions
            .filter((suggestion) => !values.some((value) => value.toLowerCase() === suggestion.toLowerCase()))
            .map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => addSuggestion(suggestion)}
                className="rounded-lg border border-white/[0.08] bg-white/[0.02] px-2.5 py-1 text-[12px] text-white/50 transition-colors duration-150 hover:border-white/[0.16] hover:bg-white/[0.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
              >
                + {suggestion}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
