import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import { LandingPage } from "@/components/app/landing-page";
import { getSignedIn } from "@/lib/auth";
import { createPageMetadata } from "@/lib/seo/metadata";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbSchema } from "@/lib/seo/schema";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-space", display: "swap" });

export const metadata: Metadata = createPageMetadata({
  title: "Flowmuse | Buyer-intent research and lead discovery",
  description: "Find people publicly discussing problems your product solves. Flowmuse keeps source evidence attached to each lead and prepares outreach drafts for you to review.",
  path: "/",
});

export default async function Page() {
  const signedIn = await getSignedIn();
  return (
    <div className={`${inter.variable} ${spaceGrotesk.variable}`}>
      <LandingPage signedIn={signedIn} />
      <JsonLd
        data={breadcrumbSchema([{ name: "Home", path: "/" }])}
      />
    </div>
  );
}
