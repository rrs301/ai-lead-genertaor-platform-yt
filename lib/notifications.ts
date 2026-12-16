import "server-only";

import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import {
  businesses,
  db,
  leadRuns,
  leads,
  leadSchedules,
  notificationDeliveries,
  notificationPreferences,
  notifications,
  users,
} from "@/db";
import { assertPublicUrl, fetchPinned, resolvePublicUrl } from "@/lib/ai/crawler";

/** Slack mrkdwn escaping for untrusted lead-derived text. */
export function escapeSlackMrkdwn(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}
import { resolveUserEntitlements } from "@/lib/entitlements";

type NotificationInput = {
  userId: number;
  businessId?: string | null;
  leadId?: string | null;
  runId?: string | null;
  kind:
    | "lead"
    | "run_succeeded"
    | "run_failed"
    | "schedule_issue"
    | "follow_up"
    | "billing_payment_failed"
    | "billing_payment_received"
    | "billing_notice";
  dedupeKey: string;
  title: string;
  body: string;
  href: string;
};

const MAX_ATTEMPTS = 5;

async function recoverStaleDeliveries() {
  await db.update(notificationDeliveries).set({ status: "failed", lockedAt: null, lastError: "Delivery worker stopped before confirming the result. It is safe to retry." })
    .where(and(eq(notificationDeliveries.status, "processing"), lt(notificationDeliveries.lockedAt, new Date(Date.now() - 15 * 60_000))));
}

export async function getNotificationPreferences(userId: number) {
  const [prefs] = await db.select().from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId)).limit(1);
  return prefs ?? {
    userId,
    inAppEnabled: true,
    emailEnabled: false,
    emailFrequency: "immediate",
    leadAlertsEnabled: true,
    leadScoreThreshold: 75,
    runAlertsEnabled: true,
    scheduleAlertsEnabled: true,
    digestTime: "09:00",
    timezone: "UTC",
    digestScheduleId: null,
    webhookEnabled: false,
    webhookUrl: null,
    webhookFormat: "json",
    updatedAt: new Date(),
  };
}

export type WebhookFormat = "json" | "slack" | "discord";

type WebhookPayload = {
  event: "lead.qualified" | "run.succeeded" | "run.failed" | "webhook.test";
  title: string;
  body: string;
  href: string;
  lead?: {
    id: string;
    name: string;
    businessName: string;
    platform: string;
    score: number;
    email: string | null;
    postUrl: string;
    reason: string | null;
  };
};

export async function validateWebhookUrl(rawUrl: string) {
  const url = await assertPublicUrl(rawUrl);
  if (url.protocol !== "https:") {
    throw new Error("Webhook URL must use https://.");
  }
  return url.toString();
}

