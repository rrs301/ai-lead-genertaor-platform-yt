import Link from "next/link";
import { redirect } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  CalendarDays,
  ExternalLink,
  KeyRound,
  Monitor,
  MonitorSmartphone,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  UserRound,
} from "lucide-react";
import {
  DeleteAccountDisclosure,
  PasswordForm,
  ProfileForm,
} from "@/components/app/account-settings";
import { SettingsCard } from "@/components/app/settings-card";
import { SettingsHeader } from "@/components/app/settings-header";
import { SignOutOtherDevicesButton } from "@/components/app/sign-out-other-devices-button";
import { signOutOtherSessionsAction } from "@/app/actions/account";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getDbUser } from "@/lib/businesses";
import { getAccountSessions, getSignInMethods } from "@/lib/auth";
import { getUsage, resetCountdown } from "@/lib/plans";
import { PLAN_CATALOG, SUBSCRIPTION_STATE_LABELS } from "@/lib/plans-config";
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

function SectionCard({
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
    <SettingsCard icon={Icon} title={title} description={description} tone={tone}>
      {children}
    </SettingsCard>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right text-foreground">{value}</dd>
    </div>
  );
}

export default async function AccountSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ sessions?: string }>;
}) {
  const user = await getDbUser();
  if (!user) redirect("/sign-in");

  const [params, usage, methods, sessions] = await Promise.all([
    searchParams,
    getUsage(user.id),
    getSignInMethods(),
    getAccountSessions(),
  ]);

  const plan = PLAN_CATALOG[usage.plan];
  const isGoogleOnly = methods.hasGoogle && !methods.hasPassword;
  const status = user.bachsSubscriptionStatus ?? "";
  const subscribed = ["active", "trialing", "past_due", "canceling", "payment_failed"].includes(usage.subscriptionState);
  const periodEnd = user.bachsCurrentPeriodEnd ? dateFormat.format(user.bachsCurrentPeriodEnd) : null;
  const initial = (user.name?.trim() || user.email).slice(0, 1).toUpperCase();
  const usedPercent = usage.monthlyLimit > 0 ? Math.min(100, (usage.monthlyUsed / usage.monthlyLimit) * 100) : 0;
  const appLimit = usage.connectedAppsLimit;

  const resetLabel = resetCountdown(usage.resetsAt);

  const providerLabel = isGoogleOnly ? "Google" : methods.hasGoogle ? "Email & Google" : "Email & password";

  return (
    <div className="space-y-5">
      <SettingsHeader
        title="Settings"
        description="Manage your account, security, subscription and preferences."
      />

      {params.sessions === "cleared" && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/[0.06] px-3.5 py-2.5 text-[12.5px] text-foreground"
        >
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-primary" />
          Every other device has been signed out. This browser stayed signed in.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17.5rem] lg:items-start">
        <div className="space-y-3.5">
          <SectionCard
            icon={UserRound}
            title="Profile"
            description="Your identity across this workspace."
          >
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <div className="flex min-w-0 items-center gap-3">
                {user.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.image}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="size-10 shrink-0 rounded-full border border-border object-cover"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-surface-raised text-[14px] font-semibold text-foreground"
                  >
                    {initial}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-medium tracking-[-0.01em]">
                    {user.name?.trim() || "Your account"}
                  </p>
                  <p className="truncate text-[12.5px] text-muted-foreground">{user.email}</p>
                </div>
              </div>
              <dl className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-muted-foreground">
                <div className="flex items-center gap-1.5">
                  <KeyRound aria-hidden="true" className="size-3.5 text-muted-foreground/70" />
                  <dt className="sr-only">Authentication provider</dt>
                  <dd>{providerLabel}</dd>
                </div>
                <div className="flex items-center gap-1.5">
                  <CalendarDays aria-hidden="true" className="size-3.5 text-muted-foreground/70" />
                  <dt className="sr-only">Member since</dt>
                  <dd>Since {dateFormat.format(user.createdAt)}</dd>
                </div>
              </dl>
            </div>

            <div className="mt-3.5 border-t border-border pt-3.5">
              <ProfileForm name={user.name} />
            </div>
          </SectionCard>

          <SectionCard
            icon={KeyRound}
            title="Authentication"
            description={
              isGoogleOnly
                ? "This account signs in with Google."
                : "The credentials used to sign in to Flowmuse."
            }
          >
            {isGoogleOnly ? (
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-surface-raised">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/brands/google.svg"
                      alt=""
                      aria-hidden="true"
                      width={18}
                      height={18}
                      className="size-[18px]"
                    />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium">Google authentication</p>
                    <p className="mt-0.5 max-w-prose text-[12px] leading-[1.5] text-muted-foreground">
                      Password management is handled by Google. Flowmuse never sees or stores your Google
                      password, and there is no separate password to change here.
                    </p>
                  </div>
                </div>
                <a
                  href="https://myaccount.google.com/security"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-foreground underline-offset-4 hover:underline"
                >
                  Manage Google account
                  <ExternalLink aria-hidden="true" className="size-3.5 text-muted-foreground" />
                </a>
              </div>
            ) : (
              <div className="space-y-3">
                <PasswordForm enabled={methods.hasPassword} />
                {methods.hasGoogle && (
                  <p className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
                    <ShieldCheck aria-hidden="true" className="size-3.5" />
                    Google sign-in is also enabled for this account.
                  </p>
                )}
              </div>
            )}
          </SectionCard>

          <SectionCard
            icon={MonitorSmartphone}
            title="Security"
            description="Sessions and devices with access to this account."
          >
            {sessions.length > 0 ? (
              <ul className="divide-y divide-border">
                {sessions.map((session) => {
                  const mobile = session.platform === "iOS" || session.platform === "Android";
                  return (
                    <li
                      key={session.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="grid size-7 shrink-0 place-items-center rounded-md border border-border bg-surface-raised text-muted-foreground">
                          {mobile ? (
                            <Smartphone aria-hidden="true" className="size-3.5" />
                          ) : (
                            <Monitor aria-hidden="true" className="size-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-2 text-[12.5px] font-medium">
                            <span className="truncate">
                              {session.browser} · {session.platform}
                            </span>
                            {session.current && (
                              <Badge
                                variant="secondary"
                                className="h-[18px] bg-primary/15 px-1.5 text-[10px] text-primary"
                              >
                                This device
                              </Badge>
                            )}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {session.current
                              ? "Current session"
                              : session.createdAt
                                ? `Signed in ${dateFormat.format(new Date(session.createdAt))}`
                                : "Signed in earlier"}
                            {session.ipAddress ? ` · ${session.ipAddress}` : ""}
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
                        Active
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[12px] leading-5 text-muted-foreground">
                Session details aren&apos;t available right now. You can still sign out every other device
                below.
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-border pt-3">
              <p className="max-w-prose text-[11.5px] leading-5 text-muted-foreground">
                This browser stays signed in. Signing out elsewhere does not interrupt it.
              </p>
              <form action={signOutOtherSessionsAction}>
                <SignOutOtherDevicesButton />
              </form>
            </div>
          </SectionCard>

          <div className="pt-1">
            <SectionCard
              icon={ShieldAlert}
              tone="danger"
              title="Danger zone"
              description="Permanently remove this account and everything it owns."
            >
              {subscribed && !user.bachsCancelAtPeriodEnd ? (
                <p className="max-w-prose text-[12.5px] leading-5 text-muted-foreground">
                  This account has an active {plan.name} subscription. Cancel it in{" "}
                  <Link href="/billing" className="font-medium text-foreground underline underline-offset-2">
                    Billing settings
                  </Link>{" "}
                  before deleting your account, so Bachs stops charging you.
                </p>
              ) : (
                <DeleteAccountDisclosure
                  email={user.email}
                  needsPassword={methods.hasPassword}
                />
              )}
            </SectionCard>
          </div>
        </div>

        <aside className="space-y-3.5 lg:sticky lg:top-6">
          <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
            <header className="flex items-center justify-between gap-3 px-5 py-4">
              <h2 className="text-[13px] font-semibold tracking-[-0.01em]">Account overview</h2>
              <Badge
                variant={usage.plan !== "free" ? "default" : "secondary"}
                className={cn("h-[18px] px-1.5 text-[10px]", usage.plan !== "free" && "bg-primary/15 text-primary")}
              >
                {plan.name}
              </Badge>
            </header>

            <div className="border-t border-border px-5 py-4">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-[10.5px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  Search credits
                </p>
                <p className="text-[11px] tabular-nums text-muted-foreground">
                  {usage.creditsRemaining} left
                </p>
              </div>
              <p className="mt-1 text-2xl leading-none font-semibold tabular-nums tracking-tight">
                {usage.monthlyUsed}
                <span className="text-[13px] font-normal text-muted-foreground"> / {usage.monthlyLimit} mo</span>
              </p>
              <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-secondary" role="presentation">
                <div
                  className={cn(
                    "h-full rounded-full transition-[width] duration-300",
                    usedPercent >= 100 ? "bg-destructive" : "bg-primary",
                  )}
                  style={{ width: `${usedPercent}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
                {usage.purchasedRemaining > 0
                  ? `${usage.monthlyRemaining} monthly + ${usage.purchasedRemaining} top-up credits · resets in ${resetLabel}.`
                  : usage.creditsRemaining > 0
                    ? `Resets in ${resetLabel} · monthly billing cycle.`
                    : `Monthly credits used. Resets in ${resetLabel}.`}
              </p>

              <dl className="mt-3 space-y-1.5 border-t border-border pt-3 text-[12px]">
                <DetailRow label="Leads per search" value={`Up to ${plan.maxLeadsPerSearch}`} />
                <DetailRow
                  label="Active schedules"
                  value={plan.maxActiveSchedules > 0 ? plan.maxActiveSchedules : "Not on this plan"}
                />
                <DetailRow
                  label="Connected apps"
                  value={
                    appLimit === null
                      ? "Unlimited"
                      : appLimit === 0
                        ? "Upgrade required"
                        : `${appLimit} app${appLimit === 1 ? "" : "s"}`
                  }
                />
              </dl>
            </div>

            <div className="space-y-2.5 border-t border-border px-5 py-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[10.5px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  Billing
                </p>
                <span className="text-[11px] text-muted-foreground">
                  {SUBSCRIPTION_STATE_LABELS[usage.subscriptionState] ?? (statusLabel[status] || "Free")}
                </span>
              </div>
              <p className="text-[11.5px] leading-[1.5] text-muted-foreground">
                {usage.subscriptionState === "trialing" && usage.trialExpiresAt ? (
                  <>7-day Growth trial ends {dateFormat.format(new Date(usage.trialExpiresAt))}. No automatic charge.</>
                ) : subscribed ? (
                  <>
                    {user.bachsCancelAtPeriodEnd ? `${plan.name} ends` : "Renews"}{" "}
                    {periodEnd ?? "at the end of this period"}
                    {user.bachsCancelAtPeriodEnd ? `. You keep ${plan.name} until then.` : "."}
                  </>
                ) : (
                  <>
                    You are on the Free plan ({PLAN_CATALOG.free.monthlyCredits} monthly credits, up to {PLAN_CATALOG.free.maxLeadsPerSearch} leads/search).
                  </>
                )}
              </p>
              <Link
                href="/billing"
                className={cn(
                  buttonVariants({ size: "sm" }),
                  "w-full",
                  usage.plan !== "free" && "bg-secondary text-secondary-foreground hover:bg-secondary/80",
                )}
              >
                {usage.plan !== "free" ? "Manage billing" : "Upgrade plan"}
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
