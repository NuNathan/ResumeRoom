/**
 * The packs of AI applications on sale, each a one-time purchase. billing.ts makes them in Stripe
 * and charges by them; the public home page lists them. Nothing else lives here, so the home page
 * can import it. Prices are in the smallest unit of `CURRENCY`. Run setupStripe after changing them.
 */
export const PACKS = [
  { key: "starter", name: "Starter", credits: 50, priceCents: 500 },
  { key: "plus", name: "Plus", credits: 100, priceCents: 1000 },
  { key: "pro", name: "Pro", credits: 200, priceCents: 2000 },
] as const;
export const CURRENCY = "cad";
