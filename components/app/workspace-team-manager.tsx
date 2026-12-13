"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Crown, MailPlus, Shield, UserRound, X } from "lucide-react";
import {
  createWorkspaceInvitationAction,
  revokeWorkspaceInvitationAction,
  selectWorkspaceAction,
  updateWorkspaceMemberAction,
} from "@/app/actions/workspaces";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

type Person = { userId: number; role: string; joinedAt: Date; name: string | null; email: string };
type Invitation = { id: string; email: string; role: string; createdAt: Date; expiresAt: Date };

export function WorkspaceTeamManager({
  workspaceId,
  workspaceName,
  workspaces,
  people,
  invitations,
  seats,
  used,
  planName,
  isOwner,
  canManage,
  currentUserId,
}: {
  workspaceId: string;
  workspaceName: string;
  workspaces: { id: string; name: string; role: string }[];
  people: Person[];
  invitations: Invitation[];
  seats: number;
  used: number;
  planName: string;
  isOwner: boolean;
  canManage: boolean;
  currentUserId: number;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState(workspaceId);

  function run(action: () => Promise<{ ok?: boolean; error?: string }>, success: string) {
    setError(""); setNotice("");
    startTransition(async () => {
      const result = await action();
      if (result.error) setError(result.error);
      else { setNotice(success); router.refresh(); }
    });
  }

  return <div className="space-y-5">
    <section className="rounded-xl border bg-card p-5">
      <h2 className="font-semibold">Your workspaces</h2>
      <p className="mt-1 text-sm text-muted-foreground">Switch between your own workspace and teams you belong to.</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <select aria-label="Active workspace" className="h-10 min-w-56 rounded-md border bg-background px-3 text-sm" value={selected} onChange={(event) => setSelected(event.target.value)}>
          {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}{workspace.role === "owner" ? " · Owner" : ` · ${workspace.role}`}</option>)}
        </select>
        <Button disabled={pending || selected === workspaceId} onClick={() => run(() => selectWorkspaceAction(selected), "Workspace switched.")}>Switch workspace</Button>
      </div>
    </section>

    <section className="rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="font-semibold">{workspaceName}</h2><p className="mt-1 text-sm text-muted-foreground">Team access and seats for this workspace.</p></div>
        <Badge variant="outline">{planName} · {used} / {seats} seats</Badge>
      </div>
      <div className="mt-5 divide-y">
        {people.map((person) => <div key={person.userId} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
          <div className="flex items-center gap-3"><div className="grid size-9 place-items-center rounded-full bg-muted"><UserRound className="size-4" /></div><div><p className="text-sm font-medium">{person.name || person.email}{person.userId === currentUserId ? " (you)" : ""}</p><p className="text-xs text-muted-foreground">{person.email}</p></div></div>
          <div className="flex items-center gap-2">
            {canManage && isOwner && person.role !== "owner" ? <select aria-label={`Role for ${person.email}`} className="h-9 rounded-md border bg-background px-2 text-xs" value={person.role} onChange={(event) => run(() => updateWorkspaceMemberAction(person.userId, event.target.value as "admin" | "member"), "Member role updated.")}><option value="member">Member</option><option value="admin">Admin</option></select> : <Badge variant="secondary" className="capitalize">{person.role === "owner" ? <Crown className="mr-1 size-3" /> : person.role === "admin" ? <Shield className="mr-1 size-3" /> : null}{person.role}</Badge>}
            {canManage && person.role !== "owner" && (isOwner || person.role === "member") && <Button size="icon-sm" variant="ghost" aria-label={`Remove ${person.email}`} disabled={pending} onClick={() => run(() => updateWorkspaceMemberAction(person.userId, "remove"), "Member removed.")}><X className="size-4" /></Button>}
          </div>
        </div>)}
      </div>
    </section>

    {canManage && <section className="rounded-xl border bg-card p-5">
      <div className="flex items-center gap-2"><MailPlus className="size-4 text-primary" /><h2 className="font-semibold">Invite a teammate</h2></div>
      <p className="mt-1 text-sm text-muted-foreground">Invites reserve a seat and expire after 7 days. Members share this workspace’s businesses, leads, and schedules.</p>
      <form className="mt-4 flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); setError(""); setNotice(""); startTransition(async () => { const result = await createWorkspaceInvitationAction(email, role); if (result.error) setError(result.error); else { setNotice("Invitation sent."); setEmail(""); router.refresh(); } }); }}>
        <Input type="email" required maxLength={320} placeholder="name@company.com" value={email} onChange={(event) => setEmail(event.target.value)} className="min-w-56 flex-1" />
        <select aria-label="Invitation role" className="h-10 rounded-md border bg-background px-3 text-sm" value={role} onChange={(event) => setRole(event.target.value)}><option value="member">Member</option>{isOwner && <option value="admin">Admin</option>}</select>
        <Button type="submit" disabled={pending || used >= seats}><MailPlus className="size-4" /> Send invite</Button>
      </form>
      {invitations.length > 0 && <div className="mt-5 border-t pt-3"><h3 className="text-sm font-medium">Pending invitations</h3><div className="mt-2 divide-y">{invitations.map((invite) => <div key={invite.id} className="flex items-center justify-between gap-3 py-2"><div><p className="text-sm">{invite.email}</p><p className="text-xs capitalize text-muted-foreground">{invite.role} · Expires {invite.expiresAt.toLocaleDateString()}</p></div><Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => revokeWorkspaceInvitationAction(invite.id), "Invitation revoked.")}><X className="size-3.5" /> Revoke</Button></div>)}</div></div>}
    </section>}
    {!canManage && <p className="rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground">Only workspace owners and admins can invite or remove members.</p>}
    {(error || notice) && <p role={error ? "alert" : "status"} className={`text-sm ${error ? "text-destructive" : "text-primary"}`}>{error || notice}</p>}
  </div>;
}