export async function dispatchWebhook(
  rawUrl: string,
  format: WebhookFormat,
  payload: WebhookPayload
) {
  const safeUrl = await validateWebhookUrl(rawUrl);
  const fullUrl = appUrl(payload.href);

  let body: unknown;
  if (format === "slack") {
    const esc = escapeSlackMrkdwn;
    const leadFields = payload.lead
      ? [
          { type: "mrkdwn", text: `*Business:*\n${esc(payload.lead.businessName)}` },
          { type: "mrkdwn", text: `*Platform:*\n${esc(payload.lead.platform)}` },
          { type: "mrkdwn", text: `*Score:*\n${payload.lead.score}/100` },
          { type: "mrkdwn", text: `*Email:*\n${esc(payload.lead.email ?? "Not found")}` },
        ]
      : null;
    const safePostUrl = safeHttpUrl(payload.lead?.postUrl);
    body = {
      text: `${esc(payload.title)} — ${esc(payload.body)}`,
      blocks: [
        { type: "header", text: { type: "plain_text", text: payload.title.slice(0, 150) } },
        { type: "section", text: { type: "mrkdwn", text: esc(payload.body) } },
        ...(leadFields ? [{ type: "section", fields: leadFields }] : []),
        {
          type: "actions",
          elements: [
            {
              type: "button",
              text: { type: "plain_text", text: "Open in Flowmuse" },
              url: fullUrl,
            },
            ...(safePostUrl
              ? [
                  {
                    type: "button",
                    text: { type: "plain_text", text: "View Source Post" },
                    url: safePostUrl,
                  },
                ]
              : []),
          ],
        },
      ],
    };
  } else if (format === "discord") {
    body = {
      content: null,
      embeds: [
        {
          title: payload.title.slice(0, 250),
          description: payload.body.slice(0, 2000),
          url: fullUrl,
          color: 0xc3f432,
          fields: payload.lead
            ? [
                { name: "Business", value: payload.lead.businessName, inline: true },
                { name: "Platform", value: payload.lead.platform, inline: true },
                { name: "Score", value: `${payload.lead.score}/100`, inline: true },
                ...(payload.lead.email ? [{ name: "Email", value: payload.lead.email, inline: true }] : []),
              ]
            : [],
          footer: { text: "Flowmuse Signal Alert" },
          timestamp: new Date().toISOString(),
        },
      ],
    };
  } else {
    body = {
      event: payload.event,
      timestamp: new Date().toISOString(),
      title: payload.title,
      body: payload.body,
      url: fullUrl,
      ...(payload.lead ? { lead: payload.lead } : {}),
    };
  }

  const target = await resolvePublicUrl(safeUrl);
  const response = await fetchPinned(target, {
    method: "POST",
    signal: AbortSignal.timeout(8_000),
    headers: { "content-type": "application/json", "user-agent": "Flowmuse-Webhook/1.0" },
    body: JSON.stringify(body),
    maxBytes: 65_536,
  });
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`Webhook returned HTTP ${response.status}.`);
  }
}

export async function createNotification(input: NotificationInput) {
  const prefs = await getNotificationPreferences(input.userId);
  if (!prefs.inAppEnabled && !prefs.emailEnabled) return null;

  const [notice] = await db.insert(notifications).values({
    userId: input.userId,
    businessId: input.businessId ?? null,
    leadId: input.leadId ?? null,
    runId: input.runId ?? null,
    kind: input.kind,
    dedupeKey: input.dedupeKey,
    title: input.title,
    body: input.body,
    href: input.href,
  }).onConflictDoNothing().returning({ id: notifications.id });
  if (!notice) return null;

  if (prefs.emailEnabled) {
    await db.insert(notificationDeliveries).values({
      notificationId: notice.id,
      userId: input.userId,
      status: "pending",
      scheduledFor: new Date(),
    }).onConflictDoNothing();
  }
  return notice.id;
}

export async function createLeadAlert(leadId: string, userId: number) {
  const prefs = await getNotificationPreferences(userId);
  if (!prefs.leadAlertsEnabled) return;
  const [row] = await db.select({
    id: leads.id,
    businessId: businesses.id,
    businessName: businesses.name,
    personName: leads.personName,
    username: leads.username,
    company: leads.company,
    platform: leads.platform,
    score: leads.score,
    email: leads.email,
    postUrl: leads.postUrl,
    reason: leads.reason,
  }).from(leads).innerJoin(businesses, eq(businesses.id, leads.businessId))
    .where(and(eq(leads.id, leadId), eq(businesses.userId, userId))).limit(1);
  if (!row || row.score < prefs.leadScoreThreshold) return;
  const name = row.personName || row.username || row.company || "A new prospect";
  const title = `High-intent lead · ${name}`;
  const body = `${row.businessName} · Fit score ${row.score}. ${row.reason ? row.reason : "Review the evidence and prepare your next step."}`;
  const href = `/inbox?lead=${row.id}`;
  await createNotification({
    userId,
    businessId: row.businessId,
    leadId: row.id,
    kind: "lead",
    dedupeKey: `lead:${row.id}`,
    title,
    body,
    href,
  });

  if (prefs.webhookEnabled && prefs.webhookUrl) {
    const ent = await resolveUserEntitlements(userId);
    if (ent.limits.features.webhooks && !ent.paidFeaturesRestricted && !ent.suspended) {
      // Re-read prefs at dispatch time: a rotation/disable during alert
      // creation must not send lead data to the previous destination.
      const freshPrefs = await getNotificationPreferences(userId);
      if (!freshPrefs.webhookEnabled || freshPrefs.webhookUrl !== prefs.webhookUrl || freshPrefs.webhookFormat !== prefs.webhookFormat) return;
      const format = (prefs.webhookFormat === "slack" || prefs.webhookFormat === "discord" ? prefs.webhookFormat : "json") as WebhookFormat;
      await dispatchWebhook(prefs.webhookUrl, format, {
        event: "lead.qualified",
        title,
        body,
        href,
        lead: {
          id: row.id,
          name,
          businessName: row.businessName,
          platform: row.platform,
          score: row.score,
          email: row.email,
          postUrl: row.postUrl,
          reason: row.reason,
        },
      }).catch((err) => console.warn("[notifications] Lead webhook failed:", (err as Error).message));
    }
  }
}

