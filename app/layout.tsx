import "./globals.css";
import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { AnalyticsProvider } from "@/components/app/analytics-provider";
import { ThemeProvider } from "@/components/app/theme-provider";
import { CookieConsent } from "@/components/cookie-consent";
import { JsonLd } from "@/components/seo/json-ld";
import { rootMetadata } from "@/lib/seo/metadata";
import { organizationSchema, softwareApplicationSchema, websiteSchema } from "@/lib/seo/schema";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });
const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-display",
});

export const metadata: Metadata = rootMetadata;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`dark ${geist.variable} ${geistMono.variable} ${instrumentSerif.variable}`}
    >
      <body className="min-h-screen bg-background text-foreground antialiased">
        {/* Analytics once for the whole app; wraps the tree so the signed-in
            user can be identified (only after analytics consent). */}
        <AnalyticsProvider>
          <ThemeProvider>{children}</ThemeProvider>
          <CookieConsent />
          <JsonLd data={[organizationSchema(), websiteSchema(), softwareApplicationSchema()]} />
        </AnalyticsProvider>
      </body>
    </html>
  );
}
