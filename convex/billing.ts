import { ConvexError, v, type Infer } from "convex/values";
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
import { subscriptionStatus } from "./validators";

/*
 * Monthly plans that pay for AI, through Stripe.
 *
 *   - Without a plan, everything but AI is free. With one, each AI application takes one
 *     of the plan's runs for the month: "Let AI choose" (with or without the letter) costs 1,
 *     and covers that resume's next AI letter; a rewrite of either costs 1 more. Reading the
 *     job post costs nothing. A run that fails gives its run back.
 *   - Accounts set to `unlimited` (an admin override) use AI without a plan or a count.
 *   - Stripe is the source of truth. Its webhooks (convex/http.ts) call `syncFromStripe`,
 *     which reads the subscription fresh from Stripe and updates the person's `billing` row
 *     through `syncSubscription`. A read older than the row's is ignored.
 *
 * One-time setup, once STRIPE_SECRET_KEY is set: `npx convex run billing:setupStripe`
 * creates a product and monthly price per tier and the customer portal's settings in Stripe,
 * and fills in the `plans` table.
 */

/** The tiers. Prices are in the smallest unit of `CURRENCY`. Run setupStripe after changing them. */
export const PLANS = [
  { key: "starter", name: "Starter", runsPerMonth: 50, priceCents: 500 },
  { key: "plus", name: "Plus", runsPerMonth: 100, priceCents: 1000 },
  { key: "pro", name: "Pro", runsPerMonth: 200, priceCents: 2000 },
] as const;
export const CURRENCY = "cad";

/** Marks what setupStripe made in Stripe, so running it again finds it instead of making more. */
const APP = "resume-room";

/** Statuses in which the plan's AI can be used. Past due: Stripe is still retrying the card. */
const LIVE = new Set<SubscriptionStatus>(["active", "trialing", "past_due"]);
/** Statuses a subscription never leaves. Any other can still become live and bill the card. */
const ENDED = new Set<SubscriptionStatus>(["canceled", "incomplete_expired"]);
/** Stripe's status as it gave it: a status this code doesn't know is neither live nor ended. */
const isLive = (status: string) => LIVE.has(status as SubscriptionStatus);
const isEnded = (status: string) => ENDED.has(status as SubscriptionStatus);

type SubscriptionStatus = Infer<typeof subscriptionStatus>;
const STATUSES: SubscriptionStatus[] = ["incomplete", "incomplete_expired", "trialing", "active", "past_due", "canceled", "unpaid", "paused"];

const ALREADY = "You already have a plan. Change it with Manage subscription.";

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

/* ---------------------------------------------------------------- using AI */

/**
 * Whether the person can use AI for `runs` AI applications, changing nothing. "plan" when they
 * can't: no plan, or not enough left this month; the page then offers the plans. Zero runs still
 * needs a plan. Otherwise, whether they're unlimited (nothing is counted then).
 */
export async function canUseAi(ctx: QueryCtx | MutationCtx, userId: Id<"users">, runs: number): Promise<"plan" | { unlimited: boolean }> {
  const b = await billingOf(ctx, userId);
  if (b?.unlimited) return { unlimited: true };
  if (!b?.paying || b.runsUsed + runs > b.runsPerMonth) return "plan";
  return { unlimited: false };
}

/** Take `runs` from the person's plan, once canUseAi has said yes. Returns how many were taken. */
export async function takeRuns(ctx: MutationCtx, userId: Id<"users">, runs: number): Promise<number> {
  const b = await billingOf(ctx, userId);
  if (!b || b.unlimited || runs <= 0) return 0;
  await ctx.db.patch("billing", b._id, { runsUsed: b.runsUsed + runs, updatedAt: Date.now() });
  return runs;
}

/** Give back what a failed run took, if it was taken in the current period. */
export async function giveBack(ctx: MutationCtx, userId: Id<"users">, runs: number, startedAt: number) {
  if (runs <= 0) return;
  const b = await billingOf(ctx, userId);
  if (!b || startedAt < b.periodStart) return;
  await ctx.db.patch("billing", b._id, { runsUsed: Math.max(0, b.runsUsed - runs), updatedAt: Date.now() });
}

