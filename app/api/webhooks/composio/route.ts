import { and, eq, inArray, sql } from "drizzle-orm";
import { businesses, db, leads, outreachActivities, userIntegrations } from "@/db";
import { getComposioClient, isComposioConfigured } from "@/lib/integrations/composio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseFlowmuseUserId(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  const match = raw.match(/^flowmuse_(\d+)$/);
  if (!match?.[1]) return null;
  const n = Number.parseInt(match[1], 10);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function extractSenderEmail(data: Record<string, unknown>): string | null {
  const candidates = [data.sender, data.from, data.sender_email, data.from_email];
  for (const raw of candidates) {
    if (typeof raw !== "string") continue;
    const match = raw.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
    if (match?.[0]) return match[0].toLowerCase();
  }
  return null;
}

export async function POST(request: Request) {
  const secret = process.env.COMPOSIO_WEBHOOK_SECRET?.trim();
  if (!isComposioConfigured() || !secret) {
    return Response.json({ error: "Composio webhook is not configured." }, { status: 503 });
  }

  let verified: Awaited<ReturnType<ReturnType<typeof getComposioClient>["triggers"]["verifyWebhook"]>>;
  try {
    const composio = getComposioClient();
    verified = await composio.triggers.verifyWebhook({
      payload: await request.text(),
      signature: request.headers.get("webhook-signature") ?? "",
      id: request.headers.get("webhook-id") ?? "",
      timestamp: request.headers.get("webhook-timestamp") ?? "",
      secret,
    });
  } catch (err) {
    console.warn("[webhooks/composio] signature verification failed:", err);
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawPayload = (verified.payload ?? {}) as unknown as Record<string, unknown>;
  const metadata = (rawPayload.metadata ?? {}) as Record<string, unknown>;
  const data = (rawPayload.data ?? {}) as Record<string, unknown>;
  const triggerSlug = String(rawPayload.triggerSlug ?? metadata.triggerSlug ?? metadata.trigger_slug ?? "");
  const eventType = String(rawPayload.type ?? "");
  const userId = parseFlowmuseUserId(rawPayload.userId ?? metadata.userId ?? metadata.user_id);

  try {
    if (eventType === "composio.connected_account.expired") {
      const connectedAccountId = String(
        rawPayload.connectedAccountId ?? metadata.connectedAccountId ?? metadata.connected_account_id ?? data.id ?? "",
      );
      if (connectedAccountId) {
        await db
          .update(userIntegrations)
          .set({
            status: "expired",
            autoSync: false,
            lastError: "Connection expired. Reconnect this integration to resume syncing.",
            updatedAt: new Date(),
          })
          .where(eq(userIntegrations.connectedAccountId, connectedAccountId));
      }
      return Response.json({ ok: true });
    }

    if (userId && /GMAIL/i.test(triggerSlug)) {
      const senderEmail = extractSenderEmail(data);
      // Require a reply signal (Re: subject or thread/in-reply references):
      // any inbound mail from a lead's address must not flip leads to replied.
      const subject = typeof data.subject === "string" ? data.subject : "";
      const hasReplySignal = /^\s*re\s*:/i.test(subject) || Boolean(
        data.threadId ?? data.thread_id ?? data.inReplyTo ?? data.in_reply_to ?? data.references
      );
      if (senderEmail && hasReplySignal) {
        const ownedBusinessIds = db
          .select({ id: businesses.id })
          .from(businesses)
          .where(eq(businesses.userId, userId));

        const matchedLeads = await db
          .select({ id: leads.id, outreachStatus: leads.outreachStatus })
          .from(leads)
          .where(
            and(
              inArray(leads.businessId, ownedBusinessIds),
              sql`lower(${leads.email}) = ${senderEmail}`,
              inArray(leads.outreachStatus, ["new", "drafted", "contacted"]),
            ),
          )
          .limit(5);

        if (matchedLeads.length > 0) {
          const now = new Date();
          await db.transaction(async (tx) => {
            await tx
              .update(leads)
              .set({
                outreachStatus: "replied",
                status: "replied",
                lastOutreachAt: now,
              })
              .where(inArray(leads.id, matchedLeads.map((l) => l.id)));

            await tx.insert(outreachActivities).values(
              matchedLeads.map((l) => ({
                leadId: l.id,
                userId,
                kind: "gmail_reply",
                detail: `Detected reply in Gmail from ${senderEmail}.`,
              })),
            );
          });
        }
      }
    }
  } catch (err) {
    console.error("[webhooks/composio] handler error:", err);
    return Response.json({ error: "Webhook processing failed." }, { status: 500 });
  }

  return Response.json({ ok: true });
}
