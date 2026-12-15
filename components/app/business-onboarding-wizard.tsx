"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  Check,
  CircleDollarSign,
  ExternalLink,
  Factory,
  FileText,
  Globe,
  Hash,
  Info,
  Plus,
  Share2,
  Sparkles,
  Swords,
  Target,
  TriangleAlert,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { PlatformIcon } from "@/components/app/brand";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { discardBusinessAction, selectBusinessAction } from "@/app/actions/business";
import { analyzeBusiness, analyzeSteps, type BusinessDetails, type BusinessInput } from "@/lib/analyze-business";
import type { Platform } from "@/lib/social-platforms";
import {
  DEFAULT_TARGETING_PREFERENCES,
  splitPreferenceText,
  targetSignalOptions,
  targetSourceOptions,
  type TargetingPreferences,
} from "@/lib/targeting";
import { cn } from "@/lib/utils";

type WizardStep = 0 | 1 | 2 | 3 | 4;

const STEP_LABELS = [
  { id: "offer", eyebrow: "Identity", title: "Your business", desc: "Your website and offer" },
  { id: "audience", eyebrow: "Audience", title: "Target buyers", desc: "Who you sell to" },
  { id: "signals", eyebrow: "Coverage", title: "Signals & channels", desc: "Signals and channels to watch" },
  { id: "research", eyebrow: "AI Research", title: "Analyzing site", desc: "We scan your public site" },
  { id: "launch", eyebrow: "Review", title: "Launch workspace", desc: "Review your profile" },
] as const;

const STANDARD_ROLES = [
  "Founder / owner",
  "Marketing & growth",
  "Sales leadership",
  "Product / engineering",
  "Operations",
  "Customer success",
];
const COMPANY_SIZES = ["Solo", "2–10", "11–50", "51–200", "201–1,000", "1,000+"];

