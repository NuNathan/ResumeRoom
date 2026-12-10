import { ConvexError, v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { StripeSubscriptions } from "@convex-dev/stripe";
import Stripe from "stripe";
import { components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  action,
  env,
  internalAction,
  internalMutation,
  internalQuery,
  query,
  type ActionCtx,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { accountEmail } from "./model";
import { CURRENCY, PACKS } from "./packs";

/*
 * Packs of AI applications, each bought once through Stripe Checkout. No subscriptions.
 *
 *   - Everything but AI is free. AI takes from the person's balance: "Let AI choose" (with or
 *     without the letter) costs 1 and covers that resume's next AI letter; a rewrite of either
 *     costs 1 more. Reading the job post costs nothing, once they've bought a pack. A run that
 *     fails gives its AI application back. Packs add up and never expire.
 *   - Users set to `unlimited` (an admin override on the `users` row, see setUnlimited) use AI
 *     without buying or counting, and need no billing row at all.
 *   - A purchase is added once Stripe says its checkout is paid: by Stripe's webhook
 *     (convex/http.ts) and by the account page on the way back from checkout (confirmCheckout),
 *     whichever comes first. Both read the checkout fresh from Stripe and go through
 *     `addPurchase`, which adds each checkout once.
 *   - A refund made in Stripe takes back the AI applications it paid for, as many as are left.
 *
 * One-time setup, once STRIPE_SECRET_KEY is set: `npx convex run billing:setupStripe` creates
 * a product and one-time price per pack in Stripe and fills in the `packs` table.
 */

/** Marks what setupStripe made in Stripe, so running it again finds it instead of making more. */
const APP = "resume-room";

/** The id of something Stripe gives either as an id or expanded. */
const idOf = (x: string | { id?: string } | null | undefined) => (typeof x === "string" ? x : (x?.id ?? null));

function stripe() {
  if (!env.STRIPE_SECRET_KEY) throw new ConvexError("Payments aren't set up on this server yet.");
  return new Stripe(env.STRIPE_SECRET_KEY);
}

const stripeComponent = () => new StripeSubscriptions(components.stripe, { STRIPE_SECRET_KEY: env.STRIPE_SECRET_KEY });
/** The component's types were built against another Convex release; its context is the same at run time. */
type ComponentCtx = Parameters<StripeSubscriptions["getOrCreateCustomer"]>[0];

const site = () => env.SITE_URL ?? "http://localhost:3000";

const billingOf = (ctx: QueryCtx | MutationCtx, userId: Id<"users">) =>
  ctx.db
    .query("billing")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .unique();

const emptyBilling = (userId: Id<"users">) => ({ userId, credits: 0, creditsBought: 0, updatedAt: Date.now() });

/** Whether the admin override gives the person unlimited AI. */
const isUnlimited = async (ctx: QueryCtx | MutationCtx, userId: Id<"users">) => !!(await ctx.db.get("users", userId))?.unlimited;

/* ---------------------------------------------------------------- using AI */

/**
 * Whether the person can use AI for `runs` AI applications, changing nothing. "buy" when they
 * can't: not enough left, or (for a step that costs nothing) they have none left and have never
 * bought a pack. Given ones (giveCredits) count as having some. The page then offers the packs.
 * Otherwise, whether they're unlimited (nothing is counted then).
 */
export async function canUseAi(ctx: QueryCtx | MutationCtx, userId: Id<"users">, runs: number): Promise<"buy" | { unlimited: boolean }> {
  if (await isUnlimited(ctx, userId)) return { unlimited: true };
  const b = await billingOf(ctx, userId);
  if (!b || (runs > 0 ? b.credits < runs : b.credits <= 0 && b.creditsBought <= 0)) return "buy";
  return { unlimited: false };
}

/**
 * Take `runs` from the person's balance, once canUseAi has said yes and they aren't unlimited.
 * Returns how many were taken.
 */
export async function takeRuns(ctx: MutationCtx, userId: Id<"users">, runs: number): Promise<number> {
  const b = await billingOf(ctx, userId);
  if (!b || runs <= 0) return 0;
  await ctx.db.patch("billing", b._id, { credits: b.credits - runs, updatedAt: Date.now() });
  return runs;
}

/**
 * Give back what a failed run took. A refund made since the run started that found the balance
 * short counted the run's AI applications as used, so those don't come back (see takeBackRefund).
 */
export async function giveBack(ctx: MutationCtx, userId: Id<"users">, runs: number, startedAt: number) {
  if (runs <= 0) return;
  const b = await billingOf(ctx, userId);
  if (!b) return;
  const refunded = b.refundShortfall && b.refundShortfallAt !== undefined && startedAt <= b.refundShortfallAt ? Math.min(runs, b.refundShortfall) : 0;
  await ctx.db.patch("billing", b._id, {
    credits: b.credits + runs - refunded,
    ...(refunded > 0 && { refundShortfall: b.refundShortfall! - refunded }),
    updatedAt: Date.now(),
  });
}

/** What the account page and the AI buttons show. Null for someone who has never bought or been given AI. */
export async function billingSummary(ctx: QueryCtx, userId: Id<"users">) {
  const unlimited = await isUnlimited(ctx, userId);
  const b = await billingOf(ctx, userId);
  if (!b && !unlimited) return null;
  return { unlimited, credits: b?.credits ?? 0, creditsBought: b?.creditsBought ?? 0 };
}

export const billingSummaryValidator = v.union(v.null(), v.object({ unlimited: v.boolean(), credits: v.number(), creditsBought: v.number() }));

/* ---------------------------------------------------------------- packs and purchases */

/** The packs on sale, cheapest first. `ready` is false until setupStripe has run. */
export const packs = query({
  args: {},
  returns: v.array(
    v.object({ key: v.string(), name: v.string(), credits: v.number(), priceCents: v.number(), currency: v.string(), ready: v.boolean() }),
  ),
  handler: async (ctx) => {
    const rows = await ctx.db.query("packs").take(20);
    return rows
      .filter((p) => p.active)
      .sort((a, b) => a.order - b.order)
      .map((p) => ({
        key: p.key,
        name: p.name,
        credits: p.credits,
        priceCents: p.priceCents,
        currency: p.currency,
        ready: !!p.stripePriceId && !!env.STRIPE_SECRET_KEY,
      }));
  },
});

/**
 * The signed-in person's purchases, newest first. `credits` is what each still gives, after any
 * refund took some back; `refunded` says whether the payment was refunded in full or in part.
 */
export const purchases = query({
  args: {},
  returns: v.array(
    v.object({
      id: v.id("purchases"),
      paidAt: v.number(),
      packName: v.union(v.string(), v.null()),
      credits: v.number(),
      amountCents: v.number(),
      currency: v.string(),
      receiptUrl: v.union(v.string(), v.null()),
      refunded: v.union(v.literal("full"), v.literal("partial"), v.null()),
    }),
  ),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return [];
    const rows = await ctx.db
      .query("purchases")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .order("desc")
      .take(20);
    return rows.map((p) => ({
      id: p._id,
      paidAt: p.paidAt,
      packName: p.packName ?? null,
      credits: p.credits - (p.creditsTakenBack ?? 0),
      amountCents: p.amountCents,
      currency: p.currency,
      receiptUrl: p.receiptUrl ?? null,
      refunded: !p.refundedCents ? null : p.refundedCents >= p.amountCents ? ("full" as const) : ("partial" as const),
    }));
  },
});

/* ---------------------------------------------------------------- checkout */

/** Who's calling, for the actions below: a query passes their sign-in along. */
export const me = internalQuery({
  args: {},
  returns: v.union(v.id("users"), v.null()),
  handler: async (ctx) => await getAuthUserId(ctx),
});

export const forCheckout = internalQuery({
  args: { userId: v.id("users"), pack: v.string() },
  returns: v.object({ priceId: v.union(v.string(), v.null()), email: v.union(v.string(), v.null()), name: v.string() }),
  handler: async (ctx, { userId, pack }) => {
    const row = await ctx.db
      .query("packs")
      .withIndex("by_key", (q) => q.eq("key", pack))
      .unique();
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    const email = await accountEmail(ctx, userId);
    return { priceId: row?.active && row.stripePriceId ? row.stripePriceId : null, email: email ?? null, name: profile?.name ?? "" };
  },
});

/** Remember the person's Stripe customer, making their billing row if they have none yet. */
export const linkCustomer = internalMutation({
  args: { userId: v.id("users"), stripeCustomerId: v.string() },
  returns: v.null(),
  handler: async (ctx, { userId, stripeCustomerId }) => {
    const b = await billingOf(ctx, userId);
    if (!b) await ctx.db.insert("billing", { ...emptyBilling(userId), stripeCustomerId });
    else if (b.stripeCustomerId !== stripeCustomerId) await ctx.db.patch("billing", b._id, { stripeCustomerId, updatedAt: Date.now() });
    return null;
  },
});

/**
 * Buy a pack: returns the Stripe Checkout page to send the person to. People can buy as often as
 * they like, so two checkouts paid in two tabs are two packs, each added.
 */
export const checkout = action({
  args: { pack: v.string() },
  returns: v.string(),
  handler: async (ctx, { pack }) => {
    const userId = await ctx.runQuery(internal.billing.me, {});
    if (userId === null) throw new ConvexError("Sign in to continue.");
    const who = await ctx.runQuery(internal.billing.forCheckout, { userId, pack });
    if (!who.priceId || !env.STRIPE_SECRET_KEY) throw new ConvexError("Payments aren't set up on this server yet.");
    const client = stripeComponent();
    const { customerId } = await client.getOrCreateCustomer(ctx as unknown as ComponentCtx, { userId, email: who.email ?? undefined, name: who.name || undefined });
    await ctx.runMutation(internal.billing.linkCustomer, { userId, stripeCustomerId: customerId });
    const session = await client.createCheckoutSession(ctx as unknown as ComponentCtx, {
      priceId: who.priceId,
      customerId,
      mode: "payment",
      // Stripe fills in the session's id, so the page can confirm it (see confirmCheckout).
      successUrl: `${site()}/account?checkout=done&session={CHECKOUT_SESSION_ID}#ai`,
      cancelUrl: `${site()}/account#ai`,
      metadata: { userId, pack },
      paymentIntentMetadata: { userId, pack },
    });
    if (!session.url) throw new ConvexError("Stripe didn't return a checkout page. Try again.");
    return session.url;
  },
});

/**
 * Back from Stripe's checkout: add the purchase from the checkout itself, in case Stripe's webhook
 * is late or doesn't arrive. Only a checkout of the person's own Stripe customer counts. Returns the
 * AI applications that checkout added (now, or already by the webhook), or null while it isn't paid.
 */
export const confirmCheckout = action({
  args: { session: v.string() },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, { session }): Promise<number | null> => {
    const userId: Id<"users"> | null = await ctx.runQuery(internal.billing.me, {});
    if (userId === null || !env.STRIPE_SECRET_KEY || !session.startsWith("cs_")) return null;
    const customer: string | null = await ctx.runQuery(internal.billing.customerOf, { userId });
    if (!customer) return null;
    return await addFromCheckout(ctx, session, customer);
  },
});

