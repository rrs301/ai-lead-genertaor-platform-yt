import "server-only";

import { and, eq } from "drizzle-orm";
import { businesses, db, leads, userIntegrations } from "@/db";
import { isComposioConfigured } from "@/lib/integrations/composio";
import { canUseIntegrationProvider, resolveUserEntitlements } from "@/lib/entitlements";
import { syncLeadToProvider } from "@/lib/integrations/sync";

/**
 * Runs after a lead-generation run finishes (both web and deep phases) so synced
 * records already include discovered emails and generated outreach drafts.
 */
export async function syncRunLeadsToIntegrations(runId: string, userId: number) {
  if (!isComposioConfigured()) return;

  const activeIntegrations = await db
    .select()
    .from(userIntegrations)
    .where(
      and(
        eq(userIntegrations.userId, userId),
        eq(userIntegrations.status, "connected"),
        eq(userIntegrations.autoSync, true),
      ),
    );

  const ent = await resolveUserEntitlements(userId);
  if (ent.suspended || ent.paidFeaturesRestricted) return;

  const syncTargets = activeIntegrations.filter(
    (item) => item.provider !== "gmail" && canUseIntegrationProvider(ent, item.provider).allowed
  );
  if (!syncTargets.length) return;

  const runLeads = await db
    .select({ id: leads.id, score: leads.score })
    .from(leads)
    .innerJoin(businesses, eq(businesses.id, leads.businessId))
    .where(and(eq(leads.runId, runId), eq(businesses.userId, userId)));

  if (!runLeads.length) return;

  for (const integration of syncTargets) {
    const eligible = runLeads.filter((lead) => lead.score >= integration.minScore);
    for (let i = 0; i < eligible.length; i += 3) {
      const batch = eligible.slice(i, i + 3);
      await Promise.allSettled(
        batch.map((lead) =>
          syncLeadToProvider(userId, lead.id, integration.provider, {
            skipIfAlreadySynced: true,
          }).catch((err) => {
            console.warn(
              `[integrations] Auto-sync failed for ${integration.provider} (lead ${lead.id}):`,
              err instanceof Error ? err.message : err,
            );
          }),
        ),
      );
    }
  }
}
