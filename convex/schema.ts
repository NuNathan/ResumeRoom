import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  achievementData,
  certificationData,
  educationData,
  experienceData,
  linkData,
  hideContact,
  maxPages,
  sheetSize,
  paper,
  aiCallLog,
  aiLive,
  aiRun,
  aiStep,
  aiUsage,
  companyResearch,
  coverLetter,
  jobSummary,
  pickedBy,
  projectData,
  sections,
  skillData,
  summaryData,
  target,
  template,
  volunteeringData,
} from "./validators";

const owned = { userId: v.id("users") };

/*
 * Relational model. Resumes don't copy library data: they point at it.
 *
 *   users ─┬─ profiles (1:1)           name and contact details printed on every resume
 *          ├─ billing (1:1)            AI applications left (the unlimited override is on users)
 *          ├─ purchases                packs bought through Stripe
 *          ├─ items ── bullets         the library; bullets are single lines under an item
 *          └─ resumes ── picks ──> items (and bullets)
 *
 * Editing an item or a bullet changes every resume that picks it.
 */
export default defineSchema({
  users: defineTable({
    /** How the account was created, to show the right settings. */
    signUpMethod: v.optional(v.union(v.literal("emailPassword"), v.literal("google"))),
    /** A Google sign-up's email and name, from Google. Email sign-ups keep theirs in the email component and profile. */
    email: v.optional(v.string()),
    name: v.optional(v.string()),
    /**
     * A Google sign-up's email, lowercased, and whether Google verified it: a verified one can't
     * also start an email sign-up (see emailAccounts.ts). Updated at each Google sign-in.
     */
    emailKey: v.optional(v.string()),
    emailVerified: v.optional(v.boolean()),
    /**
     * Admin override: AI without buying or counting, and without the daily limit. Set only by
     * `npx convex run billing:setUnlimited`; nothing the person can call writes it.
     */
    unlimited: v.optional(v.boolean()),
    /** Why `unlimited` was given, and by whom. */
    unlimitedNote: v.optional(v.string()),
  }).index("by_emailKey", ["emailKey"]),

  profiles: defineTable({
    ...owned,
    name: v.string(),
    email: v.string(),
    phone: v.string(),
    /** Resume whose picks new hand-picked resumes start from. */
    defaultResumeId: v.optional(v.id("resumes")),
  }).index("by_userId", ["userId"]),

  items: defineTable(
    v.union(
      experienceData.extend(owned),
      volunteeringData.extend(owned),
      projectData.extend(owned),
      educationData.extend(owned),
      skillData.extend(owned),
      linkData.extend(owned),
      certificationData.extend(owned),
      achievementData.extend(owned),
      summaryData.extend(owned),
    ),
  ).index("by_userId", ["userId"]),

  bullets: defineTable({
    ...owned,
    itemId: v.id("items"),
    text: v.string(),
    order: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_itemId_and_order", ["itemId", "order"]),

  resumes: defineTable({
    ...owned,
    title: v.string(),
    target,
    template,
    paper,
    maxPages,
    sections,
    hideContact,
    /** Its text, spacing and margins. Missing: the style's own. */
    size: v.optional(sheetSize),
    /** Whether the page sets its size to fill its pages. Missing: it does. */
    autoFit: v.optional(v.boolean()),
    /** The cover letter's style. Missing: the resume's. */
    letterTemplate: v.optional(template),
    /** The cover letter for this application. */
    letter: v.optional(coverLetter),
    /** The job post agent's summary of the post. */
    jobSummary: v.optional(jobSummary),
    /** The company research agent's findings. */
    companyResearch: v.optional(companyResearch),
    /** The latest AI run, so its progress shows on every open tab. */
    ai: v.optional(aiRun),
    /**
     * AI picks were paid for here without a letter, so the next AI letter is part of that
     * application and costs nothing. Cleared once a letter is written.
     */
    letterIncluded: v.optional(v.boolean()),
    updatedAt: v.number(),
  }).index("by_userId_and_updatedAt", ["userId", "updatedAt"]),

  /**
   * What a running AI run has so far, one row per resume. It changes several times a second,
   * so it's kept off the resume, whose every change reloads the resume list.
   */
  aiLive: defineTable({ resumeId: v.id("resumes"), ...aiLive }).index("by_resumeId", ["resumeId"]),

  /**
   * A log of AI runs, for seeing what each one cost. One row per run, with totals kept up
   * to date as its calls are logged; the resume it ran on holds what it found.
   */
  aiRunLogs: defineTable({
    userId: v.id("users"),
    resumeId: v.id("resumes"),
    run: v.string(),
    task: v.union(v.literal("job"), v.literal("tailor"), v.literal("letter")),
    plan: v.array(aiStep),
    /** The job as it stood when the run started. */
    job: v.object({ role: v.string(), company: v.string(), url: v.optional(v.string()), pasted: v.boolean() }),
    status: v.union(v.literal("running"), v.literal("done"), v.literal("error"), v.literal("stopped")),
    error: v.optional(v.string()),
    /** Why the letter written alongside the picks didn't come. */
    letterError: v.optional(v.string()),
    startedAt: v.number(),
    endedAt: v.optional(v.number()),
    durationMs: v.optional(v.number()),
    calls: v.number(),
    ...aiUsage,
  })
    .index("by_run", ["run"])
    .index("by_userId", ["userId"])
    .index("by_resumeId", ["resumeId"]),

  /** One row per call to a model, linked to its run by `run`. */
  aiCallLogs: defineTable(aiCallLog).index("by_run", ["run"]),

  /*
   * Payment: one-time packs of AI applications, bought through Stripe Checkout. Stripe's own
   * records (customers, payments, webhook events) live in the @convex-dev/stripe component's
   * tables; these hold what the app needs to decide who can use AI.
   */

  /** The packs on sale. What's charged is the Stripe price; setupStripe fills these in. */
  packs: defineTable({
    /** A stable name for code to use: "pro". */
    key: v.string(),
    /** What people see: "Pro". */
    name: v.string(),
    /** AI applications the pack adds. */
    credits: v.number(),
    /** The price in the smallest unit of the currency (cents), for showing. */
    priceCents: v.number(),
    /** Three-letter ISO code, lowercase as Stripe writes it: "cad". */
    currency: v.string(),
    /** The one-time Stripe Price (price_...) a checkout for this pack uses. */
    stripePriceId: v.optional(v.string()),
    /** Whether it's on sale. */
    active: v.boolean(),
    /** Order on the pricing page. */
    order: v.number(),
  })
    .index("by_key", ["key"])
    .index("by_stripePriceId", ["stripePriceId"]),

  /**
   * One per person: how many AI applications they have left. Kept off `users`, which Convex Auth
   * reads on every request.
   */
  billing: defineTable({
    ...owned,
    /** AI applications left. Buying a pack adds to it; each AI application takes one. Never expires. */
    credits: v.number(),
    /**
     * Every AI application they've ever bought or been given (giveCredits), less refunds. Above 0,
     * the free AI steps (reading a job post) are open to them.
     */
    creditsBought: v.number(),
    /**
     * What refunds couldn't take back because the balance was short, and when the last one was.
     * A run started before then that fails gives back nothing, up to this (see giveBack).
     */
    refundShortfall: v.optional(v.number()),
    refundShortfallAt: v.optional(v.number()),
    /** The Stripe Customer (cus_...). Made at their first checkout and kept. */
    stripeCustomerId: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_stripeCustomerId", ["stripeCustomerId"]),

  /**
   * One per paid checkout. Its session id makes adding the credits happen once, however many times
   * Stripe's webhook and the account page report the same payment.
   */
  purchases: defineTable({
    ...owned,
    /** The Stripe Checkout Session (cs_...). */
    stripeCheckoutSessionId: v.string(),
    /** Its PaymentIntent (pi_...), which refunds point at. */
    stripePaymentIntentId: v.optional(v.string()),
    /** The pack's key, and its name then. Missing when the price wasn't one of the packs. */
    pack: v.optional(v.string()),
    packName: v.optional(v.string()),
    /** AI applications it added. */
    credits: v.number(),
    /** What was paid, in the smallest unit of `currency`, with any tax. */
    amountCents: v.number(),
    currency: v.string(),
    /** Stripe's receipt page for the payment. */
    receiptUrl: v.optional(v.string()),
    /** What has been refunded so far, in the smallest unit, and the AI applications taken back for it. */
    refundedCents: v.optional(v.number()),
    creditsTakenBack: v.optional(v.number()),
    paidAt: v.number(),
  })
    .index("by_stripeCheckoutSessionId", ["stripeCheckoutSessionId"])
    .index("by_stripePaymentIntentId", ["stripePaymentIntentId"])
    .index("by_userId", ["userId"]),

  /**
   * A refund Stripe reported before its purchase was added here, kept for addPurchase to take into
   * account, then deleted. Without it, a refund landing between the checkout being read from Stripe
   * and its purchase being added would be missed.
   * Deleted after a day if no purchase takes it.
   */
  earlyRefunds: defineTable({
    stripePaymentIntentId: v.string(),
    /** The charge's total refunded so far, and its amount, in the smallest unit. */
    refundedCents: v.number(),
    amountCents: v.number(),
    updatedAt: v.number(),
  }).index("by_stripePaymentIntentId", ["stripePaymentIntentId"]),

  /** One row per item on a resume. */
  picks: defineTable({
    ...owned,
    resumeId: v.id("resumes"),
    itemId: v.id("items"),
    by: pickedBy,
    /** Picked bullet ids, in item order. Missing means every bullet, including ones added later. */
    bullets: v.optional(v.array(v.id("bullets"))),
    /** Lines under an AI pick that you added yourself. They stay through later AI runs. */
    yours: v.optional(v.array(v.id("bullets"))),
    /** Why AI picked it. */
    reason: v.optional(v.string()),
  })
    .index("by_userId", ["userId"])
    .index("by_resumeId_and_itemId", ["resumeId", "itemId"])
    .index("by_itemId", ["itemId"]),
});