export const customerOf = internalQuery({
  args: { userId: v.id("users") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { userId }) => (await billingOf(ctx, userId))?.stripeCustomerId ?? null,
});

/**
 * Read a checkout from Stripe and, once it's paid, add its AI applications. Safe to repeat, and to
 * run alongside another for the same checkout: `addPurchase` adds each checkout once. With
 * `customer`, only a checkout of that customer counts. Returns what the checkout added, or null.
 * Throws when Stripe can't be reached or the price isn't one of the packs, so the webhook fails
 * and Stripe sends it again later.
 */
export async function addFromCheckout(ctx: Pick<ActionCtx, "runMutation">, sessionId: string, customer?: string): Promise<number | null> {
  const s = stripe();
  const session = await s.checkout.sessions.retrieve(sessionId, { expand: ["line_items", "payment_intent.latest_charge"] });
  const customerId = idOf(session.customer);
  if (session.mode !== "payment" || session.status !== "complete" || session.payment_status !== "paid" || !customerId) return null;
  if (customer && customerId !== customer) return null;
  const line = session.line_items?.data[0];
  const price = line?.price;
  const intent = session.payment_intent && typeof session.payment_intent === "object" ? session.payment_intent : null;
  const charge = intent?.latest_charge && typeof intent.latest_charge === "object" ? intent.latest_charge : null;
  const ours = price?.metadata?.app === APP;
  const perPack = ours ? Number(price.metadata.credits) : NaN;
  const added: number | null = await ctx.runMutation(internal.billing.addPurchase, {
    userId: session.metadata?.userId,
    stripeCustomerId: customerId,
    stripeCheckoutSessionId: session.id,
    stripePaymentIntentId: idOf(session.payment_intent) ?? undefined,
    priceId: price?.id,
    // setupStripe marks each price with its pack and size, so a retired price still counts.
    packKey: ours ? price.metadata.pack : undefined,
    creditsPerPack: Number.isFinite(perPack) && perPack > 0 ? perPack : undefined,
    quantity: line?.quantity ?? 1,
    amountCents: session.amount_total ?? 0,
    currency: session.currency ?? CURRENCY,
    receiptUrl: charge?.receipt_url ?? undefined,
    refundedCents: charge?.amount_refunded ?? 0,
  });
  return added;
}

