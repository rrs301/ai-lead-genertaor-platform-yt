"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDbUser } from "@/lib/businesses";
import {
  disconnectUserIntegration,
  getUserIntegration,
  reconcileUserConnections,
  updateIntegrationSettings,
} from "@/lib/integrations/composio";
import { isIntegrationProvider } from "@/lib/integrations/providers";
import { canUseIntegrationProvider, resolveUserEntitlements } from "@/lib/entitlements";
import { getWorkspaceOwnerId } from "@/lib/workspaces";
import { syncLeadToProvider, testIntegrationProvider } from "@/lib/integrations/sync";
import { createFlowmuseSpreadsheet, parseSpreadsheetId } from "@/lib/integrations/targets";
import { uuidRe } from "@/lib/leads";

async function providerAccessError(userId: number, provider: string) {
  const ent = await resolveUserEntitlements(await getWorkspaceOwnerId(userId));
  const access = canUseIntegrationProvider(ent, provider as never);
  return access.allowed ? null : access.reason || "Upgrade your plan to use this integration.";
}

const configSchema = z.object({
  provider: z.string(),
  autoSync: z.boolean(),
  minScore: z.number().int().min(40).max(100),
  channelId: z.string().trim().max(120).nullable().optional(),
  channelName: z.string().trim().max(120).nullable().optional(),
  spreadsheetInput: z.string().trim().max(400).nullable().optional(),
  sheetName: z.string().trim().max(120).nullable().optional(),
  databaseId: z.string().trim().max(120).nullable().optional(),
  databaseTitle: z.string().trim().max(200).nullable().optional(),
});

export async function saveIntegrationConfigAction(payload: unknown) {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };

  const parsed = configSchema.safeParse(payload);
  if (!parsed.success || !isIntegrationProvider(parsed.data.provider)) {
    return { error: "Check your integration settings and try again." };
  }

  const provider = parsed.data.provider;
  const ent = await resolveUserEntitlements(await getWorkspaceOwnerId(user.id));
  const access = canUseIntegrationProvider(ent, provider);
  if (!access.allowed) {
    return { error: access.reason || "Upgrade your plan to configure this integration." };
  }
  const value = parsed.data;
  const existing = await getUserIntegration(user.id, provider);
  if (!existing || existing.status !== "connected") {
    return { error: "Connect this integration first." };
  }

  let spreadsheetId = existing.config?.spreadsheetId ?? null;
  let spreadsheetName = existing.config?.spreadsheetName ?? null;
  if (provider === "googlesheets" && value.spreadsheetInput !== undefined) {
    if (!value.spreadsheetInput) {
      spreadsheetId = null;
      spreadsheetName = null;
    } else {
      const parsedId = parseSpreadsheetId(value.spreadsheetInput);
      if (!parsedId) {
        return { error: "Paste a valid Google Sheets URL or spreadsheet ID." };
      }
      spreadsheetId = parsedId;
      spreadsheetName = spreadsheetId === existing.config?.spreadsheetId ? existing.config?.spreadsheetName ?? parsedId : parsedId;
    }
  }

  await updateIntegrationSettings(user.id, provider, {
    autoSync: value.autoSync,
    minScore: value.minScore,
    config: {
      ...(value.channelId !== undefined ? { channelId: value.channelId, channelName: value.channelName ?? null } : {}),
      ...(provider === "googlesheets"
        ? {
            spreadsheetId,
            spreadsheetName,
            sheetName: value.sheetName?.trim() || existing.config?.sheetName || "Sheet1",
          }
        : {}),
      ...(value.databaseId !== undefined ? { databaseId: value.databaseId, databaseTitle: value.databaseTitle ?? null } : {}),
    },
  });

  revalidatePath("/apps");
  revalidatePath("/inbox");
  return { ok: true };
}

export async function createGoogleSheetAction(title?: string) {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };
  const accessError = await providerAccessError(user.id, "googlesheets");
  if (accessError) return { error: accessError };

  const existing = await getUserIntegration(user.id, "googlesheets");
  if (!existing || existing.status !== "connected") {
    return { error: "Connect Google Sheets first." };
  }

  try {
    const created = await createFlowmuseSpreadsheet(user.id, title || "Flowmuse Leads");
    revalidatePath("/apps");
    return { ok: true, ...created };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Could not create a Google Sheet." };
  }
}

export async function refreshIntegrationsAction() {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };
  try {
    await reconcileUserConnections(user.id);
    revalidatePath("/apps");
    revalidatePath("/inbox");
    return { ok: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Could not refresh connection statuses." };
  }
}

export async function disconnectIntegrationAction(provider: string) {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };
  if (!isIntegrationProvider(provider)) return { error: "Unknown integration provider." };

  await disconnectUserIntegration(user.id, provider);
  revalidatePath("/apps");
  revalidatePath("/inbox");
  return { ok: true };
}

export async function testIntegrationAction(provider: string) {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };
  if (!isIntegrationProvider(provider)) return { error: "Unknown integration provider." };
  const accessError = await providerAccessError(user.id, provider);
  if (accessError) return { error: accessError };

  try {
    const result = await testIntegrationProvider(user.id, provider);
    return { ok: true, message: result.message };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Integration test failed." };
  }
}

export async function syncLeadToIntegrationAction(leadId: string, provider: string) {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };
  if (!uuidRe.test(leadId) || !isIntegrationProvider(provider)) {
    return { error: "Invalid sync request." };
  }

  const ent = await resolveUserEntitlements(await getWorkspaceOwnerId(user.id));
  const access = canUseIntegrationProvider(ent, provider);
  if (!access.allowed) {
    return { error: access.reason || "Upgrade your plan to sync leads to this integration." };
  }

  try {
    const result = await syncLeadToProvider(user.id, leadId, provider);
    revalidatePath("/inbox");
    revalidatePath("/apps");
    return { ok: true, externalUrl: result.externalUrl };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Could not sync lead." };
  }
}

const gmailDraftSchema = z.object({
  leadId: z.string(),
  subject: z.string().trim().min(1).max(500),
  body: z.string().trim().min(1).max(8_000),
});

export async function saveLeadToGmailDraftAction(payload: unknown) {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };

  const parsed = gmailDraftSchema.safeParse(payload);
  if (!parsed.success || !uuidRe.test(parsed.data.leadId)) {
    return { error: "Provide a subject and body before saving to Gmail." };
  }
  const accessError = await providerAccessError(user.id, "gmail");
  if (accessError) return { error: accessError };

  try {
    const result = await syncLeadToProvider(user.id, parsed.data.leadId, "gmail", {
      gmailOverride: {
        subject: parsed.data.subject,
        body: parsed.data.body,
      },
    });
    revalidatePath("/inbox");
    return { ok: true, externalUrl: result.externalUrl };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Could not save draft to Gmail." };
  }
}
