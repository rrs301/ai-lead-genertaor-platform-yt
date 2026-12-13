import nextEnv from "@next/env";
const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd());

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db, users, workspaceInvitations, workspaceMembers } from "../db/index";
import {
  acceptWorkspaceInvitation,
  canManageWorkspaceBilling,
  createWorkspaceInvitation,
  ensureWorkspace,
  getWorkspaceContext,
  listUserWorkspaces,
  listWorkspacePeople,
  revokeWorkspaceInvitation,
  updateWorkspaceMember,
} from "../lib/workspaces";
declare global {
  var __freebuffCookies: { set(name: string, value: string): void; clear(): void } | undefined;
}

const __setCookie = (name: string, value: string) => globalThis.__freebuffCookies!.set(name, value);

const createdUserIds: number[] = [];
let inviteBody = "";

// Keep invitation emails in-process: capture the Resend request and answer 200.
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.includes("api.resend.com")) {
    inviteBody = String(init?.body ?? "");
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  }
  return realFetch(input, init);
}) as typeof fetch;

async function createUser(overrides: Partial<typeof users.$inferInsert> = {}) {
  const uid = randomUUID().slice(0, 10);
  const [user] = await db
    .insert(users)
    .values({
      authId: `test-ws-${uid}`,
      email: `test-ws-${uid}@example.com`,
      name: `Workspace Test ${uid}`,
      plan: "free",
      subscriptionState: "free",
      ...overrides,
    })
    .returning();
  createdUserIds.push(user.id);
  return user;
}

async function createPaidOwner(plan: "growth" | "agency" = "growth") {
  const owner = await createUser({ plan, subscriptionState: "active" });
  const { workspaceId } = await ensureWorkspace(owner.id);
  return { owner, workspaceId };
}

function lastInviteToken() {
  const match = inviteBody.match(/\/invite\/([A-Za-z0-9_-]{30,100})/);
  assert.ok(match, "invitation email must contain an invite link");
  return match[1]!;
}

function expectError(result: { error: string } | { ok: true }): string {
  if ("error" in result) return result.error;
  assert.fail("expected an error result");
}

async function invitationRow(email: string) {
  const [row] = await db.select().from(workspaceInvitations).where(eq(workspaceInvitations.email, email)).limit(1);
  return row;
}

before(() => {
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.RESEND_FROM_EMAIL = "FlowMuse <test@example.com>";
});

after(async () => {
  globalThis.fetch = realFetch;
  if (createdUserIds.length) {
    await db.delete(users).where(inArray(users.id, createdUserIds)).catch(() => {});
  }
});