/** The AI applications a refund of `refunded` out of `amount` takes back: all of them for a full refund. */
const owedBack = (credits: number, amount: number, refunded: number) =>
  refunded <= 0 ? 0 : refunded >= amount ? credits : Math.floor((credits * refunded) / Math.max(1, amount));

/**
 * A paid checkout: add its AI applications to the person's balance, once. Returns what it added,
 * after any refund (also when it was added before), or null when it belongs to nobody here.
 * Throws for a price that isn't one of the packs, recording nothing, so Stripe sends the webhook
 * again and it can be added once the pack is set up.
 */
export const addPurchase = internalMutation({
  args: {
    userId: v.optional(v.string()),
    stripeCustomerId: v.string(),
    stripeCheckoutSessionId: v.string(),
    stripePaymentIntentId: v.optional(v.string()),
    priceId: v.optional(v.string()),
    /** The pack the price was made for, and how many AI applications it holds, from its metadata. */
    packKey: v.optional(v.string()),
    creditsPerPack: v.optional(v.number()),
    quantity: v.number(),
    amountCents: v.number(),
    currency: v.string(),
    receiptUrl: v.optional(v.string()),
    /**
     * Already refunded when it was read: a refund can come before the purchase is added. One
     * reported since then is in `earlyRefunds`.
     */
    refundedCents: v.number(),
  },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, a) => {
    const already = await ctx.db
      .query("purchases")
      .withIndex("by_stripeCheckoutSessionId", (q) => q.eq("stripeCheckoutSessionId", a.stripeCheckoutSessionId))
      .unique();
    if (already) return already.credits - (already.creditsTakenBack ?? 0);

    const fromMetadata = a.userId ? ctx.db.normalizeId("users", a.userId) : null;
    const byCustomer = await ctx.db
      .query("billing")
      .withIndex("by_stripeCustomerId", (q) => q.eq("stripeCustomerId", a.stripeCustomerId))
      .first();
    const userId = fromMetadata ?? byCustomer?.userId;
    if (!userId) {
      console.warn(`Stripe checkout ${a.stripeCheckoutSessionId} isn't linked to anyone here; ignored.`);
      return null;
    }

    const byPrice = a.priceId
      ? await ctx.db
          .query("packs")
          .withIndex("by_stripePriceId", (q) => q.eq("stripePriceId", a.priceId))
          .unique()
      : null;
    const pack =
      byPrice ??
      (a.packKey
        ? await ctx.db
            .query("packs")
            .withIndex("by_key", (q) => q.eq("key", a.packKey!))
            .unique()
        : null);
    const perPack = a.creditsPerPack ?? pack?.credits ?? 0;
    if (!perPack)
      throw new Error(
        `Stripe price ${a.priceId} isn't one of the packs, so checkout ${a.stripeCheckoutSessionId} wasn't added. Run billing:setupStripe on this deployment, or add the price to the packs table.`,
      );
    const credits = perPack * Math.max(1, a.quantity);
    // A refund Stripe reported after the checkout was read, but before now (see takeBackRefund).
    const early = a.stripePaymentIntentId
      ? await ctx.db
          .query("earlyRefunds")
          .withIndex("by_stripePaymentIntentId", (q) => q.eq("stripePaymentIntentId", a.stripePaymentIntentId!))
          .unique()
      : null;
    if (early) await ctx.db.delete("earlyRefunds", early._id);
    const refundedCents = Math.max(a.refundedCents, early?.refundedCents ?? 0);
    const takenBack = owedBack(credits, a.amountCents, refundedCents);

    await ctx.db.insert("purchases", {
      userId,
      stripeCheckoutSessionId: a.stripeCheckoutSessionId,
      stripePaymentIntentId: a.stripePaymentIntentId,
      pack: pack?.key ?? a.packKey,
      packName: pack?.name,
      credits,
      amountCents: a.amountCents,
      currency: a.currency,
      receiptUrl: a.receiptUrl,
      ...(refundedCents > 0 && { refundedCents, creditsTakenBack: takenBack }),
      paidAt: Date.now(),
    });
    const added = credits - takenBack;
    const b = await billingOf(ctx, userId);
    if (b) {
      await ctx.db.patch("billing", b._id, {
        credits: b.credits + added,
        creditsBought: b.creditsBought + added,
        stripeCustomerId: b.stripeCustomerId ?? a.stripeCustomerId,
        updatedAt: Date.now(),
      });
    } else {
      await ctx.db.insert("billing", { ...emptyBilling(userId), credits: added, creditsBought: added, stripeCustomerId: a.stripeCustomerId });
    }
    return added;
  },
});

