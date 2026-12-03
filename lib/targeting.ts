import { z } from "zod";

export const targetSources = ["reddit", "hackernews", "bluesky", "github", "web", "x", "linkedin", "instagram", "facebook"] as const;
export type TargetSource = (typeof targetSources)[number];

export const targetSignals = ["recommendation", "pain_point", "alternative", "switching", "growth_signal"] as const;
export type TargetSignal = (typeof targetSignals)[number];

export const targetingPreferencesSchema = z.object({
  customerType: z.enum(["B2B", "B2C", "both"]).default("B2B"),
  buyerRoles: z.array(z.string().trim().min(1).max(80)).max(15).default([]),
  companySizes: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
  industries: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
  locations: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
  signals: z.array(z.enum(targetSignals)).min(1).max(targetSignals.length).default(["recommendation", "pain_point", "alternative", "switching"]),
  sources: z.array(z.enum(targetSources)).min(1).max(targetSources.length).default([...targetSources]),
  excludeTerms: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
}).superRefine((prefs, ctx) => {
  if (prefs.sources.length < 1) {
    ctx.addIssue({ code: "custom", path: ["sources"], message: "Choose at least one source for lead search." });
  }
});

export type TargetingPreferences = z.infer<typeof targetingPreferencesSchema>;

export const DEFAULT_TARGETING_PREFERENCES: TargetingPreferences = targetingPreferencesSchema.parse({});

export const targetSourceOptions: { id: TargetSource; label: string; detail: string }[] = [
  { id: "reddit", label: "Reddit", detail: "Communities & discussions" },
  { id: "hackernews", label: "Hacker News", detail: "Stories & comments" },
  { id: "bluesky", label: "Bluesky", detail: "Public posts" },
  { id: "github", label: "GitHub", detail: "Issues & discussions" },
  { id: "web", label: "The web", detail: "Publicly indexed pages" },
  { id: "x", label: "X", detail: "Public posts via web search" },
  { id: "linkedin", label: "LinkedIn", detail: "Public posts/pages via web search" },
  { id: "instagram", label: "Instagram", detail: "Public posts/profiles via web search" },
  { id: "facebook", label: "Facebook", detail: "Public posts/pages via web search" },
];

export const targetSignalOptions: { id: TargetSignal; label: string; detail: string }[] = [
  { id: "recommendation", label: "Asking for recommendations", detail: "“What tool should I use?”" },
  { id: "pain_point", label: "Describing a problem", detail: "“This workflow takes hours.”" },
  { id: "alternative", label: "Comparing alternatives", detail: "“Anything better than X?”" },
  { id: "switching", label: "Ready to switch", detail: "“We’re moving away from X.”" },
  { id: "growth_signal", label: "Showing a growth trigger", detail: "Hiring, expansion, or a new launch" },
];

export function splitPreferenceText(value: string, max: number) {
  return [...new Set(value.split(/[,;\n]/).map((part) => part.trim()).filter(Boolean))].slice(0, max);
}
