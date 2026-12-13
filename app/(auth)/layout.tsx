import type { Metadata } from "next";

export const metadata: Metadata = {
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  return children;
}
