"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  Building2,
  Check,
  ChevronDown,
  ExternalLink,
  FileText,
  Globe,
  Info,
  Plus,
  RefreshCw,
  Sparkles,
  TriangleAlert,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { Logo, PlatformIcon } from "@/components/app/brand";
import { Spinner } from "@/components/ui/spinner";
import { discardBusinessAction, selectBusinessAction } from "@/app/actions/business";
import { analyzeBusiness, analyzeSteps, type BusinessDetails, type BusinessInput } from "@/lib/analyze-business";
import { normalizeWebsite } from "@/lib/business-schema";
import type { Platform } from "@/lib/social-platforms";
import {
  DEFAULT_TARGETING_PREFERENCES,
  splitPreferenceText,
  targetSignalOptions,
  targetSourceOptions,
  type TargetingPreferences,
} from "@/lib/targeting";
import { cn } from "@/lib/utils";
import { LiveBriefPanel, type ScanStatus } from "@/components/app/onboarding/live-brief";
import {
  QuestionHeading,
  SelectionMark,
  StepFooter,
  TagInput,
  footerClass,
  primaryButtonClass,
  quietButtonClass,
} from "@/components/app/onboarding/controls";
import { QUESTION_IDS, type QuestionId, type WizardStage } from "@/components/app/onboarding/types";

const CUSTOMER_TYPE_OPTIONS = [
  {
    id: "B2B",
    title: "Businesses",
    tag: "B2B",
    description: "Teams and companies buy from you.",
    icon: Building2,
  },
  {
    id: "B2C",
    title: "Consumers",
    tag: "B2C",
    description: "Individual people buy from you.",
    icon: UserRound,
  },
  {
    id: "both",
    title: "Both",
    tag: "B2B and B2C",
    description: "Companies and individuals both buy.",
    icon: Users,
  },
] as const;

const STANDARD_ROLES = [
  "Founder / owner",
  "Marketing & growth",
  "Sales leadership",
  "Product / engineering",
  "Operations",
  "Customer success",
];

const ROLE_OPTIONS = [
  { value: STANDARD_ROLES[0], hint: "Runs the company or signs off" },
  { value: STANDARD_ROLES[1], hint: "Owns demand and pipeline" },
  { value: STANDARD_ROLES[2], hint: "Owns revenue and outreach" },
  { value: STANDARD_ROLES[3], hint: "Owns the product or stack" },
  { value: STANDARD_ROLES[4], hint: "Runs the team and process" },
  { value: STANDARD_ROLES[5], hint: "Owns retention and support" },
];

const COMPANY_SIZE_OPTIONS = [
  { value: "Solo", hint: "One person", dots: 1 },
  { value: "2–10", hint: "Small team", dots: 2 },
  { value: "11–50", hint: "Growing team", dots: 3 },
  { value: "51–200", hint: "Mid-size company", dots: 4 },
  { value: "201–1,000", hint: "Large company", dots: 5 },
  { value: "1,000+", hint: "Enterprise", dots: 6 },
];

const CHAPTERS: { label: string; ids: readonly QuestionId[] }[] = [
  { label: "Your product", ids: ["product"] },
  { label: "Buyers", ids: ["customerType", "roles", "companySize"] },
  { label: "Signals", ids: ["signals", "channels", "focus"] },
];

const INDUSTRY_SUGGESTIONS = ["SaaS", "E-commerce", "Agencies", "Fintech", "Healthcare", "Developers"];
const LOCATION_SUGGESTIONS = ["United States", "United Kingdom", "Europe", "India", "Canada", "Australia"];
const EXCLUDE_SUGGESTIONS = ["Job seekers", "Students", "Free templates"];

const ROLE_LIMIT = 15;

const cardBaseClass =
  "group relative flex w-full rounded-[16px] border text-left transition-[border-color,background-color,box-shadow,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-black active:scale-[0.995]";
const selectedCardClass =
  "border-[#C3F432]/55 bg-[#C3F432]/[0.065] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]";
const idleCardClass =
  "border-white/[0.09] bg-white/[0.02] hover:border-white/[0.18] hover:bg-white/[0.035]";
const fieldClass =
  "h-11 w-full rounded-xl border border-white/[0.1] bg-[#121312] px-3.5 text-[14px] text-white outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-white/30 hover:border-white/[0.18] focus:border-[#C3F432]/60 focus:ring-2 focus:ring-[#C3F432]/15";

function suggestNameFromUrl(normalized: string) {
  try {
    const host = new URL(normalized).hostname.replace(/^www\./i, "");
    const base = host.split(".")[0];
    if (!base || base.length < 2) return "";
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch {
    return "";
  }
}

function displayHost(raw: string) {
  const value = raw.trim();
  if (!value) return "";
  try {
    return new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).hostname.replace(/^www\./i, "");
  } catch {
    return value;
  }
}

function shortUrl(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.pathname === "/" ? parsed.hostname : `${parsed.hostname}${parsed.pathname}`;
  } catch {
    return url;
  }
}

function stageToIndex(stage: WizardStage) {
  const questionIndex = QUESTION_IDS.indexOf(stage as QuestionId);
  if (questionIndex >= 0) return questionIndex;
  return stage === "research" ? QUESTION_IDS.length : QUESTION_IDS.length + 1;
}

function customerTypeLabel(value: TargetingPreferences["customerType"]) {
  if (value === "B2B") return "Businesses (B2B)";
  if (value === "B2C") return "Consumers (B2C)";
  return "Both (B2B and B2C)";
}

function labelForSignal(value: string) {
  return targetSignalOptions.find((option) => option.id === value)?.label ?? value;
}

function labelForSource(value: string) {
  return targetSourceOptions.find((option) => option.id === value)?.label ?? value;
}

function getProgress(stage: WizardStage, website: string) {
  const questionIndex = QUESTION_IDS.indexOf(stage as QuestionId);

  if (questionIndex >= 0) {
    const id = QUESTION_IDS[questionIndex];
    const chapter = CHAPTERS.find((item) => item.ids.includes(id)) ?? CHAPTERS[0];
    const chapterPosition = chapter.ids.indexOf(id) + 1;
    return {
      chapter: chapter.label,
      sub: `${chapterPosition} of ${chapter.ids.length}`,
      right: `Question ${questionIndex + 1} of ${QUESTION_IDS.length}`,
      currentIndex: questionIndex,
      announcement: `${chapter.label}, question ${chapterPosition} of ${chapter.ids.length}.`,
    };
  }

  if (stage === "research") {
    return {
      chapter: "Research",
      sub: displayHost(website),
      right: "Building your brief",
      currentIndex: QUESTION_IDS.length,
      announcement: "Research. Building your buyer brief.",
    };
  }

  return {
    chapter: "Launch",
    sub: "Review",
    right: "Ready when you are",
    currentIndex: QUESTION_IDS.length,
    announcement: "Launch. Review your buyer brief.",
  };
}

