import "server-only";
import { eq } from "drizzle-orm";
import { billingNotifications, db, users } from "@/db";
import { DEEP_SEARCH_ENABLED, topupPackRangeLabel } from "@/lib/plans-config";

export type BillingEmailEvent =
  | { type: "welcome"; name?: string | null }
  | { type: "trial_started"; expiresAt: Date; credits: number }
  | { type: "trial_ending"; expiresAt: Date; creditsRemaining: number }
  | { type: "trial_expired" }
  | { type: "payment_successful"; amountLabel: string; planName: string; periodEnd?: Date | null; recovered?: boolean }
  | { type: "payment_failed"; amountLabel: string; planName: string; graceEnd?: Date | null }
  | { type: "payment_recovery_reminder"; planName: string; daysPastDue: number; restrictDate?: Date | null }
  | { type: "subscription_upgraded"; previousPlanName: string; newPlanName: string; monthlyCredits: number }
  | { type: "subscription_downgraded"; previousPlanName: string; newPlanName: string; effectiveDate?: Date | null }
  | { type: "cancellation_confirmed"; planName: string; immediate: boolean; periodEnd?: Date | null }
  | { type: "subscription_expired"; planName: string }
  | { type: "refund_processed"; amountLabel: string; description: string }
  | { type: "topup_purchased"; credits: number; amountLabel: string; expiresAt: Date }
  | { type: "credits_running_low"; creditsRemaining: number; monthlyLimit: number }
  | { type: "credits_exhausted"; resetsAt: Date }
  | { type: "upcoming_renewal"; planName: string; amountLabel: string; renewalDate: Date };

const dateFmt = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

function appUrl(path: string) {
  const base =
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "http://localhost:3000";
  try {
    return new URL(path, base).toString();
  } catch {
    return `http://localhost:3000${path}`;
  }
}

