import type { Metadata } from "next";
import { ResetPasswordScreen } from "@/components/app/password-reset-screen";
import { getSignedIn } from "@/lib/auth";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Reset password | Flowmuse",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default async function ResetPasswordPage() {
  if (await getSignedIn()) redirect("/dashboard");
  return <ResetPasswordScreen />;
}
