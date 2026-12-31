import { redirect } from "next/navigation";
import { getDbUser } from "@/lib/businesses";
import { listUserWorkspaces, listWorkspacePeople } from "@/lib/workspaces";
import { SettingsHeader } from "@/components/app/settings-header";
import { WorkspaceTeamManager } from "@/components/app/workspace-team-manager";

export const dynamic = "force-dynamic";

export default async function TeamSettingsPage() {
  const user = await getDbUser();
  if (!user) redirect("/sign-in");
  const [workspaceState, workspaces] = await Promise.all([listWorkspacePeople(user.id), listUserWorkspaces(user.id)]);
  return <div className="space-y-5">
    <SettingsHeader title="Team & workspaces" description="Choose a workspace and manage who can access its shared work." />
    <WorkspaceTeamManager
      workspaceId={workspaceState.context.workspaceId}
      workspaceName={workspaceState.context.workspace.name}
      workspaces={workspaces}
      people={workspaceState.members}
      invitations={workspaceState.invitations}
      seats={workspaceState.seats}
      used={workspaceState.used}
      planName={workspaceState.planName}
      isOwner={workspaceState.context.isOwner}
      canManage={workspaceState.context.canManage}
      currentUserId={user.id}
    />
  </div>;
}