export function renderBillingEmail(event: BillingEmailEvent): {
  subject: string;
  eyebrow: string;
  title: string;
  body: string;
  ctaLabel: string;
  ctaPath: string;
  footnote: string;
} {
  switch (event.type) {
    case "welcome":
      return {
        eyebrow: "FLOWMUSE · WELCOME",
        subject: "Welcome to FlowMuse",
        title: `Welcome to FlowMuse${event.name ? `, ${event.name.split(/\s+/)[0]}` : ""}`,
        body: "Your workspace is ready with 3 monthly Free search credits to evaluate buyer-intent discovery. You can also activate a 7-day Growth trial (10 trial credits, no card required) from Billing at any time.",
        ctaLabel: "Open Dashboard",
        ctaPath: "/dashboard",
        footnote: "Essential workspace & billing notification from FlowMuse.",
      };
    case "trial_started":
      return {
        eyebrow: "FLOWMUSE · GROWTH TRIAL",
        subject: "Your 7-day Growth trial is active",
        title: "Your 7-day Growth trial has started",
        body: `You now have ${event.credits} trial credits and access to Growth features (${DEEP_SEARCH_ENABLED ? "Deep search, " : ""}schedules, CRM sync and connected apps) through ${dateFmt.format(event.expiresAt)}. No card was required and you will not be charged automatically when the trial ends.`,
        ctaLabel: "Start searching",
        ctaPath: "/leads",
        footnote: "No automatic paid conversion. Your data stays safe when the trial ends.",
      };
    case "trial_ending":
      return {
        eyebrow: "FLOWMUSE · TRIAL ENDING SOON",
        subject: "Your FlowMuse Growth trial ends soon",
        title: "Your Growth trial is ending soon",
        body: `Your 7-day Growth trial ends on ${dateFmt.format(event.expiresAt)}. You have ${event.creditsRemaining} trial credit${event.creditsRemaining === 1 ? "" : "s"} remaining. Choose Starter, Growth, or Agency in Billing to keep schedules and higher monthly allowances without interruption.`,
        ctaLabel: "View plans",
        ctaPath: "/billing",
        footnote: "Your businesses, leads, and historical data are always preserved.",
      };
    case "trial_expired":
      return {
        eyebrow: "FLOWMUSE · TRIAL ENDED",
        subject: "Your Growth trial has ended — your account is on Free",
        title: "Your 7-day Growth trial has ended",
        body: "Your workspace has returned to the Free plan (3 monthly credits, quick search, up to 5 leads per search). All of your businesses, leads, saved searches, and history remain intact. Any recurring schedules have been paused until you upgrade.",
        ctaLabel: "Choose a plan",
        ctaPath: "/billing",
        footnote: "Your data is safe and ready whenever you want to upgrade.",
      };
    case "payment_successful":
      return {
        eyebrow: event.recovered ? "FLOWMUSE · PAYMENT RECOVERED" : "FLOWMUSE · PAYMENT RECEIPT",
        subject: event.recovered
          ? `Payment successful — your ${event.planName} plan is restored`
          : `Payment received for FlowMuse ${event.planName}`,
        title: event.recovered
          ? "Payment successful. Your subscription and paid features have been restored."
          : `Payment received (${event.amountLabel})`,
        body: event.recovered
          ? `We confirmed your payment of ${event.amountLabel}. Your ${event.planName} subscription and all paid features are active again${event.periodEnd ? ` through ${dateFmt.format(event.periodEnd)}` : ""}.`
          : `Thank you. Your ${event.planName} payment of ${event.amountLabel} succeeded.${event.periodEnd ? ` Current billing period runs through ${dateFmt.format(event.periodEnd)}.` : ""}`,
        ctaLabel: "View billing & receipt",
        ctaPath: "/billing",
        footnote: "Manage payment methods and download invoices anytime in Billing.",
      };
    case "payment_failed":
      return {
        eyebrow: "FLOWMUSE · ACTION REQUIRED",
        subject: `Action needed: Your ${event.planName} payment didn't go through`,
        title: "Your payment didn't go through",
        body: `Your ${event.planName} charge of ${event.amountLabel} could not be collected. Update your payment method to keep your ${event.planName} subscription active. Your existing leads, businesses, and configurations remain safe${event.graceEnd ? ` during the grace period through ${dateFmt.format(event.graceEnd)}` : ""}.`,
        ctaLabel: "Update payment method",
        ctaPath: "/billing",
        footnote: "Essential billing notice. Automated retries follow Bachs's schedule.",
      };
    case "payment_recovery_reminder":
      return {
        eyebrow: "FLOWMUSE · PAYMENT REMINDER",
        subject: `Reminder: Update your payment method for FlowMuse ${event.planName}`,
        title: "Your subscription is past due",
        body: `Your ${event.planName} payment has been overdue for ${event.daysPastDue} days. Your existing leads and data are safe, but paid searches and integrations will be restricted${event.restrictDate ? ` starting ${dateFmt.format(event.restrictDate)}` : " soon"} if the payment remains unpaid.`,
        ctaLabel: "Update payment method",
        ctaPath: "/billing",
        footnote: "Update your card via the secure Bachs Customer Portal inside Billing.",
      };
    case "subscription_upgraded":
      return {
        eyebrow: "FLOWMUSE · PLAN UPGRADED",
        subject: `Upgraded to FlowMuse ${event.newPlanName}`,
        title: `Welcome to FlowMuse ${event.newPlanName}`,
        body: `Your account has been upgraded from ${event.previousPlanName} to ${event.newPlanName}. You now have ${event.monthlyCredits} monthly search credits and full ${event.newPlanName} entitlements active immediately.`,
        ctaLabel: "Open Billing",
        ctaPath: "/billing",
        footnote: "Any previously purchased top-up credits remain in your balance.",
      };
    case "subscription_downgraded":
      return {
        eyebrow: "FLOWMUSE · PLAN UPDATED",
        subject: `Your FlowMuse plan has changed to ${event.newPlanName}`,
        title: `Plan updated to ${event.newPlanName}`,
        body: `Your plan changed from ${event.previousPlanName} to ${event.newPlanName}${event.effectiveDate ? ` effective ${dateFmt.format(event.effectiveDate)}` : ""}. Your existing businesses, leads, and historical data are preserved; schedules or integrations exceeding ${event.newPlanName} limits are paused safely.`,
        ctaLabel: "Review limits in Billing",
        ctaPath: "/billing",
        footnote: "Manage your plan and usage anytime in Billing.",
      };
    case "cancellation_confirmed":
      return {
        eyebrow: "FLOWMUSE · CANCELLATION CONFIRMED",
        subject: `Cancellation confirmed for FlowMuse ${event.planName}`,
        title: event.immediate ? "Your subscription has been canceled" : "Cancellation scheduled",
        body: event.immediate
          ? `Your ${event.planName} subscription has been canceled immediately and will not renew. Your account is now on the Free plan, and your leads and businesses remain safe.`
          : `Your ${event.planName} subscription will cancel at the end of your billing period${event.periodEnd ? ` on ${dateFmt.format(event.periodEnd)}` : ""}. You keep full ${event.planName} access until then and will not be billed again.`,
        ctaLabel: "Manage billing",
        ctaPath: "/billing",
        footnote: "Purchased top-up credits remain valid until their 12-month expiry.",
      };
    case "subscription_expired":
      return {
        eyebrow: "FLOWMUSE · SUBSCRIPTION EXPIRED",
        subject: "Your FlowMuse subscription has ended",
        title: `Your ${event.planName} subscription has expired`,
        body: "Your workspace has moved to the Free plan (3 monthly search credits, up to 5 leads per search). All of your historical leads, businesses, and saved configurations have been preserved.",
        ctaLabel: "View plans",
        ctaPath: "/billing",
        footnote: "Resubscribe anytime in Billing to restore paid limits and schedules.",
      };
    case "refund_processed":
      return {
        eyebrow: "FLOWMUSE · REFUND PROCESSED",
        subject: `Refund recorded (${event.amountLabel})`,
        title: `Refund processed for ${event.amountLabel}`,
        body: `A refund of ${event.amountLabel} (${event.description}) has been recorded on your FlowMuse billing history.`,
        ctaLabel: "View payment history",
        ctaPath: "/billing",
        footnote: "Refunds settle back to your original payment method per bank timelines.",
      };
    case "topup_purchased":
      return {
        eyebrow: "FLOWMUSE · TOP-UP CREDITS",
        subject: `${event.credits} search credits added to your FlowMuse account`,
        title: `${event.credits} search credits added`,
        body: `Your one-time purchase of ${event.amountLabel} succeeded. ${event.credits} additional search credits are now available and will be used automatically after your monthly credits. They expire on ${dateFmt.format(event.expiresAt)} (12 months from purchase).`,
        ctaLabel: "Run a search",
        ctaPath: "/leads",
        footnote: "One-time purchase — no automatic recurring charges.",
      };
    case "credits_running_low":
      return {
        eyebrow: "FLOWMUSE · CREDIT ALERT",
        subject: "Your FlowMuse search credits are running low",
        title: `${event.creditsRemaining} search credit${event.creditsRemaining === 1 ? "" : "s"} remaining`,
        body: `You have ${event.creditsRemaining} of ${event.monthlyLimit} monthly search credits left. You can upgrade your plan or purchase a one-time credit pack (${topupPackRangeLabel()}, no recurring charges) to avoid interrupting scheduled searches.`,
        ctaLabel: "View credits & top-ups",
        ctaPath: "/billing",
        footnote: "Essential usage alert from FlowMuse.",
      };
    case "credits_exhausted":
      return {
        eyebrow: "FLOWMUSE · CREDITS EXHAUSTED",
        subject: "You've used all your FlowMuse search credits",
        title: "Search credits exhausted",
        body: `You've used all of your available search credits for this cycle. Your monthly credits reset on ${dateFmt.format(event.resetsAt)}, or you can upgrade your plan or buy a one-time credit pack (${topupPackRangeLabel()}) now.`,
        ctaLabel: "Upgrade or top up",
        ctaPath: "/billing",
        footnote: "Scheduled searches pause automatically when credits reach 0.",
      };
    case "upcoming_renewal":
      return {
        eyebrow: "FLOWMUSE · UPCOMING RENEWAL",
        subject: `Upcoming renewal for FlowMuse ${event.planName}`,
        title: `Your ${event.planName} subscription renews on ${dateFmt.format(event.renewalDate)}`,
        body: `Your FlowMuse ${event.planName} subscription is scheduled to renew for ${event.amountLabel} on ${dateFmt.format(event.renewalDate)}. You can review your plan or payment method anytime in Billing.`,
        ctaLabel: "Manage billing",
        ctaPath: "/billing",
        footnote: "Cancel anytime before renewal in Billing settings.",
      };
  }
}

