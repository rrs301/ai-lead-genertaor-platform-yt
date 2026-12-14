import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { businesses, db, leads, outreachActivities, type LeadDrafts } from "@/db";
import { kimiJson } from "@/lib/ai/json";
import { kimiConfig } from "@/lib/ai/kimi";
import { businessBrief, words } from "@/lib/ai/lead-common";
import { clip } from "@/lib/ai/tools/shared";
import { isSuspendedUser } from "@/lib/auth";
import { getDbUser } from "@/lib/businesses";
import { DRAFT_TONES } from "@/lib/draft-tones";
import { resolveUserEntitlements } from "@/lib/entitlements";
import { uuidRe } from "@/lib/leads";
import { getWorkspaceOwnerId } from "@/lib/workspaces";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  channel: z.enum(["replyComment", "directMessage", "coldEmail", "both"]),
  tone: z.enum(["helpful", "direct", "concise", "curious"]),
});

  const textDraftSchema = z.object({ text: z.string().trim().min(1) });
  const bothDraftSchema = z.object({ replyComment: z.string().trim().min(1), directMessage: z.string().trim().min(1) });
  const emailDraftSchema = z.object({
    subject: z.string().trim().min(1),
    body: z.string().trim().min(1),
  });

const DRAFT_RATE_LIMIT = 20;
const DRAFT_RATE_WINDOW_MS = 60_000;
const draftTimestamps = new Map<number, number[]>();

