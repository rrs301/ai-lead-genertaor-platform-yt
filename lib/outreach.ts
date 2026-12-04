import "server-only";

import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { businesses, db, leadIntegrationSyncs, leads, outreachActivities, userIntegrations } from "@/db";

export const OUTREACH_STAGES = ["new", "drafted", "contacted", "replied", "won", "not_a_fit"] as const;
export type OutreachStage = (typeof OUTREACH_STAGES)[number];

export async function listOutreachLeads(
  userId: number,
  options: { status?: string; businessId?: string; query?: string; page?: number },
) {
  const page = Math.max(1, Math.min(1_000, options.page ?? 1));
  const filters = [eq(businesses.userId, userId)];
  if (options.status && OUTREACH_STAGES.includes(options.status as OutreachStage)) {
    filters.push(eq(leads.outreachStatus, options.status));
  }
  if (options.businessId) filters.push(eq(leads.businessId, options.businessId));
  const search = options.query?.trim().slice(0, 120);
  if (search) {
    const term = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    filters.push(or(
      ilike(leads.personName, term), ilike(leads.username, term), ilike(leads.company, term),
      ilike(leads.reason, term), ilike(leads.postExcerpt, term), ilike(businesses.name, term),
    )!);
  }
  const where = and(...filters);
  const [rows, totalRows] = await Promise.all([
    db.select({ lead: leads, businessName: businesses.name }).from(leads)
      .innerJoin(businesses, eq(businesses.id, leads.businessId)).where(where)
      .orderBy(sql`case when ${leads.followUpAt} is not null and ${leads.followUpAt} <= now() then 0 when ${leads.followUpAt} is not null then 1 else 2 end`, desc(leads.followUpAt), desc(leads.createdAt))
      .limit(30).offset((page - 1) * 30),
    db.select({ count: sql<number>`count(*)::int` }).from(leads)
      .innerJoin(businesses, eq(businesses.id, leads.businessId)).where(where),
  ]);
  return { rows: rows.map((row) => ({ ...row.lead, businessName: row.businessName })), total: totalRows[0]?.count ?? 0, page };
}

export async function getOutreachLead(userId: number, id: string) {
  const [row] = await db.select({ lead: leads, businessName: businesses.name }).from(leads)
    .innerJoin(businesses, eq(businesses.id, leads.businessId))
    .where(and(eq(leads.id, id), eq(businesses.userId, userId))).limit(1);
  if (!row) return null;
  const [activities, integrationSyncs] = await Promise.all([
    db.select({ kind: outreachActivities.kind, detail: outreachActivities.detail, createdAt: outreachActivities.createdAt })
      .from(outreachActivities).where(and(eq(outreachActivities.leadId, id), eq(outreachActivities.userId, userId)))
      .orderBy(desc(outreachActivities.createdAt)).limit(30),
    db.select({
      provider: leadIntegrationSyncs.provider,
      status: leadIntegrationSyncs.status,
      externalUrl: leadIntegrationSyncs.externalUrl,
      syncedAt: leadIntegrationSyncs.syncedAt,
    })
      .from(leadIntegrationSyncs)
      .where(and(eq(leadIntegrationSyncs.leadId, id), eq(leadIntegrationSyncs.userId, userId))),
  ]);
  return { ...row.lead, businessName: row.businessName, activities, integrationSyncs };
}

export async function listConnectedIntegrationProviders(userId: number) {
  const rows = await db
    .select({ provider: userIntegrations.provider })
    .from(userIntegrations)
    .where(and(eq(userIntegrations.userId, userId), eq(userIntegrations.status, "connected")));
  return rows.map((r) => r.provider);
}

export async function listInboxBusinesses(userId: number) {
  return db.select({ id: businesses.id, name: businesses.name }).from(businesses)
    .where(eq(businesses.userId, userId)).orderBy(desc(businesses.createdAt));
}
