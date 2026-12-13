"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Unplug,
  X,
} from "lucide-react";
import {
  createGoogleSheetAction,
  disconnectIntegrationAction,
  refreshIntegrationsAction,
  saveIntegrationConfigAction,
  testIntegrationAction,
} from "@/app/actions/integrations";
import { ConnectorLogo } from "@/components/app/connector-logo";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { UserIntegration } from "@/db/schema";
import {
  CATEGORY_LABEL,
  INTEGRATION_CATEGORIES,
  INTEGRATION_PROVIDERS,
  type IntegrationCategory,
  type IntegrationProvider,
  type IntegrationProviderMeta,
} from "@/lib/integrations/providers";
import { PLAN_CATALOG, type Plan, type PlanFeatures } from "@/lib/plans-config";
import { cn } from "@/lib/utils";

type TargetOption = { id: string; name?: string; title?: string; isPrivate?: boolean };
type StatusFilter = "all" | "connected" | "disconnected";
type CategoryFilter = "all" | IntegrationCategory;

const STATUS_LABEL: Record<string, string> = {
  connected: "Connected",
  pending: "Pending auth",
  expired: "Reconnect needed",
  error: "Needs attention",
  disconnected: "Not connected",
};

function StatusPill({ status }: { status: string }) {
  const connected = status === "connected";
  const needsAttention = status === "expired" || status === "error";

  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2 text-[11px] font-medium",
        connected && "border-primary/40 bg-primary/10 text-primary",
        needsAttention && "border-amber-500/30 bg-amber-500/10 text-amber-500 dark:text-amber-300",
        status === "pending" && "border-border bg-muted text-muted-foreground",
        !connected && !needsAttention && status !== "pending" && "border-border bg-transparent text-muted-foreground",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 rounded-full",
          connected && "bg-primary",
          needsAttention && "bg-amber-500",
          status === "pending" && "bg-muted-foreground",
          !connected && !needsAttention && status !== "pending" && "bg-muted-foreground/60",
        )}
      />
      {STATUS_LABEL[status] ?? "Not connected"}
    </span>
  );
}

