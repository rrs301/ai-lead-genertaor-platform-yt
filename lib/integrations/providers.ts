export type IntegrationProvider = "hubspot" | "googlesheets" | "notion" | "slack" | "gmail";

export type IntegrationCategory = "crm" | "productivity" | "communication" | "email" | "other";

export type IntegrationProviderMeta = {
  id: IntegrationProvider;
  name: string;
  category: IntegrationCategory;
  description: string;
  /** How the account is authorized. Every provider runs through an OAuth 2.0 handshake. */
  connectionMethod: string;
  /** Where qualified leads are written once the app is connected. */
  destination: string;
  /** Local, stable brand asset served from /public/brands. */
  logo: string;
  supportsAutoSync: boolean;
  supportsScoreThreshold: boolean;
  needsTarget: "channel" | "spreadsheet" | "database" | null;
};

export const INTEGRATION_CATEGORIES: readonly { id: IntegrationCategory; label: string }[] = [
  { id: "crm", label: "CRM" },
  { id: "productivity", label: "Productivity" },
  { id: "communication", label: "Communication" },
  { id: "email", label: "Email" },
  { id: "other", label: "Other" },
] as const;

export const CATEGORY_LABEL: Record<IntegrationCategory, string> = Object.fromEntries(
  INTEGRATION_CATEGORIES.map((category) => [category.id, category.label]),
) as Record<IntegrationCategory, string>;

export const INTEGRATION_PROVIDERS: readonly IntegrationProviderMeta[] = [
  {
    id: "hubspot",
    name: "HubSpot",
    category: "crm",
    description: "Create or update HubSpot contacts with qualification notes, post links, and drafts.",
    connectionMethod: "OAuth 2.0",
    destination: "HubSpot contacts",
    logo: "/brands/hubspot.svg",
    supportsAutoSync: true,
    supportsScoreThreshold: true,
    needsTarget: null,
  },
  {
    id: "googlesheets",
    name: "Google Sheets",
    category: "productivity",
    description: "Append qualified leads as structured rows in a spreadsheet for your sales team.",
    connectionMethod: "OAuth 2.0",
    destination: "Spreadsheet rows",
    logo: "/brands/googlesheets.svg",
    supportsAutoSync: true,
    supportsScoreThreshold: true,
    needsTarget: "spreadsheet",
  },
  {
    id: "notion",
    name: "Notion",
    category: "productivity",
    description: "Create Notion database pages containing buyer evidence, score, and outreach drafts.",
    connectionMethod: "OAuth 2.0",
    destination: "Notion database pages",
    logo: "/brands/notion.svg",
    supportsAutoSync: true,
    supportsScoreThreshold: true,
    needsTarget: "database",
  },
  {
    id: "slack",
    name: "Slack",
    category: "communication",
    description: "Send formatted high-fit lead alerts directly to a Slack channel via OAuth.",
    connectionMethod: "OAuth 2.0",
    destination: "Slack channels",
    logo: "/brands/slack.svg",
    supportsAutoSync: true,
    supportsScoreThreshold: true,
    needsTarget: "channel",
  },
  {
    id: "gmail",
    name: "Gmail",
    category: "email",
    description: "Save AI cold-email drafts straight into your Gmail Drafts folder for one-click review.",
    connectionMethod: "OAuth 2.0",
    destination: "Gmail drafts",
    logo: "/brands/gmail.svg",
    supportsAutoSync: false,
    supportsScoreThreshold: false,
    needsTarget: null,
  },
] as const;

export const INTEGRATION_PROVIDER_MAP: Record<IntegrationProvider, IntegrationProviderMeta> = Object.fromEntries(
  INTEGRATION_PROVIDERS.map((p) => [p.id, p])
) as Record<IntegrationProvider, IntegrationProviderMeta>;

export function isIntegrationProvider(value: unknown): value is IntegrationProvider {
  return typeof value === "string" && value in INTEGRATION_PROVIDER_MAP;
}
