import { expect, test } from "@playwright/test";

/* What search engines and link previews see on the public pages. */

const PUBLIC = [
  "/",
  "/templates",
  "/cover-letters",
  "/import",
  "/pricing",
  "/privacy",
  "/terms",
];

for (const path of PUBLIC) {
  test(`${path} has one heading, a canonical URL and a preview image`, async ({ page }) => {
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toHaveCount(1);
    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    expect(new URL(canonical!).pathname).toBe(path);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /.{50,}/);
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);

    const image = await page.locator('meta[property="og:image"]').getAttribute("content");
    const preview = await page.request.get(new URL(image!).pathname);
    expect(preview.status()).toBe(200);
    expect(preview.headers()["content-type"]).toBe("image/png");
  });
}

for (const path of ["/validate-email", "/reset-password"]) {
  test(`${path} stays out of search results`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });
}

test("the structured data on the home page parses, with every pack's price", async ({ page }) => {
  await page.goto("/");
  const json = await page.locator('script[type="application/ld+json"]').first().textContent();
  const graph = JSON.parse(json!)["@graph"] as { "@type": string; offers?: unknown[] }[];
  expect(graph.map((t) => t["@type"])).toEqual(expect.arrayContaining(["Organization", "WebSite", "WebApplication"]));
  expect(graph.find((t) => t["@type"] === "WebApplication")!.offers!.length).toBeGreaterThan(1);
});

test("robots.txt and the sitemap are served", async ({ request }) => {
  const robots = await request.get("/robots.txt");
  expect(await robots.text()).toContain("Disallow: /library");
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  expect(await sitemap.text()).toContain("/pricing</loc>");
});

test("an unknown address is a 404 with a way back", async ({ page }) => {
  const res = await page.goto("/no-such-page");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("link", { name: "Go to the home page" })).toHaveAttribute("href", "/");
});
