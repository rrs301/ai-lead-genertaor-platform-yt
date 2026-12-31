"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, Check, Globe, ShieldAlert, Target, Trash2 } from "lucide-react";
import { deleteBusinessAction, updateBusinessAction } from "@/app/actions/business";
import type { BusinessDetails } from "@/lib/analyze-business";
import { splitPreferenceText, targetSignalOptions, targetSourceOptions } from "@/lib/targeting";
import { Button } from "@/components/ui/button";
import { SettingsCard } from "@/components/app/settings-card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const STANDARD_ROLES = [
  "Founder / owner",
  "Marketing & growth",
  "Sales leadership",
  "Product / engineering",
  "Operations",
  "Customer success",
];
const COMPANY_SIZES = ["Solo", "2–10", "11–50", "51–200", "201–1,000", "1,000+"];

export function BusinessSettingsForm({ business }: { business: BusinessDetails }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(business.name);
  const [tagline, setTagline] = useState(business.tagline);
  const [summary, setSummary] = useState(business.summary);
  const [keywordsText, setKeywordsText] = useState(business.keywords.join(", "));
  const [competitorsText, setCompetitorsText] = useState(business.competitors.join(", "));
  const [preferences, setPreferences] = useState(business.targetingPreferences);
  const [message, setMessage] = useState<{ error?: string; success?: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const toggle = <K extends "buyerRoles" | "companySizes" | "signals" | "sources">(
    key: K,
    value: BusinessDetails["targetingPreferences"][K][number]
  ) => {
    setPreferences((current) => {
      const list = current[key] as string[];
      const exists = list.includes(value);
      if (exists && (key === "signals" || key === "sources") && list.length === 1) return current;
      const next = exists ? list.filter((item) => item !== value) : [...list, value];
      return { ...current, [key]: next };
    });
  };

  function save(event: React.FormEvent) {
    event.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const result = await updateBusinessAction(business.id, {
        name,
        tagline,
        summary,
        keywords: splitPreferenceText(keywordsText, 25),
        competitors: splitPreferenceText(competitorsText, 15),
        targetingPreferences: preferences,
      });
      if ("error" in result) {
        setMessage({ error: result.error ?? "Could not save business settings." });
      } else {
        setMessage({ success: "Business profile and targeting preferences updated." });
        router.refresh();
      }
    });
  }

  function handleDelete() {
    setMessage(null);
    startTransition(async () => {
      const result = await deleteBusinessAction(business.id);
      if ("error" in result) {
        setConfirmDelete(false);
        setMessage({ error: result.error ?? "Could not delete business." });
      } else {
        setConfirmDelete(false);
        router.push("/dashboard");
        router.refresh();
      }
    });
  }

  const chip = (active: boolean) =>
    cn(
      "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
      active
        ? "border-primary/50 bg-primary/10 text-foreground ring-1 ring-primary/25"
        : "border-border bg-background text-muted-foreground hover:border-border-strong hover:bg-surface-raised hover:text-foreground"
    );

  return (
    <form onSubmit={save} className="space-y-4">
      <SettingsCard
        icon={Building2}
        title="Business profile"
        description="Core positioning used when planning queries and writing outreach drafts."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="edit-business-name">Business name</Label>
            <Input
              id="edit-business-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              required
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="edit-business-website">Website</Label>
            <div className="relative">
              <Globe className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input id="edit-business-website" value={business.website} disabled className="pl-8 opacity-75" />
            </div>
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="edit-business-tagline">Tagline</Label>
            <Input
              id="edit-business-tagline"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Short one-line value proposition"
              maxLength={240}
            />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="edit-business-summary">What it does</Label>
            <Textarea
              id="edit-business-summary"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              rows={3}
              maxLength={2000}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="edit-business-keywords">Buying-intent keywords</Label>
            <Input
              id="edit-business-keywords"
              value={keywordsText}
              onChange={(e) => setKeywordsText(e.target.value)}
              placeholder="comma separated phrases"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="edit-business-competitors">Competitors</Label>
            <Input
              id="edit-business-competitors"
              value={competitorsText}
              onChange={(e) => setCompetitorsText(e.target.value)}
              placeholder="comma separated brands"
            />
          </div>
        </div>
      </SettingsCard>

      <SettingsCard
        icon={Target}
        title="Targeting & signal filters"
        description="Strict rules applied during query planning and AI lead qualification."
        bodyClassName="space-y-6"
      >
          <div className="grid gap-2.5">
            <Label>Customer type</Label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "B2B", title: "Businesses", sub: "Teams & companies" },
                  { id: "B2C", title: "Consumers", sub: "Individuals" },
                  { id: "both", title: "Both", sub: "Either can fit" },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={preferences.customerType === option.id}
                  onClick={() => setPreferences((p) => ({ ...p, customerType: option.id }))}
                  className={cn(
                    "rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                    preferences.customerType === option.id
                      ? "border-primary/50 bg-primary/[0.07] ring-1 ring-primary/25"
                      : "border-border bg-background hover:border-border-strong hover:bg-surface-raised/60"
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">{option.title}</span>
                    {preferences.customerType === option.id && <Check className="size-3.5 text-primary" />}
                  </span>
                  <span className="mt-1 block text-[11px] text-muted-foreground">{option.sub}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-2.5">
            <Label>Buyer roles</Label>
            <div className="flex flex-wrap gap-1.5">
              {STANDARD_ROLES.map((role) => (
                <button
                  key={role}
                  type="button"
                  aria-pressed={preferences.buyerRoles.includes(role)}
                  onClick={() => toggle("buyerRoles", role)}
                  className={chip(preferences.buyerRoles.includes(role))}
                >
                  {preferences.buyerRoles.includes(role) && <Check aria-hidden="true" className="size-3.5 text-primary" />}
                  {role}
                </button>
              ))}
            </div>
            <Input
              aria-label="Additional buyer roles"
              placeholder="Custom buyer roles (comma separated)"
              value={preferences.buyerRoles.filter((role) => !STANDARD_ROLES.includes(role)).join(", ")}
              onChange={(e) => {
                const standard = preferences.buyerRoles.filter((role) => STANDARD_ROLES.includes(role));
                setPreferences((p) => ({
                  ...p,
                  buyerRoles: [...standard, ...splitPreferenceText(e.target.value, 15 - standard.length)],
                }));
              }}
            />
          </div>

          <div className="grid gap-2.5">
            <Label>Company size</Label>
            <div className="flex flex-wrap gap-1.5">
              {COMPANY_SIZES.map((size) => (
                <button
                  key={size}
                  type="button"
                  aria-pressed={preferences.companySizes.includes(size)}
                  onClick={() => toggle("companySizes", size)}
                  className={chip(preferences.companySizes.includes(size))}
                >
                  {preferences.companySizes.includes(size) && <Check aria-hidden="true" className="size-3.5 text-primary" />}
                  {size}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="edit-industries">Industries</Label>
              <Input
                id="edit-industries"
                value={preferences.industries.join(", ")}
                onChange={(e) => setPreferences((p) => ({ ...p, industries: splitPreferenceText(e.target.value, 12) }))}
                placeholder="SaaS, fintech, ecommerce"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="edit-locations">Locations</Label>
              <Input
                id="edit-locations"
                value={preferences.locations.join(", ")}
                onChange={(e) => setPreferences((p) => ({ ...p, locations: splitPreferenceText(e.target.value, 12) }))}
                placeholder="United States, UK, remote"
              />
            </div>
          </div>

          <div className="grid gap-2.5">
            <Label>Buying signals</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              {targetSignalOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={preferences.signals.includes(option.id)}
                  onClick={() => toggle("signals", option.id)}
                  className={cn(
                    "flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                    preferences.signals.includes(option.id)
                      ? "border-primary/50 bg-primary/[0.07] ring-1 ring-primary/25"
                      : "border-border bg-background hover:border-border-strong hover:bg-surface-raised/60"
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 grid size-4 shrink-0 place-items-center rounded border",
                      preferences.signals.includes(option.id)
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-muted-foreground/30"
                    )}
                  >
                    {preferences.signals.includes(option.id) && <Check className="size-3" />}
                  </span>
                  <span>
                    <span className="block text-xs font-medium">{option.label}</span>
                    <span className="mt-0.5 block text-[11px] text-muted-foreground">{option.detail}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-2.5">
            <Label>Discovery sources</Label>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {targetSourceOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={preferences.sources.includes(option.id)}
                  onClick={() => toggle("sources", option.id)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                    preferences.sources.includes(option.id)
                      ? "border-primary/50 bg-primary/[0.07] ring-1 ring-primary/25"
                      : "border-border bg-background hover:border-border-strong hover:bg-surface-raised/60"
                  )}
                >
                  <span
                    className={cn(
                      "grid size-4 shrink-0 place-items-center rounded border",
                      preferences.sources.includes(option.id)
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-muted-foreground/30"
                    )}
                  >
                    {preferences.sources.includes(option.id) && <Check className="size-3" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-medium">{option.label}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{option.detail}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="edit-exclude-terms">Excluded topics</Label>
            <Input
              id="edit-exclude-terms"
              value={preferences.excludeTerms.join(", ")}
              onChange={(e) => setPreferences((p) => ({ ...p, excludeTerms: splitPreferenceText(e.target.value, 20) }))}
              placeholder="job seekers, internships, free templates"
            />
          </div>
      </SettingsCard>

      {message?.error && (
        <p role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {message.error}
        </p>
      )}
      {message?.success && (
        <p role="status" className="rounded-xl border border-primary/25 bg-primary/[0.06] px-4 py-3 text-sm text-foreground">
          {message.success}
        </p>
      )}

      <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/95 px-4 py-3 shadow-[0_16px_40px_-16px_rgba(0,0,0,0.65)] backdrop-blur">
        <Button
          type="button"
          variant="outline"
          onClick={() => setConfirmDelete(true)}
          disabled={pending}
          className="gap-2 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 className="size-4" />
          Delete business
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save business settings"}
        </Button>
      </div>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="mb-1 flex items-center gap-2 text-destructive">
              <ShieldAlert className="size-5" />
              <DialogTitle>Delete {business.name}?</DialogTitle>
            </div>
            <DialogDescription>
              This permanently removes {business.name}, all discovered leads, outreach history, and any active schedules for this workspace.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmDelete(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={handleDelete} disabled={pending}>
              {pending ? "Deleting…" : "Delete permanently"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
