import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import { apiKeys, db } from "@/db";
import { EntitlementError, resolveUserEntitlements } from "@/lib/entitlements";

export function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}

export const MAX_ACTIVE_API_KEYS = 20;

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
  const [{ total: activeCount }] = await db
    .select({ total: count() })
    .from(apiKeys)
    .where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)));
  if (activeCount >= MAX_ACTIVE_API_KEYS) {
    throw new EntitlementError(
      `You already have ${MAX_ACTIVE_API_KEYS} active API keys. Revoke one before creating another.`,
      "LIMIT_REACHED",
      429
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
  // Active keys only: revoked rows must not occupy list slots and hide a
  // still-valid key from the revocation UI. The create cap bounds this list.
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
    .where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
    .orderBy(desc(apiKeys.createdAt))
    .limit(100);
}

export async function revokeUserApiKey(userId: number, id: string) {
  await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, id), eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)));
}

export async function revokeAllUserApiKeys(userId: number) {
  const rows = await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
    .returning({ id: apiKeys.id });
  return rows.length;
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
  const touched = await db
    .update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(apiKeys.id, row.id), isNull(apiKeys.revokedAt)))
    .returning({ id: apiKeys.id });
  if (touched.length === 0) return null;
  return { allowed: true as const, userId: row.userId, entitlements: ent };
}
