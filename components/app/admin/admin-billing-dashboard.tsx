"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, RefreshCw, ShieldAlert, ShieldCheck, Wrench } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMicrosUsd } from "@/lib/billing/format";
import type { LegacyProAuditRow } from "@/lib/billing/migration";
import { formatUsdCents, type Plan, type SubscriptionState } from "@/lib/plans-config";

type CustomerRow = {
  id: number;
  email: string;
  name: string | null;
  plan: string;
  subscriptionState: string;
  billingInterval: string | null;
  monthlyRemaining: number;
  monthlyLimit: number;
  purchasedRemaining: number;
  trialRemaining: number;
  suspendedAt: string | null;
  bachsSubscriptionId: string | null;
};

type PaymentRow = {
  id: string;
  userId: number;
  userEmail: string | null;
  kind: string;
  status: string;
  amountCents: number;
  currency: string;
  failureMessage: string | null;
  createdAt: string;
};

type WebhookRow = {
  id: string;
  type: string;
  processingStatus: string;
  attempts: number;
  relatedUserId: number | null;
  errorMessage: string | null;
  receivedAt: string;
};

type CostAnalytics = {
  windowDays: number;
  totalRuns: number;
  avgStandardCostMicros: number;
  avgDeepCostMicros: number;
  avgCostMicros: number;
  medianCostMicros: number;
  p90CostMicros: number;
  costPerQualifiedLeadMicros: number;
  totalSpendMicros: number;
  totalCreditsConsumed: number;
  totalAllocatedMonthlyCredits: number;
  creditUtilizationPercent: number;
  estimatedMonthlyRevenueCents: number;
  grossMarginPercent: number | null;
  byMode: {
    quick: { runs: number; totalCostMicros: number; avgCostMicros: number };
    deep: { runs: number; totalCostMicros: number; avgCostMicros: number };
  };
  byTier: { tier: string; runs: number; totalCostMicros: number; creditsConsumed: number; leads: number }[];
  expensiveAccounts: { userId: number; email: string; plan: string; runs: number; totalCostMicros: number; creditsConsumed: number; leads: number }[];
};

const dateFmt = new Intl.DateTimeFormat("en-US", { dateStyle: "short", timeStyle: "short" });

