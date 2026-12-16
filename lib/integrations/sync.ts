import "server-only";

import { and, eq } from "drizzle-orm";
import {
  businesses,
  db,
  leadIntegrationSyncs,
  leads,
  outreachActivities,
  userIntegrations,
  type Business,
  type Lead,
  type UserIntegration,
} from "@/db";
import {
  executeComposioTool,
  getComposioClient,
  getUserIntegration,
  isComposioConfigured,
} from "@/lib/integrations/composio";
import type { IntegrationProvider } from "@/lib/integrations/providers";
import { getWorkspaceOwnerId } from "@/lib/workspaces";

type LeadWithBusiness = { lead: Lead; business: Business };

/** Neutralize spreadsheet-formula leading characters in USER_ENTERED cells. */
function sheetCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function escapeSlackMrkdwn(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

function appBaseUrl() {
  return (
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "http://localhost:3000"
  ).replace(/\/+$/, "");
}

function splitName(fullName: string | null | undefined, fallback: string) {
  const clean = (fullName || fallback || "").trim();
  if (!clean) return { firstName: "Prospect", lastName: "" };
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

function leadDisplayName(lead: Lead) {
  return lead.personName || lead.username || lead.company || "Prospect";
}

async function getOwnedLead(userId: number, leadId: string): Promise<LeadWithBusiness> {
  const ownerId = await getWorkspaceOwnerId(userId);
  const [row] = await db
    .select({ lead: leads, business: businesses })
    .from(leads)
    .innerJoin(businesses, eq(businesses.id, leads.businessId))
    .where(and(eq(leads.id, leadId), eq(businesses.userId, ownerId)))
    .limit(1);

  if (!row) throw new Error("Lead not found.");
  return row;
}

async function recordSyncResult(params: {
  leadId: string;
  userId: number;
  provider: IntegrationProvider;
  status: "synced" | "failed";
  externalId?: string | null;
  externalUrl?: string | null;
  error?: string | null;
}) {
  await db
    .insert(leadIntegrationSyncs)
    .values({
      leadId: params.leadId,
      userId: params.userId,
      provider: params.provider,
      externalId: params.externalId ?? null,
      externalUrl: params.externalUrl ?? null,
      status: params.status,
      error: params.error ?? null,
      syncedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [leadIntegrationSyncs.leadId, leadIntegrationSyncs.provider],
      set: {
        externalId: params.externalId ?? null,
        externalUrl: params.externalUrl ?? null,
        status: params.status,
        error: params.error ?? null,
        syncedAt: new Date(),
      },
    });

  await db
    .update(userIntegrations)
    .set({
      ...(params.status === "synced"
        ? { lastSyncedAt: new Date(), lastError: null }
        : { lastError: params.error ?? "Sync failed." }),
      updatedAt: new Date(),
    })
    .where(and(eq(userIntegrations.userId, params.userId), eq(userIntegrations.provider, params.provider)));
}

async function syncToHubSpot(userId: number, { lead, business }: LeadWithBusiness) {
  const displayName = leadDisplayName(lead);
  const { firstName, lastName } = splitName(lead.personName, lead.username ?? "");
  const properties: Record<string, string> = {
    firstname: firstName,
    ...(lastName ? { lastname: lastName } : {}),
    ...(lead.email ? { email: lead.email } : {}),
    ...(lead.company ? { company: lead.company } : {}),
    ...(lead.role ? { jobtitle: lead.role } : {}),
    ...(lead.companyDomain ? { website: `https://${lead.companyDomain}` } : {}),
    hs_lead_status: "NEW",
  };

  let contactId: string | null = null;
  try {
    const created = await executeComposioTool<{ id?: string; data?: { id?: string } }>(
      "HUBSPOT_CREATE_CONTACT",
      userId,
      { properties },
    );
    contactId = created.id ?? created.data?.id ?? null;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // If HubSpot returns a duplicate contact error with an existing ID in the message, extract it cleanly.
    const existingMatch = message.match(/Existing ID:\s*(\d+)/i);
    if (existingMatch?.[1]) {
      contactId = existingMatch[1];
    } else {
      throw err;
    }
  }

  await db.insert(outreachActivities).values({
    leadId: lead.id,
    userId,
    kind: "integration_sync",
    detail: `Synced ${displayName} (${business.name}) to HubSpot.`,
  });

  return {
    externalId: contactId,
    externalUrl: contactId ? `https://app.hubspot.com/contacts/` : null,
  };
}

async function syncToGoogleSheets(
  userId: number,
  integration: UserIntegration,
  { lead, business }: LeadWithBusiness,
) {
  const spreadsheetId = integration.config?.spreadsheetId?.trim();
  if (!spreadsheetId) {
    throw new Error("Select or create a Google Sheet in Connected apps first.");
  }
  const sheetName = integration.config?.sheetName?.trim() || "Sheet1";

  const row = [
    lead.createdAt.toISOString(),
    business.name,
    leadDisplayName(lead),
    lead.username ?? "",
    lead.role ?? "",
    lead.company ?? "",
    lead.email ?? "",
    lead.platform,
    String(lead.score),
    lead.reason ?? "",
    lead.postUrl,
    lead.drafts?.coldEmail?.subject ?? "",
    lead.drafts?.coldEmail?.body ?? "",
  ];

  await executeComposioTool("GOOGLESHEETS_SPREADSHEETS_VALUES_APPEND", userId, {
    spreadsheet_id: spreadsheetId,
    range: `${sheetName}!A1`,
    valueInputOption: "USER_ENTERED",
    values: [row.map((cell) => sheetCell(String(cell)))],
  });

  await db.insert(outreachActivities).values({
    leadId: lead.id,
    userId,
    kind: "integration_sync",
    detail: `Appended lead row to Google Sheets (${integration.config?.spreadsheetName || spreadsheetId}).`,
  });

  return {
    externalId: spreadsheetId,
    externalUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}

async function resolveNotionTitleProperty(userId: number, databaseId: string): Promise<string> {
  try {
    const dbInfo = await executeComposioTool<{
      properties?: Record<string, { type?: string }>;
    }>("NOTION_FETCH_DATABASE", userId, { database_id: databaseId });
    if (dbInfo.properties) {
      for (const [key, def] of Object.entries(dbInfo.properties)) {
        if (def?.type === "title") return key;
      }
    }
  } catch {
    // Fallback to standard Notion title property name
  }
  return "Name";
}

async function syncToNotion(
  userId: number,
  integration: UserIntegration,
  { lead, business }: LeadWithBusiness,
) {
  const databaseId = integration.config?.databaseId?.trim();
  if (!databaseId) {
    throw new Error("Select a Notion database in Connected apps first.");
  }

  const displayName = leadDisplayName(lead);
  const titleProp = await resolveNotionTitleProperty(userId, databaseId);
  const titleText = `${displayName}${lead.company ? ` · ${lead.company}` : ""} (${lead.score}/100)`;

  const summaryLines = [
    `Business: ${business.name}`,
    `Platform: ${lead.platform} | Score: ${lead.score}/100 (Intent ${lead.intentScore}, Fit ${lead.fitScore})`,
    lead.role ? `Role: ${lead.role}` : null,
    lead.company ? `Company: ${lead.company}` : null,
    lead.email ? `Email: ${lead.email}` : null,
    `Post URL: ${lead.postUrl}`,
    lead.profileUrl ? `Profile URL: ${lead.profileUrl}` : null,
    lead.reason ? `\nQualification Reason:\n${lead.reason}` : null,
    lead.postExcerpt ? `\nPost Excerpt:\n${lead.postExcerpt}` : null,
    lead.drafts?.replyComment ? `\nReply Draft:\n${lead.drafts.replyComment}` : null,
    lead.drafts?.directMessage ? `\nDM Draft:\n${lead.drafts.directMessage}` : null,
    lead.drafts?.coldEmail
      ? `\nCold Email Draft:\nSubject: ${lead.drafts.coldEmail.subject}\n\n${lead.drafts.coldEmail.body}`
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  const created = await executeComposioTool<{ id?: string; url?: string; data?: { id?: string; url?: string } }>(
    "NOTION_CREATE_NOTION_PAGE",
    userId,
    {
      parent_id: databaseId,
      title: titleText,
      properties: {
        [titleProp]: {
          title: [{ text: { content: titleText.slice(0, 200) } }],
        },
      },
      children: [
        {
          object: "block",
          type: "paragraph",
          paragraph: {
            rich_text: [{ type: "text", text: { content: summaryLines.slice(0, 1900) } }],
          },
        },
      ],
    },
  );

  const pageId = created.id ?? created.data?.id ?? null;
  const pageUrl = created.url ?? created.data?.url ?? null;

  await db.insert(outreachActivities).values({
    leadId: lead.id,
    userId,
    kind: "integration_sync",
    detail: `Created Notion page in ${integration.config?.databaseTitle || "Notion database"}.`,
  });

  return { externalId: pageId, externalUrl: pageUrl };
}

async function syncToSlack(
  userId: number,
  integration: UserIntegration,
  { lead, business }: LeadWithBusiness,
) {
  const channelId = integration.config?.channelId?.trim();
  if (!channelId) {
    throw new Error("Select a Slack channel in Connected apps first.");
  }

  const displayName = leadDisplayName(lead);
  const inboxUrl = `${appBaseUrl()}/inbox?lead=${lead.id}`;
  const esc = escapeSlackMrkdwn;
  const safePostUrl = safeHttpUrl(lead.postUrl);
  const lines = [
    `*High-intent lead for ${esc(business.name)}:* ${esc(displayName)}${lead.company ? ` (${esc(lead.company)})` : ""}`,
    `• *Score:* ${lead.score}/100 (Intent ${lead.intentScore} · Fit ${lead.fitScore}) · *Platform:* ${esc(lead.platform)}`,
    lead.email ? `• *Email:* ${esc(lead.email)}` : null,
    lead.reason ? `• *Why:* ${esc(lead.reason)}` : null,
    safePostUrl
      ? `• <${inboxUrl}|Open in Flowmuse> · <${safePostUrl}|View source post>`
      : `• <${inboxUrl}|Open in Flowmuse>`,
  ]
    .filter(Boolean)
    .join("\n");

  const sent = await executeComposioTool<{ ts?: string; data?: { ts?: string } }>(
    "SLACK_SEND_MESSAGE",
    userId,
    {
      channel: channelId,
      text: lines,
    },
  );

  return {
    externalId: sent.ts ?? sent.data?.ts ?? null,
    externalUrl: null,
  };
}

async function syncToGmailDraft(
  userId: number,
  { lead, business }: LeadWithBusiness,
  override?: { subject?: string; body?: string },
) {
  if (!lead.email) {
    throw new Error("This lead does not have an email address yet.");
  }
  const subject = (override?.subject ?? lead.drafts?.coldEmail?.subject ?? `Quick question regarding ${business.name}`).trim();
  const body = (override?.body ?? lead.drafts?.coldEmail?.body ?? "").trim();
  if (!body) {
    throw new Error("Write or generate a cold email draft before saving to Gmail.");
  }

  const created = await executeComposioTool<{ id?: string; message?: { id?: string }; data?: { id?: string } }>(
    "GMAIL_CREATE_EMAIL_DRAFT",
    userId,
    {
      recipient_email: lead.email,
      subject,
      body,
      is_html: false,
    },
  );

  const draftId = created.id ?? created.data?.id ?? created.message?.id ?? null;

  await db.transaction(async (tx) => {
    if (lead.outreachStatus === "new") {
      await tx
        .update(leads)
        .set({ outreachStatus: "drafted" })
        .where(eq(leads.id, lead.id));
    }
    await tx.insert(outreachActivities).values({
      leadId: lead.id,
      userId,
      kind: "gmail_draft",
      detail: `Saved cold email draft to Gmail (${lead.email}).`,
    });
  });

  return {
    externalId: draftId,
    externalUrl: "https://mail.google.com/mail/#drafts",
  };
}

export async function syncLeadToProvider(
  userId: number,
  leadId: string,
  provider: IntegrationProvider,
  options?: {
    skipIfAlreadySynced?: boolean;
    gmailOverride?: { subject?: string; body?: string };
  },
) {
  if (!isComposioConfigured()) {
    throw new Error("Composio is not configured on this server.");
  }

  const integration = await getUserIntegration(userId, provider);
  if (!integration || integration.status !== "connected") {
    throw new Error(`Connect ${provider} in Connected apps first.`);
  }

  if (options?.skipIfAlreadySynced) {
    const [existingSync] = await db
      .select({ status: leadIntegrationSyncs.status, externalId: leadIntegrationSyncs.externalId, externalUrl: leadIntegrationSyncs.externalUrl })
      .from(leadIntegrationSyncs)
      .where(and(eq(leadIntegrationSyncs.leadId, leadId), eq(leadIntegrationSyncs.provider, provider)))
      .limit(1);
    if (existingSync?.status === "synced") {
      return { skipped: true as const, externalId: existingSync.externalId, externalUrl: existingSync.externalUrl };
    }
  }

  const leadWithBusiness = await getOwnedLead(userId, leadId);

  try {
    let result: { externalId: string | null; externalUrl: string | null };
    switch (provider) {
      case "hubspot":
        result = await syncToHubSpot(userId, leadWithBusiness);
        break;
      case "googlesheets":
        result = await syncToGoogleSheets(userId, integration, leadWithBusiness);
        break;
      case "notion":
        result = await syncToNotion(userId, integration, leadWithBusiness);
        break;
      case "slack":
        result = await syncToSlack(userId, integration, leadWithBusiness);
        break;
      case "gmail":
        result = await syncToGmailDraft(userId, leadWithBusiness, options?.gmailOverride);
        break;
    }

    await recordSyncResult({
      leadId,
      userId,
      provider,
      status: "synced",
      externalId: result.externalId,
      externalUrl: result.externalUrl,
    });

    return { skipped: false as const, ...result };
  } catch (err) {
    const message = err instanceof Error ? err.message.slice(0, 500) : "Integration sync failed.";
    await recordSyncResult({
      leadId,
      userId,
      provider,
      status: "failed",
      error: message,
    }).catch(() => {});
    throw new Error(message);
  }
}

export async function testIntegrationProvider(userId: number, provider: IntegrationProvider) {
  const integration = await getUserIntegration(userId, provider);
  if (!integration || integration.status !== "connected" || !integration.connectedAccountId) {
    throw new Error("Connect this integration before testing it.");
  }

  const composio = getComposioClient();
  const account = await composio.connectedAccounts.get(integration.connectedAccountId);
  if (account.status !== "ACTIVE") {
    throw new Error(`Connection is currently ${account.status}. Try reconnecting.`);
  }

  if (provider === "slack") {
    const channelId = integration.config?.channelId?.trim();
    if (!channelId) throw new Error("Choose a Slack channel and save settings first.");
    await executeComposioTool("SLACK_SEND_MESSAGE", userId, {
      channel: channelId,
      text: "Flowmuse connected! High-fit lead alerts will appear in this channel.",
    });
    return { message: "Test message posted to Slack." };
  }

  if (provider === "googlesheets") {
    const spreadsheetId = integration.config?.spreadsheetId?.trim();
    if (!spreadsheetId) throw new Error("Choose or create a Google Sheet first.");
    return { message: "Google Sheets connection is active and ready." };
  }

  if (provider === "notion") {
    const databaseId = integration.config?.databaseId?.trim();
    if (!databaseId) throw new Error("Choose a Notion database and save settings first.");
    await executeComposioTool("NOTION_FETCH_DATABASE", userId, { database_id: databaseId });
    return { message: "Notion database verified and ready." };
  }

  if (provider === "hubspot") {
    return { message: "HubSpot OAuth connection is active and ready." };
  }

  return { message: "Gmail OAuth connection is active and ready to save drafts." };
}
