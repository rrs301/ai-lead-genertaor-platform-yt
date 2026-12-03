import type { Metadata } from "next";
import { ResetPasswordScreen } from "@/components/app/password-reset-screen";

export const metadata: Metadata = {
  title: "Reset password | Flowmuse",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default function ResetPasswordPage() {
  return <ResetPasswordScreen />;
}