function draftRateLimited(ownerId: number): boolean {
  const now = Date.now();
  const stamps = (draftTimestamps.get(ownerId) ?? []).filter((t) => now - t < DRAFT_RATE_WINDOW_MS);
  draftTimestamps.set(ownerId, stamps);
  if (stamps.length >= DRAFT_RATE_LIMIT) return true;
  stamps.push(now);
  return false;
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getDbUser();
  if (!user) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (isSuspendedUser(user)) return Response.json({ error: "Your account is suspended. Contact support." }, { status: 403 });

  const { id } = await params;
  if (!uuidRe.test(id)) return Response.json({ error: "Invalid lead id." }, { status: 400 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Choose a valid channel and tone." }, { status: 400 });
  const { channel, tone } = parsed.data;
  const ownerId = await getWorkspaceOwnerId(user.id);
  const ent = await resolveUserEntitlements(ownerId);
  if (ent.suspended || ent.paidFeaturesRestricted) {
    return Response.json({ error: "Draft generation is unavailable while the workspace subscription needs attention." }, { status: 403 });
  }
  if (draftRateLimited(ownerId)) {
    return Response.json({ error: "Too many draft requests. Please wait a moment and try again." }, { status: 429 });
  }

  const [row] = await db
    .select({ lead: leads, business: businesses })
    .from(leads)
    .innerJoin(businesses, eq(businesses.id, leads.businessId))
    .where(and(eq(leads.id, id), eq(businesses.userId, ownerId)))
    .limit(1);
  if (!row) return Response.json({ error: "Lead not found." }, { status: 404 });
  if (channel === "coldEmail" && !row.lead.email) {
    return Response.json({ error: "This lead does not have an email address yet." }, { status: 400 });
  }

  try {
    kimiConfig();
  } catch {
    return Response.json({ error: "AI drafting is not configured (REQUESTY_API_KEY missing)." }, { status: 500 });
  }

  const toneMeta = DRAFT_TONES.find((t) => t.id === tone) ?? DRAFT_TONES[0];
  const brief = businessBrief(row.business);
  const context = JSON.stringify({
    platform: row.lead.platform,
    author: row.lead.personName ?? row.lead.username ?? row.lead.company ?? "Unknown",
    role: row.lead.role,
    company: row.lead.company,
    whyLead: row.lead.reason,
    postExcerpt: row.lead.postExcerpt,
    postUrl: row.lead.postUrl,
  });

  const existing: LeadDrafts = row.lead.drafts ?? {
    replyComment: "",
    directMessage: "",
    coldEmail: null,
  };

  let nextDrafts: LeadDrafts;
  if (channel === "coldEmail") {
    const system = `You write a cold outreach email for ${row.business.name} (${row.business.website}) that a human reviews before sending.
Tone: ${toneMeta.label} — ${toneMeta.instruction}
Write { "subject": max 8 words, "body": max 120 words, plain text, references their post/need specifically, one clear soft CTA }.
Write naturally in the language of the post. No hype or emoji spam.
Reply with ONLY JSON: {"subject":string,"body":string}

${brief}`;
    const result = await kimiJson(emailDraftSchema, system, `Lead:\n${context}`, {
      signal: request.signal,
      maxTokens: 1_500,
    });
    if (!result) return Response.json({ error: "Could not regenerate email draft. Please try again." }, { status: 502 });
    nextDrafts = {
      ...existing,
      coldEmail: {
        subject: clip(result.subject, 120),
        body: words(result.body, 160),
      },
    };
  } else if (channel === "both") {
    const system = `You write outreach drafts for ${row.business.name} (${row.business.website}) that a human reviews before posting manually.
Tone: ${toneMeta.label} — ${toneMeta.instruction}
Write a public reply to their post, max 80 words, no links unless essential, no emoji spam, and a short private direct message, max 60 words, referencing their post specifically.
Write naturally in the language of the post.
Reply with ONLY JSON: {"replyComment":string,"directMessage":string}

${brief}`;
    const result = await kimiJson(bothDraftSchema, system, `Lead:\n${context}`, {
      signal: request.signal,
      maxTokens: 1_500,
    });
    if (!result) return Response.json({ error: "Could not regenerate drafts. Please try again." }, { status: 502 });
    nextDrafts = {
      ...existing,
      replyComment: words(result.replyComment, 80),
      directMessage: words(result.directMessage, 60),
    };
  } else {
    const limitWords = channel === "replyComment" ? 80 : 60;
    const channelInstruction =
      channel === "replyComment"
        ? `a public reply to their post, max ${limitWords} words. No links unless essential, no emoji spam.`
        : `a short private direct message, max ${limitWords} words, referencing their post specifically.`;
    const system = `You write outreach drafts for ${row.business.name} (${row.business.website}) that a human reviews before posting manually.
Tone: ${toneMeta.label} — ${toneMeta.instruction}
Write ${channelInstruction}
Write naturally in the language of the post.
Reply with ONLY JSON: {"text":string}

${brief}`;
    const result = await kimiJson(textDraftSchema, system, `Lead:\n${context}`, {
      signal: request.signal,
      maxTokens: 1_500,
    });
    if (!result) return Response.json({ error: "Could not regenerate draft. Please try again." }, { status: 502 });
    nextDrafts = {
      ...existing,
      [channel]: words(result.text, limitWords),
    };
  }

  const nextOutreachStatus = row.lead.outreachStatus === "new" ? "drafted" : row.lead.outreachStatus;
  let writeAborted = false;
  await db.transaction(async (tx) => {
    // Recheck ownership at write time: membership may have been revoked while
    // the (slow) generation call was in flight.
    const stillOwned = await getWorkspaceOwnerId(user.id).catch(() => -1) === ownerId
      ? await tx
          .select({ id: leads.id })
          .from(leads)
          .innerJoin(businesses, eq(businesses.id, leads.businessId))
          .where(and(eq(leads.id, row.lead.id), eq(businesses.userId, ownerId)))
          .limit(1)
      : [];
    if (!stillOwned.length) {
      writeAborted = true;
      return;
    }
    await tx
      .update(leads)
      .set({ drafts: nextDrafts, outreachStatus: nextOutreachStatus })
      .where(and(eq(leads.id, row.lead.id), eq(leads.businessId, row.lead.businessId)));
    await tx.insert(outreachActivities).values({
      leadId: row.lead.id,
      userId: user.id,
      kind: "drafts",
      detail: `Regenerated ${channel === "replyComment" ? "reply" : channel === "directMessage" ? "DM" : channel === "both" ? "reply + DM" : "email"} draft (${toneMeta.label} tone).`,
    });
  });
  if (writeAborted) {
    return Response.json({ error: "This lead is no longer in your workspace." }, { status: 403 });
  }

  return Response.json({ drafts: nextDrafts, outreachStatus: nextOutreachStatus });
}
