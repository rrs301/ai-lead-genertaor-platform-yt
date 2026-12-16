"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, notificationDeliveries, notificationPreferences, notifications } from "@/db";
import { getDbUser } from "@/lib/businesses";
import { resolveUserEntitlements } from "@/lib/entitlements";
import {
  deliverDailyDigest,
  deliverImmediateNotifications,
  deliverNotificationEmail,
  dispatchWebhook,
  getNotificationPreferences,
  validateWebhookUrl,
} from "@/lib/notifications";
import { isResendConfigured, syncDigestSchedule } from "@/lib/notification-settings";
import { getWorkspaceOwnerId } from "@/lib/workspaces";

const TEST_WEBHOOK_LIMIT = 10;
const TEST_WEBHOOK_WINDOW_MS = 60_000;
const testWebhookStamps = new Map<number, number[]>();

function rateLimited(userId: number): boolean {
  const now = Date.now();
  const stamps = (testWebhookStamps.get(userId) ?? []).filter((t) => now - t < TEST_WEBHOOK_WINDOW_MS);
  testWebhookStamps.set(userId, stamps);
  if (stamps.length >= TEST_WEBHOOK_LIMIT) return true;
  stamps.push(now);
  return false;
}

const preferencesSchema = z.object({
  inAppEnabled: z.boolean(),
  emailEnabled: z.boolean(),
  emailFrequency: z.enum(["immediate", "daily"]),
  leadAlertsEnabled: z.boolean(),
  leadScoreThreshold: z.number().int().min(40).max(100),
  runAlertsEnabled: z.boolean(),
  scheduleAlertsEnabled: z.boolean(),
  digestTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  timezone: z.string().min(1).max(100),
  webhookEnabled: z.boolean().default(false),
  webhookUrl: z.string().trim().max(500).nullable().optional(),
  webhookFormat: z.enum(["json", "slack", "discord"]).default("json"),
});

export async function saveNotificationPreferencesAction(payload: unknown) {
  const user = await getDbUser();
  const parsed = preferencesSchema.safeParse(payload);
  if (!user) return { error: "Please sign in again." };
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check your notification settings." };
  const value = parsed.data;
  try { new Intl.DateTimeFormat("en", { timeZone: value.timezone }); }
  catch { return { error: "Choose a valid time zone." }; }
  if (value.emailEnabled && !isResendConfigured()) {
    return { error: "Email notifications need RESEND_API_KEY and RESEND_FROM_EMAIL configured on the server first." };
  }

  const ent = await resolveUserEntitlements(await getWorkspaceOwnerId(user.id));
  const canUseWebhooks = ent.limits.features.webhooks && !ent.paidFeaturesRestricted && !ent.suspended;
  if (value.webhookEnabled && !canUseWebhooks) {
    return { error: "Slack, Discord, and custom webhook alerts are available on Growth and Agency plans." };
  }

  let cleanWebhookUrl: string | null = value.webhookUrl?.trim() || null;
  if (value.webhookEnabled && !cleanWebhookUrl) {
    return { error: "Enter a webhook URL before enabling webhook alerts." };
  }
  if (cleanWebhookUrl) {
    try {
      cleanWebhookUrl = await validateWebhookUrl(cleanWebhookUrl);
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Enter a valid public https:// webhook URL." };
    }
  }

  const previous = await getNotificationPreferences(user.id);
  let digestScheduleId: string | null;
  try {
    digestScheduleId = await syncDigestSchedule(user.id, value, previous.digestScheduleId);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not configure the daily digest." };
  }

  const nextValues = {
    inAppEnabled: value.inAppEnabled,
    emailEnabled: value.emailEnabled,
    emailFrequency: value.emailFrequency,
    leadAlertsEnabled: value.leadAlertsEnabled,
    leadScoreThreshold: value.leadScoreThreshold,
    runAlertsEnabled: value.runAlertsEnabled,
    scheduleAlertsEnabled: value.scheduleAlertsEnabled,
    digestTime: value.digestTime,
    timezone: value.timezone,
    webhookEnabled: canUseWebhooks ? value.webhookEnabled : false,
    webhookUrl: cleanWebhookUrl,
    webhookFormat: value.webhookFormat,
  };

  await db.insert(notificationPreferences).values({ ...nextValues, userId: user.id, digestScheduleId })
    .onConflictDoUpdate({
      target: notificationPreferences.userId,
      set: { ...nextValues, digestScheduleId, updatedAt: new Date() },
    });
  if (!value.emailEnabled) {
    await db.update(notificationDeliveries).set({ status: "cancelled", lockedAt: null, lastError: "Email notifications are turned off." })
      .where(and(eq(notificationDeliveries.userId, user.id), inArray(notificationDeliveries.status, ["pending", "failed"])));
  } else if (value.emailFrequency === "immediate") {
    await deliverImmediateNotifications(user.id);
  }
  revalidatePath("/settings/notifications");
  return { ok: true };
}

