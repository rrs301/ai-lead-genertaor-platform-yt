export type IntegrationProvider = "hubspot" | "googlesheets" | "notion" | "slack" | "gmail";

export type IntegrationProviderMeta = {
  id: IntegrationProvider;
  name: string;
  category: "crm" | "alerts" | "outreach";
  description: string;
  supportsAutoSync: boolean;
  supportsScoreThreshold: boolean;
  needsTarget: "channel" | "spreadsheet" | "database" | null;
};

export const INTEGRATION_PROVIDERS: readonly IntegrationProviderMeta[] = [
  {
    id: "hubspot",
    name: "HubSpot",
    category: "crm",
    description: "Create or update HubSpot contacts with qualification notes, post links, and drafts.",
    supportsAutoSync: true,
    supportsScoreThreshold: true,
    needsTarget: null,
  },
  {
    id: "googlesheets",
    name: "Google Sheets",
    category: "crm",
    description: "Append qualified leads as structured rows in a spreadsheet for your sales team.",
    supportsAutoSync: true,
    supportsScoreThreshold: true,
    needsTarget: "spreadsheet",
  },
  {
    id: "notion",
    name: "Notion",
    category: "crm",
    description: "Create Notion database pages containing buyer evidence, score, and outreach drafts.",
    supportsAutoSync: true,
    supportsScoreThreshold: true,
    needsTarget: "database",
  },
  {
    id: "slack",
    name: "Slack",
    category: "alerts",
    description: "Send formatted high-fit lead alerts directly to a Slack channel via OAuth.",
    supportsAutoSync: true,
    supportsScoreThreshold: true,
    needsTarget: "channel",
  },
  {
    id: "gmail",
    name: "Gmail",
    category: "outreach",
    description: "Save AI cold-email drafts straight into your Gmail Drafts folder for one-click review.",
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