async function sendResendTransactionalEmail(params: {
  to: string;
  subject: string;
  eyebrow: string;
  title: string;
  body: string;
  ctaLabel: string;
  ctaPath: string;
  footnote: string;
  idempotencyKey: string;
}) {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  if (!key || !from) {
    return { status: "skipped" as const, reason: "RESEND_API_KEY / RESEND_FROM_EMAIL not configured." };
  }

  const url = appUrl(params.ctaPath);
  const html = `<div style="margin:0;background:#000000;padding:36px 16px;font-family:Inter,Arial,sans-serif;color:#ffffff"><div style="max-width:560px;margin:auto;background:#0a0a0a;border:1px solid rgba(255,255,255,0.14);border-radius:16px;padding:32px"><div style="font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#A3E635;font-weight:700">${escapeHtml(params.eyebrow)}</div><h1 style="font-size:22px;line-height:1.25;margin:20px 0 12px;color:#ffffff;font-weight:600">${escapeHtml(params.title)}</h1><p style="font-size:15px;line-height:1.68;color:#d4d4d4;margin:0 0 26px">${escapeHtml(params.body)}</p><a href="${escapeHtml(url)}" style="display:inline-block;background:#A3E635;color:#000000;border-radius:9px;padding:12px 18px;text-decoration:none;font-size:14px;font-weight:600">${escapeHtml(params.ctaLabel)}</a><p style="font-size:12px;color:#a3a3a3;line-height:1.6;margin:28px 0 0;border-top:1px solid rgba(255,255,255,0.1);padding-top:16px">${escapeHtml(params.footnote)}</p></div></div>`;

  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(12_000),
        headers: {
          authorization: `Bearer ${key}`,
          "content-type": "application/json",
          "Idempotency-Key": params.idempotencyKey,
        },
        body: JSON.stringify({
          from,
          to: [params.to],
          subject: params.subject,
          text: `${params.title}\n\n${params.body}\n\n${params.ctaLabel}: ${url}\n\n${params.footnote}`,
          html,
        }),
      });
      if (!response.ok) {
        const detail = (await response.text().catch(() => "")).slice(0, 300);
        const retryable = response.status === 429 || response.status >= 500;
        const err = new Error(`Resend HTTP ${response.status}${detail ? `: ${detail}` : ""}`);
        if (!retryable || attempt === 2) throw err;
        lastError = err;
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
        continue;
      }
      return { status: "sent" as const };
    } catch (err) {
      lastError = err;
      if (attempt === 2) break;
      await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
    }
  }
  return {
    status: "failed" as const,
    reason: lastError instanceof Error ? lastError.message.slice(0, 400) : "Email send failed.",
  };
}