/**
 * A refund made in Stripe (from its dashboard): take back the AI applications it paid for, in
 * proportion for a partial refund. Those already used can't be taken back; the balance stops at 0.
 * `refundedCents` is the charge's total refunded so far, so a repeated or older event changes nothing.
 */
export const takeBackRefund = internalMutation({
  args: { stripePaymentIntentId: v.string(), amountCents: v.number(), refundedCents: v.number() },
  returns: v.null(),
  handler: async (ctx, a) => {
    const purchase = await ctx.db
      .query("purchases")
      .withIndex("by_stripePaymentIntentId", (q) => q.eq("stripePaymentIntentId", a.stripePaymentIntentId))
      .unique();
    if (!purchase) {
      // Not added yet (or not bought here): keep it, so addPurchase takes it into account if it is.
      const early = await ctx.db
        .query("earlyRefunds")
        .withIndex("by_stripePaymentIntentId", (q) => q.eq("stripePaymentIntentId", a.stripePaymentIntentId))
        .unique();
      if (!early) {
        const id = await ctx.db.insert("earlyRefunds", { ...a, updatedAt: Date.now() });
        await ctx.scheduler.runAfter(EARLY_REFUND_KEPT, internal.billing.dropEarlyRefund, { id });
      } else if (a.refundedCents > early.refundedCents) await ctx.db.patch("earlyRefunds", early._id, { ...a, updatedAt: Date.now() });
      return null;
    }
    if (a.refundedCents <= (purchase.refundedCents ?? 0)) return null;
    const owed = owedBack(purchase.credits, a.amountCents, a.refundedCents);
    const more = Math.max(0, owed - (purchase.creditsTakenBack ?? 0));
    await ctx.db.patch("purchases", purchase._id, { refundedCents: a.refundedCents, creditsTakenBack: owed });
    const b = await billingOf(ctx, purchase.userId);
    if (b && more > 0) {
      // Short of what it should take back: the rest was used, or is in a run still going. If such
      // a run fails, giveBack keeps what it would give back, up to this shortfall.
      const short = Math.max(0, more - b.credits);
      await ctx.db.patch("billing", b._id, {
        credits: Math.max(0, b.credits - more),
        creditsBought: Math.max(0, b.creditsBought - more),
        ...(short > 0 && { refundShortfall: (b.refundShortfall ?? 0) + short, refundShortfallAt: Date.now() }),
        updatedAt: Date.now(),
      });
    }
    return null;
  },
});

