/**
 * The paid plans, monthly. billing.ts makes them in Stripe and charges by them; the public home page
 * lists them. Nothing else lives here, so the home page can import it.
 * Prices are in the smallest unit of `CURRENCY`. Run setupStripe after changing them.
 */
export const PLANS = [
  { key: "starter", name: "Starter", runsPerMonth: 50, priceCents: 500 },
  { key: "plus", name: "Plus", runsPerMonth: 100, priceCents: 1000 },
  { key: "pro", name: "Pro", runsPerMonth: 200, priceCents: 2000 },
] as const;
export const CURRENCY = "cad";
