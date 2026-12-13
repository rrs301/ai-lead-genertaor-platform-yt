import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { apiKeys, db } from "@/db";
import { EntitlementError, resolveUserEntitlements } from "@/lib/entitlements";

export function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}

export async function createUserApiKey(userId: number, name: string) {
  const ent = await resolveUserEntitlements(userId);
  if (!ent.limits.features.apiAccess) {
    throw new EntitlementError(
      "API access is available on Growth and Agency plans. Upgrade to generate API keys.",
      "PLAN_UPGRADE_REQUIRED",
      403,
      "growth"
    );
  }
  const cleanName = name.trim().slice(0, 60) || "Default API key";
  const secret = randomBytes(24).toString("base64url");
  const rawKey = `fm_live_${secret}`;
  const keyPrefix = rawKey.slice(0, 14);
  const keyHash = hashApiKey(rawKey);

  const [created] = await db
    .insert(apiKeys)
    .values({
      userId,
      name: cleanName,
      keyPrefix,
      keyHash,
    })
    .returning();

  return {
    id: created.id,
    name: created.name,
    keyPrefix: created.keyPrefix,
    rawKey,
    createdAt: created.createdAt,
  };
}

export async function listUserApiKeys(userId: number) {
  return db
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      keyPrefix: apiKeys.keyPrefix,
      lastUsedAt: apiKeys.lastUsedAt,
      revokedAt: apiKeys.revokedAt,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.userId, userId))
    .orderBy(desc(apiKeys.createdAt))
    .limit(20);
}

export async function revokeUserApiKey(userId: number, id: string) {
  await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, id), eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)));
}

export async function authenticateApiKey(authHeader: string | null) {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  if (!token.startsWith("fm_live_")) return null;
  const keyHash = hashApiKey(token);
  const [row] = await db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.keyHash, keyHash), isNull(apiKeys.revokedAt)))
    .limit(1);
  if (!row) return null;

  const ent = await resolveUserEntitlements(row.userId);
  if (ent.suspended || !ent.limits.features.apiAccess || ent.paidFeaturesRestricted) {
    return { allowed: false as const, entitlements: ent };
  }
  await db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, row.id));
  return { allowed: true as const, userId: row.userId, entitlements: ent };
}
