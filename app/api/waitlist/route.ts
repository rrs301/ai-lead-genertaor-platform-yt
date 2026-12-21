import { randomUUID } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { db, waitlistEmailDeliveries, waitlistSubscribers } from "@/db";
import { isSameOriginRequest } from "@/lib/billing/bachs";
import { checkWaitlistRateLimit, confirmationToken, hashToken, processWaitlistDeliveries, unsubscribeToken } from "@/lib/waitlist";

const signupSchema = z.object({
  email: z.string().trim().email().max(254),
  consent: z.literal(true),
  source: z.enum(["hero", "waitlist_section"]).default("waitlist_section"),
  website: z.string().max(200).default(""),
});

function requestIp(request: Request) {
  return request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim()
    || request.headers.get("x-real-ip")?.trim()
    || request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim()
    || "unknown";
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return Response.json({ error: "Invalid request." }, { status: 403 });
  const parsed = signupSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Enter a valid email and agree to receive launch updates." }, { status: 400 });
  if (parsed.data.website) return Response.json({ ok: true, message: "Check your inbox for a confirmation email." });
  try {
    if (!(await checkWaitlistRateLimit(requestIp(request)))) return Response.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
    const email = parsed.data.email.toLowerCase();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 48 * 60 * 60_000);
    await db.transaction(async (tx) => {
      const id = randomUUID();
      const [created] = await tx.insert(waitlistSubscribers).values({
        id,
        email,
        status: "pending",
        consentAt: now,
        source: parsed.data.source,
        confirmationTokenHash: hashToken(confirmationToken(id, expiresAt)),
        confirmationExpiresAt: expiresAt,
        unsubscribeTokenHash: hashToken(unsubscribeToken(id)),
      }).onConflictDoNothing().returning();
      if (created) await tx.insert(waitlistEmailDeliveries).values({ subscriberId: created.id, kind: "confirmation" }).onConflictDoNothing();
    });
    await processWaitlistDeliveries(1);
    return Response.json({ ok: true, message: "Check your inbox for a confirmation email." }, { status: 202 });
  } catch {
    // Do not log request bodies, email addresses, or token material.
    return Response.json({ error: "We could not process your signup right now. Please try again." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  if (!isSameOriginRequest(request)) return Response.json({ error: "Invalid request." }, { status: 403 });
  const parsed = z.object({ token: z.string().min(32).max(256) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "This confirmation link is invalid or expired." }, { status: 400 });
  try {
    const tokenHash = hashToken(parsed.data.token);
    const now = new Date();
    const changed = await db.transaction(async (tx) => {
      const [subscriber] = await tx.update(waitlistSubscribers).set({
        status: "confirmed", confirmedAt: now, confirmationTokenHash: null, confirmationExpiresAt: null,
      }).where(and(eq(waitlistSubscribers.status, "pending"), eq(waitlistSubscribers.confirmationTokenHash, tokenHash), gt(waitlistSubscribers.confirmationExpiresAt, now))).returning({ id: waitlistSubscribers.id });
      if (subscriber) await tx.insert(waitlistEmailDeliveries).values({ subscriberId: subscriber.id, kind: "welcome" }).onConflictDoNothing();
      return subscriber;
    });
    if (!changed) return Response.json({ error: "This confirmation link is invalid, expired, or already used." }, { status: 400 });
    await processWaitlistDeliveries(1);
    return Response.json({ ok: true, message: "Your email is confirmed. You’re on the FlowMuse early-access list." });
  } catch {
    return Response.json({ error: "We could not confirm your email right now. Please try again." }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) return Response.json({ error: "Invalid request." }, { status: 403 });
  const parsed = z.object({ token: z.string().min(32).max(256) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "This unsubscribe link is invalid." }, { status: 400 });
  try {
    const tokenHash = hashToken(parsed.data.token);
    await db.update(waitlistSubscribers).set({ status: "unsubscribed" })
      .where(and(eq(waitlistSubscribers.unsubscribeTokenHash, tokenHash), eq(waitlistSubscribers.status, "confirmed")));
    return Response.json({ ok: true, message: "You have been unsubscribed from FlowMuse launch announcements." });
  } catch {
    return Response.json({ error: "We could not update your preferences right now. Please try again." }, { status: 503 });
  }
}
