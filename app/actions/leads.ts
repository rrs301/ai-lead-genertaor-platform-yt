"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { businesses, db, leads, outreachActivities } from "@/db";
import { getDbUser } from "@/lib/businesses";
import { cleanMultiline } from "@/lib/sanitize";
import { getWorkspaceOwnerId } from "@/lib/workspaces";
import { uuidRe } from "@/lib/leads";

const STATUSES = ["new", "contacted", "replied", "ignored"] as const;
type Status = (typeof STATUSES)[number];

const outreachSchema = z.object({
  status: z.enum(["new", "drafted", "contacted", "replied", "won", "not_a_fit"]),
  notes: z.string().max(5_000),
  followUpAt: z.iso.datetime().nullable(),
  drafts: z.object({
    replyComment: z.string().max(8_000),
    directMessage: z.string().max(8_000),
    coldEmail: z.object({ subject: z.string().max(500), body: z.string().max(8_000) }).nullable(),
  }).nullable(),
});

/** Save the human-reviewed outreach workspace. This never sends or posts a message. */
export async function saveLeadOutreachAction(id: string, payload: unknown) {
  const user = await getDbUser();
  const parsed = outreachSchema.safeParse(payload);
  if (!user || !uuidRe.test(id) || !parsed.success) return { error: "Check the lead details and try again." };
  const value = parsed.data;
  const ownerId = await getWorkspaceOwnerId(user.id);
  const owned = db.select({ id: businesses.id }).from(businesses).where(eq(businesses.userId, ownerId));
  const [previous] = await db.select({
    status: leads.outreachStatus,
    notes: leads.outreachNotes,
    followUpAt: leads.followUpAt,
    followUpNotifiedAt: leads.followUpNotifiedAt,
    drafts: leads.drafts,
  }).from(leads).where(and(eq(leads.id, id), inArray(leads.businessId, owned))).limit(1);
  if (!previous) return { error: "Lead not found." };

  // Notes are free text pasted by a person: strip control and invisible
  // characters (bidi overrides can visually rewrite a line) before storing.
  const notes = cleanMultiline(value.notes, 5_000);

  const legacyStatus = value.status === "contacted" ? "contacted"
    : value.status === "replied" ? "replied"
    : value.status === "not_a_fit" ? "ignored" : "new";
  const lastOutreachAt = previous.status !== value.status && (value.status === "contacted" || value.status === "replied" || value.status === "won")
    ? new Date() : undefined;
  const followUpChanged = (previous.followUpAt?.toISOString() ?? null) !== value.followUpAt;
  await db.transaction(async (tx) => {
    await tx.update(leads).set({
      outreachStatus: value.status,
      outreachNotes: notes,
      followUpAt: value.followUpAt ? new Date(value.followUpAt) : null,
      ...(followUpChanged ? { followUpNotifiedAt: null } : {}),
      drafts: value.drafts,
      status: legacyStatus,
      ...(lastOutreachAt ? { lastOutreachAt } : {}),
    }).where(and(eq(leads.id, id), inArray(leads.businessId, owned)));

    const activityRows: { userId: number; leadId: string; kind: string; detail: string }[] = [];
    if (previous.status !== value.status) activityRows.push({ userId: user.id, leadId: id, kind: "status", detail: `Moved from ${previous.status} to ${value.status}.` });
    if (previous.notes !== notes && notes.trim()) activityRows.push({ userId: user.id, leadId: id, kind: "note", detail: notes.trim().slice(0, 1_000) });
    if (JSON.stringify(previous.drafts) !== JSON.stringify(value.drafts)) activityRows.push({ userId: user.id, leadId: id, kind: "drafts", detail: "Outreach drafts updated." });
    const beforeDate = previous.followUpAt?.toISOString() ?? null;
    if (beforeDate !== value.followUpAt) activityRows.push({ userId: user.id, leadId: id, kind: "follow_up", detail: value.followUpAt ? `Follow-up set for ${value.followUpAt}.` : "Follow-up reminder cleared." });
    if (activityRows.length) await tx.insert(outreachActivities).values(activityRows);
  });

  revalidatePath("/inbox");
  revalidatePath("/leads");
  revalidatePath("/dashboard");
  return { ok: true };
}

