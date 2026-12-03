import type { Metadata } from "next";
import { AuthScreen } from "@/components/app/auth-screen";

export const metadata: Metadata = {
  title: "Sign up | Flowmuse",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default function SignUpPage() {
  return <AuthScreen mode="sign-up" />;
}