describe("Workspace access, invitations and tenant isolation (PostgreSQL)", () => {
  it("creates one owner workspace per user and listUserWorkspaces is idempotent", async () => {
    const user = await createUser();
    const first = await ensureWorkspace(user.id);
    const second = await ensureWorkspace(user.id);
    assert.equal(first.workspaceId, second.workspaceId);
    assert.equal(second.role, "owner");

    const [member] = await db
      .select()
      .from(workspaceMembers)
      .where(and(eq(workspaceMembers.userId, user.id), eq(workspaceMembers.role, "owner")));
    assert.ok(member);

    const list = await listUserWorkspaces(user.id);
    assert.equal(list.length, 1);
    assert.equal(list[0].role, "owner");
  });

  it("blocks invitations on the Free plan and enforces the Growth seat limit", async () => {
    const free = await createUser();
    await ensureWorkspace(free.id);
    const freeResult = await createWorkspaceInvitation(free.id, `free-invite-${randomUUID()}@example.com`, "member");
    assert.ok("error" in freeResult);
    assert.match(expectError(freeResult), /does not include team seats/);

    const { owner, workspaceId } = await createPaidOwner("growth");
    __setCookie("flowmuse_workspace", workspaceId);

    const first = await createWorkspaceInvitation(owner.id, `seat1-${randomUUID()}@example.com`, "member");
    assert.ok("ok" in first);
    const second = await createWorkspaceInvitation(owner.id, `seat2-${randomUUID()}@example.com`, "member");
    assert.ok("ok" in second);

    // Growth has 3 seats: the owner plus 2 pending invites fill them.
    const third = await createWorkspaceInvitation(owner.id, `seat3-${randomUUID()}@example.com`, "member");
    assert.ok("error" in third);
    assert.match(expectError(third), /All 3 seats are in use/);

    const people = await listWorkspacePeople(owner.id);
    assert.equal(people.seats, 3);
    assert.equal(people.used, 3);
    assert.equal(people.invitations.length, 2);
  });

  it("lets only the owner grant admin and keeps admins below the owner", async () => {
    // Agency has 10 seats, so this test is not limited by the 3 Growth seats.
    const { owner, workspaceId } = await createPaidOwner("agency");
    const admin = await createUser();
    await ensureWorkspace(admin.id);
    await db.insert(workspaceMembers).values({ workspaceId, userId: admin.id, role: "admin" });
    __setCookie("flowmuse_workspace", workspaceId);

    // An admin cannot create another admin; the role falls back to member.
    const adminEmail = `admin-role-${randomUUID()}@example.com`;
    const adminInvite = await createWorkspaceInvitation(admin.id, adminEmail, "admin");
    assert.ok("ok" in adminInvite);
    assert.equal((await invitationRow(adminEmail))?.role, "member");

    // The owner can.
    const ownerEmail = `owner-role-${randomUUID()}@example.com`;
    const ownerInvite = await createWorkspaceInvitation(owner.id, ownerEmail, "admin");
    assert.ok("ok" in ownerInvite);
    assert.equal((await invitationRow(ownerEmail))?.role, "admin");

    // Admins cannot promote or demote other admins, and members cannot manage anyone.
    const member = await createUser();
    await ensureWorkspace(member.id);
    await db.insert(workspaceMembers).values({ workspaceId, userId: member.id, role: "member" });
    const promote = await updateWorkspaceMember(admin.id, member.id, "admin");
    assert.ok("error" in promote);
    assert.match(expectError(promote), /Admins can remove members but cannot manage other admins/);
    const demoteOwner = await updateWorkspaceMember(member.id, owner.id, "remove");
    assert.ok("error" in demoteOwner);
    const removeSelf = await updateWorkspaceMember(admin.id, admin.id, "remove");
    assert.ok("error" in removeSelf);
  });

  it("accepts a valid invite, rejects expired, revoked and wrong-email invites", async () => {
    const { owner, workspaceId } = await createPaidOwner("growth");
    __setCookie("flowmuse_workspace", workspaceId);

    const invited = await createUser();
    const email = invited.email;
    const created = await createWorkspaceInvitation(owner.id, email, "member");
    assert.ok("ok" in created);
    const token = lastInviteToken();

    // Wrong account email is refused.
    const stranger = await createUser({ email: `stranger-${randomUUID()}@example.com` });
    const wrong = await acceptWorkspaceInvitation(stranger.id, token);
    assert.ok("error" in wrong);
    assert.match(expectError(wrong), /Sign in as/);

    // Expired invites are refused.
    const expiredToken = token;
    await db
      .update(workspaceInvitations)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(workspaceInvitations.email, email));
    const expired = await acceptWorkspaceInvitation(invited.id, expiredToken);
    assert.ok("error" in expired);
    assert.match(expectError(expired), /expired or was already used/);

    // Revoked invites are refused.
    const secondEmail = `revoked-${randomUUID()}@example.com`;
    const secondInvitee = await createUser({ email: secondEmail });
    const secondCreated = await createWorkspaceInvitation(owner.id, secondEmail, "member");
    assert.ok("ok" in secondCreated);
    const secondToken = lastInviteToken();
    const row = await invitationRow(secondEmail);
    assert.ok(row);
    const revoked = await revokeWorkspaceInvitation(owner.id, row!.id);
    assert.ok("ok" in revoked);
    const revokedAccept = await acceptWorkspaceInvitation(secondInvitee.id, secondToken);
    assert.ok("error" in revokedAccept);

    // A fresh invite works and sets the active workspace cookie.
    const thirdEmail = `accepted-${randomUUID()}@example.com`;
    const thirdInvitee = await createUser({ email: thirdEmail });
    const thirdCreated = await createWorkspaceInvitation(owner.id, thirdEmail, "member");
    assert.ok("ok" in thirdCreated);
    const accepted = await acceptWorkspaceInvitation(thirdInvitee.id, lastInviteToken());
    assert.ok("ok" in accepted);
    const context = await getWorkspaceContext(thirdInvitee.id);
    assert.equal(context.workspaceId, workspaceId);
    assert.equal(context.role, "member");
    assert.equal(await canManageWorkspaceBilling(thirdInvitee.id), false);
  });

  it("removes access immediately when a member is removed", async () => {
    const { owner, workspaceId } = await createPaidOwner("growth");
    __setCookie("flowmuse_workspace", workspaceId);

    const email = `removed-${randomUUID()}@example.com`;
    const member = await createUser({ email });
    await ensureWorkspace(member.id);
    const created = await createWorkspaceInvitation(owner.id, email, "member");
    assert.ok("ok" in created);
    const accepted = await acceptWorkspaceInvitation(member.id, lastInviteToken());
    assert.ok("ok" in accepted);

    const beforeRemoval = await listWorkspacePeople(member.id);
    assert.equal(beforeRemoval.context.workspaceId, workspaceId);

    const removed = await updateWorkspaceMember(owner.id, member.id, "remove");
    assert.ok("ok" in removed);

    // The stale cookie must not restore access.
    __setCookie("flowmuse_workspace", workspaceId);
    const afterRemoval = await listWorkspacePeople(member.id);
    assert.notEqual(afterRemoval.context.workspaceId, workspaceId);
    assert.equal(afterRemoval.context.role, "owner");
    assert.equal(afterRemoval.members.length, 1);
    assert.equal(await canManageWorkspaceBilling(member.id), true); // own workspace only
    const remaining = await db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, member.id)));
    assert.equal(remaining.length, 0);
  });

  it("does not let one workspace touch another workspace's invitation", async () => {
    const a = await createPaidOwner("growth");
    const b = await createPaidOwner("growth");
    __setCookie("flowmuse_workspace", a.workspaceId);
    const email = `cross-${randomUUID()}@example.com`;
    const created = await createWorkspaceInvitation(a.owner.id, email, "member");
    assert.ok("ok" in created);
    const row = await invitationRow(email);
    assert.ok(row);

    __setCookie("flowmuse_workspace", b.workspaceId);
    const cross = await revokeWorkspaceInvitation(b.owner.id, row!.id);
    assert.ok("error" in cross);
    assert.match(expectError(cross), /Invitation not found/);

    // Pending invite still belongs to workspace A.
    const [still] = await db
      .select()
      .from(workspaceInvitations)
      .where(and(eq(workspaceInvitations.id, row!.id), eq(workspaceInvitations.workspaceId, a.workspaceId)));
    assert.equal(still.status, "pending");
  });
});
