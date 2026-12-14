import "server-only";

import { Composio } from "@composio/core";
import { and, eq } from "drizzle-orm";
import { db, userIntegrations, type IntegrationConnectionStatus, type IntegrationTargetConfig, type UserIntegration } from "@/db";
import { INTEGRATION_PROVIDERS, type IntegrationProvider } from "@/lib/integrations/providers";

let client: Composio | null = null;

const AUTH_CONFIG_ENV: Record<IntegrationProvider, string> = {
  hubspot: "COMPOSIO_AUTH_CONFIG_HUBSPOT",
  googlesheets: "COMPOSIO_AUTH_CONFIG_GOOGLESHEETS",
  notion: "COMPOSIO_AUTH_CONFIG_NOTION",
  slack: "COMPOSIO_AUTH_CONFIG_SLACK",
  gmail: "COMPOSIO_AUTH_CONFIG_GMAIL",
};

const TOOLKIT_SLUG: Record<IntegrationProvider, string> = {
  hubspot: "hubspot",
  googlesheets: "googlesheets",
  notion: "notion",
  slack: "slack",
  gmail: "gmail",
};

export function composioUserId(userId: number) {
  return `flowmuse_${userId}`;
}

export function isComposioConfigured() {
  return Boolean(process.env.COMPOSIO_API_KEY?.trim());
}

export function authConfigIdFor(provider: IntegrationProvider): string | null {
  const key = AUTH_CONFIG_ENV[provider];
  return process.env[key]?.trim() || null;
}

export function isProviderConfigured() {
  return isComposioConfigured();
}

export function getProviderReadiness(): Record<IntegrationProvider, boolean> {
  const ready = isProviderConfigured();
  return {
    hubspot: ready,
    googlesheets: ready,
    notion: ready,
    slack: ready,
    gmail: ready,
  };
}

export function getComposioClient(): Composio {
  const apiKey = process.env.COMPOSIO_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Composio is not configured (COMPOSIO_API_KEY missing).");
  }
  if (!client) {
    client = new Composio({ apiKey });
  }
  return client;
}

export async function executeComposioTool<TData = Record<string, unknown>>(
  slug: string,
  userId: number,
  args: Record<string, unknown>,
  timeoutMs = 15_000,
): Promise<TData> {
  const composio = getComposioClient();
  const result = await composio.tools.execute(
    slug,
    {
      userId: composioUserId(userId),
      arguments: args,
      dangerouslySkipVersionCheck: true,
    },
    { signal: AbortSignal.timeout(timeoutMs) },
  );

  if (!result.successful) {
    throw new Error(result.error || `Composio tool ${slug} failed.`);
  }
  return (result.data ?? {}) as TData;
}

export async function createConnectLink(userId: number, provider: IntegrationProvider, callbackUrl: string) {
  const composio = getComposioClient();
  const authConfigId = authConfigIdFor(provider);
  const extUserId = composioUserId(userId);

  // Remove stale incomplete connection requests so repeated connect attempts don't accumulate.
  try {
    const existingList = await composio.connectedAccounts.list({
      userIds: [extUserId],
      toolkitSlugs: [TOOLKIT_SLUG[provider]],
    });
    for (const item of existingList.items ?? []) {
      if (item.status === "INITIATED" || item.status === "INITIALIZING") {
        await composio.connectedAccounts.delete(item.id).catch(() => {});
      }
    }
  } catch (err) {
    console.warn(`[integrations] Could not clean stale pending accounts for ${provider}:`, err);
  }

  const request = authConfigId
    ? await composio.connectedAccounts.link(extUserId, authConfigId, { callbackUrl })
    : await (async () => {
        const session = await composio.sessions.create(extUserId, {
          toolkits: [TOOLKIT_SLUG[provider]],
          manageConnections: true,
        });
        return session.authorize(TOOLKIT_SLUG[provider], { callbackUrl });
      })();

  if (!request.redirectUrl) {
    throw new Error("Composio did not return an OAuth redirect URL.");
  }

  await db
    .insert(userIntegrations)
    .values({
      userId,
      provider,
      connectedAccountId: request.id ?? null,
      status: "pending",
      lastError: null,
    })
    .onConflictDoUpdate({
      target: [userIntegrations.userId, userIntegrations.provider],
      set: {
        connectedAccountId: request.id ?? null,
        status: "pending",
        lastError: null,
        updatedAt: new Date(),
      },
    });

  return { redirectUrl: request.redirectUrl, connectionId: request.id };
}

