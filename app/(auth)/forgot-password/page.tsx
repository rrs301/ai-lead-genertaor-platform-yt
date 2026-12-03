import type { Metadata } from "next";
import { ForgotPasswordScreen } from "@/components/app/password-reset-screen";

export const metadata: Metadata = {
  title: "Forgot password | Flowmuse",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordScreen />;
}
