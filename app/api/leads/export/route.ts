import { getBusinessSwitcherData, getDbUser } from "@/lib/businesses";
import { resolveUserEntitlements } from "@/lib/entitlements";
import { getWorkspaceOwnerId } from "@/lib/workspaces";
import { exportLeadsByIds, exportLeadsForBusiness, getOwnedBusiness, type LeadFilterOptions } from "@/lib/leads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function csvCell(value: string | number | boolean | null | undefined) {
  const raw = value == null ? "" : String(value);
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR).
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  const user = await getDbUser();
  if (!user) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const ownerId = await getWorkspaceOwnerId(user.id);

  const { searchParams } = new URL(request.url);
  const requestedBusinessId = searchParams.get("businessId");
  const businessId = requestedBusinessId || (await getBusinessSwitcherData(user.id)).activeId;
  const business = await getOwnedBusiness(user.id, businessId);
  if (!business) return Response.json({ error: "Business not found." }, { status: 404 });

  const format = searchParams.get("format");
  const isWhitelabel = format === "whitelabel";
  if (isWhitelabel) {
    const ent = await resolveUserEntitlements(ownerId);
    if (!ent.limits.features.whiteLabelExports || ent.paidFeaturesRestricted || ent.suspended) {
      return Response.json(
        { error: "White-label exports are available on the Agency plan." },
        { status: 403 }
      );
    }
  }

  const tierParam = searchParams.get("tier");
  const tier: LeadFilterOptions["tier"] =
    tierParam === "hot" || tierParam === "warm" || tierParam === "cool" ? tierParam : undefined;

  // An explicit selection wins: export exactly those rows, still scoped to this business.
  const ids = (searchParams.get("ids") ?? "").split(",").filter(Boolean);
  const freshness = searchParams.get("freshness");
  const rows = ids.length
    ? await exportLeadsByIds(business.id, ids)
    : await exportLeadsForBusiness(business.id, {
        query: searchParams.get("q") ?? undefined,
        platform: searchParams.get("platform") ?? undefined,
        tier,
        stage: searchParams.get("stage") ?? undefined,
        hasEmail: searchParams.get("email") === "1",
        evergreen: searchParams.get("evergreen") === "1",
        freshness: freshness === "today" || freshness === "7d" || freshness === "30d" ? freshness : undefined,
      });

  const headers = [
    "Name",
    "Username",
    "Platform",
    "Score",
    "Intent Score",
    "Fit Score",
    "Email",
    "Email Source",
    "Role",
    "Company",
    "Company Domain",
    "Location",
    "Outreach Stage",
    "Evergreen SEO",
    "Post URL",
    "Profile URL",
    "Why Picked",
    "Post Excerpt",
    "Found At",
  ];

  const lines = [
    headers.map(csvCell).join(","),
    ...rows.map((lead) =>
      [
        lead.personName,
        lead.username,
        lead.platform,
        lead.score,
        lead.intentScore,
        lead.fitScore,
        lead.email,
        lead.emailSource,
        lead.role,
        lead.company,
        lead.companyDomain,
        lead.location,
        lead.outreachStatus,
        lead.isEvergreen ? "Yes" : "No",
        lead.postUrl,
        lead.profileUrl,
        lead.reason,
        lead.postExcerpt,
        lead.createdAt.toISOString(),
      ]
        .map(csvCell)
        .join(",")
    ),
  ];

  const slug = business.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "leads";
  const date = new Date().toISOString().slice(0, 10);
  const filename = isWhitelabel ? `${slug}-client-report-${date}.csv` : `${slug}-leads-${date}.csv`;

  return new Response(lines.join("\r\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
}
