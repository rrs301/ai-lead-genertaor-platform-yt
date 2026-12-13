import type { Metadata } from "next";
import { AuthScreen } from "@/components/app/auth-screen";
import { redirect } from "next/navigation";
import { getSignedIn } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Sign up | Flowmuse",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = (await searchParams).next;
  const continueTo = next?.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  if (await getSignedIn()) redirect(continueTo);
  return <AuthScreen mode="sign-up" continueTo={continueTo} />;
}