export async function createRunAlert(runId: string, status: "succeeded" | "failed", error?: string | null) {
  const [run] = await db.select({
    id: leadRuns.id,
    userId: leadRuns.userId,
    businessId: businesses.id,
    businessName: businesses.name,
    leadsFound: leadRuns.leadsFound,
  }).from(leadRuns).innerJoin(businesses, eq(businesses.id, leadRuns.businessId))
    .where(eq(leadRuns.id, runId)).limit(1);
  if (!run?.userId) return;
  const prefs = await getNotificationPreferences(run.userId);
  if (!prefs.runAlertsEnabled) return;
  const title = status === "succeeded" ? "Lead search complete" : "Lead search needs attention";
  const body = status === "succeeded"
    ? `${run.businessName} · ${run.leadsFound} ${run.leadsFound === 1 ? "lead" : "leads"} found.`
    : `${run.businessName} · ${error || "The search could not finish. You can retry it."}`;
  const href = `/leads/runs/${run.id}`;
  await createNotification({
    userId: run.userId,
    businessId: run.businessId,
    runId: run.id,
    kind: status === "succeeded" ? "run_succeeded" : "run_failed",
    dedupeKey: `run:${run.id}:${status}`,
    title,
    body,
    href,
  });

  if (prefs.webhookEnabled && prefs.webhookUrl) {
    const ent = await resolveUserEntitlements(run.userId);
    if (ent.limits.features.webhooks && !ent.paidFeaturesRestricted && !ent.suspended) {
      const freshPrefs = await getNotificationPreferences(run.userId);
      if (!freshPrefs.webhookEnabled || freshPrefs.webhookUrl !== prefs.webhookUrl || freshPrefs.webhookFormat !== prefs.webhookFormat) return;
      const format = (prefs.webhookFormat === "slack" || prefs.webhookFormat === "discord" ? prefs.webhookFormat : "json") as WebhookFormat;
      await dispatchWebhook(prefs.webhookUrl, format, {
        event: status === "succeeded" ? "run.succeeded" : "run.failed",
        title,
        body,
        href,
      }).catch((err) => console.warn("[notifications] Run webhook failed:", (err as Error).message));
    }
  }
}

export async function createScheduleAlert(userId: number, scheduleId: string, message: string) {
  const prefs = await getNotificationPreferences(userId);
  if (!prefs.scheduleAlertsEnabled) return;
  const [row] = await db.select({ businessId: businesses.id, businessName: businesses.name })
    .from(leadSchedules).innerJoin(businesses, eq(businesses.id, leadSchedules.businessId))
    .where(and(eq(leadSchedules.id, scheduleId), eq(leadSchedules.userId, userId), eq(businesses.userId, userId))).limit(1);
  if (!row) return;
  await createNotification({
    userId,
    businessId: row.businessId,
    kind: "schedule_issue",
    dedupeKey: `schedule:${scheduleId}:${new Date().toISOString().slice(0, 10)}:${message}`,
    title: "Scheduled search skipped",
    body: `${row.businessName} · ${message}`,
    href: "/schedules",
  });
  if (prefs.emailEnabled && prefs.emailFrequency === "immediate") await deliverImmediateNotifications(userId);
}