const LIFECYCLE = ["new", "drafted", "contacted", "replied", "won", "not_a_fit"] as const;
type Lifecycle = (typeof LIFECYCLE)[number];

/** Map the sales lifecycle onto the legacy status enum so older views keep working. */
function legacyStatusFor(status: Lifecycle): Status {
  if (status === "contacted") return "contacted";
  if (status === "replied") return "replied";
  if (status === "not_a_fit") return "ignored";
  return "new";
}

/** Bulk move a selection through the outreach lifecycle. Ownership is enforced per business. */
export async function bulkUpdateLeadLifecycleAction(ids: string[], status: string) {
  const user = await getDbUser();
  const valid = Array.isArray(ids) ? ids.filter((id) => uuidRe.test(id)).slice(0, 100) : [];
  const next = LIFECYCLE.find((value) => value === status);
  if (!user || !next || !valid.length) return { error: "Select a few leads and try again." };

  const ownerId = await getWorkspaceOwnerId(user.id);
  const owned = db.select({ id: businesses.id }).from(businesses).where(eq(businesses.userId, ownerId));
  const touched = next === "contacted" || next === "replied" || next === "won";
  const rows = await db.transaction(async (tx) => {
    const previous = await tx
      .select({ id: leads.id, outreachStatus: leads.outreachStatus })
      .from(leads)
      .where(and(inArray(leads.id, valid), inArray(leads.businessId, owned)));
    const updated = await tx
      .update(leads)
      .set({
        outreachStatus: next,
        status: legacyStatusFor(next),
        ...(touched ? { lastOutreachAt: new Date() } : {}),
      })
      .where(and(inArray(leads.id, valid), inArray(leads.businessId, owned)))
      .returning({ id: leads.id });
    const updatedIds = new Set(updated.map((r) => r.id));
    const activityRows = previous
      .filter((p) => updatedIds.has(p.id) && p.outreachStatus !== next)
      .map((p) => ({
        userId: user.id,
        leadId: p.id,
        kind: "status",
        detail: `Moved from ${p.outreachStatus} to ${next} (bulk).`,
      }));
    if (activityRows.length) await tx.insert(outreachActivities).values(activityRows);
    return updated;
  });

  if (!rows.length) return { error: "Those leads are no longer available." };
  revalidatePath("/leads");
  revalidatePath("/inbox");
  revalidatePath("/dashboard");
  return { ok: true as const, updated: rows.length };
}

/** Mark a lead as contacted / replied / ignored (the user posts manually — we only track it). */
export async function updateLeadStatusAction(id: string, status: Status) {
  const user = await getDbUser();
  if (!user || !uuidRe.test(id) || !STATUSES.includes(status)) return { error: "Not allowed" };

  const ownerId = await getWorkspaceOwnerId(user.id);
  const owned = db.select({ id: businesses.id }).from(businesses).where(eq(businesses.userId, ownerId));
  const nextOutreach = status === "ignored" ? "not_a_fit" : status;
  const done = await db.transaction(async (tx) => {
    const [previous] = await tx
      .select({ outreachStatus: leads.outreachStatus })
      .from(leads)
      .where(and(eq(leads.id, id), inArray(leads.businessId, owned)))
      .limit(1);
    if (!previous) return false;
    const touched = status === "contacted" || status === "replied";
    await tx
      .update(leads)
      .set({
        status,
        outreachStatus: nextOutreach,
        ...(touched ? { lastOutreachAt: new Date() } : {}),
      })
      .where(and(eq(leads.id, id), inArray(leads.businessId, owned)));
    if (previous.outreachStatus !== nextOutreach) {
      await tx.insert(outreachActivities).values({
        userId: user.id,
        leadId: id,
        kind: "status",
        detail: `Moved from ${previous.outreachStatus} to ${nextOutreach}.`,
      });
    }
    return true;
  });
  if (!done) return { error: "Lead not found" };

  revalidatePath("/leads");
  revalidatePath("/dashboard");
  return { ok: true };
}
