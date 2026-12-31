import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { and, count, eq, gt, ne } from "drizzle-orm";
import { db, users, workspaces, workspaceMembers, workspaceInvitations } from "@/db";
import { resolveUserEntitlements } from "@/lib/entitlements";
import { syncWorkspaceAccount } from "@/lib/databuddy-accounts";
import { PLAN_CATALOG } from "@/lib/plans-config";

export type WorkspaceRole = "owner" | "admin" | "member";

async function actorIsSuspended(actorId: number, connection: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0]) {
  const [row] = await connection.select({ suspendedAt: users.suspendedAt }).from(users).where(eq(users.id, actorId)).limit(1);
  return Boolean(row?.suspendedAt);
}

export async function ensureWorkspace(userId: number, name?: string | null) {
  let [membership] = await db.select({ workspaceId: workspaceMembers.workspaceId, role: workspaceMembers.role })
    .from(workspaceMembers).where(and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.role, "owner"))).limit(1);
  if (membership) return membership;

  const [workspace] = await db.insert(workspaces).values({
    ownerUserId: userId,
    name: `${(name?.trim() || "My").slice(0, 80)} workspace`,
  }).onConflictDoNothing({ target: workspaces.ownerUserId }).returning({ id: workspaces.id });
  const [owned] = workspace
    ? [workspace]
    : await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.ownerUserId, userId)).limit(1);
  if (!owned) throw new Error("Could not initialize the workspace.");

  await db.insert(workspaceMembers).values({ workspaceId: owned.id, userId, role: "owner" }).onConflictDoNothing();
  [membership] = await db.select({ workspaceId: workspaceMembers.workspaceId, role: workspaceMembers.role })
    .from(workspaceMembers).where(eq(workspaceMembers.userId, userId)).limit(1);
  if (!membership) throw new Error("Could not initialize workspace membership.");
  // Account creation: publish the new account to Databuddy's Accounts page.
  // Best effort, production only, and never rejects (see the module).
  void syncWorkspaceAccount(owned.id);
  return membership;
}

export async function getWorkspaceContext(userId: number) {
  await ensureWorkspace(userId);
  const memberships = await db.select({ workspaceId: workspaceMembers.workspaceId, role: workspaceMembers.role, workspace: workspaces })
    .from(workspaceMembers).innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId)).where(eq(workspaceMembers.userId, userId));
  const activeId = (await cookies()).get("flowmuse_workspace")?.value;
  const selected = memberships.find((membership) => membership.workspaceId === activeId)
    ?? memberships.find((membership) => membership.role === "owner")
    ?? memberships[0];
  const membership = selected && { workspaceId: selected.workspaceId, role: selected.role };
  const workspace = selected?.workspace;
  if (!membership || !workspace) throw new Error("Workspace not found.");
  const isOwner = workspace.ownerUserId === userId && membership.role === "owner";
  return { ...membership, workspace, ownerUserId: workspace.ownerUserId, isOwner, canManage: isOwner || membership.role === "admin" };
}

export async function getWorkspaceOwnerId(userId: number) {
  return (await getWorkspaceContext(userId)).ownerUserId;
}

export async function canManageWorkspaceBilling(userId: number) {
  return (await getWorkspaceContext(userId)).isOwner;
}

export async function listUserWorkspaces(userId: number) {
  await ensureWorkspace(userId);
  return db.select({ id: workspaces.id, name: workspaces.name, role: workspaceMembers.role })
    .from(workspaceMembers).innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(eq(workspaceMembers.userId, userId)).orderBy(workspaces.createdAt);
}

async function workspaceSeatState(workspaceId: string, ownerUserId: number) {
  const entitlements = await resolveUserEntitlements(ownerUserId);
  const [members] = await db.select({ value: count() }).from(workspaceMembers).where(eq(workspaceMembers.workspaceId, workspaceId));
  const [pending] = await db.select({ value: count() }).from(workspaceInvitations).where(and(
    eq(workspaceInvitations.workspaceId, workspaceId), eq(workspaceInvitations.status, "pending"), gt(workspaceInvitations.expiresAt, new Date()),
  ));
  const seats = entitlements.limits.maxSeats;
  return { seats, used: Number(members?.value ?? 0) + Number(pending?.value ?? 0), planName: PLAN_CATALOG[entitlements.effectivePlan].name, entitlements };
}

