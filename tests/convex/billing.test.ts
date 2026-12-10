import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { RUN_TIMEOUT } from "@/convex/aiPlan";
import { addCredits, backend, noTarget, resume, signUp, twoPeople, userIdOf, type Backend, type Client } from "../helpers/convex";

/*
 * AI is paid for with AI applications, bought in one-time packs. Without any, AI is refused;
 * with some, "Let AI choose" takes one and covers the resume's next AI letter, a rewrite takes
 * another, and reading the job post is free. A failed run gives its one back. A paid checkout adds
 * its pack once, however often it's reported; a refund takes back what it bought.
 */

/** A Stripe object in the fake: an id and whatever fields the code reads. */
type Fake = { id: string; [field: string]: unknown };

/** What the fake Stripe holds: checkout sessions by id, and what the component was asked for. */
const stripeData = vi.hoisted(() => ({
  sessions: {} as Record<string, Fake>,
  created: [] as Record<string, unknown>[],
  made: 0,
}));

vi.mock("stripe", async (importOriginal) => {
  const real = await importOriginal<typeof import("stripe")>();
  class Stripe extends real.default {
    constructor(...args: ConstructorParameters<typeof real.default>) {
      super(...args);
      Object.assign(this, {
        checkout: {
          sessions: {
            retrieve: async (id: string) => {
              if (!stripeData.sessions[id]) throw new Error(`No such checkout.session: ${id}`);
              return stripeData.sessions[id];
            },
          },
        },
        // Just enough for setupStripe: nothing made yet.
        products: {
          retrieve: async () => null,
          create: async (p: Fake) => ({ ...p, default_price: null }),
          update: async (id: string, p: object) => ({ id, ...p }),
        },
        prices: {
          list: async () => ({ data: [] }),
          create: async (p: { metadata: { pack: string } }) => ({ id: `price_${p.metadata.pack}`, ...p }),
          update: async () => ({}),
        },
      });
    }
  }
  return { ...real, default: Stripe };
});

/** The Stripe component: Alice is always customer cus_alice, and each checkout is new. */
vi.mock("@convex-dev/stripe", async (importOriginal) => {
  const real = await importOriginal<typeof import("@convex-dev/stripe")>();
  class StripeSubscriptions {
    async getOrCreateCustomer() {
      return { customerId: "cus_alice", isNew: false };
    }
    async createCheckoutSession(_ctx: unknown, args: Record<string, unknown>) {
      const id = `cs_${++stripeData.made}`;
      stripeData.created.push(args);
      return { sessionId: id, url: `https://checkout.stripe.test/${id}` };
    }
  }
  return { ...real, StripeSubscriptions };
});

const STARTER_PRICE = { id: "price_starter", metadata: { app: "resume-room", pack: "starter", credits: "50" } };

/** A paid checkout of the Starter pack in the fake Stripe, for `userId`, unless `over` says otherwise. */
function paidCheckout(id: string, userId: string, over: Partial<Fake> = {}): Fake {
  stripeData.sessions[id] = {
    id,
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    customer: "cus_alice",
    metadata: { userId, pack: "starter" },
    amount_total: 500,
    currency: "cad",
    payment_intent: { id: `pi_${id}`, latest_charge: { id: `ch_${id}`, receipt_url: `https://pay.stripe.test/receipts/${id}`, amount_refunded: 0 } },
    line_items: { data: [{ quantity: 1, price: STARTER_PRICE }] },
    ...over,
  };
  return stripeData.sessions[id];
}

