import "server-only";
import { cookies } from "next/headers";
import { and, desc, eq } from "drizzle-orm";
import { businesses, db, users, type Business } from "@/db";
import { getCurrentUser, syncUser } from "@/lib/auth";
import { signupsEnabled } from "@/lib/site-gate";
import { getWorkspaceOwnerId } from "@/lib/workspaces";
import type { BusinessDetails } from "@/lib/analyze-business";

export const ACTIVE_BUSINESS_COOKIE = "flowmuse_business";

/** The signed-in user's row in our `users` table (auto-provisioned on first Neon Auth session). */
export async function getDbUser() {
  const authUser = await getCurrentUser();
  if (!authUser) return null;
  const [row] = await db.select().from(users).where(eq(users.authId, authUser.id)).limit(1);
  if (row) {
    if (row.email !== authUser.email) {
      const refreshed = await syncUser(authUser, (row.provider === "google" ? "google" : "email"));
      await getWorkspaceOwnerId(refreshed.id);
      return refreshed;
    }
    await getWorkspaceOwnerId(row.id);
    return row;
  }
  // Signup pause: identities without an existing app row get no account
  // (email or Google). Existing users above are unaffected.
  if (!signupsEnabled()) return null;
  const created = await syncUser(authUser, "email");
  await getWorkspaceOwnerId(created.id);
  return created;
}

export async function listReadyBusinesses(userId: number) {
  const ownerId = await getWorkspaceOwnerId(userId);
  return db
    .select({ id: businesses.id, name: businesses.name, website: businesses.website, logoUrl: businesses.logoUrl })
    .from(businesses)
    .where(and(eq(businesses.userId, ownerId), eq(businesses.status, "ready")))
    .orderBy(desc(businesses.createdAt));
}

export type BusinessSummary = Awaited<ReturnType<typeof listReadyBusinesses>>[number];

/** Businesses for the sidebar switcher + the active one (cookie, falling back to the newest). */
export async function getBusinessSwitcherData(userId: number) {
  const list = await listReadyBusinesses(userId);
  const activeId = (await cookies()).get(ACTIVE_BUSINESS_COOKIE)?.value;
  const active = list.find((b) => b.id === activeId) ?? list[0] ?? null;
  return { businesses: list, activeId: active?.id ?? null };
}

export function toBusinessDetails(row: Business): BusinessDetails {
  return {
    id: row.id,
    name: row.name,
    website: row.website,
    description: row.description ?? "",
    targetingPreferences: row.targetingPreferences,
    tagline: row.tagline ?? "",
    summary: row.summary ?? "",
    industry: row.industry ?? "",
    productType: row.productType ?? "other",
    features: row.features,
    pricing: row.pricing ?? { model: "unknown", plans: [] },
    targetAudience: row.targetAudience,
    idealCustomerProfile: row.idealCustomerProfile ?? { roles: [], companySize: "", industries: [], painPoints: [] },
    keywords: row.keywords,
    competitors: row.competitors,
    socialLinks: row.socialLinks ?? { x: null, linkedin: null, instagram: null },
    logoUrl: row.logoUrl,
    usedDescriptionFallback: false,
    pagesCrawled: row.rawPages.length,
  };
}

/** Small favicon for any site (used in the sidebar). */
export function faviconUrl(website: string) {
  try {
    return `https://www.google.com/s2/favicons?domain=${new URL(website).hostname}&sz=64`;
  } catch {
    return null;
  }
}