export async function listWorkspacePeople(userId: number) {
  const context = await getWorkspaceContext(userId);
  const [members, invitations, seatState] = await Promise.all([
    db.select({ userId: workspaceMembers.userId, role: workspaceMembers.role, joinedAt: workspaceMembers.joinedAt, name: users.name, email: users.email })
      .from(workspaceMembers).innerJoin(users, eq(users.id, workspaceMembers.userId)).where(eq(workspaceMembers.workspaceId, context.workspaceId)).orderBy(workspaceMembers.joinedAt),
    db.select({ id: workspaceInvitations.id, email: workspaceInvitations.email, role: workspaceInvitations.role, createdAt: workspaceInvitations.createdAt, expiresAt: workspaceInvitations.expiresAt })
      .from(workspaceInvitations).where(and(eq(workspaceInvitations.workspaceId, context.workspaceId), eq(workspaceInvitations.status, "pending"), gt(workspaceInvitations.expiresAt, new Date()))),
    workspaceSeatState(context.workspaceId, context.ownerUserId),
  ]);
  return { context, members, invitations, ...seatState };
}

async function sendInviteEmail(email: string, workspaceName: string, link: string, inviterName: string) {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  if (!key || !from) return false;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(12_000),
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      from, to: [email], subject: `Join ${workspaceName} on FlowMuse`,
      text: `${inviterName} invited you to join ${workspaceName} on FlowMuse. Accept the invitation: ${link}\n\nThis invitation expires in 7 days.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:32px"><h1>Join ${escapeHtml(workspaceName)} on FlowMuse</h1><p>${escapeHtml(inviterName)} invited you to collaborate in their workspace.</p><p><a href="${escapeHtml(link)}">Accept invitation</a></p><p>This invitation expires in 7 days. Sign in with ${escapeHtml(email)} to accept it.</p></div>`,
    }),
  });
  return response.ok;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

export async function createWorkspaceInvitation(actorId: number, emailInput: string, roleInput: string) {
  const email = emailInput.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) return { error: "Enter a valid email address." };
  const context = await getWorkspaceContext(actorId);
  if (!context.canManage) return { error: "You do not have permission to invite and manage members." };
  if (await actorIsSuspended(actorId, db)) return { error: "Your account is suspended. Contact support." };
  const role = roleInput === "admin" && context.isOwner ? "admin" : "member";
  const existingMembers = await db.select({ email: users.email }).from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId)).where(eq(workspaceMembers.workspaceId, context.workspaceId));
  const existing = existingMembers.some((member) => member.email.toLowerCase() === email);
  if (existing) return { error: "That person is already in this workspace." };
  const seatState = await workspaceSeatState(context.workspaceId, context.ownerUserId);
  if (seatState.seats <= 1 || seatState.entitlements.paidFeaturesRestricted) return { error: "Your current plan does not include team seats. Upgrade to Growth or Agency to invite teammates." };

  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  let authorityLost = false;
  const reserved = await db.transaction(async (tx) => {
    await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, context.workspaceId)).for("update");
    // Recheck authority under the workspace lock: a removal/demotion that
    // committed after the pre-check must not be bypassed by this request.
    const [actorMembership] = await tx.select({ role: workspaceMembers.role }).from(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, context.workspaceId), eq(workspaceMembers.userId, actorId))).limit(1);
    const stillManages = actorMembership && (actorMembership.role === "owner" || actorMembership.role === "admin");
    if (!stillManages || (await actorIsSuspended(actorId, tx))) {
      authorityLost = true;
      return false;
    }
    const [freshMembers] = await tx.select({ value: count() }).from(workspaceMembers).where(eq(workspaceMembers.workspaceId, context.workspaceId));
    const [freshInvites] = await tx.select({ value: count() }).from(workspaceInvitations).where(and(
      eq(workspaceInvitations.workspaceId, context.workspaceId), eq(workspaceInvitations.status, "pending"), gt(workspaceInvitations.expiresAt, new Date()), ne(workspaceInvitations.email, email),
    ));
    if (Number(freshMembers?.value ?? 0) + Number(freshInvites?.value ?? 0) >= seatState.seats) return false;
    await tx.update(workspaceInvitations).set({ status: "revoked" }).where(and(eq(workspaceInvitations.workspaceId, context.workspaceId), eq(workspaceInvitations.email, email), eq(workspaceInvitations.status, "pending")));
    const [inviter] = await tx.select({ name: users.name }).from(users).where(eq(users.id, actorId)).limit(1);
    await tx.insert(workspaceInvitations).values({ workspaceId: context.workspaceId, email, role, tokenHash, invitedByUserId: actorId, expiresAt });
    return inviter?.name || "Your teammate";
  });
  if (authorityLost) return { error: "You do not have permission to invite and manage members." };
  if (!reserved) return { error: `All ${seatState.seats} seats are in use. Remove a member or upgrade your plan.` };

  const base = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const link = new URL(`/invite/${token}`, base).toString();
  const delivered = await sendInviteEmail(email, context.workspace.name, link, reserved).catch(() => false);
  if (!delivered) {
    await db.update(workspaceInvitations).set({ status: "revoked" }).where(eq(workspaceInvitations.tokenHash, tokenHash));
    return { error: "Invitation email could not be sent. Configure RESEND_API_KEY and RESEND_FROM_EMAIL, then try again." };
  }
  return { ok: true as const };
}