/** What the account page and the AI buttons show. Null without a plan or override. */
export async function billingSummary(ctx: QueryCtx, userId: Id<"users">) {
  const b = await billingOf(ctx, userId);
  if (!b) return null;
  const plan = b.planId ? await ctx.db.get("plans", b.planId) : null;
  return {
    unlimited: b.unlimited,
    paying: b.paying,
    plan: plan ? { key: plan.key, name: plan.name } : null,
    runsPerMonth: b.runsPerMonth,
    runsUsed: b.runsUsed,
    billingDate: b.billingDate,
    status: b.subscriptionStatus ?? null,
    cancelAtPeriodEnd: b.cancelAtPeriodEnd ?? false,
    /** Whether there's a Stripe customer, so "Manage subscription" has somewhere to go. */
    customer: !!b.stripeCustomerId,
  };
}

export const billingSummaryValidator = v.union(
  v.null(),
  v.object({
    unlimited: v.boolean(),
    paying: v.boolean(),
    plan: v.union(v.null(), v.object({ key: v.string(), name: v.string() })),
    runsPerMonth: v.number(),
    runsUsed: v.number(),
    billingDate: v.number(),
    status: v.union(v.null(), subscriptionStatus),
    cancelAtPeriodEnd: v.boolean(),
    customer: v.boolean(),
  }),
);

/* ---------------------------------------------------------------- plans */

/** The tiers on offer, cheapest first. `ready` is false until setupStripe has run. */
export const plans = query({
  args: {},
  returns: v.array(
    v.object({ key: v.string(), name: v.string(), runsPerMonth: v.number(), priceCents: v.number(), currency: v.string(), ready: v.boolean() }),
  ),
  handler: async (ctx) => {
    const rows = await ctx.db.query("plans").take(20);
    return rows
      .filter((p) => p.active)
      .sort((a, b) => a.order - b.order)
      .map((p) => ({
        key: p.key,
        name: p.name,
        runsPerMonth: p.runsPerMonth,
        priceCents: p.priceCents,
        currency: p.currency,
        ready: !!p.stripePriceId && !!env.STRIPE_SECRET_KEY,
      }));
  },
});

/* ---------------------------------------------------------------- checkout and portal */

/** Who's calling, for the actions below: a query passes their sign-in along. */
export const me = internalQuery({
  args: {},
  returns: v.union(v.id("users"), v.null()),
  handler: async (ctx) => await getAuthUserId(ctx),
});

export const forCheckout = internalQuery({
  args: { userId: v.id("users"), plan: v.string() },
  returns: v.object({
    priceId: v.union(v.string(), v.null()),
    paying: v.boolean(),
    email: v.union(v.string(), v.null()),
    name: v.string(),
  }),
  handler: async (ctx, { userId, plan }) => {
    const row = await ctx.db
      .query("plans")
      .withIndex("by_key", (q) => q.eq("key", plan))
      .unique();
    const b = await billingOf(ctx, userId);
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    const email = await ctx.runQuery(components.authEmail.verifiedEmails.getPrimaryEmail, { userId });
    return {
      priceId: row?.active && row.stripePriceId ? row.stripePriceId : null,
      paying: !!b?.paying,
      email: email ?? null,
      name: profile?.name ?? "",
    };
  },
});

/** Remember the person's Stripe customer, making their billing row if they have none yet. */
export const linkCustomer = internalMutation({
  args: { userId: v.id("users"), stripeCustomerId: v.string() },
  returns: v.null(),
  handler: async (ctx, { userId, stripeCustomerId }) => {
    const b = await billingOf(ctx, userId);
    if (b) {
      if (b.stripeCustomerId !== stripeCustomerId) await ctx.db.patch("billing", b._id, { stripeCustomerId, updatedAt: Date.now() });
      return null;
    }
    await ctx.db.insert("billing", { ...emptyBilling(userId), stripeCustomerId });
    return null;
  },
});

