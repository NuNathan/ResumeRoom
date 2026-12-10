import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { RUN_TIMEOUT } from "@/convex/aiPlan";
import { backend, noTarget, resume, signUp, subscribe, twoPeople, userIdOf, type Backend, type Client } from "../helpers/convex";

/*
 * Plans pay for AI. Without one, AI is refused; with one, each AI application takes a run:
 * "Let AI choose" costs one and covers the resume's next AI letter, a rewrite costs another,
 * and reading the job post is free. A failed run gives its run back. Stripe's webhook keeps
 * the plan in step with the subscription.
 */

/** A Stripe object in the fake: an id and whatever fields the code reads. */
type Fake = { id: string; status?: string; [field: string]: unknown };

/**
 * What the fake Stripe holds, by id. `whileCreating` runs while checkout makes its session, to act
 * out what happens meanwhile; `refunds` records each refund made.
 */
const stripeData = vi.hoisted(() => ({
  sessions: {} as Record<string, Fake>,
  subscriptions: {} as Record<string, Fake>,
  invoices: {} as Record<string, Fake>,
  invoicePayments: {} as Record<string, Fake>,
  refunds: [] as (Fake & { amount: number; idempotencyKey?: string })[],
  whileCreating: null as null | (() => void | Promise<void>),
  made: 0,
}));

vi.mock("stripe", async (importOriginal) => {
  const real = await importOriginal<typeof import("stripe")>();
  const found = (of: () => Record<string, Fake>) => async (id: string) => {
    if (!of()[id]) throw new Error(`No such object: ${id}`);
    return of()[id];
  };
  /** Move an object from one status to another, as Stripe refuses to from any other. */
  const move = (of: () => Record<string, Fake>, from: string[], to: string) => async (id: string) => {
    const x = of()[id];
    if (!x || !from.includes(x.status!)) throw new Error(`${id} is ${x?.status}, not ${from.join(" or ")}`);
    x.status = to;
    return x;
  };
  const refundsOf = (p: { payment_intent?: string; charge?: string }) =>
    stripeData.refunds.filter((r) => (p.payment_intent ? r.payment_intent === p.payment_intent : r.charge === p.charge));
  class Stripe extends real.default {
    constructor(...args: ConstructorParameters<typeof real.default>) {
      super(...args);
      Object.assign(this, {
        checkout: {
          sessions: {
            retrieve: found(() => stripeData.sessions),
            expire: move(() => stripeData.sessions, ["open"], "expired"),
          },
        },
        subscriptions: {
          retrieve: found(() => stripeData.subscriptions),
          // Pages of `limit`; without a status, canceled ones are left out, as Stripe does.
          list: async ({ customer, status, limit = 10, starting_after }: { customer: string; status?: string; limit?: number; starting_after?: string }) => {
            const all = Object.values(stripeData.subscriptions).filter((x) => x.customer === customer && (status === "all" || x.status !== "canceled"));
            const from = starting_after ? all.findIndex((x) => x.id === starting_after) + 1 : 0;
            return { data: all.slice(from, from + limit), has_more: from + limit < all.length };
          },
          cancel: move(() => stripeData.subscriptions, ["active", "trialing", "past_due", "unpaid", "paused", "incomplete"], "canceled"),
        },
        invoices: {
          retrieve: found(() => stripeData.invoices),
          voidInvoice: move(() => stripeData.invoices, ["open"], "void"),
        },
        invoicePayments: {
          list: async ({ invoice, status }: { invoice: string; status?: string }) => ({
            data: Object.values(stripeData.invoicePayments).filter((p) => p.invoice === invoice && (!status || p.status === status)),
          }),
        },
        refunds: {
          list: async (p: { payment_intent?: string; charge?: string }) => ({ data: refundsOf(p) }),
          create: async (p: { payment_intent?: string; charge?: string }, options?: { idempotencyKey?: string }) => {
            const again = stripeData.refunds.find((r) => options?.idempotencyKey && r.idempotencyKey === options.idempotencyKey);
            if (again) return again;
            const payment = Object.values(stripeData.invoicePayments).find((x) => {
              const of = x.payment as { payment_intent?: string; charge?: string };
              return p.payment_intent ? of.payment_intent === p.payment_intent : of.charge === p.charge;
            });
            const left = ((payment?.amount_paid as number) ?? 0) - refundsOf(p).reduce((n, r) => n + r.amount, 0);
            if (left <= 0) throw new Error("charge_already_refunded");
            const refund = { id: `re_${stripeData.refunds.length + 1}`, status: "succeeded", amount: left, ...p, idempotencyKey: options?.idempotencyKey };
            stripeData.refunds.push(refund);
            return refund;
          },
        },
      });
    }
  }
  return { ...real, default: Stripe };
});

