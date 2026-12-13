import { getOptionalUser } from "@/lib/auth";
import { getPendingWorkspaceInvitation } from "@/lib/workspaces";
import { WorkspaceInvitation } from "@/components/app/workspace-invitation";

export const dynamic = "force-dynamic";

export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await getPendingWorkspaceInvitation(token);
  if (!invite) return <main className="grid min-h-[70dvh] place-items-center p-5"><section className="w-full max-w-lg rounded-xl border bg-card p-6"><h1 className="text-xl font-semibold">Invitation unavailable</h1><p className="mt-2 text-sm text-muted-foreground">This invitation link has expired, was revoked, or has already been used.</p></section></main>;
  const user = await getOptionalUser();
  return <main className="grid min-h-[70dvh] place-items-center p-5"><section className="w-full max-w-lg rounded-xl border bg-card p-6"><h1 className="text-xl font-semibold">Join {invite.workspaceName}</h1><div className="mt-5"><WorkspaceInvitation token={token} email={invite.email} workspaceName={invite.workspaceName} signedIn={!!user} currentEmail={user?.email} /></div></section></main>;
}