function suggestNameFromUrl(raw: string) {
  try {
    const normalized = /^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`;
    const host = new URL(normalized).hostname.replace(/^www\./i, "");
    const base = host.split(".")[0];
    if (!base || base.length < 2) return "";
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch {
    return "";
  }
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
  onStepChange?: (step: WizardStep) => void;
}) {
  const router = useRouter();
  const prefersReduced = useReducedMotion();
  const [step, setStep] = useState<WizardStep>(0);
  const [name, setName] = useState("");
  const [nameEdited, setNameEdited] = useState(false);
  const [website, setWebsite] = useState("");
  const [description, setDescription] = useState("");
  const [preferences, setPreferences] = useState<TargetingPreferences>(() => ({
    ...DEFAULT_TARGETING_PREFERENCES,
  }));
  const [analysisInput, setAnalysisInput] = useState<BusinessInput | null>(null);
  const [details, setDetails] = useState<BusinessDetails | null>(null);
  const unconfirmedIdRef = useRef<string | null>(null);
  const [confirming, startConfirm] = useTransition();

  useEffect(() => {
    unconfirmedIdRef.current = details?.id ?? null;
  }, [details]);

  useEffect(() => {
    return () => {
      if (unconfirmedIdRef.current) void discardBusinessAction(unconfirmedIdRef.current);
    };
  }, []);

  const updateStep = useCallback(
    (next: WizardStep) => {
      setStep(next);
      onStepChange?.(next);
    },
    [onStepChange]
  );

  const toggle = <T extends string>(
    key: "buyerRoles" | "companySizes" | "signals" | "sources",
    value: T
  ) => {
    setPreferences((current) => {
      const values = current[key] as readonly string[];
      if (values.includes(value)) {
        if ((key === "signals" || key === "sources") && values.length === 1) return current;
        return { ...current, [key]: values.filter((item) => item !== value) };
      }
      return { ...current, [key]: [...values, value] };
    });
  };

  const handleWebsiteChange = (nextUrl: string) => {
    setWebsite(nextUrl);
    if (!nameEdited) {
      const suggested = suggestNameFromUrl(nextUrl);
      if (suggested) setName(suggested);
    }
  };

  const startAnalysis = () => {
    if (!name.trim() || !website.trim()) return;
    setAnalysisInput({
      name: name.trim(),
      website: website.trim(),
      description: description.trim(),
      targetingPreferences: preferences,
    });
    updateStep(3);
  };

  const handleScanDone = useCallback(
    (result: BusinessDetails) => {
      setDetails(result);
      updateStep(4);
    },
    [updateStep]
  );

  const handleBackFromReview = () => {
    if (details) discardBusinessAction(details.id);
    setDetails(null);
    updateStep(2);
  };

  const handleConfirm = () => {
    if (!details) return;
    startConfirm(async () => {
      await selectBusinessAction(details.id);
      const confirmed = details;
      unconfirmedIdRef.current = null;
      setDetails(null);
      onComplete?.(confirmed);
      router.refresh();
    });
  };

  const chip = (active: boolean) =>
    cn(
      "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
      active
        ? "border-brand/50 bg-brand/12 text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ring-1 ring-brand/25"
        : "border-border bg-background/60 text-muted-foreground hover:border-border-strong hover:bg-surface-raised/60 hover:text-foreground"
    );

  const currentMeta = STEP_LABELS[step];

  return (
    <div
      className={cn(
        "relative w-full",
        variant === "page" && "mx-auto flex min-h-[calc(100dvh-6rem)] max-w-4xl flex-col justify-center py-6"
      )}
    >
      {variant === "page" && (
        <div className="mb-6 text-center">
          <h1 className="text-[26px] font-semibold tracking-[-0.025em] sm:text-[30px]">Set up your workspace</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
            {firstName ? `Welcome, ${firstName}. ` : "Welcome to Flowmuse. "}
            Answer a few questions and we&apos;ll build your lead intelligence workspace.
          </p>
        </div>
      )}

      <div
        className={cn(
          "relative overflow-hidden",
          variant === "page" &&
            "rounded-2xl border border-border bg-card shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06),0_24px_60px_-24px_rgba(0,0,0,0.45)]"
        )}
      >
        <div className={cn(variant === "page" && "md:grid md:grid-cols-[13.5rem_minmax(0,1fr)]")}>
          {variant === "page" && (
            <aside className="hidden border-r border-border p-5 md:flex md:flex-col" aria-label="Setup progress">
              <ol className="space-y-1">
                {STEP_LABELS.map((item, idx) => {
                  const state = idx < step ? "done" : idx === step ? "current" : "upcoming";
                  return (
                    <li
                      key={item.id}
                      aria-current={state === "current" ? "step" : undefined}
                      className={cn(
                        "flex items-start gap-3 rounded-lg px-2.5 py-2.5",
                        state === "current" && "bg-secondary"
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-semibold tabular-nums",
                          state === "done" && "border-transparent bg-primary text-primary-foreground",
                          state === "current" && "border-primary/60 bg-primary/10 text-primary",
                          state === "upcoming" && "border-border-strong text-muted-foreground"
                        )}
                      >
                        {state === "done" ? <Check className="size-3.5" /> : idx + 1}
                      </span>
                      <span className="min-w-0">
                        <span
                          className={cn(
                            "block text-[13px] leading-5 font-medium",
                            state === "upcoming" && "text-muted-foreground/70"
                          )}
                        >
                          {item.title}
                        </span>
                        <span className="block text-[11px] leading-4 text-muted-foreground">{item.desc}</span>
                      </span>
                    </li>
                  );
                })}
              </ol>
              <div className="mt-auto pt-6">
                <Progress value={((step + 1) / STEP_LABELS.length) * 100} className="h-1" />
                <p className="mt-2.5 text-[11px] leading-[1.55] text-muted-foreground">
                  Step {step + 1} of {STEP_LABELS.length}. We read your public website to build this profile —
                  nothing is posted or sent on your behalf.
                </p>
              </div>
            </aside>
          )}

          <div className={cn("min-w-0", variant === "page" && "p-6 sm:p-8")}>
            {/* Compact stepper: dialog always, page on small screens */}
            <div className={cn("mb-6", variant === "page" && "md:hidden")}>
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-[13px] font-medium">
                  {currentMeta.title}
                  <span className="ml-2 font-normal text-muted-foreground tabular-nums">
                    Step {step + 1} of {STEP_LABELS.length}
                  </span>
                </p>
              </div>
              <div className="mt-3 flex gap-1.5" aria-label={`Step ${step + 1} of ${STEP_LABELS.length}`}>
                {STEP_LABELS.map((item, idx) => (
                  <span
                    key={item.id}
                    aria-hidden="true"
                    className={cn(
                      "h-1 flex-1 rounded-full transition-colors duration-300",
                      idx <= step ? "bg-primary" : "bg-border-strong"
                    )}
                  />
                ))}
              </div>
            </div>

        {/* Animated Step Body */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            initial={prefersReduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative"
          >
            {step === 0 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (name.trim() && website.trim()) updateStep(1);
                }}
                className="space-y-6"
              >
                <div>
                  <h2 className="text-xl font-semibold tracking-[-0.02em] sm:text-2xl">
                    Start with your product
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    Share your website so Flowmuse can understand what you sell and who needs it most.
                  </p>
                </div>

                <div className="grid gap-4">
                  <div className="grid gap-2">
                    <Label htmlFor="onboard-website">Website URL</Label>
                    <div className="relative">
                      <Globe className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-tertiary" />
                      <Input
                        id="onboard-website"
                        type="url"
                        value={website}
                        onChange={(e) => handleWebsiteChange(e.target.value)}
                        placeholder="https://yourcompany.com"
                        autoComplete="url"
                        autoFocus
                        required
                        className="h-11 pl-10 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid gap-2">
                    <Label htmlFor="onboard-name">Business name</Label>
                    <Input
                      id="onboard-name"
                      value={name}
                      onChange={(e) => {
                        setNameEdited(true);
                        setName(e.target.value);
                      }}
                      placeholder="Acme Inc."
                      autoComplete="organization"
                      required
                      maxLength={120}
                      className="h-11 text-sm"
                    />
                  </div>

                  <div className="grid gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="onboard-description">One-line pitch</Label>
                      <span className="text-[11px] text-ink-tertiary">Optional</span>
                    </div>
                    <Textarea
                      id="onboard-description"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Describe what you sell and the core pain point you solve…"
                      rows={3}
                      maxLength={2000}
                      className="resize-none text-sm leading-relaxed"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-5">
                  {onCancel ? (
                    <Button type="button" variant="ghost" onClick={onCancel}>
                      Cancel
                    </Button>
                  ) : (
                    <span className="hidden text-[11px] text-ink-tertiary sm:block">Press Enter to continue</span>
                  )}
                  <Button type="submit" disabled={!name.trim() || !website.trim()} className="h-10 gap-2 px-5">
                    Define buyers
                    <ArrowRight className="size-4" />
                  </Button>
                </div>
              </form>
            )}

            {step === 1 && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-xl font-semibold tracking-[-0.02em] sm:text-2xl">
                    Who buys from {name || "you"}?
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    Select the buyer persona and team profile Flowmuse should prioritize.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <Label className="text-[13px] font-medium text-muted-foreground">
                    Customer type
                  </Label>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {(
                      [
                        { id: "B2B", title: "Businesses (B2B)", sub: "Teams, founders & operators" },
                        { id: "B2C", title: "Consumers (B2C)", sub: "Individual buyers & creators" },
                        { id: "both", title: "Both", sub: "Hybrid B2B and individual" },
                      ] as const
                    ).map((option) => {
                      const active = preferences.customerType === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setPreferences((p) => ({ ...p, customerType: option.id }))}
                          className={cn(
                            "relative rounded-xl border p-3.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                            active
                              ? "border-brand/55 bg-brand/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ring-1 ring-brand/25"
                              : "border-border bg-background/50 hover:border-border-strong hover:bg-surface-raised/50"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-foreground">{option.title}</span>
                            {active && <Check className="size-3.5 text-brand-bright" />}
                          </div>
                          <span className="mt-1 block text-xs text-muted-foreground">{option.sub}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <Label className="text-[13px] font-medium text-muted-foreground">
                    Buyer roles
                  </Label>
                  <div className="flex flex-wrap gap-2">
                    {STANDARD_ROLES.map((role) => (
                      <button
                        key={role}
                        type="button"
                        aria-pressed={preferences.buyerRoles.includes(role)}
                        onClick={() => toggle("buyerRoles", role)}
                        className={chip(preferences.buyerRoles.includes(role))}
                      >
                        {preferences.buyerRoles.includes(role) && <Check className="size-3 text-brand-bright" />}
                        {role}
                      </button>
                    ))}
                  </div>
                  <Input
                    aria-label="Additional buyer roles"
                    placeholder="Add custom roles (comma separated, optional)"
                    value={preferences.buyerRoles.filter((role) => !STANDARD_ROLES.includes(role)).join(", ")}
                    onChange={(e) => {
                      const standard = preferences.buyerRoles.filter((role) => STANDARD_ROLES.includes(role));
                      setPreferences((p) => ({
                        ...p,
                        buyerRoles: [...standard, ...splitPreferenceText(e.target.value, 15 - standard.length)],
                      }));
                    }}
                    className="h-10 text-sm"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2.5 sm:col-span-2">
                    <Label className="text-[13px] font-medium text-muted-foreground">
                      Company size
                    </Label>
                    <div className="flex flex-wrap gap-2">
                      {COMPANY_SIZES.map((size) => (
                        <button
                          key={size}
                          type="button"
                          aria-pressed={preferences.companySizes.includes(size)}
                          onClick={() => toggle("companySizes", size)}
                          className={chip(preferences.companySizes.includes(size))}
                        >
                          {preferences.companySizes.includes(size) && <Check className="size-3 text-brand-bright" />}
                          {size}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-1.5">
                    <Label htmlFor="onboard-industries" className="text-xs">
                      Industries <span className="font-normal text-ink-tertiary">(optional)</span>
                    </Label>
                    <Input
                      id="onboard-industries"
                      value={preferences.industries.join(", ")}
                      onChange={(e) => setPreferences((p) => ({ ...p, industries: splitPreferenceText(e.target.value, 12) }))}
                      placeholder="SaaS, fintech, healthcare"
                      className="h-10 text-sm"
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="onboard-locations" className="text-xs">
                      Locations <span className="font-normal text-ink-tertiary">(optional)</span>
                    </Label>
                    <Input
                      id="onboard-locations"
                      value={preferences.locations.join(", ")}
                      onChange={(e) => setPreferences((p) => ({ ...p, locations: splitPreferenceText(e.target.value, 12) }))}
                      placeholder="United States, UK, remote"
                      className="h-10 text-sm"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-5">
                  <Button type="button" variant="outline" onClick={() => updateStep(0)} className="h-10 gap-2">
                    <ArrowLeft className="size-4" />
                    Back
                  </Button>
                  <div className="flex items-center gap-2">
                    <Button type="button" variant="ghost" onClick={() => updateStep(2)} className="h-10 text-muted-foreground">
                      Skip details
                    </Button>
                    <Button type="button" onClick={() => updateStep(2)} className="h-10 gap-2 px-5">
                      Signals &amp; channels
                      <ArrowRight className="size-4" />
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-xl font-semibold tracking-[-0.02em] sm:text-2xl">
                    Signals &amp; discovery channels
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    Pick the buying intent moments and public networks Flowmuse should monitor.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <Label className="text-[13px] font-medium text-muted-foreground">
                    Buying signals
                  </Label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {targetSignalOptions.map((option) => {
                      const active = preferences.signals.includes(option.id);
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggle("signals", option.id)}
                          className={cn(
                            "flex items-start gap-3 rounded-xl border p-3 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                            active
                              ? "border-brand/50 bg-brand/10 ring-1 ring-brand/20"
                              : "border-border bg-background/50 hover:border-border-strong hover:bg-surface-raised/50"
                          )}
                        >
                          <span
                            className={cn(
                              "mt-0.5 grid size-4 shrink-0 place-items-center rounded border",
                              active ? "border-brand bg-brand text-primary-foreground" : "border-muted-foreground/35"
                            )}
                          >
                            {active && <Check className="size-3" />}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-xs font-medium text-foreground">{option.label}</span>
                            <span className="mt-0.5 block text-[11.5px] text-muted-foreground">{option.detail}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-[13px] font-medium text-muted-foreground">
                      Platforms ({preferences.sources.length} selected)
                    </Label>
                    <button
                      type="button"
                      onClick={() =>
                        setPreferences((p) => ({
                          ...p,
                          sources: DEFAULT_TARGETING_PREFERENCES.sources,
                        }))
                      }
                      className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      Select all
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {targetSourceOptions.map((option) => {
                      const active = preferences.sources.includes(option.id);
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggle("sources", option.id)}
                          className={cn(
                            "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                            active
                              ? "border-brand/50 bg-brand/10 ring-1 ring-brand/20"
                              : "border-border bg-background/50 hover:border-border-strong hover:bg-surface-raised/50"
                          )}
                        >
                          <PlatformIcon platform={option.id as Platform} size="sm" />
                          <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
                            {option.label}
                          </span>
                          {active && <Check className="size-3.5 shrink-0 text-brand-bright" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="onboard-exclude" className="text-xs">
                    Exclude topics <span className="font-normal text-ink-tertiary">(optional)</span>
                  </Label>
                  <Input
                    id="onboard-exclude"
                    value={preferences.excludeTerms.join(", ")}
                    onChange={(e) => setPreferences((p) => ({ ...p, excludeTerms: splitPreferenceText(e.target.value, 20) }))}
                    placeholder="job seekers, internships, free templates"
                    className="h-10 text-sm"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-5">
                  <Button type="button" variant="outline" onClick={() => updateStep(1)} className="h-10 gap-2">
                    <ArrowLeft className="size-4" />
                    Back
                  </Button>
                  <Button type="button" onClick={startAnalysis} className="h-10 gap-2 px-5">
                    <Sparkles className="size-4" />
                    Analyze &amp; build ICP
                  </Button>
                </div>
              </div>
            )}

            {step === 3 && analysisInput && (
              <ScanningStep
                input={analysisInput}
                onDone={handleScanDone}
                onBack={() => updateStep(2)}
                onCancel={onCancel}
              />
            )}

            {step === 4 && details && (
              <ReviewStep
                details={details}
                onBack={handleBackFromReview}
                onConfirm={handleConfirm}
                confirming={confirming}
                variant={variant}
              />
            )}
          </motion.div>
        </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Step 4: Live AI Research Stream ---------- */

function ScanningStep({
  input,
  onDone,
  onBack,
  onCancel,
}: {
  input: BusinessInput;
  onDone: (d: BusinessDetails) => void;
  onBack: () => void;
  onCancel?: () => void;
}) {
  const [current, setCurrent] = useState(0);
  const [activity, setActivity] = useState<string>("Starting the research agent…");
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
        onEvent: (e) => {
          if (e.event === "step") {
            setCurrent((c) => Math.max(c, e.data.index));
            if (e.data.detail) {
              setActivity(e.data.url ? `${e.data.detail} · ${shortUrl(e.data.url)}` : e.data.detail);
            }
          } else if (e.event === "page_crawled") {
            if (e.data.ok) setPagesRead((n) => n + 1);
            setActivity(
              e.data.ok
                ? `Read ${e.data.title || shortUrl(e.data.url)}`
                : `Skipped ${shortUrl(e.data.url)} — ${e.data.error ?? "failed"}`
            );
          }
        },
      })
        .then((d) => {
          if (controller.signal.aborted) return;
          setCurrent(analyzeSteps.length);
          onDoneRef.current(d);
        })
        .catch((err: Error) => {
          if (!controller.signal.aborted) setError(err.message || "Something went wrong.");
        });
    }, 0);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [input, attempt]);

  const percent = Math.round((Math.min(current, analyzeSteps.length) / analyzeSteps.length) * 100);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em] sm:text-2xl">
            Analyzing {input.name}
          </h2>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
            <Globe className="size-3.5 shrink-0" />
            {shortUrl(input.website)}
          </p>
        </div>
        <span className="rounded-full border border-border bg-background/70 px-2.5 py-1 text-xs font-medium tabular-nums text-muted-foreground">
          {error ? "Paused" : `${percent}%`}
        </span>
      </div>

      <Progress value={error ? 0 : percent} className="h-1.5" />

      {error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          {error}
        </div>
      ) : (
        <ul className="space-y-3 rounded-xl border border-border/80 bg-background/40 p-4">
          {analyzeSteps.map((label, i) => {
            const done = i < current;
            const active = i === current;
            return (
              <li
                key={label}
                className={cn(
                  "flex items-start gap-3 text-sm transition-colors",
                  i > current && "text-muted-foreground/50"
                )}
              >
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center">
                  {done ? (
                    <span className="grid size-5 place-items-center rounded-full bg-brand/15 text-brand-bright">
                      <Check className="size-3.5" />
                    </span>
                  ) : active ? (
                    <Spinner className="size-4 text-brand-bright" />
                  ) : (
                    <span className="size-1.5 rounded-full bg-muted-foreground/35" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block font-medium", active && "text-foreground")}>{label}</span>
                  {active && (
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {activity}
                      {pagesRead > 0 && ` · ${pagesRead} page${pagesRead === 1 ? "" : "s"} read`}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-5">
        {error ? (
          <>
            <Button type="button" variant="outline" onClick={onBack} className="h-10 gap-2">
              <ArrowLeft className="size-4" />
              Edit targeting
            </Button>
            <Button type="button" onClick={() => setAttempt((a) => a + 1)} className="h-10 px-5">
              Try again
            </Button>
          </>
        ) : (
          <>
            <span className="text-xs text-muted-foreground">Usually takes 10–25 seconds</span>
            {onCancel && (
              <Button type="button" variant="outline" onClick={onCancel} className="h-10">
                Cancel
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- Step 5: ICP Review & Launch ---------- */

function ReviewStep({
  details,
  onBack,
  onConfirm,
  confirming,
  variant,
}: {
  details: BusinessDetails;
  onBack: () => void;
  onConfirm: () => void;
  confirming?: boolean;
  variant: "page" | "dialog";
}) {
  const icp = details.idealCustomerProfile;
  const socials = [
    { key: "x" as const, label: "X", href: details.socialLinks.x },
    { key: "linkedin" as const, label: "LinkedIn", href: details.socialLinks.linkedin },
    { key: "instagram" as const, label: "Instagram", href: details.socialLinks.instagram },
  ].filter((s): s is { key: "x" | "linkedin" | "instagram"; label: string; href: string } => Boolean(s.href));

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3.5">
        <BusinessLogo name={details.name} logoUrl={details.logoUrl} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-lg font-semibold sm:text-xl">{details.name}</h2>
            {details.productType !== "other" && <Badge>{details.productType}</Badge>}
            {details.industry && <Badge variant="outline">{details.industry}</Badge>}
          </div>
          {details.tagline && <p className="mt-1 text-sm text-muted-foreground">{details.tagline}</p>}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <a
              href={details.website}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-foreground hover:underline"
            >
              <Globe className="size-3.5" />
              {shortUrl(details.website)}
            </a>
            {details.pagesCrawled > 0 && (
              <span className="inline-flex items-center gap-1">
                <FileText className="size-3.5" />
                {details.pagesCrawled} page{details.pagesCrawled === 1 ? "" : "s"} analyzed
              </span>
            )}
          </div>
        </div>
      </div>

      <div className={cn("grid gap-3", variant === "dialog" && "max-h-[54vh] overflow-y-auto pr-1")}>
        <ReviewSection icon={Building2} title="Offer summary">
          <p className="text-sm leading-relaxed text-foreground/90">{details.summary}</p>
          {details.usedDescriptionFallback && (
            <p className="flex items-start gap-1.5 rounded-md bg-muted px-2.5 py-2 text-xs text-muted-foreground">
              <Info className="mt-px size-3.5 shrink-0" />
              The site had limited readable text, so this profile uses your description.
            </p>
          )}
        </ReviewSection>

        <ReviewSection icon={Target} title="Targeting & channels">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field icon={Users} label={`Customer type · ${details.targetingPreferences.customerType}`}>
              <Tags items={details.targetingPreferences.buyerRoles.length ? details.targetingPreferences.buyerRoles : ["Any buyer role"]} />
            </Field>
            <Field icon={Briefcase} label="Company size">
              <Tags items={details.targetingPreferences.companySizes.length ? details.targetingPreferences.companySizes : ["Any size"]} />
            </Field>
            <Field icon={Target} label="Buying signals">
              <Tags items={details.targetingPreferences.signals.map((signal) => targetSignalOptions.find((o) => o.id === signal)?.label ?? signal)} />
            </Field>
            <Field icon={Share2} label="Active sources">
              <Tags items={details.targetingPreferences.sources.map((source) => targetSourceOptions.find((o) => o.id === source)?.label ?? source)} />
            </Field>
          </div>
        </ReviewSection>

        <div className="grid gap-3 md:grid-cols-2">
          <ReviewSection icon={UserCheck} title="Ideal customer profile">
            <div className="space-y-3">
              <Field icon={Users} label="Target audience">
                <Tags items={details.targetAudience} />
              </Field>
              <Field icon={Factory} label="Decision makers">
                <Tags items={icp.roles} />
              </Field>
            </div>
          </ReviewSection>

          <ReviewSection icon={TriangleAlert} title="Customer pain points">
            <BulletList items={icp.painPoints} />
          </ReviewSection>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <ReviewSection icon={Hash} title="Buyer-intent keywords">
            <Tags items={details.keywords} />
          </ReviewSection>
          <ReviewSection icon={Swords} title="Competitors">
            <Tags items={details.competitors} variant="outline" />
          </ReviewSection>
        </div>

        {(details.pricing.plans.length > 0 || socials.length > 0) && (
          <div className="grid gap-3 md:grid-cols-2">
            {details.pricing.plans.length > 0 && (
              <ReviewSection icon={CircleDollarSign} title="Detected pricing">
                <div className="grid gap-1.5">
                  {details.pricing.plans.slice(0, 4).map((p) => (
                    <div
                      key={`${p.name}-${p.price}`}
                      className="flex items-start justify-between gap-3 rounded-md border px-2.5 py-1.5 text-xs"
                    >
                      <span>{p.name}</span>
                      <span className="font-medium">{p.price}</span>
                    </div>
                  ))}
                </div>
              </ReviewSection>
            )}
            {socials.length > 0 && (
              <ReviewSection icon={Share2} title="Social profiles">
                <div className="flex flex-wrap gap-2">
                  {socials.map(({ key, label, href }) => (
                    <a
                      key={key}
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs hover:bg-muted"
                    >
                      <PlatformIcon platform={key} size="xs" />
                      {label}
                      <ExternalLink className="size-3 text-muted-foreground" />
                    </a>
                  ))}
                </div>
              </ReviewSection>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-5">
        <Button type="button" variant="outline" onClick={onBack} disabled={confirming} className="h-10 gap-2">
          <ArrowLeft className="size-4" />
          Adjust targeting
        </Button>
        <Button type="button" onClick={onConfirm} disabled={confirming} className="h-10 gap-2 px-5">
          {confirming ? <Spinner /> : <Plus className="size-4" />}
          {variant === "page" ? "Launch workspace" : "Add business"}
        </Button>
      </div>
    </div>
  );
}

function shortUrl(url: string) {
  try {
    const u = new URL(url);
    return u.pathname === "/" ? u.hostname : `${u.hostname}${u.pathname}`;
  } catch {
    return url;
  }
}

function BusinessLogo({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border bg-muted text-base font-semibold">
      {logoUrl && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt="" className="size-full object-contain p-1" onError={() => setFailed(true)} />
      ) : (
        name.charAt(0).toUpperCase()
      )}
    </div>
  );
}

function ReviewSection({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid min-w-0 content-start gap-2.5 rounded-xl border border-border bg-background/45 p-4">
      <h3 className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
        <span className="grid size-6 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
          <Icon className="size-3.5" />
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function Field({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <div className="grid content-start gap-1.5">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="size-3.5" /> {label}
      </p>
      {children}
    </div>
  );
}

function BulletList({ items }: { items: string[] }) {
  if (!items.length) return <Empty />;
  return (
    <ul className="grid gap-1.5">
      {items.slice(0, 5).map((t) => (
        <li key={t} className="flex items-start gap-2 text-xs leading-relaxed">
          <Check className="mt-0.5 size-3.5 shrink-0 text-brand-bright" />
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
}

function Empty() {
  return <p className="text-xs text-muted-foreground">Not detected</p>;
}

function Tags({ items, variant = "secondary" }: { items: string[]; variant?: "secondary" | "outline" }) {
  if (!items.length) return <Empty />;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.slice(0, 10).map((t) => (
        <Badge key={t} variant={variant} className="h-auto max-w-full py-0.5 text-[11px] font-normal whitespace-normal">
          {t}
        </Badge>
      ))}
    </div>
  );
}