/** The Stripe component's checkout: Alice is always customer cus_alice, and each session is new and open. */
vi.mock("@convex-dev/stripe", async (importOriginal) => {
  const real = await importOriginal<typeof import("@convex-dev/stripe")>();
  class StripeSubscriptions {
    async getOrCreateCustomer() {
      return { customerId: "cus_alice", isNew: false };
    }
    async createCheckoutSession(_ctx: unknown, args: { customerId: string }) {
      const id = `cs_${++stripeData.made}`;
      stripeData.sessions[id] = { id, customer: args.customerId, mode: "subscription", status: "open", subscription: null };
      await stripeData.whileCreating?.();
      return { sessionId: id, url: `https://checkout.stripe.test/${id}` };
    }
  }
  return { ...real, StripeSubscriptions };
});

/** A subscription in the fake Stripe, on the Starter price unless `over` says otherwise. */
function stripeSubscription(id: string, userId: string, status: string, over: Partial<Fake> = {}): Fake {
  const now = Math.floor(Date.now() / 1000);
  return {
    id,
    status,
    customer: "cus_alice",
    metadata: { userId },
    start_date: now,
    cancel_at_period_end: false,
    cancel_at: null,
    canceled_at: null,
    latest_invoice: null,
    items: { data: [{ price: { id: "price_1" }, current_period_start: now, current_period_end: now + 30 * 86_400 }] },
    ...over,
  };
}

/** A paid invoice for `subscription`, paid with one PaymentIntent. */
function paidInvoice(id: string, subscription: string, amount = 500) {
  stripeData.invoices[id] = { id, status: "paid", subscription };
  stripeData.invoicePayments[`inpay_${id}`] = { id: `inpay_${id}`, invoice: id, status: "paid", amount_paid: amount, payment: { type: "payment_intent", payment_intent: `pi_${id}` } };
  return id;
}

