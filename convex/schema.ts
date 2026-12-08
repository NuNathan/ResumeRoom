import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  achievementData,
  certificationData,
  educationData,
  experienceData,
  linkData,
  paper,
  pickedBy,
  projectData,
  resumeAddress,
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
 *          ├─ addresses                printed on resumes; each resume can choose one
 *          ├─ items ── bullets         the library; bullets are single lines under an item
 *          └─ resumes ── picks ──> items (and bullets)
 *
 * Editing an item or a bullet changes every resume that picks it.
 */
export default defineSchema({
  users: defineTable({
    /** How the account was created, to show the right settings. */
    signUpMethod: v.optional(v.union(v.literal("emailPassword"), v.literal("google"))),
  }),

  profiles: defineTable({
    ...owned,
    name: v.string(),
    headline: v.string(),
    email: v.string(),
    phone: v.string(),
    defaultAddressId: v.optional(v.id("addresses")),
    /** Resume whose picks new hand-picked resumes start from. */
    defaultResumeId: v.optional(v.id("resumes")),
  }).index("by_userId", ["userId"]),

  addresses: defineTable({
    ...owned,
    /** Only you see this, e.g. "Mom's place". */
    label: v.string(),
    /** What prints on the resume. */
    text: v.string(),
    order: v.number(),
  }).index("by_userId_and_order", ["userId", "order"]),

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
    addressId: resumeAddress,
    updatedAt: v.number(),
  }).index("by_userId_and_updatedAt", ["userId", "updatedAt"]),

  /** One row per item on a resume. */
  picks: defineTable({
    ...owned,
    resumeId: v.id("resumes"),
    itemId: v.id("items"),
    by: pickedBy,
    /** Picked bullet ids, in item order. Missing means every bullet, including ones added later. */
    bullets: v.optional(v.array(v.id("bullets"))),
    /** Why AI picked it. */
    reason: v.optional(v.string()),
  })
    .index("by_userId", ["userId"])
    .index("by_resumeId_and_itemId", ["resumeId", "itemId"])
    .index("by_itemId", ["itemId"]),
});
