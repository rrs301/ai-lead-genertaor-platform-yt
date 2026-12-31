import "server-only";

import { executeComposioTool, getUserIntegration, updateIntegrationSettings } from "@/lib/integrations/composio";

export type SlackChannelOption = { id: string; name: string; isPrivate: boolean };
export type NotionTargetOption = { id: string; title: string; kind: "database" | "page" };

const SHEET_HEADERS = [
  "Found At",
  "Business",
  "Prospect Name",
  "Handle",
  "Role",
  "Company",
  "Email",
  "Platform",
  "Score",
  "Qualification Reason",
  "Post URL",
  "Cold Email Subject",
  "Cold Email Body",
];

export function parseSpreadsheetId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match?.[1]) return match[1];
  if (/^[a-zA-Z0-9-_]{20,80}$/.test(trimmed)) return trimmed;
  return null;
}

export async function listSlackChannels(userId: number): Promise<SlackChannelOption[]> {
  const data = await executeComposioTool<{
    channels?: Array<{ id?: string; name?: string; is_private?: boolean; is_archived?: boolean }>;
  }>("SLACK_LIST_ALL_CHANNELS", userId, {
    types: "public_channel,private_channel",
    limit: 200,
  });

  const channels = Array.isArray(data.channels) ? data.channels : [];
  return channels
    .filter((c): c is { id: string; name: string; is_private?: boolean; is_archived?: boolean } =>
      Boolean(c?.id && c?.name && !c.is_archived)
    )
    .map((c) => ({
      id: c.id,
      name: c.name,
      isPrivate: Boolean(c.is_private),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function extractNotionTitle(item: Record<string, unknown>): string {
  // Database title array
  if (Array.isArray(item.title)) {
    const text = item.title
      .map((t) => (typeof t === "object" && t && "plain_text" in t ? String((t as { plain_text?: unknown }).plain_text ?? "") : ""))
      .join("")
      .trim();
    if (text) return text;
  }
  // Page properties title
  if (item.properties && typeof item.properties === "object") {
    for (const prop of Object.values(item.properties as Record<string, unknown>)) {
      if (prop && typeof prop === "object" && (prop as { type?: unknown }).type === "title") {
        const titleArr = (prop as { title?: unknown }).title;
        if (Array.isArray(titleArr)) {
          const text = titleArr
            .map((t) => (typeof t === "object" && t && "plain_text" in t ? String((t as { plain_text?: unknown }).plain_text ?? "") : ""))
            .join("")
            .trim();
          if (text) return text;
        }
      }
    }
  }
  return "Untitled";
}

export async function listNotionTargets(userId: number): Promise<NotionTargetOption[]> {
  const data = await executeComposioTool<{
    results?: Array<Record<string, unknown>>;
    response_data?: { results?: Array<Record<string, unknown>> };
  }>("NOTION_SEARCH_NOTION_PAGE", userId, {
    query: "",
    filter: { property: "object", value: "database" },
    page_size: 50,
  });

  const rawResults = Array.isArray(data.results)
    ? data.results
    : Array.isArray(data.response_data?.results)
      ? data.response_data.results
      : [];

  return rawResults
    .filter((item) => typeof item.id === "string")
    .map((item) => ({
      id: String(item.id),
      title: extractNotionTitle(item),
      kind: (item.object === "database" ? "database" : "page") as "database" | "page",
    }));
}

export async function ensureSheetHeaders(userId: number, spreadsheetId: string, sheetName = "Sheet1") {
  await executeComposioTool("GOOGLESHEETS_SPREADSHEETS_VALUES_APPEND", userId, {
    spreadsheet_id: spreadsheetId,
    range: `${sheetName}!A1`,
    valueInputOption: "USER_ENTERED",
    values: [SHEET_HEADERS],
  });
}

export async function createFlowmuseSpreadsheet(userId: number, title = "Flowmuse Leads") {
  const created = await executeComposioTool<{
    spreadsheetId?: string;
    spreadsheet_id?: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>("GOOGLESHEETS_CREATE_GOOGLE_SHEET1", userId, {
    title: title.trim() || "Flowmuse Leads",
  });

  const spreadsheetId = created.spreadsheetId || created.spreadsheet_id;
  if (!spreadsheetId) {
    throw new Error("Google Sheets did not return a spreadsheet ID.");
  }

  const sheetName = created.sheets?.[0]?.properties?.title || "Sheet1";
  await ensureSheetHeaders(userId, spreadsheetId, sheetName).catch((err) => {
    console.warn("[integrations] Created sheet but could not append headers:", err);
  });

  const integration = await getUserIntegration(userId, "googlesheets");
  await updateIntegrationSettings(userId, "googlesheets", {
    autoSync: integration?.autoSync ?? false,
    minScore: integration?.minScore ?? 75,
    config: {
      spreadsheetId,
      spreadsheetName: created.properties?.title || title,
      sheetName,
    },
  });

  return {
    spreadsheetId,
    spreadsheetName: created.properties?.title || title,
    sheetName,
    spreadsheetUrl: created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}