beforeEach(() => {
  stripeData.sessions = {};
  stripeData.subscriptions = {};
  stripeData.invoices = {};
  stripeData.invoicePayments = {};
  stripeData.refunds = [];
  stripeData.whileCreating = null;
  stripeData.made = 0;
  vi.stubEnv("GEMINI_API_KEY", "gm-test");
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const posting = { ...noTarget, company: "Acme", posting: "Build dashboards in React." };

/** Alice, signed up with no plan, and a resume for a job. Runs started stay held (fake timers). */
async function noPlan() {
  const t = backend();
  const alice = await signUp(t, "alice@example.com", "Alice");
  const id = await alice.mutation(api.resumes.create, { title: "Acme", target: posting });
  vi.useFakeTimers();
  return { t, alice, id };
}

async function onPlan(runs = 50, used = 0) {
  const { t, alice } = await twoPeople({ plan: false });
  const userId = await subscribe(t, alice, runs, used);
  const id = await alice.mutation(api.resumes.create, { title: "Acme", target: posting });
  vi.useFakeTimers();
  return { t, alice, id, userId };
}

const used = async (t: Backend, userId: Id<"users">) =>
  (await t.run((ctx) => ctx.db.query("billing").withIndex("by_userId", (q) => q.eq("userId", userId)).unique()))!.runsUsed;

/** End the resume's current run as a success, so another can start. */
async function finish(t: Backend, as: Client, id: Id<"resumes">) {
  await t.mutation(internal.ai.finish, { resumeId: id, run: (await resume(as, id)).ai!.id });
}

describe("without a plan", () => {
  test("AI answers that a plan is needed, without an error; nothing starts", async () => {
    const { alice, id } = await noPlan();
    expect(await alice.mutation(api.ai.tailor, { id })).toBe("plan");
    expect(await alice.mutation(api.ai.writeLetter, { id, notes: "" })).toBe("plan");
    expect(await alice.mutation(api.ai.readJob, { id })).toBe("plan");
    expect((await resume(alice, id)).ai).toBeUndefined();
  });

  test("the rest is free", async () => {
    const { alice, id } = await noPlan();
    await alice.mutation(api.resumes.update, { id, title: "Acme, again" });
    expect((await resume(alice, id)).title).toBe("Acme, again");
  });

  test("with the AI keys off, nothing is charged or refused: it falls back to keyword matching", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const { alice, id } = await noPlan();
    expect(await alice.mutation(api.ai.tailor, { id })).toBe("off");
  });
});

describe("on a plan", () => {
  test("Let AI choose costs one, and covers the resume's next AI letter; a rewrite costs another", async () => {
    const { t, alice, id, userId } = await onPlan();
    await alice.mutation(api.ai.tailor, { id });
    expect(await used(t, userId)).toBe(1);
    await finish(t, alice, id);

    await alice.mutation(api.ai.writeLetter, { id, notes: "" });
    expect(await used(t, userId)).toBe(1); // part of the same application
    await finish(t, alice, id);

    await alice.mutation(api.ai.writeLetter, { id, notes: "Shorter" });
    expect(await used(t, userId)).toBe(2); // a rewrite
    await finish(t, alice, id);

    await alice.mutation(api.ai.tailor, { id });
    expect(await used(t, userId)).toBe(3); // picking again
  });

  test("picks and letter together cost one, and the next letter is a rewrite", async () => {
    const { t, alice, id, userId } = await onPlan();
    await alice.mutation(api.ai.tailor, { id, letter: true });
    expect(await used(t, userId)).toBe(1);
    await finish(t, alice, id);
    await alice.mutation(api.ai.writeLetter, { id, notes: "" });
    expect(await used(t, userId)).toBe(2);
  });

  test("a letter on its own costs one", async () => {
    const { t, alice, id, userId } = await onPlan();
    await alice.mutation(api.ai.writeLetter, { id, notes: "" });
    expect(await used(t, userId)).toBe(1);
  });

  test("reading the job post is free", async () => {
    const { t, alice, userId } = await onPlan();
    const id = await alice.mutation(api.resumes.create, { title: "Link", target: { ...noTarget, url: "https://jobs.acme.com/1" } });
    expect(await alice.mutation(api.ai.readJob, { id })).toBe("started");
    expect(await used(t, userId)).toBe(0);
  });

  test("with none left, it answers that a bigger plan is needed, and nothing starts", async () => {
    const { t, alice, id, userId } = await onPlan(50, 50);
    expect(await alice.mutation(api.ai.tailor, { id })).toBe("plan");
    expect(await used(t, userId)).toBe(50);
    expect((await resume(alice, id)).ai).toBeUndefined();
  });

  test("a run refused for another reason takes nothing from the plan", async () => {
    const { t, alice, id, userId } = await onPlan();
    await alice.mutation(api.ai.tailor, { id });
    expect(await used(t, userId)).toBe(1);
    // Already working on it: refused, and not counted again.
    expect(await alice.mutation(api.ai.writeLetter, { id, notes: "Shorter" })).toMatchObject({ refused: expect.any(String) });
    expect(await used(t, userId)).toBe(1);
  });

  test("past the daily limit, nothing is taken from the plan", async () => {
    const { t, alice, id, userId } = await onPlan(100);
    for (let n = 0; n < 15; n++) {
      await alice.mutation(api.ai.tailor, { id });
      await t.mutation(internal.ai.fail, { resumeId: id, run: (await resume(alice, id)).ai!.id, error: "x" });
    }
    expect(await used(t, userId)).toBe(0); // each failed run gave its run back
    expect(await alice.mutation(api.ai.tailor, { id })).toMatchObject({ refused: expect.stringMatching(/used AI a lot today/) });
    expect(await used(t, userId)).toBe(0);
  });

  test("a run that fails gives back its run, and the letter it had included", async () => {
    const { t, alice, id, userId } = await onPlan();
    await alice.mutation(api.ai.tailor, { id });
    await finish(t, alice, id);
    expect((await t.run((ctx) => ctx.db.get("resumes", id)))!.letterIncluded).toBe(true);

    // Picking again with the letter fails: its run comes back, and so does the included letter.
    await alice.mutation(api.ai.tailor, { id, letter: true });
    expect(await used(t, userId)).toBe(2);
    await t.mutation(internal.ai.fail, { resumeId: id, run: (await resume(alice, id)).ai!.id, error: "Claude is busy." });
    expect(await used(t, userId)).toBe(1);
    expect((await t.run((ctx) => ctx.db.get("resumes", id)))!.letterIncluded).toBe(true);

    // A letter that used the included one and timed out gets it back.
    await alice.mutation(api.ai.writeLetter, { id, notes: "" });
    expect(await used(t, userId)).toBe(1);
    await t.mutation(internal.ai.expire, { resumeId: id, run: (await resume(alice, id)).ai!.id });
    expect((await t.run((ctx) => ctx.db.get("resumes", id)))!.letterIncluded).toBe(true);
    expect(await used(t, userId)).toBe(1);
  });

  test("when the picks come but the letter written with them fails, the next AI letter is still included", async () => {
    const { t, alice, id, userId } = await onPlan();
    await alice.mutation(api.ai.tailor, { id, letter: true });
    expect(await used(t, userId)).toBe(1);
    await t.mutation(internal.ai.finish, { resumeId: id, run: (await resume(alice, id)).ai!.id, letterError: "Claude is busy right now." });
    await alice.mutation(api.ai.writeLetter, { id, notes: "" });
    expect(await used(t, userId)).toBe(1);
  });

  test("a run out of time that hasn't been ended yet gives back its run when a new one replaces it", async () => {
    const { t, alice, id, userId } = await onPlan();
    await alice.mutation(api.ai.tailor, { id });
    const stuck = (await resume(alice, id)).ai!.id;
    expect(await used(t, userId)).toBe(1);
    // Past its time, before its scheduled end has run.
    vi.setSystemTime(Date.now() + RUN_TIMEOUT + 1000);
    expect(await alice.mutation(api.ai.tailor, { id })).toBe("started");
    expect(await used(t, userId)).toBe(1); // the stuck run's back, the new one's taken
    // Its scheduled end, arriving late, gives nothing back twice.
    await t.mutation(internal.ai.expire, { resumeId: id, run: stuck });
    expect(await used(t, userId)).toBe(1);
    expect((await resume(alice, id)).ai).toMatchObject({ status: "running" });
  });

  test("the account page sees the plan and what's left", async () => {
    const { alice } = await onPlan(100, 7);
    expect((await alice.query(api.account.info, {}))?.billing).toMatchObject({
      unlimited: false,
      paying: true,
      plan: { key: "test-100", name: "Test" },
      runsPerMonth: 100,
      runsUsed: 7,
      status: "active",
    });
  });
});

describe("unlimited, the admin override", () => {
  test("AI without a plan, uncounted, and not held to the daily limit", async () => {
    const { t, alice, id } = await noPlan();
    const userId = await userIdOf(alice);
    await t.mutation(internal.billing.setUnlimited, { userId, unlimited: true, note: "Owner" });
    for (let n = 0; n < 20; n++) {
      expect(await alice.mutation(api.ai.tailor, { id })).toBe("started");
      await t.mutation(internal.ai.fail, { resumeId: id, run: (await resume(alice, id)).ai!.id, error: "x" });
    }
    expect(await used(t, userId)).toBe(0);
    expect((await alice.query(api.account.info, {}))?.billing).toMatchObject({ unlimited: true });

    await t.mutation(internal.billing.setUnlimited, { userId, unlimited: false });
    expect(await alice.mutation(api.ai.tailor, { id })).toBe("plan");
  });
});

describe("Stripe's subscription, kept in step", () => {
  const sub = (userId: string | undefined, over: Partial<Parameters<typeof syncArgs>[0]> = {}) => syncArgs({ userId, ...over });
  function syncArgs(a: {
    userId?: string;
    id?: string;
    status?: "active" | "trialing" | "past_due" | "canceled" | "unpaid" | "incomplete";
    priceId?: string;
    planKey?: string;
    periodStart?: number;
    cancelAtPeriodEnd?: boolean;
    fetchedAt?: number;
  }) {
    const start = a.periodStart ?? Date.UTC(2026, 11, 1);
    return {
      userId: a.userId,
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: a.id ?? "sub_1",
      status: a.status ?? "active",
      priceId: a.priceId ?? "price_plus",
      periodStart: start,
      periodEnd: start + 31 * 86_400_000,
      cancelAtPeriodEnd: a.cancelAtPeriodEnd ?? false,
      ...(a.planKey && { planKey: a.planKey }),
      // Each read newer than the last, unless a test says otherwise.
      fetchedAt: a.fetchedAt ?? ++reads,
    };
  }
  let reads = 1000;

  async function setup() {
    const t = backend();
    const alice = await signUp(t, "alice@example.com", "Alice");
    const userId = await userIdOf(alice);
    await t.run(async (ctx) => {
      await ctx.db.insert("plans", { key: "starter", name: "Starter", runsPerMonth: 50, priceCents: 500, currency: "cad", stripePriceId: "price_starter", active: true, order: 0 });
      await ctx.db.insert("plans", { key: "plus", name: "Plus", runsPerMonth: 100, priceCents: 1000, currency: "cad", stripePriceId: "price_plus", active: true, order: 1 });
    });
    const billing = async () => (await alice.query(api.account.info, {}))?.billing;
    return { t, alice, userId, billing };
  }

  test("a new subscription makes them paying, with their tier's runs", async () => {
    const { t, userId, billing } = await setup();
    await t.mutation(internal.billing.syncSubscription, sub(userId));
    expect(await billing()).toMatchObject({ paying: true, plan: { key: "plus" }, runsPerMonth: 100, runsUsed: 0, billingDate: Date.UTC(2026, 11, 1) + 31 * 86_400_000 });
  });

  test("the count carries on within a period, starts again with the next, and follows a change of tier", async () => {
    const { t, userId, billing } = await setup();
    await t.mutation(internal.billing.syncSubscription, sub(userId));
    await t.run(async (ctx) => {
      const b = (await ctx.db.query("billing").withIndex("by_userId", (q) => q.eq("userId", userId)).unique())!;
      await ctx.db.patch("billing", b._id, { runsUsed: 30 });
    });
    // The same event again, or a change of tier mid-period: the count stays.
    await t.mutation(internal.billing.syncSubscription, sub(userId, { priceId: "price_starter" }));
    expect(await billing()).toMatchObject({ plan: { key: "starter" }, runsPerMonth: 50, runsUsed: 30 });
    // Renewed: a new period.
    await t.mutation(internal.billing.syncSubscription, sub(userId, { priceId: "price_starter", periodStart: Date.UTC(2027, 0, 1) }));
    expect(await billing()).toMatchObject({ runsUsed: 0 });
  });

  test("past due still works while Stripe retries; canceled or unpaid stops AI", async () => {
    const { t, userId, billing } = await setup();
    await t.mutation(internal.billing.syncSubscription, sub(userId, { status: "past_due" }));
    expect(await billing()).toMatchObject({ paying: true, status: "past_due" });
    await t.mutation(internal.billing.syncSubscription, sub(userId, { status: "unpaid" }));
    expect(await billing()).toMatchObject({ paying: false });
    await t.mutation(internal.billing.syncSubscription, sub(userId, { status: "canceled" }));
    expect(await billing()).toMatchObject({ paying: false, status: "canceled" });
  });

  test("a cancellation at the period's end keeps AI until then, and says so", async () => {
    const { t, userId, billing } = await setup();
    await t.mutation(internal.billing.syncSubscription, sub(userId, { cancelAtPeriodEnd: true }));
    expect(await billing()).toMatchObject({ paying: true, cancelAtPeriodEnd: true });
  });

  test("an old subscription ending doesn't stop the new one; events without a user find them by customer", async () => {
    const { t, userId, billing } = await setup();
    await t.mutation(internal.billing.syncSubscription, sub(userId, { id: "sub_new" }));
    await t.mutation(internal.billing.syncSubscription, sub(undefined, { id: "sub_old", status: "canceled" }));
    expect(await billing()).toMatchObject({ paying: true });
    await t.mutation(internal.billing.syncSubscription, sub(undefined, { id: "sub_new", status: "canceled" }));
    expect(await billing()).toMatchObject({ paying: false });
  });

  test("a subscription that belongs to no one here is ignored", async () => {
    const { t } = await setup();
    await t.mutation(internal.billing.syncSubscription, { ...sub(undefined), stripeCustomerId: "cus_stranger" });
    expect(await t.run((ctx) => ctx.db.query("billing").take(5))).toEqual([]);
  });

  test("a read older than the one kept changes nothing", async () => {
    const { t, userId, billing } = await setup();
    await t.mutation(internal.billing.syncSubscription, sub(userId, { status: "active", fetchedAt: 200 }));
    expect(await t.mutation(internal.billing.syncSubscription, sub(userId, { status: "incomplete", fetchedAt: 100 }))).toBe("ignored");
    expect(await billing()).toMatchObject({ paying: true, status: "active" });
  });

  test("reads that overlap can't undo what Stripe never undoes", async () => {
    const { t, userId, billing } = await setup();
    // Incomplete only ever comes before active.
    await t.mutation(internal.billing.syncSubscription, sub(userId, { status: "active" }));
    await t.mutation(internal.billing.syncSubscription, sub(userId, { status: "incomplete" }));
    expect(await billing()).toMatchObject({ paying: true, status: "active" });
    // A period never goes back, so an older one neither moves the billing date nor restarts the count.
    const jan = Date.UTC(2027, 0, 1);
    await t.mutation(internal.billing.syncSubscription, sub(userId, { periodStart: jan }));
    await t.run(async (ctx) => {
      const b = (await ctx.db.query("billing").withIndex("by_userId", (q) => q.eq("userId", userId)).unique())!;
      await ctx.db.patch("billing", b._id, { runsUsed: 30 });
    });
    await t.mutation(internal.billing.syncSubscription, sub(userId));
    await t.mutation(internal.billing.syncSubscription, sub(userId, { periodStart: jan }));
    expect(await billing()).toMatchObject({ runsUsed: 30, billingDate: jan + 31 * 86_400_000 });
    // A canceled subscription stays canceled.
    await t.mutation(internal.billing.syncSubscription, sub(userId, { status: "canceled", periodStart: jan }));
    await t.mutation(internal.billing.syncSubscription, sub(userId, { status: "active", periodStart: jan }));
    expect(await billing()).toMatchObject({ paying: false, status: "canceled" });
  });

  test("a second live subscription is a duplicate: the one in use stays, and the count doesn't start again", async () => {
    const { t, userId, billing } = await setup();
    await t.mutation(internal.billing.syncSubscription, sub(userId, { id: "sub_1" }));
    await t.run(async (ctx) => {
      const b = (await ctx.db.query("billing").withIndex("by_userId", (q) => q.eq("userId", userId)).unique())!;
      await ctx.db.patch("billing", b._id, { runsUsed: 30 });
    });
    expect(await t.mutation(internal.billing.syncSubscription, sub(userId, { id: "sub_2" }))).toBe("duplicate");
    // Not live, it's only ignored.
    expect(await t.mutation(internal.billing.syncSubscription, sub(userId, { id: "sub_3", status: "incomplete" }))).toBe("ignored");
    await t.mutation(internal.billing.syncSubscription, sub(userId, { id: "sub_1" }));
    expect(await billing()).toMatchObject({ paying: true, runsUsed: 30 });
    expect((await t.run((ctx) => ctx.db.query("billing").withIndex("by_userId", (q) => q.eq("userId", userId)).unique()))!.stripeSubscriptionId).toBe("sub_1");
  });

  test("a price since replaced (the tier's price changed) still gives its tier", async () => {
    const { t, userId, billing } = await setup();
    await t.mutation(internal.billing.syncSubscription, sub(userId, { priceId: "price_plus_before", planKey: "plus" }));
    expect(await billing()).toMatchObject({ paying: true, plan: { key: "plus" }, runsPerMonth: 100 });
  });

  test("when the subscription in use ends, another live one takes over", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    const { t, alice, userId, billing } = await setup();
    await t.mutation(internal.billing.linkCustomer, { userId, stripeCustomerId: "cus_1" });
    await t.mutation(internal.billing.syncSubscription, sub(userId, { id: "sub_a" }));
    const now = Math.floor(Date.now() / 1000);
    const stripeSub = (id: string, status: string) => ({
      id,
      status,
      customer: "cus_1",
      metadata: { userId },
      start_date: now,
      cancel_at_period_end: false,
      cancel_at: null,
      canceled_at: null,
      items: { data: [{ price: { id: "price_plus" }, current_period_start: now, current_period_end: now + 30 * 86_400 }] },
    });
    stripeData.subscriptions = { sub_a: stripeSub("sub_a", "canceled"), sub_b: stripeSub("sub_b", "active") };
    stripeData.sessions.cs_a = { id: "cs_a", customer: "cus_1", mode: "subscription", status: "complete", subscription: "sub_a" };
    await alice.action(api.billing.confirmCheckout, { session: "cs_a" });
    expect(await billing()).toMatchObject({ paying: true, plan: { key: "plus" }, status: "active" });
    expect((await t.run((ctx) => ctx.db.query("billing").withIndex("by_userId", (q) => q.eq("userId", userId)).unique()))!.stripeSubscriptionId).toBe("sub_b");
  });

  test("an unknown price gives no runs", async () => {
    const { t, userId, billing } = await setup();
    await t.mutation(internal.billing.syncSubscription, sub(userId, { priceId: "price_other" }));
    expect(await billing()).toMatchObject({ paying: true, plan: null, runsPerMonth: 0 });
  });
});