export async function acceptWorkspaceInvitation(userId: number, token: string) {
  if (token.length < 30 || token.length > 100) return { error: "This invitation link is invalid." };
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const [user] = await db.select({ email: users.email, suspendedAt: users.suspendedAt }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return { error: "Sign in before accepting this invitation." };
  if (user.suspendedAt) return { error: "Your account is suspended. Contact support." };
  const result = await db.transaction(async (tx) => {
    const [invite] = await tx.select().from(workspaceInvitations).where(eq(workspaceInvitations.tokenHash, tokenHash)).for("update").limit(1);
    if (!invite || invite.status !== "pending" || invite.expiresAt <= new Date()) return { error: "This invitation has expired or was already used." };
    if (invite.email.toLowerCase() !== user.email.toLowerCase()) return { error: `Sign in as ${invite.email} to accept this invitation.` };
    const [existing] = await tx.select().from(workspaceMembers).where(and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.workspaceId, invite.workspaceId))).limit(1);
    if (existing) return { error: "This account is already in the workspace." };
    const [workspace] = await tx.select().from(workspaces).where(eq(workspaces.id, invite.workspaceId)).limit(1);
    if (!workspace) return { error: "This workspace no longer exists." };
    await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, invite.workspaceId)).for("update");
    // The issuing admin must still hold invite authority: an invitation issued
    // before that admin was removed/demoted must not admit its holder now.
    const [inviterMembership] = invite.invitedByUserId
      ? await tx.select({ role: workspaceMembers.role }).from(workspaceMembers)
          .where(and(eq(workspaceMembers.workspaceId, invite.workspaceId), eq(workspaceMembers.userId, invite.invitedByUserId))).limit(1)
      : [];
    const [inviterRow] = invite.invitedByUserId
      ? await tx.select({ suspendedAt: users.suspendedAt }).from(users).where(eq(users.id, invite.invitedByUserId)).limit(1)
      : [];
    const inviterIsOwner = invite.invitedByUserId === workspace.ownerUserId && inviterMembership?.role === "owner";
    const inviterStillAuthorized = Boolean(
      inviterMembership && !inviterRow?.suspendedAt &&
      (inviterIsOwner || (inviterMembership.role === "admin" && invite.role !== "admin"))
    );
    if (!inviterStillAuthorized) return { error: "This invitation is no longer valid. Ask the workspace owner for a new invitation." };
    const entitlements = await resolveUserEntitlements(workspace.ownerUserId, tx);
    if (entitlements.paidFeaturesRestricted) return { error: "The workspace subscription needs attention before this invitation can be accepted." };
    const [members] = await tx.select({ value: count() }).from(workspaceMembers).where(eq(workspaceMembers.workspaceId, invite.workspaceId));
    if (Number(members?.value ?? 0) >= entitlements.limits.maxSeats) return { error: "The workspace has no available seats. Ask its owner to remove a member or upgrade." };
    await tx.insert(workspaceMembers).values({ workspaceId: invite.workspaceId, userId, role: invite.role, invitedByUserId: invite.invitedByUserId });
    await tx.update(workspaceInvitations).set({ status: "accepted", acceptedAt: new Date() }).where(eq(workspaceInvitations.id, invite.id));
    return { ok: true as const, workspaceId: invite.workspaceId };
  });
  if ("ok" in result && result.workspaceId) (await cookies()).set("flowmuse_workspace", result.workspaceId, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365,
  });
  return result;
}

