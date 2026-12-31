import type { Metadata } from "next";
import { AuthScreen } from "@/components/app/auth-screen";
import { redirect } from "next/navigation";
import { getSignedIn } from "@/lib/auth";
import { safeContinuePath } from "@/lib/safe-continue";

export const metadata: Metadata = {
  title: "Sign in | Flowmuse",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = (await searchParams).next;
  const continueTo = safeContinuePath(next);
  if (await getSignedIn()) redirect(continueTo);
  return <AuthScreen mode="sign-in" continueTo={continueTo} />;
}
