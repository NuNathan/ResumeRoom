import type { Metadata } from "next";
import { SITE_NAME } from "./site";

const ogSize = { width: 1200, height: 630 };

/**
 * A public page's metadata: its title, description, canonical URL and link preview, kept in step.
 * Next replaces the layout's `openGraph` whole when a page sets one, so every field is set here.
 */
export function pageMeta({
  title,
  description,
  path,
  absoluteTitle = false,
  type = "website",
  image,
}: {
  title: string;
  description: string;
  path: string;
  /** Use the title as is, without " | Resume Room". */
  absoluteTitle?: boolean;
  type?: "website" | "article";
  /** Its own preview image: a key of OG_TITLES in lib/og.tsx, served at /og/<key>. Otherwise the site's. */
  image?: string;
}): Metadata {
  const full = absoluteTitle ? title : `${title} | ${SITE_NAME}`;
  // Setting openGraph here drops the image inherited from app/opengraph-image, so it's named again,
  // or the page's own from app/og/[page].
  const images = [{ url: image ? `/og/${image}` : "/opengraph-image", ...ogSize, alt: full }];
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: { title: full, description, url: path, siteName: SITE_NAME, locale: "en_CA", type, images },
    twitter: { card: "summary_large_image", title: full, description, images },
  };
}

/** For pages that only make sense from a link in an email: kept out of search results. */
export const notIndexed: Metadata["robots"] = { index: false, follow: true };