/**
 * Sends an essential transactional billing email once per dedupeKey.
 * Essential transactional billing notices are sent regardless of optional lead-digest preferences.
 */
export async function sendBillingEmailOnce(params: {
  userId: number;
  dedupeKey: string;
  event: BillingEmailEvent;
}) {
  const [user] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, params.userId))
    .limit(1);
  if (!user?.email) return { sent: false, duplicate: false };

  const rendered = renderBillingEmail(params.event);
  const [record] = await db
    .insert(billingNotifications)
    .values({
      userId: params.userId,
      eventType: params.event.type,
      dedupeKey: params.dedupeKey,
      channel: "email",
      status: "pending",
      recipientEmail: user.email,
      subject: rendered.subject,
    })
    .onConflictDoNothing({ target: billingNotifications.dedupeKey })
    .returning();

  if (!record) return { sent: false, duplicate: true };

  const result = await sendResendTransactionalEmail({
    to: user.email,
    subject: rendered.subject,
    eyebrow: rendered.eyebrow,
    title: rendered.title,
    body: rendered.body,
    ctaLabel: rendered.ctaLabel,
    ctaPath: rendered.ctaPath,
    footnote: rendered.footnote,
    idempotencyKey: `flowmuse-billing-${record.id}`,
  });

  if (result.status === "sent") {
    await db
      .update(billingNotifications)
      .set({ status: "sent", sentAt: new Date(), errorMessage: null })
      .where(eq(billingNotifications.id, record.id));
    return { sent: true, duplicate: false };
  }

  await db
    .update(billingNotifications)
    .set({
      status: result.status,
      errorMessage: result.reason,
    })
    .where(eq(billingNotifications.id, record.id));
  return { sent: false, duplicate: false };
}
