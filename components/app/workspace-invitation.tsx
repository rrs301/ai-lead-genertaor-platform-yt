"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { acceptWorkspaceInvitationAction } from "@/app/actions/workspaces";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export function WorkspaceInvitation({ token, email, workspaceName, signedIn, currentEmail }: { token: string; email: string; workspaceName: string; signedIn: boolean; currentEmail?: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  if (!signedIn) return <div className="space-y-3"><p className="text-sm text-muted-foreground">Sign in or create an account with <strong className="text-foreground">{email}</strong> to accept.</p><div className="flex gap-2"><Button nativeButton={false} render={<Link href={`/sign-in?next=/invite/${token}`} />}>Sign in</Button><Button variant="outline" nativeButton={false} render={<Link href={`/sign-up?next=/invite/${token}`} />}>Create account</Button></div></div>;
  if (currentEmail?.toLowerCase() !== email.toLowerCase()) return <div className="space-y-3"><p className="text-sm text-muted-foreground">This invitation is for <strong className="text-foreground">{email}</strong>, but you’re signed in as {currentEmail}.</p><Button variant="outline" disabled={pending} onClick={() => startTransition(async () => { await authClient.signOut(); router.replace(`/sign-in?next=/invite/${token}`); router.refresh(); })}>Switch account</Button></div>;
  return <div className="space-y-3"><p className="text-sm text-muted-foreground">You’ve been invited to join <strong className="text-foreground">{workspaceName}</strong> as a teammate.</p><Button disabled={pending} onClick={() => startTransition(async () => { const result = await acceptWorkspaceInvitationAction(token); if (result.error) setError(result.error); else { router.replace("/dashboard"); router.refresh(); } })}>Accept invitation</Button>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}</div>;
}
