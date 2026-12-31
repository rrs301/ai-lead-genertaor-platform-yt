import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { VerifyEmailScreen } from "@/components/app/verify-email-screen";
import { getSignedIn } from "@/lib/auth";
import { safeContinuePath } from "@/lib/safe-continue";

export const metadata: Metadata = {
  title: "Verify your email | Flowmuse",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; email?: string }>;
}) {
  const { next, email } = await searchParams;
  const continueTo = safeContinuePath(next);
  // getSignedIn() only reports true for an already-verified session, so a user
  // with an unverified session stays here instead of bouncing to the app.
  if (await getSignedIn()) redirect(continueTo);
  return <VerifyEmailScreen continueTo={continueTo} initialEmail={email} />;
}
