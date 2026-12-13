import type { Metadata } from "next";
import { ForgotPasswordScreen } from "@/components/app/password-reset-screen";
import { getSignedIn } from "@/lib/auth";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Forgot password | Flowmuse",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default async function ForgotPasswordPage() {
  if (await getSignedIn()) redirect("/dashboard");
  return <ForgotPasswordScreen />;
}