export function AdminBillingDashboard({
  analytics,
  metrics,
  customers,
  payments,
  webhooks,
  legacyProReport,
  auditLogs,
}: {
  analytics: CostAnalytics;
  metrics: {
    planDistribution: { plan: string; count: number }[];
    trialStats: { total: number; active: number; converted: number; expired: number };
    topupSummary: { count: number; revenueCents: number };
    churnedCount: number;
  };
  customers: CustomerRow[];
  payments: PaymentRow[];
  webhooks: WebhookRow[];
  legacyProReport: LegacyProAuditRow[];
  auditLogs: {
    id: string;
    action: string;
    reason: string;
    targetUserId: number | null;
    createdAt: string;
  }[];
}) {
  const router = useRouter();
  const [selectedUserId, setSelectedUserId] = useState<number>(customers[0]?.id ?? 0);
  const [creditDelta, setCreditDelta] = useState<string>("5");
  const [creditBucket, setCreditBucket] = useState<"monthly" | "topup">("topup");
  const [targetPlan, setTargetPlan] = useState<Plan>("growth");
  const [targetState, setTargetState] = useState<SubscriptionState>("active");
  const [reason, setReason] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ error?: string; ok?: string } | null>(null);

  async function callAdmin(payload: Record<string, unknown>) {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/billing", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Admin action failed.");
      setStatusMsg({ ok: data.message || "Completed." });
      setReason("");
      router.refresh();
    } catch (err) {
      setStatusMsg({ error: err instanceof Error ? err.message : "Admin action failed." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {statusMsg?.error && (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {statusMsg.error}
        </p>
      )}
      {statusMsg?.ok && (
        <p role="status" className="rounded-xl border border-[#C3F432]/40 bg-[#C3F432]/10 px-4 py-3 text-sm">
          {statusMsg.ok}
        </p>
      )}

      {/* Unit Economics KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border bg-card p-5">
          <p className="text-xs text-muted-foreground">Avg standard / deep search cost</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">
            {formatMicrosUsd(analytics.avgStandardCostMicros)}{" "}
            <span className="text-sm font-normal text-muted-foreground">
              / {formatMicrosUsd(analytics.avgDeepCostMicros)}
            </span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Median {formatMicrosUsd(analytics.medianCostMicros)} · p90 {formatMicrosUsd(analytics.p90CostMicros)}
          </p>
        </div>

        <div className="rounded-2xl border bg-card p-5">
          <p className="text-xs text-muted-foreground">30d Variable Infra Spend</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">
            {formatMicrosUsd(analytics.totalSpendMicros)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Cost/qualified lead: {formatMicrosUsd(analytics.costPerQualifiedLeadMicros)} · {analytics.totalRuns} runs
          </p>
        </div>

        <div className="rounded-2xl border bg-card p-5">
          <p className="text-xs text-muted-foreground">MRR &amp; Gross Margin Estimate</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">
            {formatUsdCents(analytics.estimatedMonthlyRevenueCents)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Margin: {analytics.grossMarginPercent !== null ? `${analytics.grossMarginPercent}%` : "N/A"} · Credit util: {analytics.creditUtilizationPercent}%
          </p>
        </div>

        <div className="rounded-2xl border bg-card p-5">
          <p className="text-xs text-muted-foreground">Trials, Top-Ups &amp; Churn</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">
            {metrics.trialStats.converted}/{metrics.trialStats.total}{" "}
            <span className="text-sm font-normal text-muted-foreground">trials converted</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Top-ups: {metrics.topupSummary.count} ({formatUsdCents(metrics.topupSummary.revenueCents)}) · Churned: {metrics.churnedCount}
          </p>
        </div>
      </div>

      {/* Plan distribution & Cost by Tier / Mode */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="text-sm font-semibold">Plan distribution &amp; cost by tier</h2>
          <div className="mt-4 space-y-2 text-sm">
            {metrics.planDistribution.map((p) => {
              const tierCost = analytics.byTier.find((t) => t.tier === p.plan);
              return (
                <div key={p.plan} className="flex items-center justify-between border-b pb-2 last:border-0">
                  <span className="font-medium capitalize">{p.plan}</span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {p.count} accounts · {tierCost?.runs ?? 0} runs · {formatMicrosUsd(tierCost?.totalCostMicros ?? 0)} spend
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border bg-card p-5">
          <h2 className="text-sm font-semibold">Highest variable-cost accounts (30d)</h2>
          {analytics.expensiveAccounts.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">No persisted run cost records in the last 30 days yet.</p>
          ) : (
            <div className="mt-4 space-y-2 text-sm">
              {analytics.expensiveAccounts.slice(0, 8).map((acc) => (
                <div key={acc.userId} className="flex items-center justify-between border-b pb-2 last:border-0">
                  <span className="truncate">{acc.email} ({acc.plan})</span>
                  <span className="shrink-0 font-mono text-xs">
                    {formatMicrosUsd(acc.totalCostMicros)} · {acc.runs} runs · {acc.creditsConsumed} cr
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Auditable Admin Controls */}
      <section className="rounded-2xl border bg-card p-6">
        <div className="flex items-center gap-2">
          <Wrench className="size-4 text-[#C3F432]" />
          <h2 className="text-base font-semibold">Auditable Billing Controls</h2>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Every adjustment requires an audit reason and writes to <code className="rounded bg-muted px-1">admin_audit_logs</code> and <code className="rounded bg-muted px-1">credit_ledger_entries</code>.
        </p>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="space-y-1 text-xs font-medium">
            Target customer
            <select
              className="block h-9 w-full rounded-md border bg-background px-2.5 text-sm"
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(Number(e.target.value))}
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.id} · {c.email} ({c.plan} / {c.subscriptionState})
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium">
            Audit reason (required)
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Support compensation for failed provider outage"
            />
          </label>
        </div>

        <div className="mt-4 grid gap-4 border-t pt-4 md:grid-cols-3">
          <div className="space-y-2 rounded-xl border p-4">
            <p className="text-xs font-semibold">Grant / remove credits</p>
            <div className="flex gap-2">
              <Input
                type="number"
                value={creditDelta}
                onChange={(e) => setCreditDelta(e.target.value)}
                className="w-24"
              />
              <select
                className="h-9 flex-1 rounded-md border bg-background px-2 text-xs"
                value={creditBucket}
                onChange={(e) => setCreditBucket(e.target.value as "monthly" | "topup")}
              >
                <option value="topup">Top-up (12m)</option>
                <option value="monthly">Monthly cycle</option>
              </select>
            </div>
            <Button
              size="sm"
              className="w-full"
              disabled={busy || !selectedUserId || reason.trim().length < 5}
              onClick={() =>
                callAdmin({
                  action: "adjust_credits",
                  targetUserId: selectedUserId,
                  delta: Number(creditDelta),
                  bucket: creditBucket,
                  reason,
                })
              }
            >
              Apply credit adjustment
            </Button>
          </div>

          <div className="space-y-2 rounded-xl border p-4">
            <p className="text-xs font-semibold">Correct billing entitlement</p>
            <div className="flex gap-2">
              <select
                className="h-9 flex-1 rounded-md border bg-background px-2 text-xs"
                value={targetPlan}
                onChange={(e) => setTargetPlan(e.target.value as Plan)}
              >
                <option value="free">Free</option>
                <option value="starter">Starter</option>
                <option value="growth">Growth</option>
                <option value="agency">Agency</option>
                <option value="pro">Pro (Legacy)</option>
              </select>
              <select
                className="h-9 flex-1 rounded-md border bg-background px-2 text-xs"
                value={targetState}
                onChange={(e) => setTargetState(e.target.value as SubscriptionState)}
              >
                <option value="free">free</option>
                <option value="active">active</option>
                <option value="trialing">trialing</option>
                <option value="past_due">past_due</option>
                <option value="canceling">canceling</option>
                <option value="canceled">canceled</option>
                <option value="expired">expired</option>
                <option value="suspended">suspended</option>
              </select>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="w-full"
              disabled={busy || !selectedUserId || reason.trim().length < 5}
              onClick={() =>
                callAdmin({
                  action: "set_entitlement",
                  targetUserId: selectedUserId,
                  plan: targetPlan,
                  subscriptionState: targetState,
                  reason,
                })
              }
            >
              Update entitlement
            </Button>
          </div>

          <div className="space-y-2 rounded-xl border p-4">
            <p className="text-xs font-semibold">Reconcile &amp; account safety</p>
            <Button
              size="sm"
              variant="outline"
              className="w-full gap-1.5"
              disabled={busy || !selectedUserId || reason.trim().length < 3}
              onClick={() =>
                callAdmin({
                  action: "reconcile_user",
                  targetUserId: selectedUserId,
                  reason: reason || "Admin reconciliation",
                })
              }
            >
              <RefreshCw className="size-3.5" />
              Reconcile with Bachs
            </Button>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="destructive"
                className="flex-1 gap-1"
                disabled={busy || !selectedUserId || reason.trim().length < 5}
                onClick={() =>
                  callAdmin({
                    action: "toggle_suspend",
                    targetUserId: selectedUserId,
                    suspend: true,
                    reason,
                  })
                }
              >
                <ShieldAlert className="size-3.5" />
                Suspend
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="flex-1 gap-1"
                disabled={busy || !selectedUserId || reason.trim().length < 5}
                onClick={() =>
                  callAdmin({
                    action: "toggle_suspend",
                    targetUserId: selectedUserId,
                    suspend: false,
                    reason,
                  })
                }
              >
                <ShieldCheck className="size-3.5" />
                Restore
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Customer Subscriptions Table */}
      <section className="overflow-hidden rounded-2xl border bg-card">
        <div className="border-b px-6 py-4">
          <h2 className="text-base font-semibold">Customers &amp; Credit Balances</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="border-b bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">State</th>
                <th className="px-4 py-3">Monthly</th>
                <th className="px-4 py-3">Top-Up</th>
                <th className="px-4 py-3">Trial</th>
                <th className="px-4 py-3">Sub ID</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {customers.map((c) => (
                <tr key={c.id} className="hover:bg-muted/20">
                  <td className="px-4 py-3">
                    <p className="font-medium">{c.email}</p>
                    {c.name && <p className="text-muted-foreground">{c.name}</p>}
                  </td>
                  <td className="px-4 py-3 capitalize font-medium">
                    {c.plan} {c.billingInterval ? `(${c.billingInterval})` : ""}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={c.suspendedAt ? "destructive" : "outline"}>{c.subscriptionState}</Badge>
                  </td>
                  <td className="px-4 py-3 font-mono">{c.monthlyRemaining}/{c.monthlyLimit}</td>
                  <td className="px-4 py-3 font-mono">{c.purchasedRemaining}</td>
                  <td className="px-4 py-3 font-mono">{c.trialRemaining}</td>
                  <td className="px-4 py-3 font-mono text-muted-foreground">
                    {c.bachsSubscriptionId ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Legacy Pro Migration Report */}
      <section className="rounded-2xl border bg-card p-6">
        <h2 className="text-base font-semibold">Legacy Pro Migration Report</h2>
        {legacyProReport.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            No legacy Pro subscribers found in this environment.
          </p>
        ) : (
          <ul className="mt-4 divide-y text-xs">
            {legacyProReport.map((row) => (
              <li key={row.userId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium">{row.email} (#{row.userId})</p>
                  <p className="text-muted-foreground">{row.recommendedAction}</p>
                </div>
                {!row.legacyProMigratedAt && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      callAdmin({
                        action: "migrate_legacy_pro",
                        targetUserId: row.userId,
                        reason: "Migrate legacy Pro commitment without silent downgrade",
                      })
                    }
                  >
                    Run safe migration
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Webhooks & Recent Payments & Audit Logs */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border bg-card p-6">
          <h2 className="text-base font-semibold">Webhook Events &amp; Errors</h2>
          {webhooks.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">No Bachs webhook events received yet.</p>
          ) : (
            <ul className="mt-4 divide-y text-xs">
              {webhooks.map((w) => (
                <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="font-mono font-medium">{w.type}</p>
                    <p className="truncate text-muted-foreground">
                      {w.id} · Attempts: {w.attempts} · {dateFmt.format(new Date(w.receivedAt))}
                    </p>
                    {w.errorMessage && (
                      <p className="mt-0.5 flex items-center gap-1 text-destructive">
                        <AlertTriangle className="size-3" /> {w.errorMessage}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={w.processingStatus === "failed" ? "destructive" : "outline"}>
                      {w.processingStatus}
                    </Badge>
                    {(w.processingStatus === "failed" || w.processingStatus === "ignored") && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() =>
                          callAdmin({
                            action: "replay_webhook",
                            eventId: w.id,
                            reason: "Admin webhook replay",
                          })
                        }
                      >
                        Replay
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border bg-card p-6">
          <h2 className="text-base font-semibold">Recent Payments &amp; Audit Log</h2>
          {payments.length === 0 && auditLogs.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">No transactions or admin actions logged yet.</p>
          ) : (
            <div className="mt-4 space-y-4 text-xs">
              {payments.slice(0, 8).map((p) => (
                <div key={p.id} className="flex items-center justify-between border-b pb-2">
                  <div>
                    <p className="font-medium">{p.userEmail ?? `user#${p.userId}`} · {p.kind}</p>
                    <p className="text-muted-foreground">{dateFmt.format(new Date(p.createdAt))}</p>
                  </div>
                  <span className="font-mono">
                    {formatUsdCents(p.amountCents, { showZeroDecimals: false })} ({p.status})
                  </span>
                </div>
              ))}
              {auditLogs.slice(0, 6).map((a) => (
                <div key={a.id} className="rounded-lg border bg-muted/30 p-2.5">
                  <p className="font-medium">
                    [Audit] {a.action} {a.targetUserId ? `(user #${a.targetUserId})` : ""}
                  </p>
                  <p className="text-muted-foreground">{a.reason}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
