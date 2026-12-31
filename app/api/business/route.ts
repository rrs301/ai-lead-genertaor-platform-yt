import { and, eq } from "drizzle-orm";
import { businesses, db } from "@/db";
import { businessInputSchema } from "@/lib/business-schema";
import { runBusinessAgent } from "@/lib/ai/business-agent";
import { kimiConfig } from "@/lib/ai/kimi";
import { isSuspendedUser } from "@/lib/auth";
import { getDbUser, toBusinessDetails } from "@/lib/businesses";
import { assertCanAddBusiness, EntitlementError } from "@/lib/entitlements";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getWorkspaceOwnerId } from "@/lib/workspaces";
import type { AnalyzeEvent } from "@/lib/analyze-business";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const json = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(request: Request) {
  const user = await getDbUser();
  if (!user) return json(401, "Please sign in again.");
  if (isSuspendedUser(user)) return json(403, "Your account is suspended. Contact support.");
  const ownerId = await getWorkspaceOwnerId(user.id);

  // Adding a business triggers an AI analysis of the customer's site.
  const throttled = await enforceRateLimit("business", request, [user.id]);
  if (throttled) return throttled;

  try {
    kimiConfig();
  } catch {
    return json(500, "The AI agent is not configured (REQUESTY_API_KEY missing).");
  }

  const body = await request.json().catch(() => null);
  const parsed = businessInputSchema.safeParse(body);
  if (!parsed.success) return json(400, parsed.error.issues[0]?.message ?? "Invalid input");
  const input = parsed.data;

  // The database must be reachable and migrated (db:migrate) before the stream opens —
  // otherwise the browser only gets an opaque 500 instead of an explanation.
  let row: { id: string } | null = null;
  try {
    const [existing] = await db
      .select({ id: businesses.id, status: businesses.status })
      .from(businesses)
      .where(and(eq(businesses.userId, ownerId), eq(businesses.website, input.website)))
      .limit(1);
    if (existing?.status === "ready") return json(409, "You've already added this website.");
    if (existing?.status === "scanning") return json(409, "This website is already being analyzed.");

    // Entitlement/limit applies to re-runs of failed rows too, not only new rows.
    await assertCanAddBusiness(ownerId);

    // Create (or reset a previously failed row) as "scanning".
    [row] = existing
      ? await db
          .update(businesses)
          .set({ name: input.name, description: input.description || null, targetingPreferences: input.targetingPreferences, status: "scanning", error: null })
          .where(eq(businesses.id, existing.id))
          .returning({ id: businesses.id })
      : await db
          .insert(businesses)
          .values({
            userId: ownerId,
            name: input.name,
            website: input.website,
            description: input.description || null,
            targetingPreferences: input.targetingPreferences,
            status: "scanning",
          })
          .returning({ id: businesses.id });
  } catch (err) {
    if (err instanceof EntitlementError) {
      return json(err.status, err.message);
    }
    console.error("[api/business] could not start the analysis:", err);
    return json(500, "We couldn't start the analysis just now. Please try again in a moment.");
  }
  if (!row) return json(500, "We couldn't start the analysis just now. Please try again in a moment.");
  const businessId = row.id;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = ({ event, data }: AnalyzeEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };
      // Keep proxies from closing the connection while the model is thinking.
      const ping = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          closed = true;
        }
      }, 15_000);

      try {
        const result = await runBusinessAgent(
          { name: input.name, website: input.website, description: input.description, targetingPreferences: input.targetingPreferences },
          {
            signal: request.signal,
            onProgress: (p) =>
              p.type === "step"
                ? send({ event: "step", data: { index: p.index, label: p.label, detail: p.detail, url: p.url } })
                : send({
                    event: "page_crawled",
                    data: { url: p.url, title: p.title, chars: p.chars, ok: p.ok, error: p.error },
                  }),
          }
        );

        const { profile } = result;
        const [saved] = await db
          .update(businesses)
          .set({
            status: "ready",
            error: null,
            tagline: profile.tagline,
            summary: profile.summary,
            industry: profile.industry,
            productType: profile.productType,
            features: profile.features,
            pricing: profile.pricing,
            targetAudience: profile.targetAudience,
            idealCustomerProfile: profile.idealCustomerProfile,
            keywords: profile.keywords,
            competitors: profile.competitors,
            socialLinks: profile.socialLinks,
            logoUrl: profile.logoUrl,
            rawPages: result.pages,
          })
          .where(and(eq(businesses.id, businessId), eq(businesses.status, "scanning")))
          .returning();

        if (!saved) {
          send({ event: "error", data: { message: "This analysis was superseded by a newer one.", businessId } });
          return;
        }

        send({
          event: "done",
          data: {
            business: { ...toBusinessDetails(saved), usedDescriptionFallback: result.usedDescriptionFallback },
          },
        });
      } catch (err) {
        const aborted = request.signal.aborted;
        const message = aborted ? "Cancelled by user" : friendlyError(err);
        if (!aborted) console.error("[api/business] analysis failed:", err);
        await db
          .update(businesses)
          .set({ status: "failed", error: message })
          .where(and(eq(businesses.id, businessId), eq(businesses.status, "scanning")))
          .catch(() => {});
        send({ event: "error", data: { message, businessId } });
      } finally {
        clearInterval(ping);
        closed = true;
        try {
          controller.close();
        } catch {}
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}

function friendlyError(err: unknown) {
  const e = err as { status?: number; message?: string };
  if (e?.status === 401) return "The AI provider rejected the API key.";
  if (e?.status === 429) return "The AI provider is rate-limiting requests. Please try again in a minute.";
  if (typeof e?.status === "number" && e.status >= 500) return "The AI provider is having issues. Please try again.";
  return e?.message || "Something went wrong while analyzing the website.";
}