const emptyBilling = (userId: Id<"users">) => ({
  userId,
  paying: false,
  runsPerMonth: 0,
  runsUsed: 0,
  periodStart: 0,
  billingDate: 0,
  unlimited: false,
  updatedAt: Date.now(),
});

/** Start a subscription: returns the Stripe Checkout page to send the person to. */
export const checkout = action({
  args: { plan: v.string() },
  returns: v.string(),
  handler: async (ctx, { plan }) => {
    const userId = await ctx.runQuery(internal.billing.me, {});
    if (userId === null) throw new ConvexError("Sign in to continue.");
    const who = await ctx.runQuery(internal.billing.forCheckout, { userId, plan });
    if (!who.priceId || !env.STRIPE_SECRET_KEY) throw new ConvexError("Payments aren't set up on this server yet.");
    if (who.paying) throw new ConvexError(ALREADY);
    const client = stripeComponent();
    const { customerId } = await client.getOrCreateCustomer(ctx as unknown as ComponentCtx, { userId, email: who.email ?? undefined, name: who.name || undefined });
    await ctx.runMutation(internal.billing.linkCustomer, { userId, stripeCustomerId: customerId });
    // A second subscription would bill them twice. Their billing row can be behind Stripe (the
    // webhook may not have arrived), so Stripe is asked too.
    const s = stripe();
    await refuseIfSubscribed(ctx, s, customerId);
    const session = await client.createCheckoutSession(ctx as unknown as ComponentCtx, {
      priceId: who.priceId,
      customerId,
      mode: "subscription",
      // Stripe fills in the session's id, so the page can confirm it (see confirmCheckout).
      successUrl: `${site()}/account?checkout=done&session={CHECKOUT_SESSION_ID}#plan`,
      cancelUrl: `${site()}/account#plan`,
      subscriptionMetadata: { userId },
      metadata: { userId },
    });
    if (!session.url) throw new ConvexError("Stripe didn't return a checkout page. Try again.");
    // Only the newest checkout can be paid: one still open in another tab, or from an earlier try,
    // would start a second subscription. Saving is one transaction, so of two checkouts made at
    // once, the one saved second always finds the other and stops it.
    const previous: string | null = await ctx.runMutation(internal.billing.saveCheckout, { userId, sessionId: session.sessionId });
    if (previous && previous !== session.sessionId && (await stopCheckout(s, previous)) === "paid") {
      // The other one was paid while this one was being made: they have a plan now.
      await stopCheckout(s, session.sessionId);
      throw new ConvexError(ALREADY);
    }
    return session.url;
  },
});

/** Remember the person's newest checkout. Returns the one before it, for checkout to stop. */
export const saveCheckout = internalMutation({
  args: { userId: v.id("users"), sessionId: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { userId, sessionId }) => {
    const b = await billingOf(ctx, userId);
    if (!b) {
      await ctx.db.insert("billing", { ...emptyBilling(userId), checkoutSessionId: sessionId });
      return null;
    }
    await ctx.db.patch("billing", b._id, { checkoutSessionId: sessionId, updatedAt: Date.now() });
    return b.checkoutSessionId ?? null;
  },
});

/**
 * Refuse a new checkout while the customer has a subscription in Stripe that hasn't ended. A live
 * one is synced first, in case the billing row is behind. An unpaid or paused one can still come
 * back (its invoice paid, or it's resumed), so the person is sent to settle it instead. One whose
 * first payment never went through (incomplete) has charged nothing: it's dropped, so it can't be
 * paid later on top of the new one.
 */