export function BusinessOnboardingWizard({
  variant = "page",
  firstName,
  onCancel,
  onComplete,
  onStepChange,
}: {
  variant?: "page" | "dialog";
  firstName?: string;
  onCancel?: () => void;
  onComplete?: (business: BusinessDetails) => void;
  onStepChange?: (step: number) => void;
}) {
  const router = useRouter();
  const prefersReduced = useReducedMotion();

  const [step, setStep] = useState<WizardStage>("product");
  const [direction, setDirection] = useState(1);
  const [name, setName] = useState("");
  const [nameEdited, setNameEdited] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [website, setWebsite] = useState("");
  const [websiteError, setWebsiteError] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [showPitch, setShowPitch] = useState(false);
  const [preferences, setPreferences] = useState<TargetingPreferences>(() => ({
    ...DEFAULT_TARGETING_PREFERENCES,
    buyerRoles: [],
    companySizes: [],
    industries: [],
    locations: [],
    excludeTerms: [],
  }));
  const [resolved, setResolved] = useState<Set<QuestionId>>(() => new Set<QuestionId>());
  const [roleComposerOpen, setRoleComposerOpen] = useState(false);
  const [roleDraft, setRoleDraft] = useState("");
  const [moreFocusOpen, setMoreFocusOpen] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);
  const [analysisInput, setAnalysisInput] = useState<BusinessInput | null>(null);
  const [details, setDetails] = useState<BusinessDetails | null>(null);
  const [scanStatus, setScanStatus] = useState<ScanStatus | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const unconfirmedIdRef = useRef<string | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const hasMountedRef = useRef(false);
  const [confirming, startConfirm] = useTransition();

  useEffect(() => {
    unconfirmedIdRef.current = details?.id ?? null;
  }, [details]);

  useEffect(() => {
    return () => {
      if (unconfirmedIdRef.current) void discardBusinessAction(unconfirmedIdRef.current);
      if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
    };
  }, []);

  // Move focus to each new question heading. The website step focuses its input instead.
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (step === "product") return;
    const timer = window.setTimeout(
      () => headingRef.current?.focus({ preventScroll: true }),
      prefersReduced ? 40 : 190
    );
    return () => window.clearTimeout(timer);
  }, [step, prefersReduced]);

  const updateStage = useCallback(
    (next: WizardStage, dir: 1 | -1) => {
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
      setBriefOpen(false);
      setDirection(dir);
      setStep(next);
      onStepChange?.(stageToIndex(next));
    },
    [onStepChange]
  );

  const markResolved = useCallback((id: QuestionId) => {
    setResolved((current) => {
      if (current.has(id)) return current;
      const next = new Set(current);
      next.add(id);
      return next;
    });
  }, []);

  const goBackFrom = (id: QuestionId) => {
    const index = QUESTION_IDS.indexOf(id);
    if (index > 0) updateStage(QUESTION_IDS[index - 1], -1);
  };

  const handleWebsiteChange = (next: string) => {
    setWebsite(next);
    if (websiteError) setWebsiteError(null);
    if (!nameEdited) {
      const normalized = normalizeWebsite(next);
      const suggested = normalized ? suggestNameFromUrl(normalized) : "";
      setName(suggested);
      if (nameError) setNameError(null);
    }
  };

  const handleWebsiteBlur = () => {
    if (!website.trim()) return;
    const normalized = normalizeWebsite(website);
    if (!normalized) {
      setWebsiteError("Enter a website like acme.com.");
      return;
    }
    setWebsite(normalized);
    setWebsiteError(null);
    if (!nameEdited) {
      const suggested = suggestNameFromUrl(normalized);
      if (suggested) setName(suggested);
    }
  };

  const handleNameChange = (next: string) => {
    setNameEdited(true);
    setName(next);
    if (nameError) setNameError(null);
  };

  const handleProductSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = normalizeWebsite(website);
    if (!normalized) {
      setWebsiteError("Enter a website like acme.com.");
      return;
    }
    if (!name.trim()) {
      setNameError("Add a workspace name.");
      return;
    }
    setWebsite(normalized);
    setWebsiteError(null);
    markResolved("product");
    updateStage("customerType", 1);
  };

  const chooseCustomerType = (customerType: TargetingPreferences["customerType"]) => {
    setPreferences((current) => ({ ...current, customerType }));
    markResolved("customerType");
    if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
    advanceTimerRef.current = window.setTimeout(
      () => {
        advanceTimerRef.current = null;
        updateStage("roles", 1);
      },
      prefersReduced ? 80 : 220
    );
  };

  const addCustomRoles = (raw: string) => {
    const additions = splitPreferenceText(raw, ROLE_LIMIT);
    if (additions.length === 0) return;
    setPreferences((current) => {
      const next = [...current.buyerRoles];
      for (const value of additions) {
        if (next.length >= ROLE_LIMIT) break;
        if (!next.some((role) => role.toLowerCase() === value.toLowerCase())) next.push(value);
      }
      return { ...current, buyerRoles: next };
    });
  };

  const commitRoleDraft = () => {
    if (!roleDraft.trim()) return;
    addCustomRoles(roleDraft);
    setRoleDraft("");
  };

  const handleRoleDraftChange = (next: string) => {
    if (!/[,;\n]/.test(next)) {
      setRoleDraft(next);
      return;
    }
    const parts = next.split(/[,;\n]/);
    const tail = parts.pop() ?? "";
    const committed = parts.join(",");
    if (committed.trim()) addCustomRoles(committed);
    setRoleDraft(tail.replace(/^ +/, ""));
  };

  const removeRole = (value: string) => {
    setPreferences((current) => ({
      ...current,
      buyerRoles: current.buyerRoles.filter((role) => role !== value),
    }));
  };

  const toggle = (
    key: "buyerRoles" | "companySizes" | "signals" | "sources",
    value: string
  ) => {
    setPreferences((current) => {
      if (key === "buyerRoles") {
        const values = current.buyerRoles;
        if (values.includes(value)) {
          return { ...current, buyerRoles: values.filter((item) => item !== value) };
        }
        if (values.length >= ROLE_LIMIT) return current;
        return { ...current, buyerRoles: [...values, value] };
      }

      if (key === "companySizes") {
        const values = current.companySizes;
        if (values.includes(value)) {
          return { ...current, companySizes: values.filter((item) => item !== value) };
        }
        if (values.length >= 8) return current;
        return { ...current, companySizes: [...values, value] };
      }

      if (key === "signals") {
        const values = current.signals;
        const typed = value as (typeof current.signals)[number];
        if (values.includes(typed)) {
          if (values.length === 1) return current;
          return { ...current, signals: values.filter((item) => item !== typed) };
        }
        return { ...current, signals: [...values, typed] };
      }

      const values = current.sources;
      const typed = value as (typeof current.sources)[number];
      if (values.includes(typed)) {
        if (values.length === 1) return current;
        return { ...current, sources: values.filter((item) => item !== typed) };
      }
      return { ...current, sources: [...values, typed] };
    });
  };

  const selectAllSources = () => {
    setPreferences((current) => ({ ...current, sources: [...DEFAULT_TARGETING_PREFERENCES.sources] }));
  };

  const startAnalysis = () => {
    const normalized = normalizeWebsite(website);
    if (!name.trim() || !normalized) return;
    setWebsite(normalized);
    setAnalysisInput({
      name: name.trim(),
      website: normalized,
      description: description.trim(),
      targetingPreferences: preferences,
    });
    setScanStatus(null);
    markResolved("focus");
    updateStage("research", 1);
  };

  const advanceFrom = (id: QuestionId) => {
    if (id === "focus") {
      startAnalysis();
      return;
    }
    markResolved(id);
    const index = QUESTION_IDS.indexOf(id);
    updateStage(QUESTION_IDS[index + 1], 1);
  };

  const handleRolesPrimary = () => {
    commitRoleDraft();
    advanceFrom("roles");
  };

  const handleScanDone = useCallback(
    (result: BusinessDetails) => {
      setDetails(result);
      updateStage("review", 1);
    },
    [updateStage]
  );

  const handleEditFromReview = (target: QuestionId) => {
    if (confirming || !details) return;
    void discardBusinessAction(details.id);
    setDetails(null);
    setAnalysisInput(null);
    setConfirmError(null);
    updateStage(target, -1);
  };

  const handleBackFromReview = () => {
    if (confirming) return;
    if (details) void discardBusinessAction(details.id);
    setDetails(null);
    setAnalysisInput(null);
    setConfirmError(null);
    updateStage("focus", -1);
  };

  const handleConfirm = () => {
    if (!details || confirming) return;
    const business = details;
    setConfirmError(null);
    startConfirm(async () => {
      try {
        const result = await selectBusinessAction(business.id);
        if (result && "error" in result) {
          setConfirmError(result.error ?? "Could not launch this workspace. Try again.");
          return;
        }
        unconfirmedIdRef.current = null;
        setDetails(null);
        onComplete?.(business);
        router.refresh();
      } catch {
        setConfirmError("Could not launch this workspace. Check your connection and try again.");
      }
    });
  };

  const progress = getProgress(step, website);
  const activeQuestionIndex = QUESTION_IDS.indexOf(step as QuestionId);
  const briefIndex = activeQuestionIndex >= 0 ? activeQuestionIndex : QUESTION_IDS.length;
  const briefStage: "question" | "research" | "review" =
    step === "research" ? "research" : step === "review" ? "review" : "question";
  const customRoles = preferences.buyerRoles.filter((role) => !STANDARD_ROLES.includes(role));
  const isReview = step === "review";
  const isPage = variant === "page";
  const pageSplit = isPage && !isReview;
  const answeredCount = QUESTION_IDS.filter((id) => resolved.has(id)).length;

  const stepVariants = {
    enter: (dir: number) => ({ opacity: 0, x: prefersReduced ? 0 : dir * 10 }),
    center: { opacity: 1, x: 0 },
    exit: (dir: number) => ({ opacity: 0, x: prefersReduced ? 0 : dir * -8 }),
  };

  const briefPanel = (
    <LiveBriefPanel
      name={name}
      website={website}
      preferences={preferences}
      activeIndex={briefIndex}
      stage={briefStage}
      resolved={resolved}
      scan={scanStatus}
    />
  );

  return (
    <div className={cn("bg-black text-white", isPage ? "fixed inset-0 z-[60]" : "min-h-0 flex-1")}>
      <div
        className={cn(
          "flex h-full min-h-0 flex-col overflow-hidden",
          pageSplit &&
            "lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-[auto_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_350px]"
        )}
      >
        <div className="sr-only" role="status" aria-live="polite">
          {progress.announcement}
        </div>

        <header className={cn("shrink-0", pageSplit && "lg:col-start-1 lg:row-start-1")}>
          <div
            className={cn(
              "mx-auto flex w-full items-center justify-between gap-3 px-6 pt-5 pb-1 sm:px-8 lg:px-10 lg:pt-7",
              isPage ? "max-w-none" : "max-w-[1240px]"
            )}
          >
            <Logo className="origin-left scale-[0.96]" />
            <div className="flex items-center gap-1.5">
              {!isReview && (
                <button
                  type="button"
                  onClick={() => setBriefOpen((open) => !open)}
                  aria-expanded={briefOpen}
                  aria-controls="mobile-brief"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 text-[12.5px] font-medium text-white/65 transition-colors hover:border-white/[0.18] hover:bg-white/[0.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50 lg:hidden"
                >
                  Brief{answeredCount > 0 ? ` · ${answeredCount}` : ""}
                  <ChevronDown
                    className={cn("size-3.5 transition-transform duration-200", briefOpen && "rotate-180")}
                    aria-hidden="true"
                  />
                </button>
              )}
              {variant === "dialog" && onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  aria-label="Close onboarding"
                  className="grid size-9 place-items-center rounded-lg text-white/45 transition-colors hover:bg-white/[0.05] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </header>

        {briefOpen && !isReview && (
          <div id="mobile-brief" className="shrink-0 border-b border-white/[0.08] bg-[#070807] lg:hidden">
            <div className="max-h-[46dvh] overflow-y-auto">{briefPanel}</div>
          </div>
        )}

        <div
          className={cn(
            "mx-auto flex min-h-0 w-full flex-1 flex-col",
            pageSplit
              ? "lg:contents"
              : cn(
                  "lg:grid",
                  isPage ? "max-w-none" : "max-w-[1240px]",
                  isReview
                    ? "lg:grid-cols-1"
                    : "lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_350px]"
                )
          )}
        >
          <section
            aria-label={step === "review" ? "Review your buyer brief" : step === "research" ? "Research progress" : "Onboarding questions"}
            className={cn(
              "flex min-h-0 flex-1 flex-col overflow-y-auto",
              pageSplit && "lg:col-start-1 lg:row-start-2"
            )}
          >
            <div
              className={cn(
                "flex min-h-full flex-1 flex-col px-6 pt-6 sm:px-8 lg:px-10 lg:pt-7",
                isPage && (isReview ? "mx-auto w-full max-w-[1160px]" : "mx-auto w-full max-w-[680px]")
              )}
            >
              <div className="shrink-0">
                <div className="flex items-center justify-between gap-4">
                  <p className="text-[12.5px] leading-none text-white/50">
                    <span className="font-medium text-[#C3F432]">{progress.chapter}</span>
                    {progress.sub && (
                      <>
                        <span className="mx-1.5 text-white/20" aria-hidden="true">
                          ·
                        </span>
                        <span className="inline-block max-w-[160px] truncate align-bottom sm:max-w-none">
                          {progress.sub}
                        </span>
                      </>
                    )}
                  </p>
                  <p className="shrink-0 text-[12px] leading-none text-white/40">{progress.right}</p>
                </div>
                <div
                  className="mt-3.5 flex items-center gap-2"
                  role="progressbar"
                  aria-label="Onboarding progress"
                  aria-valuemin={1}
                  aria-valuemax={QUESTION_IDS.length}
                  aria-valuenow={Math.min(progress.currentIndex + 1, QUESTION_IDS.length)}
                  aria-valuetext={progress.announcement}
                >
                  {CHAPTERS.map((chapter) => (
                    <div key={chapter.label} className="flex items-center gap-1">
                      {chapter.ids.map((id) => {
                        const index = QUESTION_IDS.indexOf(id);
                        const active = index === progress.currentIndex;
                        const done = index < progress.currentIndex;
                        return (
                          <span
                            key={id}
                            className={cn(
                              "h-1 rounded-full transition-all duration-300",
                              active ? "w-8 bg-[#C3F432]" : done ? "w-5 bg-[#C3F432]/45" : "w-5 bg-white/10"
                            )}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>

              <div
                className={cn(
                  "flex flex-1 flex-col py-7 sm:py-8",
                  isReview ? "justify-start" : "justify-center"
                )}
              >
                <AnimatePresence mode="wait" initial={false} custom={direction}>
                  <motion.div
                    key={step}
                    custom={direction}
                    variants={stepVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: prefersReduced ? 0.01 : 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className={cn("w-full", isReview ? "max-w-[1080px]" : "max-w-[600px]")}
                  >
                    {step === "product" && (
                      <form onSubmit={handleProductSubmit} noValidate>
                        <QuestionHeading
                          headingRef={headingRef}
                          title={firstName ? `What are you promoting, ${firstName}?` : "What are you promoting?"}
                          description="Start with your website. Flowmuse reads it to learn what you sell and who needs it."
                        />

                        <div className="mt-8 space-y-5">
                          <div>
                            <label htmlFor="onboard-website" className="text-[13px] font-medium text-white/75">
                              Website
                            </label>
                            <div className="relative mt-2">
                              <Globe
                                className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-white/35"
                                aria-hidden="true"
                              />
                              <input
                                id="onboard-website"
                                type="text"
                                inputMode="url"
                                autoComplete="url"
                                autoCapitalize="none"
                                spellCheck={false}
                                value={website}
                                onChange={(event) => handleWebsiteChange(event.target.value)}
                                onBlur={handleWebsiteBlur}
                                placeholder="yourcompany.com"
                                autoFocus
                                maxLength={2048}
                                aria-invalid={websiteError ? true : undefined}
                                aria-describedby={websiteError ? "onboard-website-error" : undefined}
                                className={cn(
                                  fieldClass,
                                  "h-[52px] pl-11 text-[15px]",
                                  websiteError &&
                                    "border-red-400/60 hover:border-red-400/60 focus:border-red-400/70 focus:ring-red-400/15"
                                )}
                              />
                            </div>
                            {websiteError && (
                              <p
                                id="onboard-website-error"
                                role="alert"
                                className="mt-2 text-[12.5px] leading-snug text-red-300"
                              >
                                {websiteError}
                              </p>
                            )}
                          </div>

                          <div className="rounded-[16px] border border-white/[0.08] bg-white/[0.02] px-4 py-3.5">
                            <label htmlFor="onboard-name" className="text-[12px] text-white/45">
                              Workspace name
                            </label>
                            <div className="mt-2 flex items-center gap-3">
                              <span
                                className="grid size-8 shrink-0 place-items-center rounded-[10px] border border-white/[0.08] bg-white/[0.03] text-white/55"
                                aria-hidden="true"
                              >
                                {name.trim() ? (
                                  <span className="text-[13px] font-semibold text-white/80">
                                    {name.trim().charAt(0).toUpperCase()}
                                  </span>
                                ) : (
                                  <Building2 className="size-4" />
                                )}
                              </span>
                              <input
                                id="onboard-name"
                                value={name}
                                onChange={(event) => handleNameChange(event.target.value)}
                                placeholder="Acme"
                                autoComplete="organization"
                                maxLength={120}
                                aria-invalid={nameError ? true : undefined}
                                aria-describedby={nameError ? "onboard-name-error" : "onboard-name-hint"}
                                className="min-w-0 flex-1 bg-transparent text-[15px] font-medium text-white outline-none placeholder:text-white/25"
                              />
                            </div>
                            {nameError ? (
                              <p
                                id="onboard-name-error"
                                role="alert"
                                className="mt-2 text-[12.5px] leading-snug text-red-300"
                              >
                                {nameError}
                              </p>
                            ) : (
                              <p id="onboard-name-hint" className="mt-2 text-[12px] leading-relaxed text-white/40">
                                Filled from your website. Change it if you like.
                              </p>
                            )}
                          </div>

                          {showPitch ? (
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <label
                                  htmlFor="onboard-description"
                                  className="text-[13px] font-medium text-white/75"
                                >
                                  One-line pitch
                                </label>
                                <button
                                  type="button"
                                  onClick={() => setShowPitch(false)}
                                  className={cn(quietButtonClass, "h-7 px-1.5 text-[12px]")}
                                >
                                  Hide
                                </button>
                              </div>
                              <textarea
                                id="onboard-description"
                                value={description}
                                onChange={(event) => setDescription(event.target.value)}
                                placeholder="What do you sell, and what problem does it solve?"
                                rows={2}
                                maxLength={2000}
                                autoFocus
                                className="mt-2 min-h-[84px] w-full resize-none rounded-xl border border-white/[0.1] bg-[#121312] px-4 py-3 text-[14px] leading-relaxed text-white outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-white/30 hover:border-white/[0.18] focus:border-[#C3F432]/60 focus:ring-2 focus:ring-[#C3F432]/15"
                              />
                              <p className="mt-2 text-[12px] leading-relaxed text-white/40">
                                Optional. Helpful if your site has little public text.
                              </p>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setShowPitch(true)}
                              className={cn(quietButtonClass, "-ml-2.5")}
                            >
                              <Plus className="size-4" aria-hidden="true" />
                              Add a one-line pitch
                            </button>
                          )}
                        </div>

                        <StepFooter
                          primaryType="submit"
                          primaryLabel="Continue"
                          primaryDisabled={!website.trim() || !name.trim()}
                        />
                      </form>
                    )}

                    {step === "customerType" && (
                      <div>
                        <QuestionHeading
                          headingRef={headingRef}
                          title={`Who buys from ${name.trim() || "you"}?`}
                          description="This shapes the buyer profile and the conversations Flowmuse looks for."
                        />

                        <div className="mt-8 grid gap-2.5 sm:grid-cols-3" role="group" aria-label="Customer type">
                          {CUSTOMER_TYPE_OPTIONS.map((option) => {
                            const Icon = option.icon;
                            const active = resolved.has("customerType") && preferences.customerType === option.id;
                            return (
                              <button
                                key={option.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => chooseCustomerType(option.id)}
                                className={cn(
                                  cardBaseClass,
                                  "min-h-[132px] flex-col justify-between p-4",
                                  active ? selectedCardClass : idleCardClass
                                )}
                              >
                                <span className="flex w-full items-start justify-between gap-2">
                                  <span
                                    className={cn(
                                      "grid size-9 place-items-center rounded-[10px] border transition-colors duration-150",
                                      active
                                        ? "border-[#C3F432]/25 bg-[#C3F432]/[0.08] text-[#C3F432]"
                                        : "border-white/[0.08] bg-white/[0.03] text-white/50"
                                    )}
                                  >
                                    <Icon className="size-[18px]" strokeWidth={1.7} aria-hidden="true" />
                                  </span>
                                  <SelectionMark selected={active} />
                                </span>
                                <span className="mt-4 block">
                                  <span className="block text-[15px] font-medium text-white">{option.title}</span>
                                  <span className="mt-0.5 block text-[12px] text-white/45">{option.tag}</span>
                                  <span className="mt-1.5 block text-[12.5px] leading-snug text-white/50">
                                    {option.description}
                                  </span>
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <StepFooter
                          onBack={() => updateStage("product", -1)}
                          hint={
                            <span className="hidden text-[12px] text-white/35 sm:inline">
                              Moves on after you choose
                            </span>
                          }
                        />
                      </div>
                    )}

                    {step === "roles" && (
                      <div>
                        <QuestionHeading
                          headingRef={headingRef}
                          title="Who feels the pain most?"
                          description="Pick every role that can start a search or approve a purchase."
                        />

                        <div className="mt-8">
                          <div className="mb-2.5 flex items-center justify-between gap-2">
                            <p className="text-[13px] font-medium text-white/75">Buyer roles</p>
                            <p className="text-[12px] text-white/35">Choose all that apply</p>
                          </div>

                          <div className="grid gap-2.5 sm:grid-cols-2" role="group" aria-label="Buyer roles">
                            {ROLE_OPTIONS.map((role) => {
                              const active = preferences.buyerRoles.includes(role.value);
                              const atLimit = !active && preferences.buyerRoles.length >= ROLE_LIMIT;
                              return (
                                <button
                                  key={role.value}
                                  type="button"
                                  aria-pressed={active}
                                  disabled={atLimit}
                                  onClick={() => toggle("buyerRoles", role.value)}
                                  className={cn(
                                    cardBaseClass,
                                    "min-h-[70px] items-start gap-3 p-3.5",
                                    active ? selectedCardClass : idleCardClass,
                                    atLimit &&
                                      "cursor-not-allowed opacity-45 hover:border-white/[0.09] hover:bg-white/[0.02]"
                                  )}
                                >
                                  <SelectionMark selected={active} square />
                                  <span className="min-w-0 flex-1">
                                    <span className="block text-[14px] font-medium text-white">{role.value}</span>
                                    <span className="mt-0.5 block text-[12px] leading-snug text-white/45">
                                      {role.hint}
                                    </span>
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          {customRoles.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Custom buyer roles">
                              {customRoles.map((role) => (
                                <span
                                  key={role}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#C3F432]/25 bg-[#C3F432]/[0.06] py-1 pr-1 pl-2.5 text-[12.5px] text-white/85"
                                >
                                  {role}
                                  <button
                                    type="button"
                                    onClick={() => removeRole(role)}
                                    aria-label={`Remove ${role}`}
                                    className="grid size-5 place-items-center rounded-md text-white/45 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
                                  >
                                    <X className="size-3" aria-hidden="true" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="mt-3.5">
                            {roleComposerOpen ? (
                              <div className="flex items-center gap-2">
                                <input
                                  id="onboard-custom-role"
                                  value={roleDraft}
                                  onChange={(event) => handleRoleDraftChange(event.target.value)}
                                  onBlur={commitRoleDraft}
                                  onKeyDown={(event) => {
                                    if (event.key === "Enter") {
                                      event.preventDefault();
                                      commitRoleDraft();
                                    } else if (event.key === "Escape") {
                                      setRoleComposerOpen(false);
                                    }
                                  }}
                                  placeholder="Role title"
                                  aria-label="Custom buyer role"
                                  maxLength={240}
                                  autoFocus
                                  autoComplete="off"
                                  className={cn(fieldClass, "min-w-0 flex-1")}
                                />
                                <button
                                  type="button"
                                  onClick={commitRoleDraft}
                                  disabled={!roleDraft.trim()}
                                  className="h-11 shrink-0 rounded-xl border border-white/[0.1] bg-white/[0.03] px-4 text-[13px] font-medium text-white/80 transition-colors hover:border-white/[0.18] hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50 disabled:pointer-events-none disabled:opacity-35"
                                >
                                  Add
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setRoleComposerOpen(true)}
                                disabled={preferences.buyerRoles.length >= ROLE_LIMIT}
                                className={cn(quietButtonClass, "-ml-2.5")}
                              >
                                <Plus className="size-4" aria-hidden="true" />
                                Add another role
                              </button>
                            )}
                          </div>
                        </div>

                        <StepFooter
                          onBack={() => goBackFrom("roles")}
                          onSkip={() => advanceFrom("roles")}
                          primaryLabel="Continue"
                          onPrimary={handleRolesPrimary}
                        />
                      </div>
                    )}

                    {step === "companySize" && (
                      <div>
                        <QuestionHeading
                          headingRef={headingRef}
                          title="How big are their teams?"
                          description="Choose every size that fits. Leave it blank to keep it open."
                        />

                        <div className="mt-8 grid gap-2.5 sm:grid-cols-2" role="group" aria-label="Company size">
                          {COMPANY_SIZE_OPTIONS.map((option) => {
                            const active = preferences.companySizes.includes(option.value);
                            return (
                              <button
                                key={option.value}
                                type="button"
                                aria-pressed={active}
                                onClick={() => toggle("companySizes", option.value)}
                                className={cn(
                                  cardBaseClass,
                                  "items-center gap-3 p-3.5",
                                  active ? selectedCardClass : idleCardClass
                                )}
                              >
                                <SelectionMark selected={active} square />
                                <span className="min-w-0 flex-1">
                                  <span className="block text-[14px] font-medium text-white">{option.value}</span>
                                  <span className="mt-0.5 block text-[12px] text-white/45">{option.hint}</span>
                                </span>
                                <SizeGlyph count={option.dots} active={active} />
                              </button>
                            );
                          })}
                        </div>

                        <StepFooter
                          onBack={() => goBackFrom("companySize")}
                          onSkip={() => advanceFrom("companySize")}
                          primaryLabel="Continue"
                          onPrimary={() => advanceFrom("companySize")}
                        />
                      </div>
                    )}

                    {step === "signals" && (
                      <div>
                        <QuestionHeading
                          headingRef={headingRef}
                          title="What are they saying when they need you?"
                          description="Pick the buying moments Flowmuse should catch. These are the words people use before they start looking for a tool."
                        />

                        <div className="mt-8">
                          <div className="mb-2.5 flex items-center justify-between gap-2">
                            <p className="text-[13px] font-medium text-white/75">Buying signals</p>
                            <p className="text-[12px] text-white/35">
                              {preferences.signals.length} of {targetSignalOptions.length} selected
                            </p>
                          </div>

                          <div className="grid gap-2.5 sm:grid-cols-2" role="group" aria-label="Buying signals">
                            {targetSignalOptions.map((option) => {
                              const active = preferences.signals.includes(option.id);
                              const isLast = active && preferences.signals.length === 1;
                              return (
                                <button
                                  key={option.id}
                                  type="button"
                                  aria-pressed={active}
                                  aria-disabled={isLast || undefined}
                                  title={isLast ? "Keep at least one buying signal on." : undefined}
                                  onClick={() => toggle("signals", option.id)}
                                  className={cn(
                                    cardBaseClass,
                                    "items-start gap-3 p-3.5 sm:last:col-span-2",
                                    active ? selectedCardClass : idleCardClass
                                  )}
                                >
                                  <SelectionMark selected={active} square />
                                  <span className="min-w-0 flex-1">
                                    <span className="block text-[14px] font-medium text-white">{option.label}</span>
                                    <span className="mt-1 block text-[12.5px] leading-relaxed text-white/45">
                                      {option.detail}
                                    </span>
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                          <p className="mt-3 text-[12px] leading-relaxed text-white/40">
                            Keep at least one on so Flowmuse knows what to look for.
                          </p>
                        </div>

                        <StepFooter
                          onBack={() => goBackFrom("signals")}
                          primaryLabel="Continue"
                          onPrimary={() => advanceFrom("signals")}
                        />
                      </div>
                    )}

                    {step === "channels" && (
                      <div>
                        <QuestionHeading
                          headingRef={headingRef}
                          title="Where should we listen?"
                          description="All public channels are on. Turn off any you don't want Flowmuse to search."
                        />

                        <div className="mt-8">
                          <div className="mb-2.5 flex items-center justify-between gap-3">
                            <p className="text-[13px] font-medium text-white/75">
                              Channels{" "}
                              <span className="ml-1 font-normal text-white/40">
                                {preferences.sources.length} of {targetSourceOptions.length} on
                              </span>
                            </p>
                            {preferences.sources.length < targetSourceOptions.length && (
                              <button
                                type="button"
                                onClick={selectAllSources}
                                className="rounded-lg px-2 py-1 text-[12.5px] font-medium text-[#C3F432] transition-colors hover:text-[#d3f95c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
                              >
                                Turn all on
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3" role="group" aria-label="Channels">
                            {targetSourceOptions.map((option) => {
                              const active = preferences.sources.includes(option.id);
                              const isLast = active && preferences.sources.length === 1;
                              return (
                                <button
                                  key={option.id}
                                  type="button"
                                  aria-pressed={active}
                                  aria-disabled={isLast || undefined}
                                  title={isLast ? "Keep at least one channel on." : undefined}
                                  onClick={() => toggle("sources", option.id)}
                                  className={cn(
                                    "flex min-h-[54px] w-full items-center gap-2 rounded-[14px] border px-2.5 py-2.5 text-left transition-[border-color,background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-black active:scale-[0.995]",
                                    active
                                      ? "border-[#C3F432]/40 bg-[#C3F432]/[0.05] hover:border-[#C3F432]/55"
                                      : "border-white/[0.09] bg-white/[0.02] hover:border-white/[0.18] hover:bg-white/[0.035]"
                                  )}
                                >
                                  <PlatformIcon platform={option.id as Platform} size="sm" />
                                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-white/90">
                                    {option.label}
                                  </span>
                                  <span
                                    className={cn(
                                      "grid size-4 shrink-0 place-items-center rounded-full border transition-colors duration-150",
                                      active
                                        ? "border-[#C3F432] bg-[#C3F432] text-black"
                                        : "border-white/20 text-transparent"
                                    )}
                                    aria-hidden="true"
                                  >
                                    <Check className="size-2.5" strokeWidth={3} />
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                          <p className="mt-3 text-[12px] leading-relaxed text-white/40">
                            Keep at least one channel on. Only public posts and pages are searched.
                          </p>
                        </div>

                        <StepFooter
                          onBack={() => goBackFrom("channels")}
                          primaryLabel="Continue"
                          onPrimary={() => advanceFrom("channels")}
                        />
                      </div>
                    )}

                    {step === "focus" && (
                      <div>
                        <QuestionHeading
                          headingRef={headingRef}
                          title="Anywhere we should focus?"
                          description="Optional. Add markets or topics to narrow the search. You can skip this and Flowmuse will keep the search open."
                        />

                        <div className="mt-8 space-y-5">
                          <TagInput
                            id="onboard-industries"
                            label="Industries"
                            values={preferences.industries}
                            onChange={(industries) => setPreferences((current) => ({ ...current, industries }))}
                            placeholder="SaaS, fintech, healthcare"
                            max={12}
                            suggestions={INDUSTRY_SUGGESTIONS}
                          />
                          <TagInput
                            id="onboard-locations"
                            label="Locations"
                            values={preferences.locations}
                            onChange={(locations) => setPreferences((current) => ({ ...current, locations }))}
                            placeholder="United States, UK, remote"
                            max={12}
                            suggestions={LOCATION_SUGGESTIONS}
                          />

                          <div>
                            <button
                              type="button"
                              onClick={() => setMoreFocusOpen((open) => !open)}
                              aria-expanded={moreFocusOpen}
                              aria-controls="onboard-more-focus"
                              className={cn(quietButtonClass, "-ml-2.5")}
                            >
                              {moreFocusOpen ? "Fewer options" : "Add topics to avoid"}
                              <ChevronDown
                                className={cn(
                                  "size-4 transition-transform duration-200",
                                  moreFocusOpen && "rotate-180"
                                )}
                                aria-hidden="true"
                              />
                            </button>
                            {moreFocusOpen && (
                              <div id="onboard-more-focus" className="mt-3.5">
                                <TagInput
                                  id="onboard-exclude"
                                  label="Topics to avoid"
                                  values={preferences.excludeTerms}
                                  onChange={(excludeTerms) =>
                                    setPreferences((current) => ({ ...current, excludeTerms }))
                                  }
                                  placeholder="job seekers, free templates"
                                  max={20}
                                  helper="Flowmuse will skip posts that mention these topics."
                                  suggestions={EXCLUDE_SUGGESTIONS}
                                />
                              </div>
                            )}
                          </div>
                        </div>

                        <StepFooter
                          onBack={() => goBackFrom("focus")}
                          onSkip={startAnalysis}
                          primaryLabel="Build my brief"
                          onPrimary={startAnalysis}
                          primaryIcon={<Sparkles className="size-4" aria-hidden="true" />}
                        />
                      </div>
                    )}

                    {step === "research" && analysisInput && (
                      <ScanningStep
                        input={analysisInput}
                        headingRef={headingRef}
                        onDone={handleScanDone}
                        onBack={() => updateStage("focus", -1)}
                        onCancel={onCancel}
                        onStatus={setScanStatus}
                      />
                    )}

                    {step === "review" && details && (
                      <ReviewStep
                        details={details}
                        headingRef={headingRef}
                        variant={variant}
                        confirming={confirming}
                        error={confirmError}
                        onBack={handleBackFromReview}
                        onEdit={handleEditFromReview}
                        onConfirm={handleConfirm}
                      />
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </section>

          {!isReview && (
            <aside
              aria-label="Live buyer brief"
              className={cn(
                "hidden min-h-0 flex-col overflow-y-auto border-l border-white/[0.07] bg-[#070807] lg:flex",
                pageSplit && "lg:col-start-2 lg:row-span-2 lg:row-start-1"
              )}
            >
              {briefPanel}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}

function SizeGlyph({ count, active }: { count: number; active: boolean }) {
  return (
    <span className="hidden shrink-0 items-end gap-[3px] sm:flex" aria-hidden="true">
      {Array.from({ length: 6 }, (_, index) => (
        <span
          key={index}
          className={cn(
            "w-[3px] rounded-full transition-colors duration-150",
            index >= count ? "bg-white/[0.07]" : active ? "bg-[#C3F432]" : "bg-white/20"
          )}
          style={{ height: `${8 + index * 2}px` }}
        />
      ))}
    </span>
  );
}

/* ---------- Research step ---------- */

function ScanningStep({
  input,
  headingRef,
  onDone,
  onBack,
  onCancel,
  onStatus,
}: {
  input: BusinessInput;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onDone: (details: BusinessDetails) => void;
  onBack: () => void;
  onCancel?: () => void;
  onStatus?: (status: ScanStatus) => void;
}) {
  const [current, setCurrent] = useState(0);
  const [activity, setActivity] = useState("Starting the research agent…");
  const [pagesRead, setPagesRead] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const onDoneRef = useRef(onDone);

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const controller = new AbortController();

    const timer = setTimeout(() => {
      setCurrent(0);
      setPagesRead(0);
      setError(null);
      setActivity("Starting the research agent…");
      analyzeBusiness(input, {
        signal: controller.signal,
        onEvent: (event) => {
          if (event.event === "step") {
            setCurrent((value) => Math.max(value, event.data.index));
            if (event.data.detail) {
              setActivity(
                event.data.url ? `${event.data.detail} · ${shortUrl(event.data.url)}` : event.data.detail
              );
            }
          } else if (event.event === "page_crawled") {
            if (event.data.ok) setPagesRead((value) => value + 1);
            setActivity(
              event.data.ok
                ? `Read ${event.data.title || shortUrl(event.data.url)}`
                : `Skipped ${shortUrl(event.data.url)} — ${event.data.error ?? "failed"}`
            );
          }
        },
      })
        .then((result) => {
          if (controller.signal.aborted) return;
          setCurrent(analyzeSteps.length);
          onDoneRef.current(result);
        })
        .catch((reason: Error) => {
          if (!controller.signal.aborted) setError(reason.message || "Something went wrong.");
        });
    }, 0);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [input, attempt]);

  const percent = Math.round((Math.min(current, analyzeSteps.length) / analyzeSteps.length) * 100);
  const reportedPercent = error ? 0 : percent;

  useEffect(() => {
    onStatus?.({ percent: reportedPercent, activity, pagesRead, error });
  }, [reportedPercent, activity, pagesRead, error, onStatus]);

  return (
    <div>
      <QuestionHeading
        headingRef={headingRef}
        title="Building your buyer brief"
        description={
          <>
            Reading <span className="text-white/75">{shortUrl(input.website)}</span> for {input.name}. Flowmuse
            maps your audience, pain points, and search phrases.
          </>
        }
      />

      {error ? (
        <div
          className="mt-7 flex items-start gap-3 rounded-[16px] border border-red-400/20 bg-red-400/[0.06] p-4"
          role="alert"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-red-300" aria-hidden="true" />
          <div>
            <p className="text-[13.5px] font-medium text-red-100">Research paused</p>
            <p className="mt-1 text-[13px] leading-relaxed text-red-200/80">{error}</p>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-7">
            <div className="flex items-center justify-between gap-3 text-[12px]">
              <span className="text-white/40">
                {pagesRead > 0
                  ? `${pagesRead} page${pagesRead === 1 ? "" : "s"} read`
                  : "Starting research"}
              </span>
              <span className="font-medium tabular-nums text-white/65">{percent}%</span>
            </div>
            <div
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.07]"
              role="progressbar"
              aria-label="Research progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <div
                className="h-full rounded-full bg-[#C3F432] transition-[width] duration-500 ease-out"
                style={{ width: `${Math.max(percent, 3)}%` }}
              />
            </div>
          </div>

          <ul className="mt-5 overflow-hidden rounded-[18px] border border-white/[0.08] bg-white/[0.02]">
            {analyzeSteps.map((label, index) => {
              const done = index < current;
              const active = index === current;
              return (
                <li
                  key={label}
                  className={cn(
                    "flex items-start gap-3 px-4 py-3 transition-colors sm:px-5",
                    index !== analyzeSteps.length - 1 && "border-b border-white/[0.06]",
                    index > current && "opacity-55"
                  )}
                >
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center" aria-hidden="true">
                    {done ? (
                      <span className="grid size-5 place-items-center rounded-full bg-[#C3F432]/[0.12] text-[#C3F432]">
                        <Check className="size-3" strokeWidth={3} />
                      </span>
                    ) : active ? (
                      <Spinner className="size-4 text-[#C3F432]" />
                    ) : (
                      <span className="size-1.5 rounded-full bg-white/20" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block text-[13.5px]",
                        done
                          ? "font-medium text-white/70"
                          : active
                            ? "font-medium text-white"
                            : "text-white/40"
                      )}
                    >
                      {label}
                    </span>
                    {active && (
                      <span className="mt-0.5 block truncate text-[12px] leading-relaxed text-white/45">
                        {activity}
                        {pagesRead > 0 && ` · ${pagesRead} page${pagesRead === 1 ? "" : "s"} read`}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {error ? (
        <div className={cn(footerClass, "mt-7")}>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-white/60 transition-colors hover:bg-white/[0.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Edit answers</span>
            <span className="sm:hidden">Back</span>
          </button>
          <button type="button" onClick={() => setAttempt((value) => value + 1)} className={primaryButtonClass}>
            <RefreshCw className="size-4" aria-hidden="true" />
            Try again
          </button>
        </div>
      ) : (
        <div className={cn(footerClass, "mt-7")}>
          <p className="text-[12px] leading-relaxed text-white/40">
            This usually takes 10–25 seconds. Keep this tab open.
          </p>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex h-10 shrink-0 items-center rounded-lg border border-white/[0.1] px-4 text-[13px] font-medium text-white/65 transition-colors hover:bg-white/[0.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
            >
              Cancel
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- Review & launch step ---------- */

function ReviewStep({
  details,
  headingRef,
  variant,
  confirming,
  error,
  onBack,
  onEdit,
  onConfirm,
}: {
  details: BusinessDetails;
  headingRef: RefObject<HTMLHeadingElement | null>;
  variant: "page" | "dialog";
  confirming: boolean;
  error: string | null;
  onBack: () => void;
  onEdit: (target: QuestionId) => void;
  onConfirm: () => void;
}) {
  const icp = details.idealCustomerProfile;
  const targeting = details.targetingPreferences;
  const socials = [
    { key: "x" as const, label: "X", href: details.socialLinks.x },
    { key: "linkedin" as const, label: "LinkedIn", href: details.socialLinks.linkedin },
    { key: "instagram" as const, label: "Instagram", href: details.socialLinks.instagram },
  ].filter(
    (social): social is { key: "x" | "linkedin" | "instagram"; label: string; href: string } =>
      Boolean(social.href)
  );
  const hasMoreResearch =
    icp.roles.length > 0 ||
    icp.industries.length > 0 ||
    details.pricing.plans.length > 0 ||
    socials.length > 0;

  return (
    <div>
      <QuestionHeading
        headingRef={headingRef}
        title="Your buyer radar is ready"
        description="Check what Flowmuse found. Edit any answer, then launch your workspace."
      />

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_350px] lg:gap-7">
        <div className="min-w-0 space-y-4">
          <div className="flex items-start gap-3.5">
            <BusinessLogo name={details.name} logoUrl={details.logoUrl} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[20px] leading-tight font-semibold tracking-[-0.02em] break-words text-white">
                  {details.name}
                </h2>
                {details.productType !== "other" && (
                  <span className="rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-white/65">
                    {details.productType}
                  </span>
                )}
                {details.industry && (
                  <span className="rounded-md border border-white/[0.08] px-2 py-0.5 text-[11px] text-white/50">
                    {details.industry}
                  </span>
                )}
              </div>
              {details.tagline && (
                <p className="mt-1 text-[13.5px] leading-relaxed text-white/55">{details.tagline}</p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-white/45">
                <a
                  href={details.website}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
                >
                  <Globe className="size-3.5" aria-hidden="true" />
                  {shortUrl(details.website)}
                  <ExternalLink className="size-3 text-white/35" aria-hidden="true" />
                </a>
                {details.pagesCrawled > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <FileText className="size-3.5" aria-hidden="true" />
                    {details.pagesCrawled} page{details.pagesCrawled === 1 ? "" : "s"} analyzed
                  </span>
                )}
              </div>
            </div>
          </div>

          <section className="rounded-[18px] border border-white/[0.08] bg-white/[0.02] p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-[13px] font-medium text-white/65">What Flowmuse read</h3>
              <EditButton onClick={() => onEdit("product")} label="Edit offer" disabled={confirming} />
            </div>
            <p className="mt-2.5 text-[13.5px] leading-[1.65] text-white/75">{details.summary}</p>
            {details.usedDescriptionFallback && (
              <p className="mt-3 flex items-start gap-2 rounded-xl bg-white/[0.04] px-3 py-2.5 text-[12px] leading-relaxed text-white/50">
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                The site had limited readable text, so this profile uses your description.
              </p>
            )}
          </section>

          <section className="overflow-hidden rounded-[18px] border border-white/[0.08] bg-white/[0.02]">
            <div className="border-b border-white/[0.06] px-5 py-3.5">
              <h3 className="text-[13px] font-medium text-white/65">Your answers</h3>
            </div>
            <ul className="divide-y divide-white/[0.06]">
              <AnswerRow
                label="Buyer type"
                onEdit={() => onEdit("customerType")}
                disabled={confirming}
              >
                {customerTypeLabel(targeting.customerType)}
              </AnswerRow>
              <AnswerRow label="Buyer roles" onEdit={() => onEdit("roles")} disabled={confirming}>
                <InlineTags items={targeting.buyerRoles} empty="Let Flowmuse infer" />
              </AnswerRow>
              <AnswerRow
                label="Company size"
                onEdit={() => onEdit("companySize")}
                disabled={confirming}
              >
                <InlineTags items={targeting.companySizes} empty="Any size" />
              </AnswerRow>
              <AnswerRow label="Buying signals" onEdit={() => onEdit("signals")} disabled={confirming}>
                <InlineTags items={targeting.signals.map((signal) => labelForSignal(signal))} />
              </AnswerRow>
              <AnswerRow label="Channels" onEdit={() => onEdit("channels")} disabled={confirming}>
                <InlineTags items={targeting.sources.map((source) => labelForSource(source))} />
              </AnswerRow>
              <AnswerRow label="Focus" onEdit={() => onEdit("focus")} disabled={confirming}>
                {targeting.industries.length > 0 ||
                targeting.locations.length > 0 ||
                targeting.excludeTerms.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {targeting.industries.map((item) => (
                      <span key={`industry-${item}`} className={tagClass}>
                        {item}
                      </span>
                    ))}
                    {targeting.locations.map((item) => (
                      <span key={`location-${item}`} className={tagClass}>
                        {item}
                      </span>
                    ))}
                    {targeting.excludeTerms.map((item) => (
                      <span
                        key={`exclude-${item}`}
                        className={cn(tagClass, "text-white/45 line-through decoration-white/25")}
                      >
                        Avoid: {item}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="text-[12.5px] text-white/40">Open focus</span>
                )}
              </AnswerRow>
            </ul>
          </section>
        </div>

        <aside aria-label="Research findings" className="min-w-0">
          <div className="rounded-[18px] border border-white/[0.08] bg-[#070807] p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[13px] font-medium text-white/65">Found by research</h2>
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#C3F432]">
                <span className="size-1.5 rounded-full bg-[#C3F432]" aria-hidden="true" />
                Ready
              </span>
            </div>

            <div className="mt-5 space-y-5">
              <Finding title="Target audience">
                <InlineTags items={details.targetAudience} empty="Not detected" />
              </Finding>
              <Finding title="Pain points">
                <BulletList items={icp.painPoints} limit={4} />
              </Finding>
              <Finding title="Search keywords">
                <InlineTags items={details.keywords} limit={10} empty="Not detected" />
              </Finding>
              <Finding title="Competitors">
                <InlineTags items={details.competitors} limit={8} empty="Not detected" />
              </Finding>
            </div>

            {hasMoreResearch && (
              <details className="group mt-5 border-t border-white/[0.07] pt-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded text-[12.5px] font-medium text-white/50 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50 [&::-webkit-details-marker]:hidden">
                  More research
                  <ChevronDown
                    className="size-4 transition-transform duration-200 group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <div className="mt-4 space-y-4">
                  {icp.roles.length > 0 && (
                    <Finding title="Decision makers">
                      <InlineTags items={icp.roles} />
                    </Finding>
                  )}
                  {icp.industries.length > 0 && (
                    <Finding title="Industries">
                      <InlineTags items={icp.industries} />
                    </Finding>
                  )}
                  {details.pricing.plans.length > 0 && (
                    <Finding title="Detected pricing">
                      <ul className="space-y-1.5">
                        {details.pricing.plans.slice(0, 4).map((plan) => (
                          <li
                            key={`${plan.name}-${plan.price}`}
                            className="flex items-start justify-between gap-3 rounded-lg border border-white/[0.07] px-2.5 py-1.5 text-[12px]"
                          >
                            <span className="text-white/65">{plan.name}</span>
                            <span className="shrink-0 font-medium text-white/80">{plan.price}</span>
                          </li>
                        ))}
                      </ul>
                    </Finding>
                  )}
                  {socials.length > 0 && (
                    <Finding title="Social profiles">
                      <div className="flex flex-wrap gap-2">
                        {socials.map(({ key, label, href }) => (
                          <a
                            key={key}
                            href={href}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] px-2.5 py-1 text-[12px] text-white/65 transition-colors hover:bg-white/[0.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
                          >
                            <PlatformIcon platform={key} size="xs" />
                            {label}
                            <ExternalLink className="size-3 text-white/35" aria-hidden="true" />
                          </a>
                        ))}
                      </div>
                    </Finding>
                  )}
                </div>
              </details>
            )}
          </div>
        </aside>
      </div>

      <div
        className={cn(
          footerClass,
          "flex-col items-stretch justify-start gap-3 lg:sticky lg:bottom-0 lg:z-10 lg:mt-7 lg:border-t lg:border-white/[0.08] lg:bg-black/95 lg:px-0 lg:pt-4 lg:pb-4 lg:backdrop-blur-md"
        )}
      >
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-400/20 bg-red-400/[0.07] px-3.5 py-3 text-[13px] leading-relaxed text-red-200"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-red-300" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            disabled={confirming}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-white/60 transition-colors hover:bg-white/[0.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50 disabled:pointer-events-none disabled:opacity-40"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Adjust targeting</span>
            <span className="sm:hidden">Back</span>
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={confirming}
            aria-busy={confirming || undefined}
            className={primaryButtonClass}
          >
            {confirming ? (
              <Spinner className="size-4" />
            ) : (
              <Sparkles className="size-4" aria-hidden="true" />
            )}
            {variant === "page" ? "Launch workspace" : "Add business"}
          </button>
        </div>
      </div>
    </div>
  );
}

function EditButton({
  onClick,
  label,
  ariaLabel,
  disabled,
}: {
  onClick: () => void;
  label: string;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className="shrink-0 rounded-lg px-2 py-1 text-[12.5px] font-medium text-white/45 transition-colors hover:bg-white/[0.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50 disabled:pointer-events-none disabled:opacity-40"
    >
      {label}
    </button>
  );
}

function AnswerRow({
  label,
  onEdit,
  disabled,
  children,
}: {
  label: string;
  onEdit: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="flex items-start gap-4 px-5 py-3.5">
      <div className="min-w-0 flex-1">
        <p className="text-[11.5px] font-medium text-white/45">{label}</p>
        <div className="mt-1 text-[13px] leading-relaxed text-white/80">{children}</div>
      </div>
      <EditButton
        onClick={onEdit}
        label="Edit"
        ariaLabel={`Edit ${label.toLowerCase()}`}
        disabled={disabled}
      />
    </li>
  );
}

function Finding({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="text-[11.5px] font-medium text-white/45">{title}</h3>
      <div className="mt-2">{children}</div>
    </section>
  );
}

const tagClass =
  "inline-flex max-w-full items-center rounded-[7px] border border-white/[0.08] bg-white/[0.035] px-2 py-1 text-[12px] leading-[1.3] break-words text-white/75";

function InlineTags({
  items,
  empty = "Not detected",
  limit,
}: {
  items: string[];
  empty?: string;
  limit?: number;
}) {
  const shown = limit ? items.slice(0, limit) : items;
  const hidden = limit ? Math.max(0, items.length - shown.length) : 0;

  if (shown.length === 0) {
    return <span className="text-[12.5px] text-white/40">{empty}</span>;
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {shown.map((item) => (
        <span key={item} className={tagClass}>
          {item}
        </span>
      ))}
      {hidden > 0 && <span className="px-1 py-1 text-[12px] text-white/35">+{hidden} more</span>}
    </div>
  );
}

function BulletList({ items, limit }: { items: string[]; limit?: number }) {
  if (items.length === 0) {
    return <span className="text-[12.5px] text-white/40">Not detected</span>;
  }

  const shown = limit ? items.slice(0, limit) : items;

  return (
    <ul className="space-y-2">
      {shown.map((item) => (
        <li key={item} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-white/70">
          <span className="mt-[7px] size-1 shrink-0 rounded-full bg-[#C3F432]" aria-hidden="true" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function BusinessLogo({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border border-white/[0.1] bg-white/[0.04] text-base font-semibold text-white/80">
      {logoUrl && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt="" className="size-full object-contain p-1" onError={() => setFailed(true)} />
      ) : (
        name.charAt(0).toUpperCase()
      )}
    </div>
  );
}