function mapComposioStatus(status: string): IntegrationConnectionStatus {
  if (status === "ACTIVE") return "connected";
  if (status === "EXPIRED") return "expired";
  if (status === "FAILED") return "error";
  if (status === "INITIATED" || status === "INITIALIZING") return "pending";
  return "disconnected";
}

function pickBestAccount<T extends { status: string }>(matches: T[]): T | undefined {
  return (
    matches.find((m) => m.status === "ACTIVE") ??
    matches.find((m) => m.status === "EXPIRED") ??
    matches.find((m) => m.status === "FAILED") ??
    matches[0]
  );
}

/** Reconciles Composio's live connected accounts for a user into `user_integrations`. */
export async function reconcileUserConnections(userId: number, onlyProvider?: IntegrationProvider) {
  if (!isComposioConfigured()) return;
  const { canUseIntegrationProvider, resolveUserEntitlements } = await import("@/lib/entitlements");
  const ent = await resolveUserEntitlements(userId).catch(() => null);
  const composio = getComposioClient();
  const toolkitSlugs = onlyProvider ? [TOOLKIT_SLUG[onlyProvider]] : INTEGRATION_PROVIDERS.map((p) => TOOLKIT_SLUG[p.id]);
  const response = await composio.connectedAccounts.list({
    userIds: [composioUserId(userId)],
    toolkitSlugs,
  });

  const items = response.items ?? [];
  const providers = onlyProvider ? [onlyProvider] : INTEGRATION_PROVIDERS.map((p) => p.id);

  for (const provider of providers) {
    const matches = items.filter((item) => item.toolkit?.slug?.toLowerCase() === TOOLKIT_SLUG[provider]);
    const best = pickBestAccount(matches);
    if (!best) {
      await db
        .update(userIntegrations)
        .set({
          connectedAccountId: null,
          status: "disconnected",
          autoSync: false,
          lastError: null,
          updatedAt: new Date(),
        })
        .where(and(eq(userIntegrations.userId, userId), eq(userIntegrations.provider, provider)));
      continue;
    }

    const [existingRow] = await db
      .select({ status: userIntegrations.status, connectedAccountId: userIntegrations.connectedAccountId })
      .from(userIntegrations)
      .where(and(eq(userIntegrations.userId, userId), eq(userIntegrations.provider, provider)))
      .limit(1);
    // Never resurrect an explicitly disconnected row from a remote listing;
    // reconnecting creates a fresh pending row first.
    if (existingRow?.status === "disconnected" && !existingRow.connectedAccountId) continue;
    let nextStatus = mapComposioStatus(best.status);
    // Completion-time entitlement recheck: a downgrade/suspension between
    // link creation and OAuth completion must not leave the app connected.
    if (nextStatus === "connected" && ent && !canUseIntegrationProvider(ent, provider).allowed) {
      nextStatus = "disconnected";
    }
    await db
      .insert(userIntegrations)
      .values({
        userId,
        provider,
        connectedAccountId: best.id,
        status: nextStatus,
        lastError: nextStatus === "connected" ? null : `Connection status: ${best.status}`,
      })
      .onConflictDoUpdate({
        target: [userIntegrations.userId, userIntegrations.provider],
        set: {
          connectedAccountId: best.id,
          status: nextStatus,
          ...(nextStatus === "connected" ? { lastError: null } : {}),
          updatedAt: new Date(),
        },
      });
  }
}

