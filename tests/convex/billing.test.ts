import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { backend, noTarget, resume, signUp, subscribe, twoPeople, userIdOf, type Backend, type Client } from "../helpers/convex";

/*
 * Plans pay for AI. Without one, AI is refused; with one, each AI application takes a run:
 * "Let AI choose" costs one and covers the resume's next AI letter, a rewrite costs another,
 * and reading the job post is free. A failed run gives its run back. Stripe's webhook keeps
 * the plan in step with the subscription.
 */

/** What the fake Stripe returns: checkout sessions and subscriptions, by id. */
const stripeData = vi.hoisted(() => ({ sessions: {} as Record<string, object>, subscriptions: {} as Record<string, object> }));

vi.mock("stripe", async (importOriginal) => {
  const real = await importOriginal<typeof import("stripe")>();
  const found = (of: Record<string, object>) => async (id: string) => {
    if (!of[id]) throw new Error(`No such object: ${id}`);
    return of[id];
  };
  class Stripe extends real.default {
    constructor(...args: ConstructorParameters<typeof real.default>) {
      super(...args);
      Object.assign(this, {
        checkout: { sessions: { retrieve: found(stripeData.sessions) } },
        subscriptions: { retrieve: found(stripeData.subscriptions) },
      });
    }
  }
  return { ...real, default: Stripe };
});

beforeEach(() => {
  stripeData.sessions = {};
  stripeData.subscriptions = {};
  vi.stubEnv("GEMINI_API_KEY", "gm-test");
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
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
    periodStart?: number;
    cancelAtPeriodEnd?: boolean;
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
    };
  }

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

  test("there's no portal without a Stripe customer", async () => {
    const { alice } = await twoPeople({ plan: false });
    await expect(alice.action(api.billing.portal, {})).rejects.toThrow(/don't have a subscription/);
  });
});
