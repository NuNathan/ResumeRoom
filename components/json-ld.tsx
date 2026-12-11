import { CURRENCY, PACKS } from "@/convex/packs";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, absoluteUrl } from "@/lib/site";
import { SOURCE_URL } from "./policy-links";

/*
 * Structured data (schema.org JSON-LD) for search engines: who makes Resume Room, what it is and
 * what it costs. Prices come from PACKS, so they can't drift from what Stripe charges.
 */

type Thing = Record<string, unknown>;

export function JsonLd({ data }: { data: Thing | Thing[] }) {
  // "<" is escaped so no string in the data can close the script tag.
  const json = JSON.stringify(Array.isArray(data) ? { "@context": "https://schema.org", "@graph": data } : { "@context": "https://schema.org", ...data });
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json.replace(/</g, "\\u003c") }} />;
}

const ORG_ID = `${SITE_URL}/#organization`;

export const organization: Thing = {
  "@type": "Organization",
  "@id": ORG_ID,
  name: SITE_NAME,
  url: SITE_URL,
  logo: absoluteUrl("/images/logo-120.png"),
  sameAs: [SOURCE_URL],
};

export const website: Thing = {
  "@type": "WebSite",
  "@id": `${SITE_URL}/#website`,
  name: SITE_NAME,
  url: SITE_URL,
  publisher: { "@id": ORG_ID },
};

const price = (cents: number) => (cents / 100).toFixed(2);

export const application: Thing = {
  "@type": "WebApplication",
  "@id": `${SITE_URL}/#app`,
  name: SITE_NAME,
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  applicationCategory: "BusinessApplication",
  operatingSystem: "Any (web browser)",
  publisher: { "@id": ORG_ID },
  offers: [
    { "@type": "Offer", name: "Free", price: "0.00", priceCurrency: CURRENCY.toUpperCase(), description: "Library, importing, picking by hand, every resume style, the cover letter template and PDF downloads." },
    ...PACKS.map((p) => ({
      "@type": "Offer",
      name: `${p.name} pack`,
      price: price(p.priceCents),
      priceCurrency: CURRENCY.toUpperCase(),
      description: `${p.credits} AI applications, paid once. They never expire.`,
    })),
  ],
};

/** "Home > This page", for pages below the home page. */
export function breadcrumbs(trail: { name: string; path: string }[]): Thing {
  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.name, item: absoluteUrl(t.path) })),
  };
}