/** Waits briefly for a just-redirected OAuth connection to finalize, then reconciles DB state. */
export async function completePendingConnection(userId: number, provider: IntegrationProvider) {
  const existing = await getUserIntegration(userId, provider);
  if (existing?.connectedAccountId && isComposioConfigured()) {
    try {
      const composio = getComposioClient();
      await composio.connectedAccounts.waitForConnection(existing.connectedAccountId, 4_000);
    } catch {
      // Fall through to reconcileUserConnections, which reads the authoritative state.
    }
  }
  await reconcileUserConnections(userId, provider);
  return getUserIntegration(userId, provider);
}

export async function listUserIntegrations(userId: number): Promise<UserIntegration[]> {
  return db.select().from(userIntegrations).where(eq(userIntegrations.userId, userId));
}

export async function getUserIntegration(userId: number, provider: IntegrationProvider): Promise<UserIntegration | null> {
  const [row] = await db
    .select()
    .from(userIntegrations)
    .where(and(eq(userIntegrations.userId, userId), eq(userIntegrations.provider, provider)))
    .limit(1);
  return row ?? null;
}

export async function updateIntegrationSettings(
  userId: number,
  provider: IntegrationProvider,
  patch: {
    autoSync?: boolean;
    minScore?: number;
    config?: IntegrationTargetConfig;
  },
) {
  const existing = await getUserIntegration(userId, provider);
  const mergedConfig: IntegrationTargetConfig = {
    ...(existing?.config ?? {}),
    ...(patch.config ?? {}),
  };

  const [updated] = await db
    .insert(userIntegrations)
    .values({
      userId,
      provider,
      autoSync: patch.autoSync ?? false,
      minScore: patch.minScore ?? 75,
      config: mergedConfig,
    })
    .onConflictDoUpdate({
      target: [userIntegrations.userId, userIntegrations.provider],
      set: {
        ...(patch.autoSync !== undefined ? { autoSync: patch.autoSync } : {}),
        ...(patch.minScore !== undefined ? { minScore: patch.minScore } : {}),
        config: mergedConfig,
        updatedAt: new Date(),
      },
    })
    .returning();

  return updated;
}

export async function disconnectUserIntegration(userId: number, provider: IntegrationProvider) {
  const existing = await getUserIntegration(userId, provider);
  if (isComposioConfigured()) {
    const composio = getComposioClient();
    const idsToDelete = new Set<string>();
    if (existing?.connectedAccountId) idsToDelete.add(existing.connectedAccountId);

    let remoteFailures = 0;
    try {
      const response = await composio.connectedAccounts.list({
        userIds: [composioUserId(userId)],
        toolkitSlugs: [TOOLKIT_SLUG[provider]],
      });
      for (const item of response.items ?? []) {
        if (item.id) idsToDelete.add(item.id);
      }
    } catch (err) {
      remoteFailures += 1;
      console.warn(`[integrations] Could not list remote Composio accounts for ${provider}:`, err);
    }
    for (const id of idsToDelete) {
      try {
        await composio.connectedAccounts.delete(id);
      } catch (err) {
        remoteFailures += 1;
        console.warn(`[integrations] Could not delete remote Composio account ${id}:`, err);
      }
    }
    if (remoteFailures > 0) {
      // Fail closed: keep the row visibly connected/in-error instead of
      // marking it disconnected while the remote account may still be live.
      await db
        .update(userIntegrations)
        .set({
          status: "error",
          autoSync: false,
          lastError: "Remote disconnect failed; the provider account may still be connected. Try again.",
          updatedAt: new Date(),
        })
        .where(and(eq(userIntegrations.userId, userId), eq(userIntegrations.provider, provider)));
      throw new Error("Could not disconnect the provider account remotely. It may still be connected — try again.");
    }
  }

  await db
    .update(userIntegrations)
    .set({
      connectedAccountId: null,
      status: "disconnected",
      autoSync: false,
      config: {},
      lastError: null,
      updatedAt: new Date(),
    })
    .where(and(eq(userIntegrations.userId, userId), eq(userIntegrations.provider, provider)));
}