async function createDueFollowUpNotifications(userId: number) {
  const due = await db.select({
    id: leads.id,
    businessId: businesses.id,
    businessName: businesses.name,
    personName: leads.personName,
    company: leads.company,
    followUpAt: leads.followUpAt,
    followUpNotifiedAt: leads.followUpNotifiedAt,
  }).from(leads).innerJoin(businesses, eq(businesses.id, leads.businessId))
    .where(and(
      eq(businesses.userId, userId),
      inArray(leads.outreachStatus, ["contacted", "replied"]),
      lte(leads.followUpAt, new Date()),
      or(isNull(leads.followUpNotifiedAt), ne(leads.followUpNotifiedAt, leads.followUpAt)),
    )).orderBy(asc(leads.followUpAt)).limit(100);
  const prefs = await getNotificationPreferences(userId);
  if (!prefs.inAppEnabled && !prefs.emailEnabled) return 0;
  for (const lead of due) {
    const name = lead.personName || lead.company || "this prospect";
    await createNotification({
      userId,
      businessId: lead.businessId,
      leadId: lead.id,
      kind: "follow_up",
      dedupeKey: `followup:${lead.id}:${lead.followUpAt?.toISOString() ?? "none"}`,
      title: `Follow up with ${name}`,
      body: `${lead.businessName} · Your follow-up reminder is due.`,
      href: `/inbox?lead=${lead.id}`,
    });
    if (lead.followUpAt) {
      await db.update(leads).set({ followUpNotifiedAt: lead.followUpAt })
        .where(and(eq(leads.id, lead.id), eq(leads.followUpAt, lead.followUpAt)));
    }
  }
  return due.length;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

function appUrl(path: string) {
  const base =
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "http://localhost:3000";
  try { return new URL(path, base).toString(); } catch { return `http://localhost:3000${path}`; }
}

async function sendEmail(to: string, subject: string, title: string, body: string, href: string, button: string, idempotencyKey: string) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!key || !from) throw new Error("Set RESEND_API_KEY and RESEND_FROM_EMAIL to enable email notifications.");
  const url = appUrl(href);
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      text: `${title}\n\n${body}\n\n${button}: ${url}\n\nYou can change notification preferences in Flowmuse settings.`,
      html: `<div style="margin:0;background:#000000;padding:36px 16px;font-family:Arial,sans-serif;color:#ffffff"><div style="max-width:560px;margin:auto;background:#0a0a0a;border:1px solid rgba(255,255,255,0.12);border-radius:16px;padding:32px"><div style="font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#A3E635;font-weight:700">FLOWMUSE · SIGNAL BRIEF</div><h1 style="font-size:23px;line-height:1.25;margin:22px 0 10px;color:#ffffff">${escapeHtml(title)}</h1><p style="font-size:15px;line-height:1.7;color:#d4d4d4;margin:0 0 26px">${escapeHtml(body)}</p><a href="${escapeHtml(url)}" style="display:inline-block;background:#A3E635;color:#000000;border-radius:9px;padding:12px 16px;text-decoration:none;font-size:14px;font-weight:600">${escapeHtml(button)}</a><p style="font-size:12px;color:#a3a3a3;line-height:1.6;margin:28px 0 0">You received this because email notifications are enabled in your Flowmuse workspace.</p></div></div>`,
    }),
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 400);
    throw new Error(`Resend returned ${response.status}${detail ? `: ${detail}` : ""}`);
  }
}