beforeEach(() => {
  stripeData.sessions = {};
  stripeData.created = [];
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

/** Alice, signed up without buying anything, and a resume for a job. Runs started stay held (fake timers). */
async function noCredits() {
  const t = backend();
  const alice = await signUp(t, "alice@example.com", "Alice");
  const id = await alice.mutation(api.resumes.create, { title: "Acme", target: posting });
  vi.useFakeTimers();
  return { t, alice, id };
}

/** Alice with `credits` AI applications left, and a resume for a job. */
async function withCredits(credits = 50, bought = 50) {
  const { t, alice } = await twoPeople({ credits: false });
  const userId = await addCredits(t, alice, credits, bought);
  const id = await alice.mutation(api.resumes.create, { title: "Acme", target: posting });
  vi.useFakeTimers();
  return { t, alice, id, userId };
}

const left = async (t: Backend, userId: Id<"users">) =>
  (await t.run((ctx) => ctx.db.query("billing").withIndex("by_userId", (q) => q.eq("userId", userId)).unique()))?.credits ?? 0;

/** End the resume's current run as a success, so another can start. */
async function finish(t: Backend, as: Client, id: Id<"resumes">) {
  await t.mutation(internal.ai.finish, { resumeId: id, run: (await resume(as, id)).ai!.id });
}

describe("without AI applications", () => {
  test("AI answers that they need buying, without an error; nothing starts", async () => {
    const { alice, id } = await noCredits();
    expect(await alice.mutation(api.ai.tailor, { id })).toBe("buy");
    expect(await alice.mutation(api.ai.writeLetter, { id, notes: "" })).toBe("buy");
    expect(await alice.mutation(api.ai.readJob, { id })).toBe("buy");
    expect((await resume(alice, id)).ai).toBeUndefined();
  });

  test("the rest is free", async () => {
    const { alice, id } = await noCredits();
    await alice.mutation(api.resumes.update, { id, title: "Acme, again" });
    expect((await resume(alice, id)).title).toBe("Acme, again");
  });

  test("with the AI keys off, nothing is charged or refused: it falls back to keyword matching", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const { alice, id } = await noCredits();
    expect(await alice.mutation(api.ai.tailor, { id })).toBe("off");
  });
});

describe("with AI applications", () => {
  test("Let AI choose takes one, and covers the resume's next AI letter; a rewrite takes another", async () => {
    const { t, alice, id, userId } = await withCredits();
    await alice.mutation(api.ai.tailor, { id });
    expect(await left(t, userId)).toBe(49);
    await finish(t, alice, id);

    await alice.mutation(api.ai.writeLetter, { id, notes: "" });
    expect(await left(t, userId)).toBe(49); // part of the same application
    await finish(t, alice, id);

    await alice.mutation(api.ai.writeLetter, { id, notes: "Shorter" });
    expect(await left(t, userId)).toBe(48); // a rewrite
    await finish(t, alice, id);

    await alice.mutation(api.ai.tailor, { id });
    expect(await left(t, userId)).toBe(47); // picking again
  });

  test("picks and letter together take one, and the next letter is a rewrite", async () => {
    const { t, alice, id, userId } = await withCredits();
    await alice.mutation(api.ai.tailor, { id, letter: true });
    expect(await left(t, userId)).toBe(49);
    await finish(t, alice, id);
    await alice.mutation(api.ai.writeLetter, { id, notes: "" });
    expect(await left(t, userId)).toBe(48);
  });

  test("a letter on its own takes one", async () => {
    const { t, alice, id, userId } = await withCredits();
    await alice.mutation(api.ai.writeLetter, { id, notes: "" });
    expect(await left(t, userId)).toBe(49);
  });

  test("reading the job post is free, also with none left, once they've bought some", async () => {
    const { t, alice, userId } = await withCredits(0, 50);
    const id = await alice.mutation(api.resumes.create, { title: "Link", target: { ...noTarget, url: "https://jobs.acme.com/1" } });
    expect(await alice.mutation(api.ai.readJob, { id })).toBe("started");
    expect(await left(t, userId)).toBe(0);
  });

  test("the letter the last one paid for still comes after spending the last one", async () => {
    const { t, alice, id, userId } = await withCredits(1);
    await alice.mutation(api.ai.tailor, { id });
    await finish(t, alice, id);
    expect(await left(t, userId)).toBe(0);
    expect(await alice.mutation(api.ai.writeLetter, { id, notes: "" })).toBe("started");
    await finish(t, alice, id);
    expect(await alice.mutation(api.ai.writeLetter, { id, notes: "Shorter" })).toBe("buy");
  });

  test("with none left, it answers that more are needed, and nothing starts", async () => {
    const { t, alice, id, userId } = await withCredits(0);
    expect(await alice.mutation(api.ai.tailor, { id })).toBe("buy");
    expect(await left(t, userId)).toBe(0);
    expect((await resume(alice, id)).ai).toBeUndefined();
  });

  test("a run refused for another reason takes nothing", async () => {
    const { t, alice, id, userId } = await withCredits();
    await alice.mutation(api.ai.tailor, { id });
    expect(await left(t, userId)).toBe(49);
    // Already working on it: refused, and not counted again.
    expect(await alice.mutation(api.ai.writeLetter, { id, notes: "Shorter" })).toMatchObject({ refused: expect.any(String) });
    expect(await left(t, userId)).toBe(49);
  });

  test("past the daily limit, nothing is taken", async () => {
    const { t, alice, id, userId } = await withCredits(100);
    for (let n = 0; n < 15; n++) {
      await alice.mutation(api.ai.tailor, { id });
      await t.mutation(internal.ai.fail, { resumeId: id, run: (await resume(alice, id)).ai!.id, error: "x" });
    }
    expect(await left(t, userId)).toBe(100); // each failed run gave its one back
    expect(await alice.mutation(api.ai.tailor, { id })).toMatchObject({ refused: expect.stringMatching(/used AI a lot today/) });
    expect(await left(t, userId)).toBe(100);
  });

  test("a run that fails gives back its one, and the letter it had included", async () => {
    const { t, alice, id, userId } = await withCredits();
    await alice.mutation(api.ai.tailor, { id });
    await finish(t, alice, id);
    expect((await t.run((ctx) => ctx.db.get("resumes", id)))!.letterIncluded).toBe(true);

    // Picking again with the letter fails: its one comes back, and so does the included letter.
    await alice.mutation(api.ai.tailor, { id, letter: true });
    expect(await left(t, userId)).toBe(48);
    await t.mutation(internal.ai.fail, { resumeId: id, run: (await resume(alice, id)).ai!.id, error: "Claude is busy." });
    expect(await left(t, userId)).toBe(49);
    expect((await t.run((ctx) => ctx.db.get("resumes", id)))!.letterIncluded).toBe(true);

    // A letter that used the included one and timed out gets it back.
    await alice.mutation(api.ai.writeLetter, { id, notes: "" });
    expect(await left(t, userId)).toBe(49);
    await t.mutation(internal.ai.expire, { resumeId: id, run: (await resume(alice, id)).ai!.id });
    expect((await t.run((ctx) => ctx.db.get("resumes", id)))!.letterIncluded).toBe(true);
    expect(await left(t, userId)).toBe(49);
  });

  test("when the picks come but the letter written with them fails, the next AI letter is still included", async () => {
    const { t, alice, id, userId } = await withCredits();
    await alice.mutation(api.ai.tailor, { id, letter: true });
    expect(await left(t, userId)).toBe(49);
    await t.mutation(internal.ai.finish, { resumeId: id, run: (await resume(alice, id)).ai!.id, letterError: "Claude is busy right now." });
    await alice.mutation(api.ai.writeLetter, { id, notes: "" });
    expect(await left(t, userId)).toBe(49);
  });

  test("a run out of time that hasn't been ended yet gives back its one when a new one replaces it", async () => {
    const { t, alice, id, userId } = await withCredits();
    await alice.mutation(api.ai.tailor, { id });
    const stuck = (await resume(alice, id)).ai!.id;
    expect(await left(t, userId)).toBe(49);
    // Past its time, before its scheduled end has run.
    vi.setSystemTime(Date.now() + RUN_TIMEOUT + 1000);
    expect(await alice.mutation(api.ai.tailor, { id })).toBe("started");
    expect(await left(t, userId)).toBe(49); // the stuck run's back, the new one's taken
    // Its scheduled end, arriving late, gives nothing back twice.
    await t.mutation(internal.ai.expire, { resumeId: id, run: stuck });
    expect(await left(t, userId)).toBe(49);
    expect((await resume(alice, id)).ai).toMatchObject({ status: "running" });
  });

  test("the account page sees what's left", async () => {
    const { alice } = await withCredits(93, 100);
    expect((await alice.query(api.account.info, {}))?.billing).toEqual({ unlimited: false, credits: 93, creditsBought: 100 });
  });
});

describe("the admin overrides", () => {
  test("unlimited: AI without buying, uncounted, and not held to the daily limit", async () => {
    const { t, alice, id } = await noCredits();
    const userId = await userIdOf(alice);
    await t.mutation(internal.billing.setUnlimited, { userId, unlimited: true, note: "Owner" });
    for (let n = 0; n < 20; n++) {
      expect(await alice.mutation(api.ai.tailor, { id })).toBe("started");
      await t.mutation(internal.ai.fail, { resumeId: id, run: (await resume(alice, id)).ai!.id, error: "x" });
    }
    expect(await left(t, userId)).toBe(0);
    expect((await alice.query(api.account.info, {}))?.billing).toEqual({ unlimited: true, credits: 0, creditsBought: 0 });
    // It's on the user: nothing was bought, and no billing row was needed.
    expect(await t.run((ctx) => ctx.db.query("billing").collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.get("users", userId))).toMatchObject({ unlimited: true, unlimitedNote: "Owner" });

    await t.mutation(internal.billing.setUnlimited, { userId, unlimited: false });
    expect(await alice.mutation(api.ai.tailor, { id })).toBe("buy");
    expect((await alice.query(api.account.info, {}))?.billing).toBeNull();
  });

  test("unlimited leaves what they bought alone, for if it's taken away", async () => {
    const { t, alice, id, userId } = await withCredits(5);
    await t.mutation(internal.billing.setUnlimited, { userId, unlimited: true });
    await alice.mutation(api.ai.tailor, { id });
    expect(await left(t, userId)).toBe(5);
    expect((await alice.query(api.account.info, {}))?.billing).toEqual({ unlimited: true, credits: 5, creditsBought: 50 });
    await t.mutation(internal.billing.setUnlimited, { userId, unlimited: false });
    expect((await alice.query(api.account.info, {}))?.billing).toEqual({ unlimited: false, credits: 5, creditsBought: 50 });
  });

  test("giveCredits adds AI applications without a payment, and takes them away down to 0", async () => {
    const { t, alice } = await noCredits();
    const userId = await userIdOf(alice);
    expect(await t.mutation(internal.billing.giveCredits, { userId, credits: 10 })).toBe(10);
    expect((await alice.query(api.account.info, {}))?.billing).toMatchObject({ credits: 10, creditsBought: 10 });
    expect(await t.mutation(internal.billing.giveCredits, { userId, credits: -25 })).toBe(0);
    expect((await alice.query(api.account.info, {}))?.billing).toMatchObject({ credits: 0, creditsBought: 0 });
  });

  test("given ones open the free steps too, while some are left", async () => {
    const { t, alice, id } = await noCredits();
    const userId = await userIdOf(alice);
    await t.mutation(internal.billing.giveCredits, { userId, credits: 10 });
    const link = await alice.mutation(api.resumes.create, { title: "Link", target: { ...noTarget, url: "https://jobs.acme.com/1" } });
    expect(await alice.mutation(api.ai.readJob, { id: link })).toBe("started");
    expect(await left(t, userId)).toBe(10);
    await finish(t, alice, link);

    // The letter "Let AI choose" paid for, written once that took the last one.
    await t.mutation(internal.billing.giveCredits, { userId, credits: -9 });
    expect(await left(t, userId)).toBe(1);
    await alice.mutation(api.ai.tailor, { id });
    await finish(t, alice, id);
    expect(await left(t, userId)).toBe(0);
    expect(await alice.mutation(api.ai.writeLetter, { id, notes: "" })).toBe("started");
  });
});

describe("packs and checkout", () => {
  const starter = { key: "starter", name: "Starter", credits: 50, priceCents: 500, currency: "cad", stripePriceId: "price_starter", order: 0 };

  test("packs aren't ready to buy until Stripe is set up", async () => {
    const { t, alice } = await twoPeople({ credits: false });
    await t.mutation(internal.billing.savePack, starter);
    expect(await alice.query(api.billing.packs, {})).toEqual([{ key: "starter", name: "Starter", credits: 50, priceCents: 500, currency: "cad", ready: false }]);
    await expect(alice.action(api.billing.checkout, { pack: "starter" })).rejects.toThrow(/Payments aren't set up/);
  });

  test("a pack taken off sale isn't listed", async () => {
    const { t, alice } = await twoPeople({ credits: false });
    await t.run((ctx) => ctx.db.insert("packs", { ...starter, key: "old", active: true }));
    await t.mutation(internal.billing.savePack, starter);
    expect((await alice.query(api.billing.packs, {})).map((p) => p.key)).toEqual(["starter"]);
  });

  test("checkout is a one-time payment for the pack's price, open to people who still have some", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    const { t, alice } = await twoPeople();
    const userId = await userIdOf(alice);
    await t.mutation(internal.billing.savePack, starter);
    expect(await alice.action(api.billing.checkout, { pack: "starter" })).toBe("https://checkout.stripe.test/cs_1");
    expect(await alice.action(api.billing.checkout, { pack: "starter" })).toBe("https://checkout.stripe.test/cs_2");
    expect(stripeData.created[0]).toMatchObject({ mode: "payment", priceId: "price_starter", customerId: "cus_alice", metadata: { userId, pack: "starter" } });
    await expect(alice.action(api.billing.checkout, { pack: "nope" })).rejects.toThrow(/Payments aren't set up/);
  });

  describe("a paid checkout", () => {
    async function setup() {
      vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
      const { t, alice, bob } = await twoPeople({ credits: false });
      const userId = await userIdOf(alice);
      await t.mutation(internal.billing.savePack, starter);
      await t.mutation(internal.billing.linkCustomer, { userId, stripeCustomerId: "cus_alice" });
      const billing = async () => (await alice.query(api.account.info, {}))?.billing;
      return { t, alice, bob, userId, billing };
    }

    test("back from checkout, it's added without waiting for the webhook, with its receipt", async () => {
      const { alice, userId, billing } = await setup();
      paidCheckout("cs_1", userId);
      expect(await alice.action(api.billing.confirmCheckout, { session: "cs_1" })).toBe(50);
      expect(await billing()).toEqual({ unlimited: false, credits: 50, creditsBought: 50 });
      expect(await alice.query(api.billing.purchases, {})).toEqual([
        expect.objectContaining({ packName: "Starter", credits: 50, amountCents: 500, currency: "cad", receiptUrl: "https://pay.stripe.test/receipts/cs_1", refunded: null }),
      ]);
    });

    test("is added once, however often it's reported, even at the same time", async () => {
      const { alice, userId, billing } = await setup();
      paidCheckout("cs_1", userId);
      await Promise.all([alice.action(api.billing.confirmCheckout, { session: "cs_1" }), alice.action(api.billing.confirmCheckout, { session: "cs_1" })]);
      // Reported again later (the webhook), it says what it added, and adds nothing.
      expect(await alice.action(api.billing.confirmCheckout, { session: "cs_1" })).toBe(50);
      expect(await billing()).toMatchObject({ credits: 50 });
      expect(await alice.query(api.billing.purchases, {})).toHaveLength(1);
    });

    test("packs add up", async () => {
      const { alice, userId, billing } = await setup();
      paidCheckout("cs_1", userId);
      paidCheckout("cs_2", userId, {
        amount_total: 2000,
        line_items: { data: [{ quantity: 1, price: { id: "price_pro", metadata: { app: "resume-room", pack: "pro", credits: "200" } } }] },
      });
      await alice.action(api.billing.confirmCheckout, { session: "cs_1" });
      await alice.action(api.billing.confirmCheckout, { session: "cs_2" });
      expect(await billing()).toMatchObject({ credits: 250, creditsBought: 250 });
      expect((await alice.query(api.billing.purchases, {})).map((p) => p.credits)).toEqual([200, 50]);
    });

    test("someone else's checkout, one not paid yet, or one that isn't a payment adds nothing", async () => {
      const { alice, userId, billing } = await setup();
      paidCheckout("cs_bob", userId, { customer: "cus_bob" });
      paidCheckout("cs_open", userId, { status: "open", payment_status: "unpaid" });
      paidCheckout("cs_bank", userId, { payment_status: "unpaid" });
      paidCheckout("cs_setup", userId, { mode: "setup" });
      for (const session of ["cs_bob", "cs_open", "cs_bank", "cs_setup", "not-a-session"])
        expect(await alice.action(api.billing.confirmCheckout, { session })).toBeNull();
      expect(await billing()).toMatchObject({ credits: 0 });
    });

    test("an old price of a pack still adds the size it was sold with", async () => {
      const { alice, userId, billing } = await setup();
      paidCheckout("cs_1", userId, { line_items: { data: [{ quantity: 1, price: { id: "price_old", metadata: { app: "resume-room", pack: "starter", credits: "40" } } }] } });
      await alice.action(api.billing.confirmCheckout, { session: "cs_1" });
      expect(await billing()).toMatchObject({ credits: 40 });
    });

    test("a price that isn't one of the packs fails without recording it, so it's added once the pack is set up", async () => {
      const { t, alice, userId, billing } = await setup();
      paidCheckout("cs_1", userId, { line_items: { data: [{ quantity: 1, price: { id: "price_other", metadata: {} } }] } });
      await expect(alice.action(api.billing.confirmCheckout, { session: "cs_1" })).rejects.toThrow(/price_other isn't one of the packs/);
      expect(await billing()).toMatchObject({ credits: 0 });
      expect(await alice.query(api.billing.purchases, {})).toEqual([]);
      // The pack set up for that price: Stripe's next try adds it.
      await t.mutation(internal.billing.savePack, { ...starter, key: "other", stripePriceId: "price_other" });
      expect(await alice.action(api.billing.confirmCheckout, { session: "cs_1" })).toBe(50);
      expect(await billing()).toMatchObject({ credits: 50 });
    });

    test("purchases are private", async () => {
      const { alice, bob, userId } = await setup();
      paidCheckout("cs_1", userId);
      await alice.action(api.billing.confirmCheckout, { session: "cs_1" });
      expect(await bob.query(api.billing.purchases, {})).toEqual([]);
    });

    describe("refunded in Stripe", () => {
      const refund = (t: Backend, refundedCents: number, amountCents = 500) =>
        t.mutation(internal.billing.takeBackRefund, { stripePaymentIntentId: "pi_cs_1", amountCents, refundedCents });

      async function bought() {
        const s = await setup();
        paidCheckout("cs_1", s.userId);
        await s.alice.action(api.billing.confirmCheckout, { session: "cs_1" });
        return s;
      }

      test("a full refund takes back what it bought", async () => {
        const { t, alice, billing } = await bought();
        await refund(t, 500);
        expect(await billing()).toMatchObject({ credits: 0, creditsBought: 0 });
        expect((await alice.query(api.billing.purchases, {}))[0]).toMatchObject({ credits: 0, refunded: "full" });
      });

      test("a partial refund takes back its share, and the same news twice changes nothing more", async () => {
        const { t, alice, billing } = await bought();
        await refund(t, 250);
        expect(await billing()).toMatchObject({ credits: 25 });
        expect((await alice.query(api.billing.purchases, {}))[0]).toMatchObject({ credits: 25, refunded: "partial" });
        await refund(t, 250);
        expect(await billing()).toMatchObject({ credits: 25 });
        // The rest refunded later: the rest taken back.
        await refund(t, 500);
        expect(await billing()).toMatchObject({ credits: 0 });
      });

      test("what's been used can't be taken back: the balance stops at 0", async () => {
        const { t, userId, billing } = await bought();
        await t.run(async (ctx) => {
          const b = (await ctx.db.query("billing").withIndex("by_userId", (q) => q.eq("userId", userId)).unique())!;
          await ctx.db.patch("billing", b._id, { credits: 10 });
        });
        await refund(t, 500);
        expect(await billing()).toMatchObject({ credits: 0 });
      });

      test("refunded before it was added, it adds only what wasn't refunded", async () => {
        const { alice, userId, billing } = await setup();
        paidCheckout("cs_1", userId, { payment_intent: { id: "pi_cs_1", latest_charge: { id: "ch_1", receipt_url: null, amount_refunded: 500 } } });
        // It says what it added: nothing.
        expect(await alice.action(api.billing.confirmCheckout, { session: "cs_1" })).toBe(0);
        expect(await alice.action(api.billing.confirmCheckout, { session: "cs_1" })).toBe(0);
        expect(await billing()).toMatchObject({ credits: 0, creditsBought: 0 });
      });

      test("half refunded before it was added, it says it added half", async () => {
        const { alice, userId, billing } = await setup();
        paidCheckout("cs_1", userId, { payment_intent: { id: "pi_cs_1", latest_charge: { id: "ch_1", receipt_url: null, amount_refunded: 250 } } });
        expect(await alice.action(api.billing.confirmCheckout, { session: "cs_1" })).toBe(25);
        expect(await billing()).toMatchObject({ credits: 25 });
      });

      test("refunded after the checkout was read but before it was added, it adds only what wasn't refunded", async () => {
        const { t, alice, userId, billing } = await setup();
        paidCheckout("cs_1", userId);
        // Stripe's refund lands between reading the checkout (nothing refunded) and adding it.
        await refund(t, 500);
        await alice.action(api.billing.confirmCheckout, { session: "cs_1" });
        expect(await billing()).toMatchObject({ credits: 0, creditsBought: 0 });
        expect((await alice.query(api.billing.purchases, {}))[0].refunded).toBe("full");
        expect(await t.run((ctx) => ctx.db.query("earlyRefunds").collect())).toEqual([]);
        // The same refund reported again changes nothing.
        await refund(t, 500);
        expect(await billing()).toMatchObject({ credits: 0 });
      });

      test("a run going when the refund came gives nothing back if it fails; one started after does", async () => {
        const { t, alice, userId, billing } = await bought();
        await t.run(async (ctx) => {
          const b = (await ctx.db.query("billing").withIndex("by_userId", (q) => q.eq("userId", userId)).unique())!;
          await ctx.db.patch("billing", b._id, { credits: 1 });
        });
        const id = await alice.mutation(api.resumes.create, { title: "Acme", target: posting });
        vi.useFakeTimers();
        await alice.mutation(api.ai.tailor, { id }); // takes the last one
        await refund(t, 500); // finds 0 left of the 50 it should take back
        await t.mutation(internal.ai.fail, { resumeId: id, run: (await resume(alice, id)).ai!.id, error: "x" });
        expect(await billing()).toMatchObject({ credits: 0, creditsBought: 0 });

        // Given more later, a run started then gets its one back as usual.
        vi.setSystemTime(Date.now() + 1000);
        await t.mutation(internal.billing.giveCredits, { userId, credits: 5 });
        await alice.mutation(api.ai.tailor, { id });
        expect(await billing()).toMatchObject({ credits: 4 });
        await t.mutation(internal.ai.fail, { resumeId: id, run: (await resume(alice, id)).ai!.id, error: "x" });
        expect(await billing()).toMatchObject({ credits: 5 });
      });

      test("a refund of something not bought here is ignored, and forgotten after a day", async () => {
        const { t, billing } = await setup();
        vi.useFakeTimers();
        await refund(t, 500);
        expect(await billing()).toMatchObject({ credits: 0 });
        const early = () => t.run((ctx) => ctx.db.query("earlyRefunds").collect());
        expect(await early()).toHaveLength(1);
        await t.finishAllScheduledFunctions(vi.runAllTimers);
        expect(await early()).toEqual([]);
      });
    });
  });
});

describe("setting up Stripe", () => {
  test("makes each pack in Stripe and puts it on sale", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    const { t, alice } = await twoPeople({ credits: false });
    const result = await t.action(internal.billing.setupStripe, {});
    expect(result).toEqual({
      products: ["resume-room-starter", "resume-room-plus", "resume-room-pro"],
      prices: ["price_starter", "price_plus", "price_pro"],
      archivedPrices: [],
    });
    expect(await alice.query(api.billing.packs, {})).toEqual([
      { key: "starter", name: "Starter", credits: 50, priceCents: 500, currency: "cad", ready: true },
      { key: "plus", name: "Plus", credits: 100, priceCents: 1000, currency: "cad", ready: true },
      { key: "pro", name: "Pro", credits: 200, priceCents: 2000, currency: "cad", ready: true },
    ]);
  });
});