/**
 * How long a refund that came before its purchase is kept. The purchase reads the refund from
 * Stripe again when it's added, so this only covers the seconds in between; most of these are
 * refunds of something not bought here, which no purchase will ever take.
 */
const EARLY_REFUND_KEPT = 24 * 60 * 60 * 1000;

export const dropEarlyRefund = internalMutation({
  args: { id: v.id("earlyRefunds") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    if (await ctx.db.get("earlyRefunds", id)) await ctx.db.delete("earlyRefunds", id);
    return null;
  },
});

/* ---------------------------------------------------------------- admin */

/**
 * The admin override: unlimited AI without buying, or take it away. It's kept on the user, so it
 * needs no purchase or billing row, and whatever they've bought stays for if it's taken away.
 *
 *   npx convex run billing:setUnlimited '{"userId": "...", "unlimited": true, "note": "Owner"}'
 *
 * Find a person's userId in the dashboard's `users` or `profiles` table.
 */
export const setUnlimited = internalMutation({
  args: { userId: v.id("users"), unlimited: v.boolean(), note: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { userId, unlimited, note }) => {
    if (!(await ctx.db.get("users", userId))) throw new ConvexError("No such user.");
    await ctx.db.patch("users", userId, { unlimited: unlimited || undefined, unlimitedNote: unlimited ? note : undefined });
    return null;
  },
});

