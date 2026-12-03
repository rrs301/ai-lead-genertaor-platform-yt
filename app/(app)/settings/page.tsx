import Link from "next/link";
import { redirect } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  CalendarDays,
  CreditCard,
  KeyRound,
  Mail,
  MonitorSmartphone,
  ShieldAlert,
  UserRound,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { DeleteAccountForm, PasswordForm, ProfileForm } from "@/components/app/account-settings";
import { signOutOtherSessionsAction } from "@/app/actions/account";
import { getDbUser } from "@/lib/businesses";
import { getSignInMethods } from "@/lib/auth";
import { getUsage, PLANS } from "@/lib/plans";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

const statusLabel: Record<string, string> = {
  active: "Active",
  trialing: "In trial",
  past_due: "Payment overdue",
  canceled: "Cancelled",
  unpaid: "Unpaid",
  incomplete: "Incomplete",
};

function Panel({
  icon: Icon,
  title,
  description,
  tone = "default",
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  tone?: "default" | "danger";
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "overflow-hidden rounded-2xl border bg-card shadow-sm shadow-black/[0.03]",
        tone === "danger" && "border-destructive/30"
      )}
    >
      <header className="flex items-start gap-3.5 px-5 py-4 sm:px-6">
        <span
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-xl border bg-secondary/70 text-muted-foreground",
            tone === "danger" && "border-destructive/25 bg-destructive/[0.07] text-destructive"
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 pt-0.5">
          <h2
            className={cn(
              "text-sm font-semibold",
              tone === "danger" && "text-destructive"
            )}
          >
            {title}
          </h2>
          {description && (
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>
          )}
        </div>
      </header>
      <div className="border-t px-5 py-5 sm:px-6">{children}</div>
    </section>
  );
}

