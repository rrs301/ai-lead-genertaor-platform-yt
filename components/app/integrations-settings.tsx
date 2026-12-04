"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  CheckCircle2,
  Database,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Loader2,
  Mail,
  MessageSquare,
  Plug,
  RefreshCw,
  Sparkles,
  Unplug,
} from "lucide-react";
import {
  createGoogleSheetAction,
  disconnectIntegrationAction,
  refreshIntegrationsAction,
  saveIntegrationConfigAction,
  testIntegrationAction,
} from "@/app/actions/integrations";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { UserIntegration } from "@/db/schema";
import {
  INTEGRATION_PROVIDERS,
  type IntegrationProvider,
  type IntegrationProviderMeta,
} from "@/lib/integrations/providers";
import { cn } from "@/lib/utils";

type TargetOption = { id: string; name?: string; title?: string; isPrivate?: boolean };

const PROVIDER_ICON: Record<IntegrationProvider, typeof Plug> = {
  hubspot: Database,
  googlesheets: FileSpreadsheet,
  notion: Database,
  slack: MessageSquare,
  gmail: Mail,
};

function StatusBadge({ status }: { status: string }) {
  if (status === "connected") {
    return (
      <Badge variant="default" className="gap-1 bg-emerald-600 text-white hover:bg-emerald-600">
        <CheckCircle2 className="size-3" />
        Connected
      </Badge>
    );
  }
  if (status === "pending") {
    return <Badge variant="secondary">Pending auth</Badge>;
  }
  if (status === "expired" || status === "error") {
    return <Badge variant="destructive">Needs attention</Badge>;
  }
  return <Badge variant="outline">Not connected</Badge>;
}

function IntegrationCard({
  meta,
  row,
  configured,
}: {
  meta: IntegrationProviderMeta;
  row: UserIntegration | null;
  configured: boolean;
}) {
  const router = useRouter();
  const Icon = PROVIDER_ICON[meta.id];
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
    <section className="flex flex-col justify-between overflow-hidden rounded-2xl border bg-card shadow-sm shadow-black/[0.03]">
      <div className="space-y-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl border bg-secondary/70 text-foreground">
              <Icon className="size-4.5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold">{meta.name}</h2>
                <StatusBadge status={row?.status ?? "disconnected"} />
              </div>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">{meta.description}</p>
            </div>
          </div>
        </div>

        {!configured && !connected && (
          <p className="rounded-xl border border-dashed bg-muted/30 px-3 py-2 text-[11px] leading-5 text-muted-foreground">
            Set <code className="font-mono text-foreground">COMPOSIO_API_KEY</code> in{" "}
            <code className="font-mono text-foreground">.env.local</code> to enable OAuth connections.
          </p>
        )}

        {row?.lastError && (
          <p className="rounded-xl border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-xs text-destructive">
            {row.lastError}
          </p>
        )}

        {connected && (
          <div className="space-y-4 rounded-xl border bg-muted/20 p-4">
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
              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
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
                and click <strong>Save to Gmail Drafts</strong>—Flowmuse never sends cold emails automatically.
              </p>
            )}
          </div>
        )}

        {feedback && (
          <p
            role="status"
            className={cn(
              "text-xs",
              feedback.error ? "text-destructive" : "text-emerald-600 dark:text-emerald-400",
            )}
          >
            {feedback.error ?? feedback.success}
          </p>
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/15 px-5 py-3.5 sm:px-6">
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
            <span className="text-[11px] text-muted-foreground">Powered by Composio Managed OAuth</span>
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
    </section>
  );
}

export function IntegrationsSettings({
  integrations,
  readiness,
  isPro,
  banner,
}: {
  integrations: UserIntegration[];
  readiness: Record<IntegrationProvider, boolean>;
  isPro: boolean;
  banner: { type: "success" | "error"; text: string } | null;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();

  const connectedCount = integrations.filter((i) => i.status === "connected").length;

  function syncStatuses() {
    startRefresh(async () => {
      await refreshIntegrationsAction();
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {banner && (
        <div
          role="status"
          className={cn(
            "rounded-2xl border px-4 py-3 text-sm",
            banner.type === "error"
              ? "border-destructive/30 bg-destructive/[0.06] text-destructive"
              : "border-emerald-500/30 bg-emerald-500/[0.08] text-emerald-700 dark:text-emerald-300",
          )}
        >
          {banner.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-5 py-4">
        <div className="space-y-0.5">
          <p className="text-sm font-medium">
            {isPro
              ? `Pro workspace · ${connectedCount} of ${INTEGRATION_PROVIDERS.length} connected`
              : `Free plan · ${Math.min(connectedCount, 1)} of 1 integration active`}
          </p>
          <p className="text-xs text-muted-foreground">
            {isPro
              ? "Connect any combination of CRMs, Slack alerts, and Gmail drafts."
              : "Free includes 1 active third-party integration. Upgrade to Pro to connect all tools."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={syncStatuses} disabled={refreshing}>
            <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
            Refresh status
          </Button>
          {!isPro && (
            <Link href="/billing" className={cn(buttonVariants({ size: "sm" }))}>
              Upgrade to Pro
            </Link>
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {INTEGRATION_PROVIDERS.map((meta) => {
          const row = integrations.find((item) => item.provider === meta.id) ?? null;
          return (
            <IntegrationCard
              key={`${meta.id}:${row?.status ?? "disconnected"}:${row?.connectedAccountId ?? "none"}`}
              meta={meta}
              row={row}
              configured={readiness[meta.id]}
            />
          );
        })}
      </div>
    </div>
  );
}
