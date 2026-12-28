import { after, NextResponse } from "next/server";
import { getDbUser } from "@/lib/businesses";
import { identifySignature, syncWorkspaceAccountForUserThrottled } from "@/lib/databuddy-accounts";
import { getWorkspaceContext } from "@/lib/workspaces";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * What the analytics provider needs that only the server knows: the active
 * workspace (its id is behind the httpOnly `flowmuse_workspace` cookie, so
 * `groups={{ workspace }}` cannot be derived in the browser) and the
 * verified-identify signature for this user. Signed-out visitors get nulls
 * so the provider can clear both.
 *
 * A throttled account sync rides along after the response: plan changes
 * that never touch a webhook (trial expiry, admin edits) reach Databuddy's
 * Accounts page the next time the owner opens the app.
 */
export async function GET() {
  const user = await getDbUser();
  if (!user) {
    return NextResponse.json({ workspace: null, signature: null });
  }

  const context = await getWorkspaceContext(user.id);
  after(() => syncWorkspaceAccountForUserThrottled(user.id));

  return NextResponse.json({
    workspace: { id: context.workspaceId, name: context.workspace.name },
    signature: identifySignature(String(user.id)),
  });
}