/**
 * Give someone AI applications without a payment (a goodwill credit), or take some away with a
 * negative number. The balance stops at 0. Returns the new balance. Given ones count as bought,
 * so the free AI steps open to them as they do to buyers.
 *
 *   npx convex run billing:giveCredits '{"userId": "...", "credits": 10}'
 */
export const giveCredits = internalMutation({
  args: { userId: v.id("users"), credits: v.number() },
  returns: v.number(),
  handler: async (ctx, { userId, credits }) => {
    if (!(await ctx.db.get("users", userId))) throw new ConvexError("No such user.");
    const b = await billingOf(ctx, userId);
    const now = Math.max(0, (b?.credits ?? 0) + credits);
    const bought = Math.max(0, (b?.creditsBought ?? 0) + now - (b?.credits ?? 0));
    if (b) await ctx.db.patch("billing", b._id, { credits: now, creditsBought: bought, updatedAt: Date.now() });
    else await ctx.db.insert("billing", { ...emptyBilling(userId), credits: now, creditsBought: bought });
    return now;
  },
});

export const savePack = internalMutation({
  args: {
    key: v.string(),
    name: v.string(),
    credits: v.number(),
    priceCents: v.number(),
    currency: v.string(),
    stripePriceId: v.string(),
    order: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, pack) => {
    const row = await ctx.db
      .query("packs")
      .withIndex("by_key", (q) => q.eq("key", pack.key))
      .unique();
    if (row) await ctx.db.patch("packs", row._id, { ...pack, active: true });
    else await ctx.db.insert("packs", { ...pack, active: true });
    // A pack taken out of PACKS stops being sold.
    const keys = new Set<string>(PACKS.map((p) => p.key));
    for (const other of await ctx.db.query("packs").take(50)) {
      if (!keys.has(other.key) && other.active) await ctx.db.patch("packs", other._id, { active: false });
    }
    return null;
  },
});

