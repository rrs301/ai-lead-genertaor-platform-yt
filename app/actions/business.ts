"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { businesses, db } from "@/db";
import { ACTIVE_BUSINESS_COOKIE, getDbUser } from "@/lib/businesses";
import { discardOwnedBusiness } from "@/lib/jobs/scheduler";
import { getActiveRun } from "@/lib/leads";
import { targetingPreferencesSchema } from "@/lib/targeting";
import { getWorkspaceOwnerId } from "@/lib/workspaces";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const updateBusinessSchema = z.object({
  name: z.string().trim().min(1, "Enter a business name.").max(120),
  tagline: z.string().trim().max(240).optional().default(""),
  summary: z.string().trim().max(2_000).optional().default(""),
  keywords: z.array(z.string().trim().min(1).max(80)).max(25),
  competitors: z.array(z.string().trim().min(1).max(80)).max(15),
  targetingPreferences: targetingPreferencesSchema,
});

/** Make a business the active one (sidebar switcher, and after confirming "Add business"). */
export async function selectBusinessAction(id: string) {
  const user = await getDbUser();
  if (!user || !uuid.test(id)) return { error: "Not allowed" };
  const ownerId = await getWorkspaceOwnerId(user.id);

  const [row] = await db
    .select({ id: businesses.id })
    .from(businesses)
    .where(and(eq(businesses.id, id), eq(businesses.userId, ownerId), eq(businesses.status, "ready")))
    .limit(1);
  if (!row) return { error: "Business not found" };

  (await cookies()).set(ACTIVE_BUSINESS_COOKIE, row.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Update business profile and targeting rules for future lead searches. */
export async function updateBusinessAction(id: string, payload: unknown) {
  const user = await getDbUser();
  const parsed = updateBusinessSchema.safeParse(payload);
  if (!user || !uuid.test(id)) return { error: "Not allowed." };
  const ownerId = await getWorkspaceOwnerId(user.id);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check your business details." };

  const value = parsed.data;
  const [updated] = await db
    .update(businesses)
    .set({
      name: value.name,
      tagline: value.tagline || null,
      summary: value.summary || null,
      keywords: value.keywords,
      competitors: value.competitors,
      targetingPreferences: value.targetingPreferences,
    })
    .where(and(eq(businesses.id, id), eq(businesses.userId, ownerId)))
    .returning({ id: businesses.id });
  if (!updated) return { error: "Business not found." };

  revalidatePath("/", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/settings/business");
  return { ok: true };
}

/** Delete a business, its leads, and its schedules. */
export async function deleteBusinessAction(id: string) {
  const user = await getDbUser();
  if (!user || !uuid.test(id)) return { error: "Not allowed." };
  const ownerId = await getWorkspaceOwnerId(user.id);

  const [owned] = await db
    .select({ id: businesses.id })
    .from(businesses)
    .where(and(eq(businesses.id, id), eq(businesses.userId, ownerId)))
    .limit(1);
  if (!owned) return { error: "Business not found." };

  const active = await getActiveRun(id);
  if (active) return { error: "Stop the active lead search before deleting this business." };

  await discardOwnedBusiness(ownerId, id);

  const jar = await cookies();
  if (jar.get(ACTIVE_BUSINESS_COOKIE)?.value === id) {
    jar.delete(ACTIVE_BUSINESS_COOKIE);
  }
  revalidatePath("/", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/leads");
  revalidatePath("/inbox");
  revalidatePath("/schedules");
  return { ok: true };
}

/** Called when the user closes the review step without confirming — drop the analyzed row. */
export async function discardBusinessAction(id: string) {
  const user = await getDbUser();
  if (!user || !uuid.test(id)) return;
  try {
    await discardOwnedBusiness(await getWorkspaceOwnerId(user.id), id);
  } catch {
    // Active-run guard (or a raced deletion): leave the business in place.
    return;
  }
  revalidatePath("/", "layout");
}