export default async function AccountSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ sessions?: string }>;
}) {
  const user = await getDbUser();
  if (!user) redirect("/sign-in");

  const [params, usage, methods] = await Promise.all([
    searchParams,
    getUsage(user.id),
    getSignInMethods(),
  ]);
  const plan = PLANS[usage.plan];
  const isGoogleOnly = methods.hasGoogle && !methods.hasPassword;
  const status = user.bachsSubscriptionStatus ?? "";
  const subscribed = ["active", "trialing", "past_due"].includes(status);
  const periodEnd = user.bachsCurrentPeriodEnd ? dateFormat.format(user.bachsCurrentPeriodEnd) : null;
  const initial = (user.name?.trim() || user.email).slice(0, 1).toUpperCase();
  const usedPercent = usage.runsLimit > 0 ? Math.min(100, (usage.runsUsed / usage.runsLimit) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Identity */}
      <section className="overflow-hidden rounded-2xl border bg-card shadow-sm shadow-black/[0.03]">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-4 px-5 py-6 sm:px-7">
          <span
            aria-hidden="true"
            className="grid size-14 shrink-0 place-items-center rounded-2xl border border-primary/20 bg-primary/10 text-xl font-semibold text-primary"
          >
            {initial}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-semibold tracking-tight">
              {user.name?.trim() || "Your account"}
            </h1>
            <p className="mt-0.5 truncate text-sm text-muted-foreground">{user.email}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge variant={usage.plan === "pro" ? "default" : "secondary"}>{plan.name}</Badge>
              <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1">
                {isGoogleOnly ? <Mail className="size-3" aria-hidden="true" /> : <KeyRound className="size-3" aria-hidden="true" />}
                {isGoogleOnly ? "Google sign-in" : methods.hasGoogle ? "Email, password & Google" : "Email & password"}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1">
                <CalendarDays className="size-3" aria-hidden="true" />
                Since {dateFormat.format(user.createdAt)}
              </span>
            </div>
          </div>
          <Link href="/billing" className={cn(buttonVariants({ variant: "outline" }), "shrink-0")}>
            <CreditCard /> Plans & billing
          </Link>
        </div>
        {params.sessions === "cleared" && (
          <p
            role="status"
            className="border-t border-emerald-600/20 bg-emerald-600/[0.05] px-5 py-3 text-sm text-emerald-700 sm:px-7 dark:text-emerald-300"
          >
            Every other device has been signed out.
          </p>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="space-y-5">
          <Panel
            icon={UserRound}
            title="Profile"
            description="The name and email attached to this workspace."
          >
            <ProfileForm name={user.name} email={user.email} />
          </Panel>

          <Panel
            icon={KeyRound}
            title="Password"
            description={
              methods.hasPassword
                ? "Update the password used to sign in."
                : "This account signs in with Google."
            }
          >
            <PasswordForm enabled={methods.hasPassword} />
          </Panel>

          <Panel
            icon={MonitorSmartphone}
            title="Active sessions"
            description="Browsers and devices currently signed in to this account."
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-prose text-sm leading-6 text-muted-foreground">
                This browser stays signed in. Signing out elsewhere does not interrupt it.
              </p>
              <form action={signOutOtherSessionsAction}>
                <Button type="submit" variant="outline">
                  Sign out of other devices
                </Button>
              </form>
            </div>
          </Panel>

          <Panel
            icon={ShieldAlert}
            title="Delete account"
            description="Permanently remove this account and everything it owns."
            tone="danger"
          >
            {subscribed && !user.bachsCancelAtPeriodEnd ? (
              <p className="max-w-prose text-sm leading-6 text-muted-foreground">
                This account has an active Pro subscription. Cancel it in{" "}
                <Link
                  href="/billing"
                  className="font-medium text-foreground underline underline-offset-2"
                >
                  Manage billing
                </Link>{" "}
                before deleting your account, so Bachs stops charging you.
              </p>
            ) : (
              <DeleteAccountForm email={user.email} needsPassword={methods.hasPassword} />
            )}
          </Panel>
        </div>

        <aside className="space-y-5 lg:sticky lg:top-6">
          <section className="rounded-2xl border bg-card p-5 shadow-sm shadow-black/[0.03]">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">Plan & usage</h2>
              <Badge variant={usage.plan === "pro" ? "default" : "secondary"}>{plan.name}</Badge>
            </div>
            <p className="mt-4 flex items-baseline gap-1.5 text-3xl font-semibold tabular-nums tracking-tight">
              {usage.runsUsed}
              <span className="text-sm font-normal text-muted-foreground">of {usage.runsLimit} today</span>
            </p>
            <div
              className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary"
              role="presentation"
            >
              <div
                className={cn(
                  "h-full rounded-full transition-[width]",
                  usedPercent >= 100 ? "bg-destructive" : "bg-primary"
                )}
                style={{ width: `${usedPercent}%` }}
              />
            </div>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              {usage.runsRemaining > 0
                ? `${usage.runsRemaining} ${usage.runsRemaining === 1 ? "search" : "searches"} left. Resets at midnight UTC.`
                : "Daily limit reached. Resets at midnight UTC."}
            </p>
            <dl className="mt-4 space-y-2 border-t pt-4 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Leads per search</dt>
                <dd>{plan.leadsPerRun ?? "Unlimited"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Active schedules</dt>
                <dd>{plan.activeSchedules || "Unavailable"}</dd>
              </div>
            </dl>
            <Link
              href="/billing"
              className={cn(buttonVariants({ variant: usage.plan === "pro" ? "outline" : "default", size: "sm" }), "mt-4 w-full")}
            >
              {usage.plan === "pro" ? "Manage plan" : "Upgrade to Pro"}
            </Link>
          </section>

          <section className="rounded-2xl border bg-muted/25 p-5">
            <h2 className="text-sm font-semibold">Subscription</h2>
            {subscribed ? (
              <>
                <dl className="mt-4 space-y-2 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Status</dt>
                    <dd>{statusLabel[status] ?? status}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">
                      {user.bachsCancelAtPeriodEnd ? "Ends" : "Renews"}
                    </dt>
                    <dd>{periodEnd ?? "—"}</dd>
                  </div>
                </dl>
                {user.bachsCancelAtPeriodEnd && (
                  <p className="mt-3 text-xs leading-5 text-muted-foreground">
                    Cancellation is scheduled. You keep Pro until then and can resume from Manage
                    billing.
                  </p>
                )}
              </>
            ) : (
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                No paid subscription. You are on the Free plan.
              </p>
            )}
            <Link
              href="/billing"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-4 w-full")}
            >
              Open billing
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
