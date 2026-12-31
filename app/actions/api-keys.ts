"use server";

import { revalidatePath } from "next/cache";
import { getDbUser } from "@/lib/businesses";
import { createUserApiKey, revokeAllUserApiKeys, revokeUserApiKey } from "@/lib/api-keys";
import { EntitlementError } from "@/lib/entitlements";
import { enforceActionRateLimit } from "@/lib/rate-limit";

export async function createApiKeyAction(name: string) {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };
  if (!(await enforceActionRateLimit("action", [user.id, "api-key"]))) {
    return { error: "Too many requests. Please wait a moment and try again." };
  }
  try {
    const created = await createUserApiKey(user.id, name);
    revalidatePath("/billing");
    revalidatePath("/settings");
    return {
      ok: true,
      key: {
        id: created.id,
        name: created.name,
        keyPrefix: created.keyPrefix,
        rawKey: created.rawKey,
        createdAt: created.createdAt.toISOString(),
      },
    };
  } catch (err) {
    if (err instanceof EntitlementError) return { error: err.message };
    return { error: "Could not create API key." };
  }
}

export async function revokeAllApiKeysAction() {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };
  const revoked = await revokeAllUserApiKeys(user.id);
  revalidatePath("/billing");
  revalidatePath("/settings");
  return { ok: true, revoked };
}

export async function revokeApiKeyAction(id: string) {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };
  await revokeUserApiKey(user.id, id);
  revalidatePath("/billing");
  revalidatePath("/settings");
  return { ok: true };
}