export async function notificationAction(payload: unknown) {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };
  const parsed = z.discriminatedUnion("type", [
    z.object({ type: z.literal("read"), id: z.uuid() }),
    z.object({ type: z.literal("read-all") }),
    z.object({ type: z.literal("retry-email"), id: z.uuid() }),
    z.object({ type: z.literal("send-digest") }),
    z.object({
      type: z.literal("test-webhook"),
      url: z.string().trim().min(1).max(500),
      format: z.enum(["json", "slack", "discord"]),
    }),
  ]).safeParse(payload);
  if (!parsed.success) return { error: "That notification action is invalid." };

  if (parsed.data.type === "read") {
    await db.update(notifications).set({ readAt: new Date() })
      .where(and(eq(notifications.id, parsed.data.id), eq(notifications.userId, user.id), isNull(notifications.readAt)));
  } else if (parsed.data.type === "read-all") {
    await db.update(notifications).set({ readAt: new Date() })
      .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
  } else if (parsed.data.type === "retry-email") {
    const prefs = await getNotificationPreferences(user.id);
    if (!prefs.emailEnabled) return { error: "Turn email notifications back on before retrying delivery." };
    const [delivery] = await db.select({ id: notificationDeliveries.id, attempts: notificationDeliveries.attempts }).from(notificationDeliveries)
      .where(and(eq(notificationDeliveries.notificationId, parsed.data.id), eq(notificationDeliveries.userId, user.id), eq(notificationDeliveries.status, "failed"))).limit(1);
    if (!delivery) return { error: "There is no failed email to retry for this alert." };
    if (rateLimited(user.id)) {
      return { error: "Too many delivery retries. Please wait a moment and try again." };
    }
    // Atomic guarded reset: only a still-failed row moves back to pending, with
    // the attempt counter just below the automatic cap (MAX_ATTEMPTS in
    // lib/notifications.ts) so one manual retry grants one more claim instead
    // of a fresh unlimited budget.
    const [reset] = await db.update(notificationDeliveries)
      .set({ status: "pending", attempts: 4, lockedAt: null, lastError: null, scheduledFor: new Date() })
      .where(and(eq(notificationDeliveries.id, delivery.id), eq(notificationDeliveries.userId, user.id), eq(notificationDeliveries.status, "failed")))
      .returning({ id: notificationDeliveries.id });
    if (!reset) return { error: "This email delivery is no longer failed." };
    await deliverNotificationEmail(delivery.id);
  } else if (parsed.data.type === "test-webhook") {
    const ent = await resolveUserEntitlements(await getWorkspaceOwnerId(user.id));
    if (!ent.limits.features.webhooks || ent.paidFeaturesRestricted || ent.suspended) {
      return { error: "Slack, Discord, and webhook alerts require Growth or Agency." };
    }
    if (rateLimited(user.id)) {
      return { error: "Too many test webhooks. Please wait a moment and try again." };
    }
    try {
      await dispatchWebhook(parsed.data.url, parsed.data.format, {
        event: "webhook.test",
        title: "Test signal from Flowmuse",
        body: "Your webhook integration is connected. High-intent leads and search summaries will appear here.",
        href: "/dashboard",
        lead: {
          id: "00000000-0000-0000-0000-000000000000",
          name: "Sample Buyer",
          businessName: "Flowmuse Workspace",
          platform: "reddit",
          score: 92,
          email: "buyer@example.com",
          postUrl: "https://www.reddit.com",
          reason: "Actively comparing alternatives and asking for recommendations.",
        },
      });
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Could not deliver the test webhook." };
    }
  } else {
    const result = await deliverDailyDigest(user.id);
    if (!result.sent) return { error: result.count ? "The digest could not be delivered. Check your Resend setup and try again." : "There are no queued digest updates yet." };
  }

  revalidatePath("/notifications");
  revalidatePath("/settings/notifications");
  return { ok: true };
}
