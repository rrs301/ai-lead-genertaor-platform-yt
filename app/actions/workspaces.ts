"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, workspaceMembers } from "@/db";
import { getDbUser } from "@/lib/businesses";
import {
  acceptWorkspaceInvitation,
  createWorkspaceInvitation,
  revokeWorkspaceInvitation,
  updateWorkspaceMember,
} from "@/lib/workspaces";

export async function createWorkspaceInvitationAction(email: string, role: string) {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };
  const result = await createWorkspaceInvitation(user.id, email, role);
  if ("ok" in result) revalidatePath("/settings/team");
  return result;
}

export async function updateWorkspaceMemberAction(userId: number, action: "remove" | "admin" | "member") {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };
  if (!Number.isSafeInteger(userId) || userId <= 0 || !["remove", "admin", "member"].includes(action)) return { error: "Choose a valid member action." };
  const result = await updateWorkspaceMember(user.id, userId, action);
  if ("ok" in result) revalidatePath("/settings/team");
  return result;
}

export async function revokeWorkspaceInvitationAction(id: string) {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return { error: "Invitation not found." };
  const result = await revokeWorkspaceInvitation(user.id, id);
  if ("ok" in result) revalidatePath("/settings/team");
  return result;
}

export async function acceptWorkspaceInvitationAction(token: string) {
  const user = await getDbUser();
  if (!user) return { error: "Sign in with the invited email to continue." };
  const result = await acceptWorkspaceInvitation(user.id, token);
  if ("ok" in result) {
    revalidatePath("/", "layout");
    revalidatePath("/settings/team");
  }
  return result;
}

export async function selectWorkspaceAction(workspaceId: string) {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(workspaceId)) return { error: "Workspace not found." };
  const [membership] = await db.select({ workspaceId: workspaceMembers.workspaceId }).from(workspaceMembers)
    .where(and(eq(workspaceMembers.userId, user.id), eq(workspaceMembers.workspaceId, workspaceId))).limit(1);
  if (!membership) return { error: "Workspace not found." };
  (await cookies()).set("flowmuse_workspace", workspaceId, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
  return { ok: true as const };
}