async function refuseIfSubscribed(ctx: Pick<ActionCtx, "runMutation">, s: Stripe, customer: string) {
  const going = await subscriptionsOf(s, customer);
  const live = going.filter((x) => isLive(x.status));
  for (const x of live) await syncFromStripe(ctx, x.id);
  if (live.length) throw new ConvexError(ALREADY);
  for (const x of going) {
    if (x.status === "unpaid") throw new ConvexError("Your plan's last payment didn't go through. Pay it, or cancel the plan, with Manage subscription.");
    if (x.status !== "incomplete") throw new ConvexError("Your plan is on hold. Start it again, or cancel it, with Manage subscription.");
  }
  for (const x of going) await undoSubscription(s, x.id, "its first payment never went through and a new checkout was started");
}

/** The customer's subscriptions that haven't ended, from every page. */
async function subscriptionsOf(s: Stripe, customer: string): Promise<Stripe.Subscription[]> {
  const found: Stripe.Subscription[] = [];
  let after: string | undefined;
  for (;;) {
    // Without a status, Stripe leaves out the canceled ones.
    const page = await s.subscriptions.list({ customer, limit: 100, ...(after && { starting_after: after }) });
    found.push(...page.data.filter((x) => !isEnded(x.status)));
    after = page.data.at(-1)?.id;
    if (!page.has_more || !after) return found;
  }
}

/**
 * Make sure a checkout can't be paid any more. "paid" when it was paid first and the subscription
 * it started hasn't ended: the person has a plan now.
 */
async function stopCheckout(s: Stripe, id: string): Promise<"stopped" | "paid"> {
  let session: Stripe.Checkout.Session;
  try {
    session = await s.checkout.sessions.retrieve(id);
  } catch (e) {
    // Not in this Stripe account (made with other keys): it can't be paid here.
    if (e instanceof Stripe.errors.StripeInvalidRequestError && e.code === "resource_missing") return "stopped";
    throw e;
  }
  if (session.status === "open") {
    try {
      session = await s.checkout.sessions.expire(id);
    } catch (e) {
      // Stripe only expires an open checkout: it was paid, or expired, in the meantime.
      session = await s.checkout.sessions.retrieve(id);
      if (session.status === "open") throw e;
    }
  }
  const subscription = idOf(session.subscription);
  if (session.status !== "complete" || !subscription) return "stopped";
  return isEnded((await s.subscriptions.retrieve(subscription)).status) ? "stopped" : "paid";
}

/**
 * Back from Stripe's checkout: start the plan from the checkout itself, in case Stripe's webhook
 * is late or doesn't arrive. The webhook does the same; doing both is harmless, since each reads
 * the subscription fresh from Stripe and an older read never replaces a newer one. Only a checkout
 * of the person's own Stripe customer counts.
 */
export const confirmCheckout = action({
  args: { session: v.string() },
  returns: v.null(),
  handler: async (ctx, { session: sessionId }) => {
    const userId = await ctx.runQuery(internal.billing.me, {});
    if (userId === null || !env.STRIPE_SECRET_KEY || !sessionId.startsWith("cs_")) return null;
    const customer = await ctx.runQuery(internal.billing.customerOf, { userId });
    if (!customer) return null;
    const session = await stripe().checkout.sessions.retrieve(sessionId);
    if (idOf(session.customer) !== customer || session.mode !== "subscription" || session.status !== "complete") return null;
    const subscription = idOf(session.subscription);
    if (subscription) await syncFromStripe(ctx, subscription);
    return null;
  },
});

export const customerOf = internalQuery({
  args: { userId: v.id("users") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { userId }) => (await billingOf(ctx, userId))?.stripeCustomerId ?? null,
});

/** Stripe's customer portal, to change plan, update the card, see invoices or cancel. */
export const portal = action({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const userId = await ctx.runQuery(internal.billing.me, {});
    if (userId === null) throw new ConvexError("Sign in to continue.");
    const customer = await ctx.runQuery(internal.billing.customerOf, { userId });
    if (!customer) throw new ConvexError("You don't have a subscription to manage yet.");
    const s = stripe();
    const configuration = await portalConfiguration(s);
    const session = await s.billingPortal.sessions.create({
      customer,
      return_url: `${site()}/account#plan`,
      ...(configuration && { configuration }),
    });
    return session.url;
  },
});

