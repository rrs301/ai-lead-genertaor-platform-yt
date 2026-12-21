import { and, eq } from "drizzle-orm";
import { db, waitlistSubscribers } from "@/db";
import { hashToken } from "@/lib/waitlist";

/** RFC 8058 one-click unsubscribe endpoint used by mail clients. */
export async function POST(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  if (!token || token.length > 256) return new Response("Invalid unsubscribe request.", { status: 400 });
  const body = await request.text();
  if (body !== "List-Unsubscribe=One-Click") return new Response("Invalid unsubscribe request.", { status: 400 });
  try {
    await db.update(waitlistSubscribers).set({ status: "unsubscribed" })
      .where(and(eq(waitlistSubscribers.unsubscribeTokenHash, hashToken(token)), eq(waitlistSubscribers.status, "confirmed")));
    return new Response("You have been unsubscribed from FlowMuse launch announcements.", { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  } catch {
    return new Response("Could not update your preferences. Please try the unsubscribe link again.", { status: 503 });
  }
}