async function sendEmailWithRetry(...args: Parameters<typeof sendEmail>) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { await sendEmail(...args); return; }
    catch (error) {
      lastError = error;
      const status = error instanceof Error ? Number(error.message.match(/Resend returned (\d+)/)?.[1]) : 0;
      const retryable = !status || status === 429 || status >= 500;
      if (!retryable || attempt === 2) break;
      await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
    }
  }
  throw lastError;
}

export async function deliverNotificationEmail(deliveryId: string) {
  await recoverStaleDeliveries();
  const [claimed] = await db.update(notificationDeliveries).set({
    status: "processing",
    attempts: sql`${notificationDeliveries.attempts} + 1`,
    lastError: null,
    lockedAt: new Date(),
  }).where(and(
    eq(notificationDeliveries.id, deliveryId),
    inArray(notificationDeliveries.status, ["pending", "failed"]),
    lt(notificationDeliveries.attempts, MAX_ATTEMPTS),
  )).returning({ id: notificationDeliveries.id });
  if (!claimed) return false;

  const [record] = await db.select({
    userEmail: users.email,
    title: notifications.title,
    body: notifications.body,
    href: notifications.href,
    kind: notifications.kind,
  }).from(notificationDeliveries)
    .innerJoin(notifications, eq(notifications.id, notificationDeliveries.notificationId))
    .innerJoin(users, eq(users.id, notificationDeliveries.userId))
    .where(eq(notificationDeliveries.id, deliveryId)).limit(1);
  if (!record) return false;

  try {
    await sendEmailWithRetry(record.userEmail, record.title, record.title, record.body, record.href, "Open Flowmuse", `flowmuse-notification-${deliveryId}`);
    await db.update(notificationDeliveries).set({ status: "sent", sentAt: new Date(), lastError: null, lockedAt: null })
      .where(eq(notificationDeliveries.id, deliveryId));
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : "Email delivery failed.";
    await db.update(notificationDeliveries).set({ status: "failed", lastError: message, lockedAt: null })
      .where(eq(notificationDeliveries.id, deliveryId));
    console.error("[notifications] Email delivery failed", message);
    return false;
  }
}

export async function deliverImmediateNotifications(userId: number) {
  await recoverStaleDeliveries();
  const prefs = await getNotificationPreferences(userId);
  if (!prefs.emailEnabled || prefs.emailFrequency !== "immediate") return { sent: false, count: 0 };
  const claimed = await db.update(notificationDeliveries).set({
    status: "processing",
    attempts: sql`${notificationDeliveries.attempts} + 1`,
    lastError: null,
    lockedAt: new Date(),
  }).where(and(
    eq(notificationDeliveries.userId, userId),
    eq(notificationDeliveries.status, "pending"),
    lte(notificationDeliveries.scheduledFor, new Date()),
    lt(notificationDeliveries.attempts, MAX_ATTEMPTS),
  )).returning({ id: notificationDeliveries.id, notificationId: notificationDeliveries.notificationId });
  if (!claimed.length) return { sent: false, count: 0 };

  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
  const items = await db.select({ title: notifications.title, body: notifications.body, href: notifications.href })
    .from(notifications).where(inArray(notifications.id, claimed.map((item) => item.notificationId)))
    .orderBy(desc(notifications.createdAt));
  const deliveryIds = claimed.map((item) => item.id);
  if (!user || !items.length) {
    await db.update(notificationDeliveries).set({ status: "failed", lastError: "Notification recipient or content was not found.", lockedAt: null })
      .where(inArray(notificationDeliveries.id, deliveryIds));
    return { sent: false, count: 0 };
  }

  const body = items.map((item, index) => `${index + 1}. ${item.title}\n${item.body}`).join("\n\n");
  try {
    const idempotencyKey = `flowmuse-alerts-${createHash("sha256").update(claimed.map((item) => item.id).sort().join(",")).digest("hex")}`;
    await sendEmailWithRetry(user.email, `${items.length} new Flowmuse ${items.length === 1 ? "signal" : "signals"}`, `${items.length} new updates are ready`, body, "/notifications", "Review new signals", idempotencyKey);
    await db.update(notificationDeliveries).set({ status: "sent", sentAt: new Date(), lastError: null, lockedAt: null })
      .where(inArray(notificationDeliveries.id, deliveryIds));
    return { sent: true, count: items.length };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : "Email delivery failed.";
    await db.update(notificationDeliveries).set({ status: "failed", lastError: message, lockedAt: null })
      .where(inArray(notificationDeliveries.id, deliveryIds));
    console.error("[notifications] Immediate email delivery failed", message);
    return { sent: false, count: items.length };
  }
}