/** The portal settings setupStripe made, if it has run. */
async function portalConfiguration(s: Stripe): Promise<string | undefined> {
  const list = await s.billingPortal.configurations.list({ active: true, limit: 100 });
  return list.data.find((c) => c.metadata?.app === APP)?.id;
}

/* ---------------------------------------------------------------- webhooks */

/**
 * Read a subscription from Stripe and update its person's billing row. Safe to repeat, and to run
 * alongside another sync of it: `syncSubscription` keeps the newer read. A second live
 * subscription, next to the one in use, is refunded and canceled (see undoSubscription). If this
 * ends the plan they had and another live one is left (one whose cancellation hasn't gone through),
 * that one takes over.
 *
 * It throws when Stripe can't be reached or refuses a step, so the webhook fails and Stripe sends
 * it again later.
 */
export async function syncFromStripe(ctx: Pick<ActionCtx, "runMutation">, subscriptionId: string, others = true): Promise<void> {
  const s = stripe();
  // Taken before asking, so what Stripe answers is at least this new.
  const fetchedAt = Date.now();
  const sub = await s.subscriptions.retrieve(subscriptionId);
  const item = sub.items.data[0];
  const legacy = sub as Stripe.Subscription & { current_period_start?: number; current_period_end?: number };
  const start = item?.current_period_start ?? legacy.current_period_start ?? sub.start_date;
  const end = item?.current_period_end ?? legacy.current_period_end ?? start;
  const status = STATUSES.includes(sub.status as SubscriptionStatus) ? (sub.status as SubscriptionStatus) : "incomplete";
  const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const price = item?.price;
  const result: "applied" | "ended" | "ignored" | "duplicate" = await ctx.runMutation(internal.billing.syncSubscription, {
    userId: sub.metadata?.userId,
    stripeCustomerId: customer,
    stripeSubscriptionId: sub.id,
    status,
    priceId: price?.id,
    // setupStripe marks each price with its tier, so a retired price still finds it.
    planKey: price?.metadata?.app === APP ? price.metadata.plan : undefined,
    periodStart: start * 1000,
    periodEnd: end * 1000,
    cancelAtPeriodEnd: sub.cancel_at_period_end || !!sub.cancel_at,
    canceledAt: sub.canceled_at ? sub.canceled_at * 1000 : undefined,
    fetchedAt,
  });
  if (result === "duplicate") return await undoSubscription(s, sub.id, "the person already had a plan");
  if (result !== "ended" || !others) return;
  for (const other of await subscriptionsOf(s, customer)) {
    if (other.id !== sub.id && isLive(other.status)) await syncFromStripe(ctx, other.id, false);
  }
}

/**
 * Cancel a subscription the person shouldn't have, and give back what it took: its latest invoice
 * is refunded if paid, or voided if still open, so it can't be paid later. That invoice is the one
 * that made it live (a duplicate is undone as soon as it's seen live), never an earlier month of
 * a plan the person used.
 *
 * Safe to repeat, and to run twice at once (one checkout sends several webhooks): each step looks
 * at Stripe first, and when a step fails, looks again before giving up. The refund comes before
 * the cancellation, because once it's canceled no sync comes back to it.
 */
async function undoSubscription(s: Stripe, subscriptionId: string, why: string) {
  const sub = await s.subscriptions.retrieve(subscriptionId);
  const invoiceId = idOf(sub.latest_invoice);
  let refunded = 0;
  if (invoiceId) {
    let invoice = await s.invoices.retrieve(invoiceId);
    if (invoice.status === "open") {
      try {
        invoice = await s.invoices.voidInvoice(invoiceId);
      } catch (e) {
        invoice = await s.invoices.retrieve(invoiceId);
        if (invoice.status === "open") throw e;
      }
    }
    if (invoice.status === "paid") refunded = await refundInvoice(s, invoiceId);
  }
  if (!isEnded(sub.status)) {
    try {
      await s.subscriptions.cancel(subscriptionId);
    } catch (e) {
      if (!isEnded((await s.subscriptions.retrieve(subscriptionId)).status)) throw e;
    }
  }
  console.warn(`Canceled Stripe subscription ${subscriptionId}, ${why}${refunded ? `; refunded ${refunded} (smallest unit) of its last payment` : ""}.`);
}

