import { ConvexError } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { components } from "./_generated/api";
import { BULLET_KINDS, type ItemData, type PicksArg } from "./validators";

/*
 * Shared helpers for the app's functions. Every public function derives the user from
 * the session and checks that each document it touches belongs to that user.
 */

/** Read bounds. A personal library stays well under these. */
export const LIMITS = { items: 1000, bullets: 5000, resumes: 300, picks: 8000, bulletsPerItem: 100 };

export async function requireUser(ctx: QueryCtx | MutationCtx): Promise<Id<"users">> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) throw new ConvexError("Sign in to continue.");
  return userId;
}

/**
 * The address the person signs up and is reached with: the one they verified with an email
 * sign-up, or else their Google account's. Null when there's neither.
 */
export async function accountEmail(ctx: QueryCtx | MutationCtx, userId: Id<"users">): Promise<string | null> {
  const verified = await ctx.runQuery(components.authEmail.verifiedEmails.getPrimaryEmail, { userId });
  return verified ?? (await ctx.db.get("users", userId))?.email ?? null;
}

type Owned = TableNames & ("profiles" | "items" | "bullets" | "resumes" | "picks");

/** Load a document the user owns, or throw. Same error either way, so ids can't be probed. */
export async function getOwned<T extends Owned>(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  table: T,
  id: Id<T>,
): Promise<Doc<T>> {
  const doc = await ctx.db.get(table, id);
  if (doc === null || (doc as unknown as { userId: Id<"users"> }).userId !== userId) {
    throw new ConvexError("That no longer exists.");
  }
  return doc;
}

export async function getProfile(ctx: QueryCtx | MutationCtx, userId: Id<"users">) {
  return await ctx.db
    .query("profiles")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .unique();
}

export async function itemBullets(ctx: QueryCtx | MutationCtx, itemId: Id<"items">) {
  return await ctx.db
    .query("bullets")
    .withIndex("by_itemId_and_order", (q) => q.eq("itemId", itemId))
    .take(LIMITS.bulletsPerItem);
}

/** An item's own fields, without its id, timestamp or owner. */
export function itemFields(doc: Doc<"items">): ItemData {
  const data: Partial<Doc<"items">> = { ...doc };
  delete data._id;
  delete data._creationTime;
  delete data.userId;
  return data as ItemData;
}

/** An item as the client sees it: its fields, plus bullets for kinds that have them. */
export function toClientItem(doc: Doc<"items">, bullets: Doc<"bullets">[]) {
  const base = { ...itemFields(doc), id: doc._id, createdAt: doc._creationTime };
  return BULLET_KINDS.has(doc.kind)
    ? { ...base, bullets: bullets.map((b) => ({ id: b._id, text: b.text })) }
    : base;
}

export function cleanText(s: string, max: number) {
  return s.length > max ? s.slice(0, max) : s;
}

/* ---------------------------------------------------------------- picks */

/**
 * Check a set of picks against the user's library: every item must be theirs and every
 * bullet must belong to its item. Returns the rows to store, deduplicated by item.
 */
async function validatePicks(ctx: MutationCtx, userId: Id<"users">, picks: PicksArg) {
  const byItem = new Map<Id<"items">, PicksArg[number]>();
  for (const p of picks) byItem.set(p.itemId, p);
  for (const p of byItem.values()) {
    await getOwned(ctx, userId, "items", p.itemId);
    if (p.bullets || p.yours) {
      const own = new Set((await itemBullets(ctx, p.itemId)).map((b) => b._id));
      if ([...(p.bullets ?? []), ...(p.yours ?? [])].some((b) => !own.has(b))) throw new ConvexError("A picked line isn't part of its item.");
    }
    // Your lines are only marked under an AI pick, and only while they're picked.
    const yours = p.by === "ai" ? p.yours?.filter((b) => !p.bullets || p.bullets.includes(b)) : undefined;
    byItem.set(p.itemId, { ...p, yours: yours?.length ? yours : undefined });
  }
  return byItem;
}

/** Replace a resume's picks, writing only what changed. */
export async function writePicks(ctx: MutationCtx, userId: Id<"users">, resumeId: Id<"resumes">, picks: PicksArg) {
  const next = await validatePicks(ctx, userId, picks);
  const current = await ctx.db
    .query("picks")
    .withIndex("by_resumeId_and_itemId", (q) => q.eq("resumeId", resumeId))
    .take(LIMITS.items);
  for (const row of current) {
    const want = next.get(row.itemId);
    next.delete(row.itemId);
    if (!want) {
      await ctx.db.delete("picks", row._id);
      continue;
    }
    if (
      row.by !== want.by ||
      row.reason !== want.reason ||
      JSON.stringify(row.bullets) !== JSON.stringify(want.bullets) ||
      JSON.stringify(row.yours) !== JSON.stringify(want.yours)
    ) {
      await ctx.db.patch("picks", row._id, { by: want.by, reason: want.reason, bullets: want.bullets, yours: want.yours });
    }
  }
  for (const p of next.values()) {
    await ctx.db.insert("picks", {
      userId,
      resumeId,
      itemId: p.itemId,
      by: p.by,
      bullets: p.bullets,
      yours: p.yours,
      reason: p.reason,
    });
  }
}

/** Drop what an AI run streamed for this resume: the run ended, or another took its place. */
export async function clearLive(ctx: MutationCtx, resumeId: Id<"resumes">) {
  for await (const row of ctx.db.query("aiLive").withIndex("by_resumeId", (q) => q.eq("resumeId", resumeId)))
    await ctx.db.delete("aiLive", row._id);
}

export async function resumePicks(ctx: QueryCtx | MutationCtx, resumeId: Id<"resumes">) {
  return await ctx.db
    .query("picks")
    .withIndex("by_resumeId_and_itemId", (q) => q.eq("resumeId", resumeId))
    .take(LIMITS.items);
}

export async function touchResume(ctx: MutationCtx, resumeId: Id<"resumes">) {
  await ctx.db.patch("resumes", resumeId, { updatedAt: Date.now() });
}
