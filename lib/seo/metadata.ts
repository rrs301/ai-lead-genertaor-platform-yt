import type { Metadata } from "next";
import { SITE_DESCRIPTION, SITE_LOCALE, SITE_NAME, SITE_TWITTER, SITE_URL, absoluteUrl } from "./site";

type PageMetadataInput = {
  title: string;
  description: string;
  path: string;
  type?: "website" | "article";
  image?: string;
  noIndex?: boolean;
  keywords?: string[];
};

export function createPageMetadata({
  title,
  description,
  path,
  type = "website",
  image = "/opengraph-image",
  noIndex = false,
  keywords,
}: PageMetadataInput): Metadata {
  const url = absoluteUrl(path);
  const imageUrl = image.startsWith("http") ? image : absoluteUrl(image);
  const fullTitle = path === "/" ? title : `${title} | ${SITE_NAME}`;

  return {
    metadataBase: new URL(SITE_URL),
    title: fullTitle,
    description,
    keywords,
    alternates: { canonical: url },
    openGraph: {
      type,
      locale: SITE_LOCALE,
      url,
      siteName: SITE_NAME,
      title: fullTitle,
      description,
      images: [{ url: imageUrl, width: 1200, height: 630, alt: `${SITE_NAME} preview image` }],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: [imageUrl],
      creator: SITE_TWITTER,
    },
    robots: noIndex
      ? { index: false, follow: false, googleBot: { index: false, follow: false } }
      : { index: true, follow: true, googleBot: { index: true, follow: true } },
  };
}

// Optional Search Console / Bing Webmaster verification tokens (set the env
// vars in Vercel when you claim the property; absent = no meta tags emitted).
const googleVerification = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim();
const bingVerification = process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION?.trim();

// ChatGPT business profile verification token for flowmuse.app (expires
// Dec 18, 2026; regenerate on the OpenAI side if verification is retried later).
const chatGptVerification = "asiK2_e8u08qfmBCR_XaNs_CPRXxgKVYtcRyru2xiDE";

const verificationOther: Record<string, string> = {};
if (bingVerification) verificationOther["msvalidate.01"] = bingVerification;
if (chatGptVerification) verificationOther["business-profile-verification"] = chatGptVerification;

export const rootMetadata: Metadata = {
  ...(googleVerification || Object.keys(verificationOther).length > 0
    ? {
        verification: {
          ...(googleVerification ? { google: googleVerification } : {}),
          ...(Object.keys(verificationOther).length > 0
            ? { other: verificationOther }
            : {}),
        },
      }
    : {}),
  ...createPageMetadata({
    title: `${SITE_NAME} - AI Lead Generator and Buyer-Intent Lead Finder`,
    description: SITE_DESCRIPTION,
    path: "/",
    keywords: [
      "AI lead generator",
      "AI lead generation software",
      "AI lead finder",
      "AI lead generation tools",
      "buyer intent lead discovery",
      "AI prospect research",
      "customer discovery platform",
      "social listening for sales",
    ],
  }),
  applicationName: SITE_NAME,
  category: "Business Software",
};