/** Refund what was paid on an invoice, unless it already was. Returns the amount refunded now. */
async function refundInvoice(s: Stripe, invoiceId: string): Promise<number> {
  let total = 0;
  for (const p of (await s.invoicePayments.list({ invoice: invoiceId, status: "paid", limit: 100 })).data) {
    const paymentIntent = idOf(p.payment.payment_intent);
    const charge = idOf(p.payment.charge);
    // A payment recorded outside Stripe has nothing to refund here.
    const target = paymentIntent ? { payment_intent: paymentIntent } : charge ? { charge } : null;
    const paid = p.amount_paid ?? 0;
    if (!target || paid <= 0) continue;
    const refundedSoFar = async () => {
      const refunds = await s.refunds.list({ ...target, limit: 100 });
      return refunds.data.filter((r) => r.status !== "failed" && r.status !== "canceled").reduce((n, r) => n + r.amount, 0);
    };
    const before = await refundedSoFar();
    if (before >= paid) continue;
    try {
      // The key makes a second refund of this payment, sent at the same time, the same refund.
      await s.refunds.create({ ...target, reason: "duplicate" }, { idempotencyKey: `${APP}-refund-${p.id}` });
    } catch (e) {
      if ((await refundedSoFar()) < paid) throw e;
    }
    total += paid - before;
  }
  return total;
}

/**
 * Whether a read of the subscription a row follows is older than what the row has. Syncs run side
 * by side (one checkout sends two webhooks, and the page confirms it too), and they can finish in
 * any order.
 */
function older(row: Doc<"billing">, a: { fetchedAt: number; periodStart: number; status: SubscriptionStatus }) {
  if (row.syncedAt !== undefined && a.fetchedAt < row.syncedAt) return true;
  // Reads that overlap can't be ordered by time, but some things Stripe never undoes: periods only
  // move forward, an ended subscription stays ended, and incomplete only ever comes first.
  const was = row.subscriptionStatus;
  return a.periodStart < row.periodStart || (!!was && ENDED.has(was) && a.status !== was) || (a.status === "incomplete" && !!was && was !== "incomplete");
}

/**
 * A subscription as Stripe now has it. Paying follows its status; the runs a month follow its
 * price's tier; a new period (or a new subscription) starts the count again. Returns "ignored"
 * when it changed nothing, "ended" when it took away the plan the person had, and "duplicate" when
 * it's a second live subscription next to the one in use, for syncFromStripe to undo.
 */
