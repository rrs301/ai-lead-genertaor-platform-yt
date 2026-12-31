"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, Crown, MailPlus, Shield, Users, X } from "lucide-react";
import {
  createWorkspaceInvitationAction,
  revokeWorkspaceInvitationAction,
  selectWorkspaceAction,
  updateWorkspaceMemberAction,
} from "@/app/actions/workspaces";
import { SettingsCard } from "@/components/app/settings-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type Person = { userId: number; role: string; joinedAt: Date; name: string | null; email: string };
type Invitation = { id: string; email: string; role: string; createdAt: Date; expiresAt: Date };

const selectClass =
  "h-9 rounded-lg border border-input bg-background px-2.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-50";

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
    setError("");
    setNotice("");
    startTransition(async () => {
      const result = await action();
      if (result.error) setError(result.error);
      else {
        setNotice(success);
        router.refresh();
      }
    });
  }

  const seatPercent = seats > 0 ? Math.min(100, Math.round((used / seats) * 100)) : 0;
  const seatsFull = used >= seats;

  return (
    <div className="space-y-4">
      <SettingsCard
        icon={Building2}
        title="Your workspaces"
        description="Switch between your own workspace and teams you belong to."
      >
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Active workspace"
            className={cn(selectClass, "h-10 min-w-56 flex-1 sm:flex-none")}
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
          >
            {workspaces.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>
                {workspace.name}
                {workspace.role === "owner" ? " · Owner" : ` · ${workspace.role}`}
              </option>
            ))}
          </select>
          <Button
            disabled={pending || selected === workspaceId}
            onClick={() => run(() => selectWorkspaceAction(selected), "Workspace switched.")}
          >
            Switch workspace
          </Button>
        </div>
      </SettingsCard>

      <SettingsCard
        icon={Users}
        title={workspaceName}
        description="Team access and seats for this workspace."
        headerExtra={
          <Badge variant="outline" className="tabular-nums">
            {planName} · {used} / {seats} seats
          </Badge>
        }
        bodyClassName="px-5 py-4"
      >
        <div className="pb-4">
          <div
            className="h-1.5 overflow-hidden rounded-full bg-secondary"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={seats}
            aria-valuenow={used}
            aria-label={`${used} of ${seats} seats used`}
          >
            <div
              className={cn("h-full rounded-full transition-[width] duration-300", seatsFull ? "bg-destructive" : "bg-primary")}
              style={{ width: `${seatPercent}%` }}
            />
          </div>
          <p className="mt-2 text-[11.5px] text-muted-foreground">
            {seatsFull
              ? "All seats on this plan are in use. Free a seat or upgrade to invite more people."
              : `${seats - used} seat${seats - used === 1 ? "" : "s"} available on the ${planName} plan.`}
          </p>
        </div>

        <ul className="-mx-5 divide-y divide-border border-t border-border">
          {people.map((person) => {
            const initial = (person.name?.trim() || person.email).slice(0, 1).toUpperCase();
            return (
              <li key={person.userId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="grid size-9 shrink-0 place-items-center rounded-full border border-border bg-surface-raised text-[13px] font-semibold"
                  >
                    {initial}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-medium">
                      {person.name || person.email}
                      {person.userId === currentUserId ? (
                        <span className="text-muted-foreground"> (you)</span>
                      ) : null}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {person.email}
                      {person.joinedAt ? ` · Joined ${new Date(person.joinedAt).toLocaleDateString()}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {canManage && isOwner && person.role !== "owner" ? (
                    <select
                      aria-label={`Role for ${person.email}`}
                      className={cn(selectClass, "h-8 text-xs")}
                      value={person.role}
                      onChange={(event) =>
                        run(
                          () => updateWorkspaceMemberAction(person.userId, event.target.value as "admin" | "member"),
                          "Member role updated.",
                        )
                      }
                    >
                      <option value="member">Member</option>
                      <option value="admin">Admin</option>
                    </select>
                  ) : (
                    <Badge variant="secondary" className="capitalize">
                      {person.role === "owner" ? (
                        <Crown className="mr-1 size-3" />
                      ) : person.role === "admin" ? (
                        <Shield className="mr-1 size-3" />
                      ) : null}
                      {person.role}
                    </Badge>
                  )}
                  {canManage && person.role !== "owner" && (isOwner || person.role === "member") && (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Remove ${person.email}`}
                      disabled={pending}
                      onClick={() => run(() => updateWorkspaceMemberAction(person.userId, "remove"), "Member removed.")}
                    >
                      <X className="size-4" />
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </SettingsCard>

      {canManage ? (
        <SettingsCard
          icon={MailPlus}
          title="Invite a teammate"
          description="Invites reserve a seat and expire after 7 days. Members share this workspace’s businesses, leads, and schedules."
        >
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setError("");
              setNotice("");
              startTransition(async () => {
                const result = await createWorkspaceInvitationAction(email, role);
                if (result.error) setError(result.error);
                else {
                  setNotice("Invitation sent.");
                  setEmail("");
                  router.refresh();
                }
              });
            }}
          >
            <Input
              type="email"
              required
              maxLength={320}
              placeholder="name@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-10 min-w-56 flex-1"
            />
            <select
              aria-label="Invitation role"
              className={cn(selectClass, "h-10")}
              value={role}
              onChange={(event) => setRole(event.target.value)}
            >
              <option value="member">Member</option>
              {isOwner && <option value="admin">Admin</option>}
            </select>
            <Button type="submit" disabled={pending || seatsFull}>
              <MailPlus className="size-4" /> Send invite
            </Button>
          </form>

          {invitations.length > 0 && (
            <div className="mt-5 border-t border-border pt-4">
              <h3 className="text-[13px] font-medium">Pending invitations</h3>
              <div className="mt-1 divide-y divide-border">
                {invitations.map((invite) => (
                  <div key={invite.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium">{invite.email}</p>
                      <p className="text-xs text-muted-foreground capitalize">
                        {invite.role} · Expires {new Date(invite.expiresAt).toLocaleDateString()}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={() => run(() => revokeWorkspaceInvitationAction(invite.id), "Invitation revoked.")}
                    >
                      <X className="size-3.5" /> Revoke
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </SettingsCard>
      ) : (
        <p className="rounded-xl border border-border bg-muted/30 px-4 py-3.5 text-[12.5px] leading-5 text-muted-foreground">
          Only workspace owners and admins can invite or remove members.
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border border-primary/25 bg-primary/[0.06] px-4 py-3 text-sm text-foreground">
          {notice}
        </p>
      )}
    </div>
  );
}
