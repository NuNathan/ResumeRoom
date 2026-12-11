import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { application } from "@/components/json-ld";
import { PACKS } from "@/convex/packs";
import { pageMeta } from "@/lib/metadata";
import { OG_TITLES } from "@/lib/og";
import { PRIVATE_PATHS, PRODUCT_PAGES, PUBLIC_PAGES, SITE_URL, absoluteUrl } from "@/lib/site";

describe("sitemap", () => {
  const urls = sitemap().map((e) => e.url);

  it("lists every public page, once each, on the site's own address", () => {
    expect(urls).toEqual(expect.arrayContaining(PUBLIC_PAGES.map((p) => absoluteUrl(p.path))));
    expect(new Set(urls).size).toBe(urls.length);
    for (const u of urls) expect(u.startsWith(SITE_URL)).toBe(true);
  });

  it("leaves out pages that need an account", () => {
    for (const u of urls) for (const p of PRIVATE_PATHS) expect(new URL(u).pathname.startsWith(p)).toBe(false);
  });
});

describe("robots.txt", () => {
  it("keeps crawlers out of libraries and the auth routes, and names the sitemap", () => {
    const r = robots();
    const rule = [r.rules].flat()[0];
    expect(rule.disallow).toEqual(expect.arrayContaining(["/library", "/resumes", "/account", "/auth/"]));
    expect(r.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
  });
});

describe("absoluteUrl", () => {
  it("has no trailing slash on the home page", () => {
    expect(absoluteUrl("/")).toBe(SITE_URL);
    expect(absoluteUrl("/pricing")).toBe(`${SITE_URL}/pricing`);
  });
});

describe("pageMeta", () => {
  it("keeps the title, canonical URL and link preview in step", () => {
    const m = pageMeta({ title: "Pricing", description: "What it costs.", path: "/pricing", image: "pricing" });
    expect(m.title).toBe("Pricing");
    expect(m.alternates?.canonical).toBe("/pricing");
    expect(m.openGraph).toMatchObject({ title: "Pricing | Resume Room", description: "What it costs.", url: "/pricing" });
    expect(m.openGraph?.images).toEqual([expect.objectContaining({ url: "/og/pricing", width: 1200, height: 630 })]);
  });

  it("falls back to the site's preview image", () => {
    const m = pageMeta({ title: "Terms", description: "x", path: "/terms" });
    expect(m.openGraph?.images).toEqual([expect.objectContaining({ url: "/opengraph-image" })]);
  });

  it("has a preview image for every product page", () => {
    for (const p of PRODUCT_PAGES) expect(OG_TITLES[p.path.slice(1)]).toBeTruthy();
  });
});

describe("structured data", () => {
  it("prices every pack as Stripe charges it", () => {
    const offers = application.offers as { name: string; price: string; priceCurrency: string }[];
    expect(offers[0]).toMatchObject({ name: "Free", price: "0.00" });
    for (const p of PACKS) {
      expect(offers).toContainEqual(expect.objectContaining({ name: `${p.name} pack`, price: (p.priceCents / 100).toFixed(2), priceCurrency: "CAD" }));
    }
  });
});