export const syncSubscription = internalMutation({
  args: {
    userId: v.optional(v.string()),
    stripeCustomerId: v.string(),
    stripeSubscriptionId: v.string(),
    status: subscriptionStatus,
    priceId: v.optional(v.string()),
    /** The tier the price was made for, from its metadata. */
    planKey: v.optional(v.string()),
    periodStart: v.number(),
    periodEnd: v.number(),
    cancelAtPeriodEnd: v.boolean(),
    canceledAt: v.optional(v.number()),
    /** When this was read from Stripe. */
    fetchedAt: v.number(),
  },
  returns: v.union(v.literal("applied"), v.literal("ended"), v.literal("ignored"), v.literal("duplicate")),
  handler: async (ctx, a) => {
    const fromMetadata = a.userId ? ctx.db.normalizeId("users", a.userId) : null;
    const byCustomer = await ctx.db
      .query("billing")
      .withIndex("by_stripeCustomerId", (q) => q.eq("stripeCustomerId", a.stripeCustomerId))
      .first();
    const userId = fromMetadata ?? byCustomer?.userId;
    if (!userId) {
      console.warn(`Stripe subscription ${a.stripeSubscriptionId} isn't linked to anyone here; ignored.`);
      return "ignored" as const;
    }
    const row = await billingOf(ctx, userId);
    const live = LIVE.has(a.status);
    const same = row?.stripeSubscriptionId === a.stripeSubscriptionId;
    if (row?.paying && row.stripeSubscriptionId && !same) {
      // Another subscription's news doesn't override the one in use. A second live one bills them
      // twice for one plan: the one in use stays, and this one is undone. Syncs run one at a time
      // here, so of two that arrive together, whichever lands first is kept.
      return live ? ("duplicate" as const) : ("ignored" as const);
    }
    if (row && same && older(row, a)) return "ignored" as const;

    const byPrice = a.priceId
      ? await ctx.db
          .query("plans")
          .withIndex("by_stripePriceId", (q) => q.eq("stripePriceId", a.priceId))
          .unique()
      : null;
    // A price setupStripe has since replaced (the tier's price changed) still counts as its tier.
    const plan =
      byPrice ??
      (a.planKey
        ? await ctx.db
            .query("plans")
            .withIndex("by_key", (q) => q.eq("key", a.planKey!))
            .unique()
        : null);
    if (a.priceId && !plan) console.warn(`Stripe price ${a.priceId} isn't one of the plans; no AI runs given.`);
    const fresh = !row || !same || a.periodStart > row.periodStart;
    const fields = {
      paying: live,
      planId: plan?._id,
      runsPerMonth: plan?.runsPerMonth ?? 0,
      runsUsed: fresh ? 0 : row.runsUsed,
      periodStart: a.periodStart,
      billingDate: a.periodEnd,
      stripeCustomerId: a.stripeCustomerId,
      stripeSubscriptionId: a.stripeSubscriptionId,
      subscriptionStatus: a.status,
      cancelAtPeriodEnd: a.cancelAtPeriodEnd,
      canceledAt: a.canceledAt,
      syncedAt: a.fetchedAt,
      updatedAt: Date.now(),
    };
    if (row) await ctx.db.patch("billing", row._id, fields);
    else await ctx.db.insert("billing", { ...emptyBilling(userId), ...fields });
    return row?.paying && !live ? ("ended" as const) : ("applied" as const);
  },
});

/* ---------------------------------------------------------------- admin */

/**
 * The admin override: unlimited AI without a plan, or take it away.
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
    const b = await billingOf(ctx, userId);
    const fields = { unlimited, unlimitedNote: unlimited ? note : undefined, updatedAt: Date.now() };
    if (b) await ctx.db.patch("billing", b._id, fields);
    else await ctx.db.insert("billing", { ...emptyBilling(userId), ...fields });
    return null;
  },
});

export const savePlan = internalMutation({
  args: {
    key: v.string(),
    name: v.string(),
    runsPerMonth: v.number(),
    priceCents: v.number(),
    currency: v.string(),
    stripePriceId: v.string(),
    order: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, plan) => {
    const row = await ctx.db
      .query("plans")
      .withIndex("by_key", (q) => q.eq("key", plan.key))
      .unique();
    if (row) await ctx.db.patch("plans", row._id, { ...plan, active: true });
    else await ctx.db.insert("plans", { ...plan, active: true });
    return null;
  },
});

/**
 * Make the plans in Stripe: a product per tier with its monthly price, and the customer portal's
 * settings (switch between the tiers, update the card, cancel at the end of the period). Each tier
 * is its own product because the portal only lets people switch between prices of one product
 * when their billing periods differ, and these are all monthly. Finds what an earlier run made
 * rather than making it again, moves prices off the single product an earlier version made, and
 * fills in the `plans` table.
 *
 *   npx convex run billing:setupStripe
 */
/**
 * Stripe's tax code for the plans: software as a service, personal use (people buying for their
 * own job search). Stripe needs one on every product when Managed Payments is on, as it is by
 * default, and uses it to work out sales tax.
 */
const TAX_CODE = "txcd_10103000";

