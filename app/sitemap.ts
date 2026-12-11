import type { MetadataRoute } from "next";
import { HOME, PUBLIC_PAGES, absoluteUrl } from "@/lib/site";

/** Every public page, with when its content last changed. Sign-in pages are left out: nothing to find there. */
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.map((p) => ({ url: absoluteUrl(p.path), lastModified: p.updated, priority: p === HOME ? 1 : 0.7 }));
}