export async function deliverDailyDigest(userId: number) {
  await recoverStaleDeliveries();
  const [prefs] = await db.select().from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId)).limit(1);
  if (!prefs?.emailEnabled || prefs.emailFrequency !== "daily") return { sent: false, count: 0 };
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return { sent: false, count: 0 };
  await createDueFollowUpNotifications(userId);

  const claimed = await db.update(notificationDeliveries).set({
    status: "processing",
    attempts: sql`${notificationDeliveries.attempts} + 1`,
    lastError: null,
    lockedAt: new Date(),
  }).where(and(
    eq(notificationDeliveries.userId, userId),
    inArray(notificationDeliveries.status, ["pending", "failed"]),
    lte(notificationDeliveries.scheduledFor, new Date()),
    lt(notificationDeliveries.attempts, MAX_ATTEMPTS),
  )).returning({ id: notificationDeliveries.id, notificationId: notificationDeliveries.notificationId });
  if (!claimed.length) return { sent: false, count: 0 };

  const ids = claimed.map((item) => item.notificationId);
  const items = await db.select({ title: notifications.title, body: notifications.body, href: notifications.href })
    .from(notifications).where(inArray(notifications.id, ids)).orderBy(asc(notifications.createdAt));
  const digestBody = items.map((item, index) => `${index + 1}. ${item.title}\n${item.body}\n${appUrl(item.href)}`).join("\n\n");
  try {
    const idempotencyKey = `flowmuse-digest-${createHash("sha256").update(claimed.map((item) => item.id).sort().join(",")).digest("hex")}`;
    await sendEmailWithRetry(user.email, `Your Flowmuse signal brief · ${items.length} updates`, `${items.length} Flowmuse updates are ready`, digestBody, "/notifications", "Review all updates", idempotencyKey);
    await db.update(notificationDeliveries).set({ status: "sent", sentAt: new Date(), lastError: null, lockedAt: null })
      .where(inArray(notificationDeliveries.id, claimed.map((item) => item.id)));
    return { sent: true, count: items.length };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : "Email delivery failed.";
    await db.update(notificationDeliveries).set({ status: "failed", lastError: message, lockedAt: null })
      .where(inArray(notificationDeliveries.id, claimed.map((item) => item.id)));
    console.error("[notifications] Digest delivery failed", message);
    return { sent: false, count: items.length };
  }
}

export async function processDueFollowUps(userId: number) {
  const count = await createDueFollowUpNotifications(userId);
  if (count) await deliverImmediateNotifications(userId);
  return count;
}

export async function listNotifications(userId: number) {
  const prefs = await getNotificationPreferences(userId);
  if (!prefs.inAppEnabled) return [];
  await processDueFollowUps(userId);
  return db.select({
    notification: notifications,
    emailStatus: notificationDeliveries.status,
    emailError: notificationDeliveries.lastError,
  }).from(notifications).leftJoin(notificationDeliveries, eq(notificationDeliveries.notificationId, notifications.id))
    .where(eq(notifications.userId, userId))
    .orderBy(sql`${notifications.readAt} is not null`, desc(notifications.createdAt)).limit(100);
}

export async function getUnreadNotificationCount(userId: number) {
  const prefs = await getNotificationPreferences(userId);
  if (!prefs.inAppEnabled) return 0;
  await processDueFollowUps(userId);
  const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(notifications)
    .where(and(eq(notifications.userId, userId), sql`${notifications.readAt} is null`));
  return row?.count ?? 0;
}