function FilterChip({
  active,
  onClick,
  children,
  tone = "brand",
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  tone?: "brand" | "neutral";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "h-8 shrink-0 rounded-full border px-3 text-[12.5px] font-medium transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        active
          ? tone === "brand"
            ? "border-primary bg-primary text-primary-foreground"
            : "border-border-strong bg-surface-raised text-foreground"
          : "border-border text-muted-foreground hover:border-border-strong hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function ConnectorCard({
  meta,
  row,
  configured,
  limitReached,
}: {
  meta: IntegrationProviderMeta;
  row: UserIntegration | null;
  configured: boolean;
  limitReached: boolean;
}) {
  const router = useRouter();
  const connected = row?.status === "connected";

  const [connecting, setConnecting] = useState(false);
  const [pending, startTransition] = useTransition();
  const [autoSync, setAutoSync] = useState(row?.autoSync ?? false);
  const [minScore, setMinScore] = useState(row?.minScore ?? 75);
  const [channelId, setChannelId] = useState(row?.config?.channelId ?? "");
  const [channelName, setChannelName] = useState(row?.config?.channelName ?? "");
  const [spreadsheetInput, setSpreadsheetInput] = useState(row?.config?.spreadsheetId ?? "");
  const [sheetName, setSheetName] = useState(row?.config?.sheetName ?? "Sheet1");
  const [databaseId, setDatabaseId] = useState(row?.config?.databaseId ?? "");
  const [databaseTitle, setDatabaseTitle] = useState(row?.config?.databaseTitle ?? "");
  const [targets, setTargets] = useState<TargetOption[]>([]);
  const [loadingTargets, setLoadingTargets] = useState(false);
  const [feedback, setFeedback] = useState<{ error?: string; success?: string } | null>(null);

  async function startOAuth() {
    setFeedback(null);
    setConnecting(true);
    try {
      const response = await fetch("/api/integrations/connect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provider: meta.id }),
      });
      const data = (await response.json().catch(() => ({}))) as { redirectUrl?: string; error?: string };
      if (!response.ok || !data.redirectUrl) {
        throw new Error(data.error || `Could not start ${meta.name} connection.`);
      }
      window.location.assign(data.redirectUrl);
    } catch (err) {
      setFeedback({ error: err instanceof Error ? err.message : "Could not connect." });
      setConnecting(false);
    }
  }

  async function loadTargets() {
    if (meta.id !== "slack" && meta.id !== "notion") return;
    setFeedback(null);
    setLoadingTargets(true);
    try {
      const response = await fetch(`/api/integrations/targets?provider=${meta.id}`);
      const data = (await response.json().catch(() => ({}))) as { targets?: TargetOption[]; error?: string };
      if (!response.ok || !data.targets) {
        throw new Error(data.error || `Could not load ${meta.name} destinations.`);
      }
      setTargets(data.targets);
      if (!data.targets.length) {
        setFeedback({
          error:
            meta.id === "slack"
              ? "No Slack channels found. Invite the app to a channel first."
              : "No Notion databases shared. Grant access to at least one database when connecting.",
        });
      }
    } catch (err) {
      setFeedback({ error: err instanceof Error ? err.message : "Could not load targets." });
    } finally {
      setLoadingTargets(false);
    }
  }

  function saveConfig() {
    setFeedback(null);
    startTransition(async () => {
      const result = await saveIntegrationConfigAction({
        provider: meta.id,
        autoSync,
        minScore,
        channelId: meta.id === "slack" ? channelId || null : undefined,
        channelName: meta.id === "slack" ? channelName || null : undefined,
        spreadsheetInput: meta.id === "googlesheets" ? spreadsheetInput || null : undefined,
        sheetName: meta.id === "googlesheets" ? sheetName || "Sheet1" : undefined,
        databaseId: meta.id === "notion" ? databaseId || null : undefined,
        databaseTitle: meta.id === "notion" ? databaseTitle || null : undefined,
      });
      if ("error" in result) setFeedback({ error: result.error ?? "Could not save settings." });
      else {
        setFeedback({ success: "Integration settings saved." });
        router.refresh();
      }
    });
  }

  function createSheet() {
    setFeedback(null);
    startTransition(async () => {
      const result = await createGoogleSheetAction("Flowmuse Leads");
      if ("error" in result) {
        setFeedback({ error: result.error ?? "Could not create sheet." });
      } else {
        setSpreadsheetInput(result.spreadsheetId ?? "");
        setSheetName(result.sheetName ?? "Sheet1");
        setFeedback({ success: `Created "${result.spreadsheetName}" with lead headers.` });
        router.refresh();
      }
    });
  }

  function runTest() {
    setFeedback(null);
    startTransition(async () => {
      const result = await testIntegrationAction(meta.id);
      if ("error" in result) setFeedback({ error: result.error ?? "Test failed." });
      else setFeedback({ success: result.message ?? "Connection verified." });
    });
  }

  function disconnect() {
    setFeedback(null);
    startTransition(async () => {
      const result = await disconnectIntegrationAction(meta.id);
      if ("error" in result) setFeedback({ error: result.error ?? "Could not disconnect." });
      else {
        setFeedback({ success: `Disconnected ${meta.name}.` });
        router.refresh();
      }
    });
  }

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors duration-200 hover:border-border-strong">
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex items-start gap-3.5">
          <ConnectorLogo src={meta.logo} name={meta.name} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h2 className="truncate text-[15px] leading-6 font-semibold tracking-[-0.01em]">{meta.name}</h2>
              <StatusPill status={row?.status ?? "disconnected"} />
            </div>
            <p className="mt-0.5 text-[10.5px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              {CATEGORY_LABEL[meta.category]}
            </p>
          </div>
        </div>

        <p className="text-[13px] leading-5 text-muted-foreground">{meta.description}</p>

        <dl className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <ShieldCheck aria-hidden="true" className="size-3.5 text-muted-foreground/70" />
            <dt className="sr-only">Connection method</dt>
            <dd>{meta.connectionMethod}</dd>
          </div>
          <div className="flex items-center gap-1.5">
            <Link2 aria-hidden="true" className="size-3.5 text-muted-foreground/70" />
            <dt className="sr-only">Destination</dt>
            <dd>{meta.destination}</dd>
          </div>
        </dl>

        {!configured && !connected && (
          <p className="rounded-lg border border-dashed border-border px-3 py-2 text-[11px] leading-5 text-muted-foreground">
            Set <code className="font-mono text-foreground">COMPOSIO_API_KEY</code> in{" "}
            <code className="font-mono text-foreground">.env.local</code> to enable OAuth connections.
          </p>
        )}

        {row?.lastError && !connected && (
          <p className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2 text-[11.5px] leading-5 text-amber-600 dark:text-amber-300">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            {row.lastError}
          </p>
        )}

        {connected && (
          <div className="space-y-4 rounded-xl border border-border bg-muted/20 p-4">
            {meta.id === "slack" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-muted-foreground" htmlFor="slack-channel">
                    Destination channel
                  </label>
                  <Button type="button" size="xs" variant="ghost" onClick={loadTargets} disabled={loadingTargets}>
                    <RefreshCw className={cn("size-3", loadingTargets && "animate-spin")} />
                    {targets.length ? "Refresh" : "Load channels"}
                  </Button>
                </div>
                {targets.length > 0 ? (
                  <select
                    id="slack-channel"
                    value={channelId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const found = targets.find((t) => t.id === nextId);
                      setChannelId(nextId);
                      setChannelName(found?.name ?? "");
                    }}
                    className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Choose a Slack channel…</option>
                    {targets.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.isPrivate ? "🔒 " : "#"}
                        {ch.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    id="slack-channel"
                    value={channelId}
                    onChange={(e) => setChannelId(e.target.value)}
                    placeholder={channelName ? `#${channelName} (${channelId})` : "Click 'Load channels' or enter Channel ID"}
                  />
                )}
              </div>
            )}

            {meta.id === "notion" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-muted-foreground" htmlFor="notion-db">
                    Target database
                  </label>
                  <Button type="button" size="xs" variant="ghost" onClick={loadTargets} disabled={loadingTargets}>
                    <RefreshCw className={cn("size-3", loadingTargets && "animate-spin")} />
                    {targets.length ? "Refresh" : "Load databases"}
                  </Button>
                </div>
                {targets.length > 0 ? (
                  <select
                    id="notion-db"
                    value={databaseId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const found = targets.find((t) => t.id === nextId);
                      setDatabaseId(nextId);
                      setDatabaseTitle(found?.title ?? "");
                    }}
                    className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Choose a Notion database…</option>
                    {targets.map((db) => (
                      <option key={db.id} value={db.id}>
                        {db.title || db.id}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    id="notion-db"
                    value={databaseId}
                    onChange={(e) => setDatabaseId(e.target.value)}
                    placeholder={databaseTitle ? `${databaseTitle} (${databaseId})` : "Click 'Load databases' or paste Database ID"}
                  />
                )}
              </div>
            )}

            {meta.id === "googlesheets" && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-muted-foreground" htmlFor="gsheet-id">
                    Spreadsheet URL or ID
                  </label>
                  <Button type="button" size="xs" variant="secondary" onClick={createSheet} disabled={pending}>
                    <Sparkles className="size-3" />
                    Create Flowmuse Leads sheet
                  </Button>
                </div>
                <Input
                  id="gsheet-id"
                  value={spreadsheetInput}
                  onChange={(e) => setSpreadsheetInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                />
                <div className="flex items-center gap-2">
                  <label className="text-xs text-muted-foreground" htmlFor="gsheet-tab">
                    Tab name
                  </label>
                  <Input
                    id="gsheet-tab"
                    value={sheetName}
                    onChange={(e) => setSheetName(e.target.value)}
                    className="h-8 max-w-40 text-xs"
                    placeholder="Sheet1"
                  />
                  {row?.config?.spreadsheetId && (
                    <a
                      href={`https://docs.google.com/spreadsheets/d/${row.config.spreadsheetId}/edit`}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-auto inline-flex items-center gap-1 text-xs text-primary hover:underline"
                    >
                      Open sheet <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {meta.supportsAutoSync && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={autoSync}
                    onChange={(e) => setAutoSync(e.target.checked)}
                    className="size-4 rounded border-input accent-primary"
                  />
                  Auto-sync qualified leads after runs
                </label>

                {meta.supportsScoreThreshold && (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    Min score
                    <Input
                      type="number"
                      min={40}
                      max={100}
                      value={minScore}
                      onChange={(e) => setMinScore(Math.max(40, Math.min(100, Number(e.target.value) || 75)))}
                      className="h-8 w-20 text-xs tabular-nums"
                    />
                  </label>
                )}
              </div>
            )}

            {meta.id === "gmail" && (
              <p className="text-xs leading-5 text-muted-foreground">
                Gmail is ready. Open any lead with an email in{" "}
                <Link href="/inbox" className="font-medium text-primary hover:underline">
                  Outreach inbox
                </Link>{" "}
                and click <strong className="font-semibold text-foreground">Save to Gmail Drafts</strong>—Flowmuse never
                sends cold emails automatically.
              </p>
            )}
          </div>
        )}

        {feedback && (
          <p
            role="status"
            className={cn(
              "flex items-start gap-1.5 text-[11.5px] leading-5",
              feedback.error ? "text-red-500 dark:text-red-400" : "text-primary",
            )}
          >
            {feedback.error ? (
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            ) : (
              <CheckCircle2 aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            )}
            {feedback.error ?? feedback.success}
          </p>
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/10 px-5 py-3.5">
        {connected ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {(meta.supportsAutoSync || meta.needsTarget) && (
                <Button type="button" size="sm" onClick={saveConfig} disabled={pending}>
                  {pending ? "Saving…" : "Save settings"}
                </Button>
              )}
              <Button type="button" size="sm" variant="outline" onClick={runTest} disabled={pending}>
                Test
              </Button>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive"
              onClick={disconnect}
              disabled={pending}
            >
              <Unplug className="size-3.5" />
              Disconnect
            </Button>
          </>
        ) : (
          <>
            <span className="text-[11px] text-muted-foreground">
              {limitReached ? "Plan limit reached" : "One-click OAuth 2.0"}
            </span>
            <div className="flex items-center gap-2">
              {(row?.status === "pending" || row?.status === "expired" || row?.status === "error") && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-muted-foreground hover:text-destructive"
                  onClick={disconnect}
                  disabled={pending || connecting}
                >
                  <Unplug className="size-3.5" />
                  {row.status === "pending" ? "Cancel" : "Disconnect"}
                </Button>
              )}
              <Button type="button" size="sm" onClick={startOAuth} disabled={connecting || !configured}>
                {connecting ? <Loader2 className="size-3.5 animate-spin" /> : <Link2 className="size-3.5" />}
                {connecting
                  ? "Redirecting…"
                  : row?.status === "expired" || row?.status === "error"
                    ? `Reconnect ${meta.name}`
                    : `Connect ${meta.name}`}
              </Button>
            </div>
          </>
        )}
      </footer>
    </article>
  );
}

export function IntegrationsSettings({
  integrations,
  readiness,
  plan,
  connectedLimit,
  features,
  banner,
}: {
  integrations: UserIntegration[];
  readiness: Record<IntegrationProvider, boolean>;
  plan: Plan;
  connectedLimit: number | null;
  features?: PlanFeatures;
  banner: { type: "success" | "error"; text: string } | null;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [refreshNote, setRefreshNote] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");

  const connectedCount = integrations.filter((i) => i.status === "connected").length;
  const planName = PLAN_CATALOG[plan].name;
  const effectiveFeatures = features ?? PLAN_CATALOG[plan].features;
  const allowanceLabel =
    connectedLimit === null
      ? "Unlimited"
      : connectedLimit === 0
        ? "Upgrade required"
        : `${connectedLimit} connected app${connectedLimit === 1 ? "" : "s"}`;
  const limitReached = connectedLimit !== null && connectedCount >= connectedLimit;
  const filtering = query.trim().length > 0 || category !== "all" || status !== "all";

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return INTEGRATION_PROVIDERS.filter((meta) => {
      const row = integrations.find((item) => item.provider === meta.id) ?? null;
      const isConnected = row?.status === "connected";
      if (status === "connected" && !isConnected) return false;
      if (status === "disconnected" && isConnected) return false;
      if (category !== "all" && meta.category !== category) return false;
      if (!needle) return true;
      return [meta.name, meta.description, meta.destination, CATEGORY_LABEL[meta.category]]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [query, category, status, integrations]);

  function syncStatuses() {
    setRefreshNote(null);
    startRefresh(async () => {
      const result = await refreshIntegrationsAction();
      if ("error" in result) setRefreshNote(result.error ?? "Could not refresh statuses.");
      else setRefreshNote("Connection statuses are up to date.");
      router.refresh();
    });
  }

  function resetFilters() {
    setQuery("");
    setCategory("all");
    setStatus("all");
  }

  const progress =
    connectedLimit === null
      ? null
      : Math.min(100, Math.round((connectedCount / Math.max(1, connectedLimit)) * 100));

  return (
    <div className="space-y-6">
      {banner && (
        <div
          role="status"
          className={cn(
            "flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm",
            banner.type === "error"
              ? "border-destructive/30 bg-destructive/[0.06] text-destructive"
              : "border-primary/30 bg-primary/[0.07] text-foreground",
          )}
        >
          {banner.type === "error" ? (
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          ) : (
            <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
          )}
          <span className="leading-6">{banner.text}</span>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-6 items-center rounded-full bg-primary px-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-primary-foreground">
                {planName} plan
              </span>
              <span className="text-[11.5px] text-muted-foreground">Allowance: {allowanceLabel}</span>
            </div>
            <p className="mt-2 text-sm font-medium tabular-nums">
              {connectedCount} active {connectedCount === 1 ? "integration" : "integrations"}
              <span className="font-normal text-muted-foreground">
                {" · "}
                {INTEGRATION_PROVIDERS.length} available
              </span>
            </p>
            <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
              {effectiveFeatures.crmSync && effectiveFeatures.slack
                ? `${planName} includes full CRM synchronization, Slack, and productivity integrations.`
                : effectiveFeatures.basicIntegrations
                  ? `${planName} includes up to ${connectedLimit ?? 2} basic integrations (Google Sheets, Notion, Gmail). Upgrade to Growth for HubSpot CRM sync and Slack.`
                  : "Free includes basic lead management. Upgrade to Starter for basic integrations or Growth for HubSpot CRM & Slack."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={syncStatuses} disabled={refreshing}>
              <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
              Refresh status
            </Button>
            {(!effectiveFeatures.crmSync || !effectiveFeatures.slack) && (
              <Link href="/billing" className={cn(buttonVariants({ size: "sm" }))}>
                Upgrade plan
              </Link>
            )}
          </div>
        </div>

        {progress !== null && (
          <div className="h-px w-full bg-border" role="presentation">
            <div
              className="h-px bg-primary transition-[width] duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        )}
        <p aria-live="polite" className="sr-only">
          {refreshNote}
        </p>
      </section>

      <div className="space-y-3" role="search">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative w-full sm:max-w-xs">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <label htmlFor="integration-search" className="sr-only">
              Search integrations
            </label>
            <Input
              id="integration-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search integrations…"
              className="h-8 pl-8"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-1.5 grid size-5 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(["all", "connected", "disconnected"] as const).map((value) => (
              <FilterChip key={value} active={status === value} tone="neutral" onClick={() => setStatus(value)}>
                {value === "all" ? "All apps" : value === "connected" ? "Connected" : "Not connected"}
              </FilterChip>
            ))}
          </div>
        </div>

        <div className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 py-0.5">
          <FilterChip active={category === "all"} onClick={() => setCategory("all")}>
            All
          </FilterChip>
          {INTEGRATION_CATEGORIES.map((item) => (
            <FilterChip key={item.id} active={category === item.id} onClick={() => setCategory(item.id)}>
              {item.label}
            </FilterChip>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 pt-0.5">
          <p aria-live="polite" className="text-[11.5px] text-muted-foreground tabular-nums">
            {visible.length} of {INTEGRATION_PROVIDERS.length} integrations
          </p>
          {filtering && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-[11.5px] font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {visible.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {visible.map((meta) => {
            const row = integrations.find((item) => item.provider === meta.id) ?? null;
            const featureBlocked =
              meta.id === "hubspot"
                ? !effectiveFeatures.crmSync
                : meta.id === "slack"
                  ? !effectiveFeatures.slack
                  : !effectiveFeatures.basicIntegrations;
            return (
              <ConnectorCard
                key={`${meta.id}:${row?.status ?? "disconnected"}:${row?.connectedAccountId ?? "none"}`}
                meta={meta}
                row={row}
                configured={readiness[meta.id]}
                limitReached={(limitReached || featureBlocked) && row?.status !== "connected"}
              />
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-border px-6 py-14 text-center">
          <p className="text-sm font-medium">No integrations match your filters</p>
          <p className="mt-1 text-xs text-muted-foreground">Try another search, category, or connection status.</p>
          <Button type="button" size="sm" variant="outline" className="mt-4" onClick={resetFilters}>
            Clear filters
          </Button>
        </div>
      )}
    </div>
  );
}
