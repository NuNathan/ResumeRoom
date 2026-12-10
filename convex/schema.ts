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
  subscriptionStatus,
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
 *          ├─ billing (1:1) ──> plans  subscription, monthly AI runs, admin override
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
   * Payment: monthly Stripe plans that pay for AI. Stripe's own records (customers,
   * subscriptions, invoices, webhook events) live in the @convex-dev/stripe component's tables;
   * these hold what the app needs to decide who can use AI.
   */

  /** The tiers on offer. Edited in the dashboard; what's charged is the Stripe price. */
  plans: defineTable({
    /** A stable name for code to use: "pro". */
    key: v.string(),
    /** What people see: "Pro". */
    name: v.string(),
    /** AI runs a month on this tier. */
    runsPerMonth: v.number(),
    /** The monthly price in the smallest unit of the currency (cents), for showing. */
    priceCents: v.number(),
    /** Three-letter ISO code, lowercase as Stripe writes it: "usd". */
    currency: v.string(),
    /** The Stripe Price (price_...) a checkout for this tier uses. */
    stripePriceId: v.optional(v.string()),
    /** Whether new subscriptions can choose it. Old tiers stay for people still on them. */
    active: v.boolean(),
    /** Order on the pricing page. */
    order: v.number(),
  })
    .index("by_key", ["key"])
    .index("by_stripePriceId", ["stripePriceId"]),

  /**
   * One per person: what they pay for, how many AI runs they get a month, and how many they've
   * used since the period began. Kept off `users`, which Convex Auth reads on every request.
   */
  billing: defineTable({
    ...owned,
    /** Whether they have a subscription in good standing (Stripe says active or trialing). */
    paying: v.boolean(),
    /** Their tier. Missing for someone who hasn't subscribed. */
    planId: v.optional(v.id("plans")),
    /** AI runs allowed this period: the tier's, copied when they subscribe or change tier. */
    runsPerMonth: v.number(),
    /** AI runs used since `periodStart`. Set back to 0 when a new period starts. */
    runsUsed: v.number(),
    /** When the current period began, in ms. */
    periodStart: v.number(),
    /** The billing date: when this period ends, the card is charged and `runsUsed` starts again. */
    billingDate: v.number(),
    /** Admin override: unlimited AI runs without paying. `npx convex run billing:setUnlimited`. */
    unlimited: v.boolean(),
    /** Why `unlimited` was given, and by whom. */
    unlimitedNote: v.optional(v.string()),

    /* Stripe. Set at checkout and kept up to date by its webhooks (convex/http.ts). */
    /** The Stripe Customer (cus_...). Made once, at their first checkout, and kept after they cancel. */
    stripeCustomerId: v.optional(v.string()),
    /** The Stripe Subscription (sub_...). */
    stripeSubscriptionId: v.optional(v.string()),
    /** The subscription's status, as Stripe last reported it. */
    subscriptionStatus: v.optional(subscriptionStatus),
    /** Whether it ends at `billingDate` instead of renewing. */
    cancelAtPeriodEnd: v.optional(v.boolean()),
    /** When it was canceled, in ms. */
    canceledAt: v.optional(v.number()),
    /** When the subscription as stored here was read from Stripe, so an older read can't replace it. */
    syncedAt: v.optional(v.number()),
    /** Their newest Stripe Checkout (cs_...). A newer one stops it, so only one can be paid. */
    checkoutSessionId: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_stripeCustomerId", ["stripeCustomerId"])
    .index("by_stripeSubscriptionId", ["stripeSubscriptionId"]),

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
