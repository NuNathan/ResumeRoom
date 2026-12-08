import { ConvexError, v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { components, internal } from "./_generated/api";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { LIMITS, cleanText, getOwned, getProfile, requireUser } from "./model";
import { sampleState } from "../lib/seed";
import type { ItemData } from "./validators";

/** How the signed-in user signs in, for the account page. */
export const info = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    const user = await ctx.db.get("users", userId);
    const email = await ctx.runQuery(components.authEmail.verifiedEmails.getPrimaryEmail, { userId });
    return { signUpMethod: user?.signUpMethod ?? null, email };
  },
});

/**
 * Create the profile on first visit. Email sign-ups pass the name they gave when they
 * signed up; the contact email starts as the address they verified.
 */
export const ensureProfile = mutation({
  args: { name: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { name }) => {
    const userId = await requireUser(ctx);
    if (await getProfile(ctx, userId)) return null;
    const email = await ctx.runQuery(components.authEmail.verifiedEmails.getPrimaryEmail, { userId });
    await ctx.db.insert("profiles", {
      userId,
      name: cleanText(name?.trim() ?? "", 200),
      headline: "",
      email: email ?? "",
      phone: "",
    });
    return null;
  },
});

/**
 * Save the details printed at the top of every resume. `addresses` is the full list in
 * order: entries with an id update that address, null ids are new, and left-out
 * addresses are deleted (resumes that used one fall back to the default).
 */
export const saveProfile = mutation({
  args: {
    name: v.string(),
    headline: v.string(),
    email: v.string(),
    phone: v.string(),
    addresses: v.array(
      v.object({ id: v.union(v.id("addresses"), v.null()), label: v.string(), text: v.string(), isDefault: v.boolean() }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    if (args.addresses.length > LIMITS.addresses) throw new ConvexError(`Keep it to ${LIMITS.addresses} addresses.`);
    const profile = await getProfile(ctx, userId);

    const existing = await ctx.db
      .query("addresses")
      .withIndex("by_userId_and_order", (q) => q.eq("userId", userId))
      .take(LIMITS.addresses);
    const kept = new Set<Id<"addresses">>();
    let defaultAddressId: Id<"addresses"> | undefined;
    for (const [order, a] of args.addresses.entries()) {
      const fields = { label: cleanText(a.label, 200), text: cleanText(a.text, 500), order };
      let id = a.id;
      if (id === null) id = await ctx.db.insert("addresses", { userId, ...fields });
      else {
        await getOwned(ctx, userId, "addresses", id);
        await ctx.db.patch("addresses", id, fields);
      }
      kept.add(id);
      if (a.isDefault) defaultAddressId = id;
    }
    const removed = new Set(existing.filter((a) => !kept.has(a._id)).map((a) => a._id));
    for (const id of removed) await ctx.db.delete("addresses", id);
    if (removed.size) {
      const resumes = await ctx.db
        .query("resumes")
        .withIndex("by_userId_and_updatedAt", (q) => q.eq("userId", userId))
        .take(LIMITS.resumes);
      for (const r of resumes)
        if (r.addressId && removed.has(r.addressId)) await ctx.db.patch("resumes", r._id, { addressId: undefined });
    }

    const fields = {
      name: cleanText(args.name, 200),
      headline: cleanText(args.headline, 300),
      email: cleanText(args.email, 300),
      phone: cleanText(args.phone, 100),
      defaultAddressId: defaultAddressId ?? [...kept][0],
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
 * ones (and addresses, if you have none) are filled from the sample.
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

    // Addresses, only if you have none. Sample resumes that chose one fall back to your default.
    const profile = await getProfile(ctx, userId);
    const haveAddresses =
      (await ctx.db
        .query("addresses")
        .withIndex("by_userId_and_order", (q) => q.eq("userId", userId))
        .first()) !== null;
    const addressIds = new Map<string, Id<"addresses">>();
    if (!haveAddresses)
      for (const [order, a] of sample.profile.addresses.entries())
        addressIds.set(a.id, await ctx.db.insert("addresses", { userId, label: a.label, text: a.text, order }));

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
        addressId: r.addressId === null ? null : r.addressId ? addressIds.get(r.addressId) : undefined,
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
        });
      }
    }

    const s = sample.profile;
    const fields = {
      name: profile?.name || s.name,
      headline: profile?.headline || s.headline,
      email: profile?.email || s.email,
      phone: profile?.phone || s.phone,
      defaultAddressId: haveAddresses
        ? profile?.defaultAddressId
        : s.defaultAddressId
          ? addressIds.get(s.defaultAddressId)
          : undefined,
      defaultResumeId: sample.defaultResumeId ? resumeIds.get(sample.defaultResumeId) : undefined,
    };
    if (profile) await ctx.db.patch("profiles", profile._id, fields);
    else await ctx.db.insert("profiles", { userId, ...fields });
    return null;
  },
});
