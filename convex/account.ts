import { ConvexError, v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { internal } from "./_generated/api";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { accountEmail, cleanText, getProfile, requireUser } from "./model";
import { billingSummary } from "./billing";
import { sampleState } from "../lib/seed";
import type { ItemData } from "./validators";

/** How the signed-in user signs in, for the account page. */
export const info = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    const user = await ctx.db.get("users", userId);
    const email = await accountEmail(ctx, userId);
    // Their AI applications left, or unlimited: null for someone with neither.
    return { signUpMethod: user?.signUpMethod ?? null, email, billing: await billingSummary(ctx, userId) };
  },
});

/**
 * Create the profile on first visit. Email sign-ups pass the name they gave when they
 * signed up; Google sign-ups start with their Google name. The contact email starts as
 * the account's address.
 */
export const ensureProfile = mutation({
  args: { name: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { name }) => {
    const userId = await requireUser(ctx);
    if (await getProfile(ctx, userId)) return null;
    const email = await accountEmail(ctx, userId);
    const given = name?.trim() || (await ctx.db.get("users", userId))?.name || "";
    await ctx.db.insert("profiles", {
      userId,
      name: cleanText(given, 200),
      email: email ?? "",
      phone: "",
    });
    return null;
  },
});

/** Save the details printed at the top of every resume. */
export const saveProfile = mutation({
  args: {
    name: v.string(),
    email: v.string(),
    phone: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const profile = await getProfile(ctx, userId);
    const fields = {
      name: cleanText(args.name, 200),
      email: cleanText(args.email, 300),
      phone: cleanText(args.phone, 100),
    };
    if (profile) await ctx.db.patch("profiles", profile._id, fields);
    else await ctx.db.insert("profiles", { userId, ...fields });
    return null;
  },
});

/* ---------------------------------------------------------------- bulk */

const BATCH = 4000;

/**
 * Delete up to `budget` library documents (items, bullets, picks, resumes).
 * Returns true when nothing is left.
 */
async function clearSome(ctx: MutationCtx, userId: Id<"users">, budget: number) {
  const batches = [
    () => ctx.db.query("picks").withIndex("by_userId", (q) => q.eq("userId", userId)).take(budget),
    () => ctx.db.query("bullets").withIndex("by_userId", (q) => q.eq("userId", userId)).take(budget),
    () => ctx.db.query("items").withIndex("by_userId", (q) => q.eq("userId", userId)).take(budget),
    () => ctx.db.query("resumes").withIndex("by_userId_and_updatedAt", (q) => q.eq("userId", userId)).take(budget),
  ];
  for (const next of batches) {
    const rows = await next();
    for (const r of rows) await ctx.db.delete(r._id);
    budget -= rows.length;
    if (budget <= 0) return false;
  }
  const profile = await getProfile(ctx, userId);
  if (profile?.defaultResumeId) await ctx.db.patch("profiles", profile._id, { defaultResumeId: undefined });
  return true;
}

export const clearRest = internalMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    if (!(await clearSome(ctx, userId, BATCH))) await ctx.scheduler.runAfter(0, internal.account.clearRest, { userId });
    return null;
  },
});

/** Delete every library item and resume. Your account and details stay. */
export const clearLibrary = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    if (!(await clearSome(ctx, userId, BATCH))) await ctx.scheduler.runAfter(0, internal.account.clearRest, { userId });
    return null;
  },
});

/**
 * Replace your library and resumes with the sample ones. Your details are kept; empty
 * ones are filled from the sample.
 */
export const loadSample = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    if (!(await clearSome(ctx, userId, BATCH))) {
      throw new ConvexError("Your library is too big to replace at once. Delete it first, then load the sample.");
    }
    const sample = sampleState();

    const profile = await getProfile(ctx, userId);

    // Library. Sample ids become real ids.
    const itemIds = new Map<string, Id<"items">>();
    const bulletIds = new Map<string, Id<"bullets">>();
    for (const item of sample.items) {
      const bullets = "bullets" in item ? item.bullets : [];
      const data: Record<string, unknown> = { ...item };
      for (const key of ["id", "createdAt", "bullets"]) delete data[key];
      const itemId = await ctx.db.insert("items", { ...(data as ItemData), userId });
      itemIds.set(item.id, itemId);
      for (const [order, b] of bullets.entries())
        bulletIds.set(b.id, await ctx.db.insert("bullets", { userId, itemId, text: b.text, order }));
    }

    // Resumes.
    const resumeIds = new Map<string, Id<"resumes">>();
    for (const r of sample.resumes) {
      const resumeId = await ctx.db.insert("resumes", {
        userId,
        title: r.title,
        target: r.target,
        template: r.template,
        paper: r.paper,
        sections: r.sections,
        letter: r.letter,
        updatedAt: r.updatedAt,
      });
      resumeIds.set(r.id, resumeId);
      for (const [key, p] of Object.entries(r.picks)) {
        const itemId = itemIds.get(key);
        if (!itemId) continue;
        await ctx.db.insert("picks", {
          userId,
          resumeId,
          itemId,
          by: p.by,
          reason: p.reason,
          bullets: p.bullets?.flatMap((b) => (bulletIds.has(b) ? [bulletIds.get(b)!] : [])),
          yours: p.yours?.flatMap((b) => (bulletIds.has(b) ? [bulletIds.get(b)!] : [])),
        });
      }
    }

    const s = sample.profile;
    const fields = {
      name: profile?.name || s.name,
      email: profile?.email || s.email,
      phone: profile?.phone || s.phone,
      defaultResumeId: sample.defaultResumeId ? resumeIds.get(sample.defaultResumeId) : undefined,
    };
    if (profile) await ctx.db.patch("profiles", profile._id, fields);
    else await ctx.db.insert("profiles", { userId, ...fields });
    return null;
  },
});
