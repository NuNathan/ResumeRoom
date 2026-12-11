/*
 * The public site: its address, and the pages search engines should find. The sitemap, the
 * footer, canonical URLs and structured data all read from here, so a new public page is added once.
 */

export const SITE_NAME = "Resume Room";

/**
 * The site's own address, with no trailing slash. Canonical URLs, the sitemap and link previews are
 * built on it, so a production build stops without it rather than publishing localhost links.
 * Set NEXT_PUBLIC_SITE_URL (on Vercel, the production domain is used if it isn't set).
 */
export const SITE_URL = (() => {
  const set = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (set) return set.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  if (process.env.NODE_ENV === "production") {
    throw new Error("NEXT_PUBLIC_SITE_URL isn't set. Canonical URLs, the sitemap and link previews need the site's address.");
  }
  return "http://localhost:3000";
})();

export const SITE_DESCRIPTION =
  "Keep every job, project and skill in one library. Pick what fits each job, or let AI pick from the job post, then download the resume and cover letter as PDFs. Free to start.";

/** A public page: where it is, what it's called in links, and when its content last changed. */
export type PublicPage = { path: string; name: string; updated: string };

export const HOME: PublicPage = { path: "/", name: "Home", updated: "2026-12-11" };
export const TEMPLATES: PublicPage = { path: "/templates", name: "Templates", updated: "2026-12-11" };
export const COVER_LETTERS: PublicPage = { path: "/cover-letters", name: "Cover letters", updated: "2026-12-11" };
export const IMPORT: PublicPage = { path: "/import", name: "Import a resume", updated: "2026-12-11" };
export const PRICING: PublicPage = { path: "/pricing", name: "Pricing", updated: "2026-12-11" };
export const PRIVACY: PublicPage = { path: "/privacy", name: "Privacy Policy", updated: "2026-12-10" };
export const TERMS: PublicPage = { path: "/terms", name: "Terms of Service", updated: "2026-12-10" };

/** The product pages, in the order the header and footer list them. */
export const PRODUCT_PAGES = [TEMPLATES, COVER_LETTERS, IMPORT, PRICING];

/** Every page that belongs in the sitemap. */
export const PUBLIC_PAGES = [HOME, ...PRODUCT_PAGES, PRIVACY, TERMS];

/** Pages search engines shouldn't crawl: they need an account, or set sign-in cookies. */
export const PRIVATE_PATHS = ["/library", "/resumes", "/account", "/auth/"];

export const absoluteUrl = (path: string) => (path === "/" ? SITE_URL : `${SITE_URL}${path}`);