export const setupStripe = internalAction({
  args: {},
  returns: v.object({ products: v.array(v.string()), prices: v.array(v.string()), portal: v.string() }),
  handler: async (ctx) => {
    const s = stripe();
    const products: Stripe.Product[] = [];
    const prices: Stripe.Price[] = [];
    for (const [order, tier] of PLANS.entries()) {
      // A fixed id, so a later run finds it straight away (Stripe's product search lags).
      const id = `${APP}-${tier.key}`;
      const fields = { name: `Resume Room ${tier.name}`, description: `${tier.runsPerMonth} AI applications a month`, tax_code: TAX_CODE };
      const existing = await s.products.retrieve(id).catch((e: unknown) => {
        if (e instanceof Stripe.errors.StripeInvalidRequestError && e.code === "resource_missing") return null;
        throw e;
      });
      const product = !existing
        ? await s.products.create({ id, ...fields, metadata: { app: APP, plan: tier.key } })
        : existing.active &&
            existing.name === fields.name &&
            existing.description === fields.description &&
            (typeof existing.tax_code === "string" ? existing.tax_code : existing.tax_code?.id) === TAX_CODE
          ? existing
          : await s.products.update(id, { ...fields, active: true });

      // The lookup key names the tier, its price and currency: changing the price makes a new one.
      const lookup = `${APP}_${tier.key}_${tier.priceCents}_${CURRENCY}_monthly`;
      const found = (await s.prices.list({ lookup_keys: [lookup], active: true })).data[0];
      const productOf = (p: Stripe.Price) => (typeof p.product === "string" ? p.product : p.product.id);
      let price = found && productOf(found) === product.id ? found : undefined;
      if (!price) {
        price = await s.prices.create({
          product: product.id,
          currency: CURRENCY,
          unit_amount: tier.priceCents,
          recurring: { interval: "month" },
          lookup_key: lookup,
          transfer_lookup_key: !!found, // take the key from a price on another product
          nickname: `${tier.name}: ${tier.runsPerMonth} AI applications a month`,
          metadata: { app: APP, plan: tier.key },
        });
        if (found) await s.prices.update(found.id, { active: false });
      }
      products.push(product);
      prices.push(price);
      await ctx.runMutation(internal.billing.savePlan, { ...tier, currency: CURRENCY, stripePriceId: price.id, order });
    }

    // Retire the single product an earlier version made for all the tiers.
    const ours = new Set(products.map((p) => p.id));
    for (const old of (await s.products.search({ query: `metadata['app']:'${APP}' AND active:'true'` })).data) {
      if (!ours.has(old.id) && !old.metadata.plan) await s.products.update(old.id, { active: false });
    }

    // Moving up charges the difference straight away and gives the bigger allowance now. Moving
    // down waits for the billing date: applied at once, it would credit the unused part of the
    // bigger plan after its runs were used.
    const switching: Stripe.BillingPortal.ConfigurationCreateParams.Features.SubscriptionUpdate = {
      enabled: true,
      default_allowed_updates: ["price"],
      proration_behavior: "always_invoice",
      schedule_at_period_end: { conditions: [{ type: "decreasing_item_amount" }] },
      products: products.map((p, i) => ({ product: p.id, prices: [prices[i].id] })),
    };
    const existingPortal = await portalConfiguration(s);
    const portal = existingPortal
      ? (await s.billingPortal.configurations.update(existingPortal, { features: { subscription_update: switching } })).id
      : (
          await s.billingPortal.configurations.create({
            business_profile: { headline: "Resume Room: your plan" },
            default_return_url: `${site()}/account#plan`,
            features: {
              customer_update: { enabled: true, allowed_updates: ["email", "address"] },
              invoice_history: { enabled: true },
              payment_method_update: { enabled: true },
              subscription_cancel: { enabled: true, mode: "at_period_end" },
              subscription_update: switching,
            },
            metadata: { app: APP },
          })
        ).id;
    return { products: products.map((p) => p.id), prices: prices.map((p) => p.id), portal };
  },
});

export type BillingRow = Doc<"billing">;