describe("plans and checkout", () => {
  test("plans aren't ready to buy until Stripe is set up", async () => {
    const { t, alice } = await twoPeople({ plan: false });
    await t.mutation(internal.billing.savePlan, { key: "starter", name: "Starter", runsPerMonth: 50, priceCents: 500, currency: "cad", stripePriceId: "price_1", order: 0 });
    expect(await alice.query(api.billing.plans, {})).toEqual([
      { key: "starter", name: "Starter", runsPerMonth: 50, priceCents: 500, currency: "cad", ready: false },
    ]);
    await expect(alice.action(api.billing.checkout, { plan: "starter" })).rejects.toThrow(/Payments aren't set up/);
  });

  test("someone already paying is sent to manage their plan instead", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    const { t, alice } = await twoPeople();
    await t.mutation(internal.billing.savePlan, { key: "starter", name: "Starter", runsPerMonth: 50, priceCents: 500, currency: "cad", stripePriceId: "price_1", order: 0 });
    await expect(alice.action(api.billing.checkout, { plan: "starter" })).rejects.toThrow(/already have a plan/);
  });

  describe("back from checkout, the plan starts without waiting for the webhook", () => {
    async function paidFor(session: object) {
      vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
      const { t, alice } = await twoPeople({ plan: false });
      const userId = await userIdOf(alice);
      await t.mutation(internal.billing.savePlan, { key: "starter", name: "Starter", runsPerMonth: 50, priceCents: 500, currency: "cad", stripePriceId: "price_1", order: 0 });
      await t.mutation(internal.billing.linkCustomer, { userId, stripeCustomerId: "cus_alice" });
      const now = Math.floor(Date.now() / 1000);
      stripeData.subscriptions.sub_1 = {
        id: "sub_1",
        status: "active",
        customer: "cus_alice",
        metadata: { userId },
        start_date: now,
        cancel_at_period_end: false,
        cancel_at: null,
        canceled_at: null,
        items: { data: [{ price: { id: "price_1" }, current_period_start: now, current_period_end: now + 30 * 86_400 }] },
      };
      stripeData.sessions.cs_1 = { id: "cs_1", customer: "cus_alice", mode: "subscription", status: "complete", subscription: "sub_1", ...session };
      await alice.action(api.billing.confirmCheckout, { session: "cs_1" });
      return (await alice.query(api.account.info, {}))?.billing;
    }

    test("a finished checkout of your own starts your plan", async () => {
      expect(await paidFor({})).toMatchObject({ paying: true, plan: { key: "starter" }, runsPerMonth: 50, runsUsed: 0 });
    });

    test("someone else's checkout, or one not finished, starts nothing", async () => {
      expect(await paidFor({ customer: "cus_bob" })).toMatchObject({ paying: false });
      expect(await paidFor({ status: "open" })).toMatchObject({ paying: false });
    });
  });

  describe("one plan per person", () => {
    async function readyToBuy() {
      vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
      const { t, alice } = await twoPeople({ plan: false });
      const userId = await userIdOf(alice);
      await t.mutation(internal.billing.savePlan, { key: "starter", name: "Starter", runsPerMonth: 50, priceCents: 500, currency: "cad", stripePriceId: "price_1", order: 0 });
      const row = async () => (await t.run((ctx) => ctx.db.query("billing").withIndex("by_userId", (q) => q.eq("userId", userId)).unique()))!;
      const buy = () => alice.action(api.billing.checkout, { plan: "starter" });
      const status = (id: string) => stripeData.sessions[id]?.status ?? stripeData.subscriptions[id]?.status ?? stripeData.invoices[id]?.status;
      /** Pay a checkout: it completes and starts an active subscription with a paid invoice. */
      const pay = (session: string, subscription: string) => {
        stripeData.subscriptions[subscription] = stripeSubscription(subscription, userId, "active", { latest_invoice: paidInvoice(`in_${subscription}`, subscription) });
        Object.assign(stripeData.sessions[session], { status: "complete", subscription });
      };
      return { t, alice, userId, row, buy, status, pay };
    }

    test("a new checkout stops the one before it, so only the newest can be paid", async () => {
      const { buy, status } = await readyToBuy();
      expect(await buy()).toBe("https://checkout.stripe.test/cs_1");
      expect(await buy()).toBe("https://checkout.stripe.test/cs_2");
      expect([status("cs_1"), status("cs_2")]).toEqual(["expired", "open"]);
    });

    test("two checkouts at the same moment, in two tabs: only one can be paid", async () => {
      const { buy } = await readyToBuy();
      // Neither saves its checkout until both have been made, so each checked Stripe before the other's existed.
      let made = 0;
      let bothMade!: () => void;
      const together = new Promise<void>((resolve) => (bothMade = resolve));
      stripeData.whileCreating = async () => {
        if (++made === 2) bothMade();
        await together;
      };
      await Promise.all([buy(), buy()]);
      expect(Object.values(stripeData.sessions).map((s) => s.status).sort()).toEqual(["expired", "open"]);
    });

    test("one paid in another tab while this one was being made: refused, and this one can't be paid", async () => {
      const { buy, status, pay } = await readyToBuy();
      await buy();
      stripeData.whileCreating = () => pay("cs_1", "sub_1");
      await expect(buy()).rejects.toThrow(/already have a plan/);
      expect(status("cs_2")).toBe("expired");
      expect(status("sub_1")).toBe("active");
    });

    test("an earlier checkout whose plan has since ended doesn't stop a new one", async () => {
      const { buy, status, pay } = await readyToBuy();
      await buy();
      pay("cs_1", "sub_1");
      stripeData.subscriptions.sub_1.status = "canceled";
      expect(await buy()).toBe("https://checkout.stripe.test/cs_2");
      expect(status("cs_2")).toBe("open");
    });

    test("a live plan Stripe has but the billing row hasn't heard of yet: refused, and the row catches up", async () => {
      const { buy, row, userId } = await readyToBuy();
      stripeData.subscriptions.sub_1 = stripeSubscription("sub_1", userId, "active");
      await expect(buy()).rejects.toThrow(/already have a plan/);
      expect(await row()).toMatchObject({ paying: true, stripeSubscriptionId: "sub_1" });
      expect(stripeData.sessions).toEqual({});
    });

    test("found past the first page of subscriptions", async () => {
      const { buy, userId } = await readyToBuy();
      for (let n = 0; n < 150; n++) stripeData.subscriptions[`sub_old${n}`] = stripeSubscription(`sub_old${n}`, userId, "incomplete_expired");
      stripeData.subscriptions.sub_1 = stripeSubscription("sub_1", userId, "active");
      await expect(buy()).rejects.toThrow(/already have a plan/);
    });

    test("an unpaid or paused plan, which can still come back, sends them to settle it instead", async () => {
      const { buy, userId } = await readyToBuy();
      stripeData.subscriptions.sub_1 = stripeSubscription("sub_1", userId, "unpaid");
      await expect(buy()).rejects.toThrow(/last payment didn't go through.*Manage subscription/);
      stripeData.subscriptions.sub_1.status = "paused";
      await expect(buy()).rejects.toThrow(/on hold.*Manage subscription/);
      expect(stripeData.sessions).toEqual({});
      expect(stripeData.subscriptions.sub_1.status).toBe("paused");
    });

    test("a plan whose first payment never went through is canceled and its invoice voided, and checkout goes ahead", async () => {
      const { buy, status, userId } = await readyToBuy();
      vi.spyOn(console, "warn").mockImplementation(() => {});
      stripeData.invoices.in_1 = { id: "in_1", status: "open", subscription: "sub_1" };
      stripeData.subscriptions.sub_1 = stripeSubscription("sub_1", userId, "incomplete", { latest_invoice: "in_1" });
      expect(await buy()).toBe("https://checkout.stripe.test/cs_1");
      expect([status("sub_1"), status("in_1")]).toEqual(["canceled", "void"]);
      expect(stripeData.refunds).toEqual([]);
    });

    test("a second live plan is refunded and canceled; the first stays, with its count", async () => {
      const { t, alice, userId, row, status, pay } = await readyToBuy();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      stripeData.subscriptions.sub_1 = stripeSubscription("sub_1", userId, "active");
      await t.mutation(internal.billing.linkCustomer, { userId, stripeCustomerId: "cus_alice" });
      stripeData.sessions.cs_1 = { id: "cs_1", customer: "cus_alice", mode: "subscription", status: "complete", subscription: "sub_1" };
      await alice.action(api.billing.confirmCheckout, { session: "cs_1" });
      const rowId = (await row())._id;
      await t.run((ctx) => ctx.db.patch("billing", rowId, { runsUsed: 12 }));

      // A second one is paid (a checkout from before this fix, say), and its webhook arrives.
      stripeData.sessions.cs_2 = { id: "cs_2", customer: "cus_alice", mode: "subscription", status: "open" };
      pay("cs_2", "sub_2");
      await alice.action(api.billing.confirmCheckout, { session: "cs_2" });
      expect(status("sub_2")).toBe("canceled");
      expect(stripeData.refunds).toMatchObject([{ payment_intent: "pi_in_sub_2", amount: 500, reason: "duplicate" }]);
      expect(await row()).toMatchObject({ paying: true, stripeSubscriptionId: "sub_1", runsUsed: 12 });
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/Canceled Stripe subscription sub_2.*refunded 500/));

      // Its other webhooks, arriving later, change nothing and refund nothing more.
      await alice.action(api.billing.confirmCheckout, { session: "cs_2" });
      expect(stripeData.refunds).toHaveLength(1);
    });

    test("two syncs of the duplicate at once refund it once", async () => {
      const { t, alice, userId, status, pay } = await readyToBuy();
      vi.spyOn(console, "warn").mockImplementation(() => {});
      await t.mutation(internal.billing.linkCustomer, { userId, stripeCustomerId: "cus_alice" });
      stripeData.subscriptions.sub_1 = stripeSubscription("sub_1", userId, "active");
      stripeData.sessions.cs_1 = { id: "cs_1", customer: "cus_alice", mode: "subscription", status: "complete", subscription: "sub_1" };
      await alice.action(api.billing.confirmCheckout, { session: "cs_1" });
      stripeData.sessions.cs_2 = { id: "cs_2", customer: "cus_alice", mode: "subscription", status: "open" };
      pay("cs_2", "sub_2");
      await Promise.all([alice.action(api.billing.confirmCheckout, { session: "cs_2" }), alice.action(api.billing.confirmCheckout, { session: "cs_2" })]);
      expect(status("sub_2")).toBe("canceled");
      expect(stripeData.refunds).toHaveLength(1);
    });
  });

  test("there's no portal without a Stripe customer", async () => {
    const { alice } = await twoPeople({ plan: false });
    await expect(alice.action(api.billing.portal, {})).rejects.toThrow(/don't have a subscription/);
  });
});
