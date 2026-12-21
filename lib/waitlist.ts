import "server-only";
import { createHash, createHmac } from "node:crypto";
import { and, asc, eq, lte, sql } from "drizzle-orm";
import { db, waitlistCampaigns, waitlistEmailDeliveries, waitlistRateLimits, waitlistSubscribers } from "@/db";

const siteUrl = (path: string) => new URL(path, process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").toString();
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

function tokenSecret() {
  const secret = process.env.WAITLIST_TOKEN_SECRET?.trim();
  if (!secret || secret.length < 32) throw new Error("Waitlist token service is not configured.");
  return secret;
}

function tokenFor(purpose: string, id: string, expiration?: Date) {
  const material = `${purpose}:${id}:${expiration?.getTime() ?? ""}`;
  return createHmac("sha256", tokenSecret()).update(material).digest("base64url");
}

export function confirmationToken(id: string, expiration: Date) { return tokenFor("confirm", id, expiration); }
export function unsubscribeToken(id: string) { return tokenFor("unsubscribe", id); }
export function hashToken(token: string) { return digest(token); }

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type EmailKind = "confirmation" | "welcome" | "launch";
function renderEmail(kind: EmailKind, subscriberId: string, confirmationExpiresAt: Date | null) {
  if (kind === "confirmation") {
    const token = confirmationToken(subscriberId, confirmationExpiresAt!);
    // Keep the bearer token in the fragment so it is not sent in HTTP request URLs or access logs.
    const url = siteUrl(`/waitlist/confirm#token=${encodeURIComponent(token)}`);
    return { subject: "Confirm your FlowMuse early access", title: "One quick step to join FlowMuse", body: "Confirm your email to join the FlowMuse early-access list. This link expires in 48 hours.", url, label: "Confirm my email", footnote: "If you did not request this, you can ignore this email." };
  }
  if (kind === "welcome") {
    return { subject: "You're on the FlowMuse early-access list!", title: "You're on the list.", body: "Thanks for confirming your interest in FlowMuse. We’ll email you when early access is ready.", url: siteUrl("/"), label: "Explore FlowMuse", footnote: "No spam. Just meaningful updates about FlowMuse." };
  }
  const token = unsubscribeToken(subscriberId);
  const url = siteUrl(`/waitlist/unsubscribe?token=${encodeURIComponent(token)}`);
  const oneClickUrl = siteUrl(`/api/waitlist/unsubscribe?token=${encodeURIComponent(token)}`);
  return { subject: "FlowMuse is officially here!", title: "FlowMuse is officially here!", body: "Your early access is ready. Discover the customers already looking for what you offer.", url: siteUrl("/sign-up"), label: "Get started with FlowMuse", footnote: `You received this because you confirmed FlowMuse launch updates. Unsubscribe: ${url}`, unsubscribeUrl: url, oneClickUrl };
}

async function sendViaResend(params: { to: string; subject: string; title: string; body: string; url: string; label: string; footnote: string; unsubscribeUrl?: string; oneClickUrl?: string; idempotencyKey: string }) {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  if (!key || !from) throw new Error("Email delivery is not configured.");
  const html = `<div style="margin:0;background:#000;padding:36px 16px;font-family:Arial,sans-serif;color:#fff"><div style="max-width:560px;margin:auto;background:#0a0a0a;border:1px solid #262626;border-radius:16px;padding:32px"><div style="font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#C3F432;font-weight:700">FLOWMUSE · EARLY ACCESS</div><h1 style="font-size:24px;line-height:1.3;margin:20px 0 12px">${escapeHtml(params.title)}</h1><p style="font-size:15px;line-height:1.7;color:#d4d4d4">${escapeHtml(params.body)}</p><a href="${escapeHtml(params.url)}" style="display:inline-block;background:#C3F432;color:#050505;border-radius:9px;padding:13px 19px;text-decoration:none;font-size:14px;font-weight:700">${escapeHtml(params.label)}</a><p style="font-size:12px;line-height:1.6;color:#a3a3a3;margin-top:28px">${escapeHtml(params.footnote)}</p>${params.unsubscribeUrl ? `<p style="font-size:11px;color:#777">Unsubscribe: <a href="${escapeHtml(params.unsubscribeUrl)}" style="color:#aaa">${escapeHtml(params.unsubscribeUrl)}</a></p>` : ""}</div></div>`;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(8_000),
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "Idempotency-Key": params.idempotencyKey },
    body: JSON.stringify({ from, to: [params.to], subject: params.subject, html, text: `${params.title}\n\n${params.body}\n\n${params.label}: ${params.url}\n\n${params.footnote}`, ...(params.oneClickUrl ? { headers: { "List-Unsubscribe": `<${params.oneClickUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}) }),
  });
  if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}.`);
}

export async function enqueueDelivery(subscriberId: string, kind: EmailKind) {
  await db.insert(waitlistEmailDeliveries).values({ subscriberId, kind }).onConflictDoNothing({ target: [waitlistEmailDeliveries.subscriberId, waitlistEmailDeliveries.kind] });
}

export async function processWaitlistDeliveries(limit = 5) {
  const now = new Date();
  const due = await db.select({ delivery: waitlistEmailDeliveries, subscriber: waitlistSubscribers })
    .from(waitlistEmailDeliveries).innerJoin(waitlistSubscribers, eq(waitlistEmailDeliveries.subscriberId, waitlistSubscribers.id))
    // next_attempt_at defaults are stamped by the database clock, so the due
    // window must be evaluated there too: the app clock can lag by >200ms and
    // would otherwise skip rows (including the inline first send) until the
    // next cron run.
    .where(and(eq(waitlistEmailDeliveries.status, "pending"), lte(waitlistEmailDeliveries.nextAttemptAt, sql`now()`)))
    .orderBy(asc(waitlistEmailDeliveries.createdAt)).limit(limit);
  let sent = 0;
  for (const { delivery, subscriber } of due) {
    if (delivery.kind !== "confirmation" && subscriber.status !== "confirmed") {
      await db.update(waitlistEmailDeliveries).set({ status: "failed", lastError: "Subscriber is not confirmed." }).where(eq(waitlistEmailDeliveries.id, delivery.id));
      continue;
    }
    if (subscriber.status === "unsubscribed" && delivery.kind === "launch") {
      await db.update(waitlistEmailDeliveries).set({ status: "failed", lastError: "Subscriber unsubscribed before delivery." }).where(eq(waitlistEmailDeliveries.id, delivery.id));
      continue;
    }
    if (delivery.kind === "confirmation" && (!subscriber.confirmationExpiresAt || subscriber.confirmationExpiresAt <= now)) {
      await db.update(waitlistEmailDeliveries).set({ status: "failed", lastError: "Confirmation link expired." }).where(eq(waitlistEmailDeliveries.id, delivery.id));
      continue;
    }
    try {
      const rendered = renderEmail(delivery.kind as EmailKind, subscriber.id, subscriber.confirmationExpiresAt);
      await sendViaResend({ to: subscriber.email, ...rendered, idempotencyKey: `flowmuse-waitlist-${delivery.id}` });
      await db.update(waitlistEmailDeliveries).set({ status: "sent", sentAt: new Date(), lastError: null, attempts: sql`${waitlistEmailDeliveries.attempts} + 1` }).where(eq(waitlistEmailDeliveries.id, delivery.id));
      if (delivery.kind === "confirmation") await enqueueDelivery(subscriber.id, "welcome");
      sent++;
    } catch {
      const attempts = delivery.attempts + 1;
      await db.update(waitlistEmailDeliveries).set({ attempts, nextAttemptAt: new Date(Date.now() + Math.min(60 * 60_000, 30_000 * 2 ** Math.min(attempts, 7))), lastError: "Delivery attempt failed." }).where(eq(waitlistEmailDeliveries.id, delivery.id));
    }
  }
  const [remaining] = await db.select({ count: sql<number>`count(*)::int` }).from(waitlistEmailDeliveries).where(and(eq(waitlistEmailDeliveries.status, "pending"), eq(waitlistEmailDeliveries.kind, "launch")));
  if (Number(remaining?.count ?? 0) === 0) await db.update(waitlistCampaigns).set({ status: "sent", completedAt: new Date() }).where(eq(waitlistCampaigns.id, "launch-announcement"));
  return { processed: due.length, sent };
}

export async function checkWaitlistRateLimit(ip: string) {
  const key = digest(`${tokenSecret()}:${ip}`);
  const now = new Date();
  const cutoff = new Date(now.getTime() - 60 * 60_000);
  // Dates are passed as ISO strings: raw sql-template Date params are not
  // serialized by postgres-js and would throw at bind time.
  const [row] = await db.insert(waitlistRateLimits).values({ key, windowStartedAt: now })
    .onConflictDoUpdate({ target: waitlistRateLimits.key, set: {
      attempts: sql`CASE WHEN ${waitlistRateLimits.windowStartedAt} < ${cutoff.toISOString()} THEN 1 ELSE ${waitlistRateLimits.attempts} + 1 END`,
      windowStartedAt: sql`CASE WHEN ${waitlistRateLimits.windowStartedAt} < ${cutoff.toISOString()} THEN ${now.toISOString()} ELSE ${waitlistRateLimits.windowStartedAt} END`,
    } }).returning({ attempts: waitlistRateLimits.attempts });
  return (row?.attempts ?? 99) <= 5;
}

export async function startLaunchCampaign(adminId: number) {
  return db.transaction(async (tx) => {
    const [campaign] = await tx.insert(waitlistCampaigns).values({ id: "launch-announcement", startedByUserId: adminId })
      .onConflictDoNothing({ target: waitlistCampaigns.id }).returning();
    if (!campaign) return false;
    // drizzle's insert().select() requires the exact table column set, so the
    // recipient snapshot is read and enqueued as two statements in one tx.
    const confirmed = await tx.select({ id: waitlistSubscribers.id })
      .from(waitlistSubscribers).where(eq(waitlistSubscribers.status, "confirmed"));
    if (confirmed.length) {
      await tx.insert(waitlistEmailDeliveries)
        .values(confirmed.map((subscriber) => ({ subscriberId: subscriber.id, kind: "launch" as const })))
        .onConflictDoNothing({ target: [waitlistEmailDeliveries.subscriberId, waitlistEmailDeliveries.kind] });
    }
    await tx.update(waitlistCampaigns).set({ status: "sending" }).where(eq(waitlistCampaigns.id, "launch-announcement"));
    return true;
  });
}
