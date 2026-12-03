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

export const rootMetadata: Metadata = {
  ...createPageMetadata({
    title: `${SITE_NAME} - AI-Powered Buyer-Intent Lead Discovery`,
    description: SITE_DESCRIPTION,
    path: "/",
    keywords: [
      "AI lead generation software",
      "buyer intent lead discovery",
      "AI prospect research",
      "customer discovery platform",
      "social listening for sales",
    ],
  }),
  applicationName: SITE_NAME,
  category: "Business Software",
};
