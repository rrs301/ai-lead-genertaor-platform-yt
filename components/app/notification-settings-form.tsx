"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { Bell, Check, Clock3, Mail, Send, ShieldCheck, Sparkles, Webhook } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SettingsCard } from "@/components/app/settings-card";
import { notificationAction, saveNotificationPreferencesAction } from "@/app/actions/notifications";
import type { getNotificationPreferences, WebhookFormat } from "@/lib/notifications";

type Preferences = Awaited<ReturnType<typeof getNotificationPreferences>>;

function ToggleRow({
  icon: Icon,
  title,
  detail,
  checked,
  onChange,
  disabled = false,
}: {
  icon: typeof Bell;
  title: string;
  detail: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label
      className={`flex items-center gap-3 py-2.5 ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-md border border-border bg-surface-raised text-muted-foreground">
        <Icon className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[12.5px] font-medium">{title}</span>
        <span className="mt-0.5 block text-[11.5px] leading-4 text-muted-foreground">{detail}</span>
      </span>
      <input
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span
        aria-hidden="true"
        className="relative h-5 w-9 shrink-0 rounded-full border border-input bg-secondary transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-3.5 after:rounded-full after:bg-background after:shadow-sm after:transition-transform peer-checked:border-primary peer-checked:bg-primary peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-disabled:opacity-60"
      />
    </label>
  );
}

export function NotificationSettingsForm({
  preferences,
  hasSavedPreferences,
  resendReady,
  schedulerReady,
  isProduction,
  isPro,
}: {
  preferences: Preferences;
  hasSavedPreferences: boolean;
  resendReady: boolean;
  schedulerReady: boolean;
  isProduction: boolean;
  isPro: boolean;
}) {
  const [value, setValue] = useState({
    inAppEnabled: preferences.inAppEnabled,
    emailEnabled: preferences.emailEnabled,
    emailFrequency: preferences.emailFrequency as "immediate" | "daily",
    leadAlertsEnabled: preferences.leadAlertsEnabled,
    leadScoreThreshold: preferences.leadScoreThreshold,
    runAlertsEnabled: preferences.runAlertsEnabled,
    scheduleAlertsEnabled: preferences.scheduleAlertsEnabled,
    digestTime: preferences.digestTime,
    timezone: preferences.timezone,
    webhookEnabled: preferences.webhookEnabled,
    webhookUrl: preferences.webhookUrl ?? "",
    webhookFormat: (preferences.webhookFormat === "slack" || preferences.webhookFormat === "discord" ? preferences.webhookFormat : "json") as WebhookFormat,
  });
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ error?: string; success?: string } | null>(null);
  const [digestMessage, setDigestMessage] = useState<string | null>(null);
  const [webhookMessage, setWebhookMessage] = useState<{ error?: string; success?: string } | null>(null);

  useEffect(() => {
    if (hasSavedPreferences) return;
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!detected) return;
    const frame = window.requestAnimationFrame(() => {
      setValue((current) => (current.timezone === detected ? current : { ...current, timezone: detected }));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [hasSavedPreferences]);

  function save() {
    setMessage(null);
    startTransition(async () => {
      const result = await saveNotificationPreferencesAction(value);
      setMessage("error" in result ? { error: result.error ?? "Could not save notification preferences." } : { success: "Your preferences are saved." });
    });
  }

  function sendDigest() {
    setDigestMessage(null);
    startTransition(async () => {
      const result = await notificationAction({ type: "send-digest" });
      setDigestMessage("error" in result ? result.error ?? "Could not send the digest." : "Digest sent. Check your inbox.");
    });
  }

  function testWebhook() {
    setWebhookMessage(null);
    startTransition(async () => {
      const result = await notificationAction({
        type: "test-webhook",
        url: value.webhookUrl,
        format: value.webhookFormat,
      });
      setWebhookMessage(
        "error" in result
          ? { error: result.error ?? "Could not deliver the test webhook." }
          : { success: "Test signal delivered. Check your Slack/Discord/endpoint." }
      );
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17.5rem] lg:items-start">
      <div className="space-y-3.5">
        <SettingsCard
          icon={Bell}
          title="What Flowmuse should tell you"
          description="Choose which moments deserve your attention."
          bodyClassName="divide-y border-t border-border px-4 py-1"
        >
          <ToggleRow icon={Sparkles} title="High-intent leads" detail="Alert me when a new lead meets the score threshold." checked={value.leadAlertsEnabled} onChange={(leadAlertsEnabled) => setValue({ ...value, leadAlertsEnabled })} />
          {value.leadAlertsEnabled && (
            <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 pl-10">
              <div>
                <p className="text-[12.5px] font-medium">Minimum lead score</p>
                <p className="mt-0.5 text-[11.5px] leading-4 text-muted-foreground">Only notify me when the fit and intent score reaches this value.</p>
              </div>
              <label className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
                <Input type="number" min={40} max={100} step={5} className="h-8 w-16 text-center text-[12.5px] tabular-nums" value={value.leadScoreThreshold} onChange={(event) => setValue({ ...value, leadScoreThreshold: Number(event.target.value) })} aria-label="Minimum lead score" />
                <span>/ 100</span>
              </label>
            </div>
          )}
          <ToggleRow icon={Check} title="Search results" detail="Tell me when a search completes or needs attention." checked={value.runAlertsEnabled} onChange={(runAlertsEnabled) => setValue({ ...value, runAlertsEnabled })} />
          <ToggleRow icon={Clock3} title="Schedule exceptions" detail="Let me know when a scheduled search is skipped or fails." checked={value.scheduleAlertsEnabled} onChange={(scheduleAlertsEnabled) => setValue({ ...value, scheduleAlertsEnabled })} />
          <ToggleRow icon={Bell} title="In-app notifications" detail="Keep an activity record in the Flowmuse notification center." checked={value.inAppEnabled} onChange={(inAppEnabled) => setValue({ ...value, inAppEnabled })} />
        </SettingsCard>

        <SettingsCard
          icon={Mail}
          title="Email delivery"
          description="Product updates go to your Flowmuse account email. Prospect outreach is never sent from here."
        >
          {!resendReady && (
            <div className="mb-3 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2.5 text-[11.5px] leading-[1.5] text-muted-foreground">
              <span className="font-medium text-foreground">Email is not configured.</span> Set{" "}
              <code className="rounded bg-secondary px-1">RESEND_API_KEY</code> and{" "}
              <code className="rounded bg-secondary px-1">RESEND_FROM_EMAIL</code> on the server before enabling email alerts.
            </div>
          )}
          <ToggleRow icon={Mail} title="Send email notifications" detail="A concise signal brief delivered to your account email." checked={value.emailEnabled} disabled={!resendReady} onChange={(emailEnabled) => setValue({ ...value, emailEnabled })} />
          {value.emailEnabled && (
            <div className="mt-1 space-y-3 border-t border-border py-3 pl-10">
              <label className="grid max-w-sm gap-1.5 text-[12.5px] font-medium">
                Delivery cadence
                <select
                  className="h-8 rounded-md border border-input bg-background px-2.5 text-[12.5px] font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={value.emailFrequency}
                  onChange={(event) => setValue({ ...value, emailFrequency: event.target.value as "immediate" | "daily" })}
                >
                  <option value="immediate">Immediately, grouped by search</option>
                  <option value="daily">One daily digest</option>
                </select>
              </label>
              {value.emailFrequency === "daily" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1.5 text-[12.5px] font-medium">
                    Digest time
                    <Input type="time" className="h-8 max-w-40 text-[12.5px]" value={value.digestTime} onChange={(event) => setValue({ ...value, digestTime: event.target.value })} />
                  </label>
                  <label className="grid gap-1.5 text-[12.5px] font-medium">
                    Time zone
                    <Input className="h-8 text-[12.5px]" value={value.timezone} onChange={(event) => setValue({ ...value, timezone: event.target.value })} aria-label="IANA time zone" />
                  </label>
                  <p className="text-[11.5px] leading-4 text-muted-foreground sm:col-span-2">
                    Use an IANA time zone such as <code>Africa/Kampala</code>. Flowmuse adjusts for daylight-saving changes where they apply.
                  </p>
                  {isProduction && !schedulerReady && (
                    <p role="alert" className="text-[11.5px] leading-4 text-destructive sm:col-span-2">
                      Daily delivery needs CloudHike Jobs and a public APP_URL. Choose immediate delivery until scheduling is configured.
                    </p>
                  )}
                </div>
              )}
              {value.emailFrequency === "daily" && (
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="button" variant="outline" size="sm" disabled={pending} onClick={sendDigest}>
                    Send queued digest now
                  </Button>
                  {digestMessage && (
                    <span role="status" className="text-[11.5px] text-muted-foreground">
                      {digestMessage}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </SettingsCard>

        <SettingsCard
          icon={Webhook}
          title="Slack, Discord & Webhooks"
          headerExtra={
            <Badge variant={isPro ? "secondary" : "outline"} className="h-[18px] px-1.5 text-[10px]">
              Growth+
            </Badge>
          }
          description={
            <>
              Stream high-intent leads and search summaries straight into Slack, Discord, Zapier, Make, or Clay. Prefer one-click Slack OAuth?{" "}
              <Link href="/apps" className="font-medium text-primary underline underline-offset-2">
                Connect Slack in Connected apps
              </Link>
              .
            </>
          }
        >
          {!isPro && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary/[0.05] px-3 py-2.5 text-[11.5px]">
              <span className="text-muted-foreground">Upgrade to Growth or Agency to push real-time lead alerts to Slack, Discord, or any HTTPS webhook.</span>
              <Link href="/billing" className="font-medium text-primary underline underline-offset-2">
                Upgrade to Growth
              </Link>
            </div>
          )}
          <ToggleRow
            icon={Webhook}
            title="Enable outbound webhook alerts"
            detail="Automatically POST formatted notifications whenever a lead clears your score threshold."
            checked={value.webhookEnabled}
            disabled={!isPro}
            onChange={(webhookEnabled) => setValue({ ...value, webhookEnabled })}
          />
          {value.webhookEnabled && isPro && (
            <div className="mt-1 space-y-3 border-t border-border py-3 sm:pl-10">
              <div className="grid gap-3 sm:grid-cols-[150px_minmax(0,1fr)]">
                <label className="grid gap-1.5 text-[12.5px] font-medium">
                  Payload format
                  <select
                    className="h-8 rounded-md border border-input bg-background px-2.5 text-[12.5px] font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    value={value.webhookFormat}
                    onChange={(event) => setValue({ ...value, webhookFormat: event.target.value as WebhookFormat })}
                  >
                    <option value="slack">Slack Incoming</option>
                    <option value="discord">Discord Webhook</option>
                    <option value="json">Custom JSON</option>
                  </select>
                </label>
                <label className="grid gap-1.5 text-[12.5px] font-medium">
                  HTTPS Endpoint URL
                  <Input
                    type="url"
                    className="h-8 text-[12.5px]"
                    value={value.webhookUrl}
                    onChange={(event) => setValue({ ...value, webhookUrl: event.target.value })}
                    placeholder={
                      value.webhookFormat === "slack"
                        ? "https://hooks.slack.com/services/..."
                        : value.webhookFormat === "discord"
                          ? "https://discord.com/api/webhooks/..."
                          : "https://hooks.zapier.com/hooks/catch/..."
                    }
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="outline" size="sm" disabled={pending || !value.webhookUrl.trim()} onClick={testWebhook} className="gap-1.5">
                  <Send className="size-3.5" />
                  Send test alert
                </Button>
                {webhookMessage?.error && <span role="alert" className="text-[11.5px] text-destructive">{webhookMessage.error}</span>}
                {webhookMessage?.success && <span role="status" className="text-[11.5px] text-primary">{webhookMessage.success}</span>}
              </div>
            </div>
          )}
        </SettingsCard>

        {message?.error && (
          <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-[12.5px] text-destructive">
            {message.error}
          </p>
        )}
        {message?.success && (
          <p role="status" className="rounded-lg border border-primary/25 bg-primary/[0.06] px-3.5 py-2.5 text-[12.5px] text-foreground">
            {message.success}
          </p>
        )}
        <div className="sticky bottom-4 z-10 flex items-center justify-between gap-3 rounded-xl border border-border bg-card/95 px-4 py-3 shadow-[0_16px_40px_-16px_rgba(0,0,0,0.65)] backdrop-blur">
          <p className="hidden text-[11.5px] text-muted-foreground sm:block">Applies to alerts from now on.</p>
          <Button onClick={save} disabled={pending} className="ml-auto">
            {pending ? "Saving…" : "Save preferences"}
          </Button>
        </div>
      </div>

      <aside className="h-fit rounded-xl border border-border bg-card">
        <div className="flex items-start gap-3 px-4 py-3.5">
          <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-border bg-surface-raised text-primary">
            <ShieldCheck className="size-3.5" />
          </span>
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold tracking-[-0.01em]">Thoughtful by default</h3>
            <p className="mt-1 text-[12px] leading-[1.5] text-muted-foreground">
              Flowmuse alerts only your workspace and connected channels. Automated prospect outreach is never sent from here.
            </p>
            <div className="mt-3 border-t border-border pt-3 text-[11.5px] leading-5 text-muted-foreground">
              A threshold of 75 keeps Slack, email, and your inbox focused on high-intent buyers.
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