/**
 * Stripe's tax code for the packs: software as a service, personal use (people buying for their
 * own job search). Stripe needs one on every product when Managed Payments is on, as it is by
 * default, and uses it to work out sales tax.
 */
const TAX_CODE = "txcd_10103000";

/**
 * Make the packs in Stripe: a product per pack with its one-time price, and fill in the `packs`
 * table. Finds what an earlier run made rather than making it again. Any other price on a pack's
 * product (an old price of the pack) is archived, so it can't be bought.
 *
 *   npx convex run billing:setupStripe
 */
export const setupStripe = internalAction({
  args: {},
  returns: v.object({
    products: v.array(v.string()),
    prices: v.array(v.string()),
    archivedPrices: v.array(v.string()),
  }),
  handler: async (ctx) => {
    const s = stripe();
    const products: string[] = [];
    const prices: string[] = [];
    const archivedPrices: string[] = [];
    for (const [order, pack] of PACKS.entries()) {
      // A fixed id, so a later run finds it straight away (Stripe's product search lags).
      const id = `${APP}-${pack.key}`;
      const metadata = { app: APP, pack: pack.key };
      const fields = { name: `Resume Room ${pack.name}`, description: `${pack.credits} AI applications, bought once. They don't expire.`, tax_code: TAX_CODE };
      const existing = await s.products.retrieve(id).catch((e: unknown) => {
        if (e instanceof Stripe.errors.StripeInvalidRequestError && e.code === "resource_missing") return null;
        throw e;
      });
      const product = !existing
        ? await s.products.create({ id, ...fields, metadata })
        : existing.active &&
            existing.name === fields.name &&
            existing.description === fields.description &&
            idOf(existing.tax_code) === TAX_CODE &&
            existing.metadata?.pack === pack.key
          ? existing
          : await s.products.update(id, { ...fields, active: true, metadata });

      // The lookup key names the pack, its size, price and currency: changing any makes a new price.
      const lookup = `${APP}_${pack.key}_${pack.credits}_${pack.priceCents}_${CURRENCY}_once`;
      const found = (await s.prices.list({ lookup_keys: [lookup], active: true })).data[0];
      const price =
        found && idOf(found.product) === product.id
          ? found
          : await s.prices.create({
              product: product.id,
              currency: CURRENCY,
              unit_amount: pack.priceCents,
              lookup_key: lookup,
              transfer_lookup_key: !!found,
              nickname: `${pack.name}: ${pack.credits} AI applications`,
              metadata: { ...metadata, credits: String(pack.credits) },
            });
      if (idOf(product.default_price) !== price.id) await s.products.update(id, { default_price: price.id });
      for (const old of (await s.prices.list({ product: product.id, active: true, limit: 100 })).data) {
        if (old.id === price.id) continue;
        await s.prices.update(old.id, { active: false });
        archivedPrices.push(old.id);
      }
      products.push(product.id);
      prices.push(price.id);
      await ctx.runMutation(internal.billing.savePack, { ...pack, currency: CURRENCY, stripePriceId: price.id, order });
    }

    return { products, prices, archivedPrices };
  },
});

export type BillingRow = Doc<"billing">;