export async function updateWorkspaceMember(actorId: number, targetUserId: number, action: "remove" | "admin" | "member") {
  if (action !== "remove" && action !== "admin" && action !== "member") return { error: "Choose a valid member action." };
  const context = await getWorkspaceContext(actorId);
  if (!context.canManage || targetUserId === actorId) return { error: "You do not have permission to manage workspace members." };
  if (await actorIsSuspended(actorId, db)) return { error: "Your account is suspended. Contact support." };

  return db.transaction(async (tx) => {
    await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, context.workspaceId)).for("update");
    const [actorMembership] = await tx.select({ role: workspaceMembers.role }).from(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, context.workspaceId), eq(workspaceMembers.userId, actorId))).limit(1);
    const isOwner = context.workspace.ownerUserId === actorId && actorMembership?.role === "owner";
    if (!actorMembership || (!isOwner && actorMembership.role !== "admin") || (await actorIsSuspended(actorId, tx))) {
      return { error: "You do not have permission to manage workspace members." };
    }
    const [target] = await tx.select({ id: workspaceMembers.id, role: workspaceMembers.role }).from(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, context.workspaceId), eq(workspaceMembers.userId, targetUserId), ne(workspaceMembers.role, "owner"))).limit(1);
    if (!target) return { error: "Workspace member not found." };
    if (!isOwner && (action !== "remove" || target.role !== "member")) return { error: "Admins can remove members but cannot manage other admins." };
    if (action === "remove") await tx.delete(workspaceMembers).where(eq(workspaceMembers.id, target.id));
    else await tx.update(workspaceMembers).set({ role: action }).where(eq(workspaceMembers.id, target.id));
    if (action === "remove" || action === "member") {
      // A removed/demoted member's pending invitations lose their authority.
      await tx.update(workspaceInvitations).set({ status: "revoked" }).where(and(
        eq(workspaceInvitations.workspaceId, context.workspaceId),
        eq(workspaceInvitations.invitedByUserId, targetUserId),
        eq(workspaceInvitations.status, "pending")
      ));
    }
    return { ok: true as const };
  });
}

export async function revokeWorkspaceInvitation(actorId: number, invitationId: string) {
  const context = await getWorkspaceContext(actorId);
  if (!context.canManage) return { error: "You do not have permission to manage invitations." };
  if (await actorIsSuspended(actorId, db)) return { error: "Your account is suspended. Contact support." };
  const [updated] = await db.update(workspaceInvitations).set({ status: "revoked" }).where(and(eq(workspaceInvitations.id, invitationId), eq(workspaceInvitations.workspaceId, context.workspaceId), eq(workspaceInvitations.status, "pending"))).returning({ id: workspaceInvitations.id });
  return updated ? { ok: true as const } : { error: "Invitation not found." };
}

export async function getPendingWorkspaceInvitation(token: string) {
  if (token.length < 30 || token.length > 100) return null;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const [invite] = await db.select({ email: workspaceInvitations.email, workspaceName: workspaces.name, expiresAt: workspaceInvitations.expiresAt, status: workspaceInvitations.status })
    .from(workspaceInvitations).innerJoin(workspaces, eq(workspaces.id, workspaceInvitations.workspaceId))
    .where(and(eq(workspaceInvitations.tokenHash, tokenHash), eq(workspaceInvitations.status, "pending"), gt(workspaceInvitations.expiresAt, new Date()))).limit(1);
  return invite ?? null;
}
