import { ConvexError, v } from "convex/values";
import { mutation, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { BULLET_KINDS, itemData, pickedBy, type ItemData } from "./validators";
import { LIMITS, cleanText, getOwned, itemBullets, itemFields, requireUser } from "./model";

const MAX_BULLET = 2000;

const newItem = v.object({ data: itemData, bullets: v.optional(v.array(v.string())) });

async function insertItem(ctx: MutationCtx, userId: Id<"users">, data: ItemData, bullets: string[] = []) {
  const itemId = await ctx.db.insert("items", { ...data, userId });
  if (BULLET_KINDS.has(data.kind)) {
    const lines = bullets.slice(0, LIMITS.bulletsPerItem);
    for (const [order, text] of lines.entries())
      await ctx.db.insert("bullets", { userId, itemId, text: cleanText(text, MAX_BULLET), order });
  }
  return itemId;
}

/** Resumes that pick this item, so callers can say what an edit affects. */
async function picksOf(ctx: MutationCtx, itemId: Id<"items">) {
  return await ctx.db
    .query("picks")
    .withIndex("by_itemId", (q) => q.eq("itemId", itemId))
    .take(LIMITS.resumes);
}

/**
 * Create an item, or update one in place. Updating changes every resume that picks it,
 * which is the point: the client warns before saving.
 *
 * `bullets` is the full list in order. Entries with an id update that bullet; entries
 * with null are new. Bullets left out are deleted and dropped from resumes that picked them.
 */
export const save = mutation({
  args: {
    id: v.optional(v.id("items")),
    data: itemData,
    bullets: v.optional(v.array(v.object({ id: v.union(v.id("bullets"), v.null()), text: v.string() }))),
  },
  returns: v.id("items"),
  handler: async (ctx, { id, data, bullets = [] }) => {
    const userId = await requireUser(ctx);
    if (bullets.length > LIMITS.bulletsPerItem) throw new ConvexError(`Keep it to ${LIMITS.bulletsPerItem} lines.`);
    if (!id) return await insertItem(ctx, userId, data, bullets.map((b) => b.text));

    const existing = await getOwned(ctx, userId, "items", id);
    if (existing.kind !== data.kind) throw new ConvexError("An item can't change kind.");
    await ctx.db.replace("items", id, { ...data, userId });
    if (!BULLET_KINDS.has(data.kind)) return id;

    const current = await itemBullets(ctx, id);
    const currentIds = new Set(current.map((b) => b._id));
    const kept = new Set<Id<"bullets">>();
    for (const [order, b] of bullets.entries()) {
      const text = cleanText(b.text, MAX_BULLET);
      if (b.id === null) {
        await ctx.db.insert("bullets", { userId, itemId: id, text, order });
      } else {
        if (!currentIds.has(b.id)) throw new ConvexError("A line isn't part of this item.");
        kept.add(b.id);
        await ctx.db.patch("bullets", b.id, { text, order });
      }
    }
    const removed = new Set(current.filter((b) => !kept.has(b._id)).map((b) => b._id));
    for (const bulletId of removed) await ctx.db.delete("bullets", bulletId);

    for (const pick of await picksOf(ctx, id)) {
      if (pick.bullets?.some((b) => removed.has(b)) || pick.yours?.some((b) => removed.has(b)))
        await ctx.db.patch("picks", pick._id, {
          bullets: pick.bullets?.filter((b) => !removed.has(b)),
          yours: pick.yours?.filter((b) => !removed.has(b)),
        });
    }
    return id;
  },
});

/** Add several items at once: imports and quick-added skills. */
export const addMany = mutation({
  args: { items: v.array(newItem) },
  returns: v.array(v.id("items")),
  handler: async (ctx, { items }) => {
    const userId = await requireUser(ctx);
    if (items.length > 500) throw new ConvexError("Add at most 500 items at a time.");
    const ids: Id<"items">[] = [];
    for (const i of items) ids.push(await insertItem(ctx, userId, i.data, i.bullets));
    return ids;
  },
});

export const duplicate = mutation({
  args: { id: v.id("items") },
  returns: v.id("items"),
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const data = itemFields(await getOwned(ctx, userId, "items", id));
    const bullets = await itemBullets(ctx, id);
    return await insertItem(ctx, userId, data, bullets.map((b) => b.text));
  },
});

/** What `remove` returns so the client can undo it with `restore`. */
const removedItem = v.object({
  data: itemData,
  bullets: v.array(v.string()),
  picks: v.array(
    v.object({
      resumeId: v.id("resumes"),
      by: pickedBy,
      reason: v.optional(v.string()),
      /** Positions into `bullets`. Missing means every bullet. */
      bulletIndexes: v.optional(v.array(v.number())),
      /** Positions into `bullets` of the lines you added under an AI pick. */
      yourIndexes: v.optional(v.array(v.number())),
    }),
  ),
});

/** Delete an item, its bullets, and its place on every resume. */
export const remove = mutation({
  args: { id: v.id("items") },
  returns: removedItem,
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const data = itemFields(await getOwned(ctx, userId, "items", id));
    const bullets = await itemBullets(ctx, id);
    const index = new Map(bullets.map((b, i) => [b._id, i]));
    const picks = [];
    for (const p of await picksOf(ctx, id)) {
      picks.push({
        resumeId: p.resumeId,
        by: p.by,
        reason: p.reason,
        bulletIndexes: p.bullets?.flatMap((b) => (index.has(b) ? [index.get(b)!] : [])),
        yourIndexes: p.yours?.flatMap((b) => (index.has(b) ? [index.get(b)!] : [])),
      });
      await ctx.db.delete("picks", p._id);
    }
    for (const b of bullets) await ctx.db.delete("bullets", b._id);
    await ctx.db.delete("items", id);
    return { data, bullets: bullets.map((b) => b.text), picks };
  },
});

/** Undo `remove`: recreate the item and put it back on resumes that still exist. */
export const restore = mutation({
  args: { removed: removedItem },
  returns: v.id("items"),
  handler: async (ctx, { removed }) => {
    const userId = await requireUser(ctx);
    const itemId = await insertItem(ctx, userId, removed.data, removed.bullets);
    const bulletIds = (await itemBullets(ctx, itemId)).map((b) => b._id);
    for (const p of removed.picks) {
      const resume = await ctx.db.get("resumes", p.resumeId);
      if (!resume || resume.userId !== userId) continue;
      await ctx.db.insert("picks", {
        userId,
        resumeId: p.resumeId,
        itemId,
        by: p.by,
        reason: p.reason,
        bullets: p.bulletIndexes?.flatMap((i) => (bulletIds[i] ? [bulletIds[i]] : [])),
        yours: p.yourIndexes?.flatMap((i) => (bulletIds[i] ? [bulletIds[i]] : [])),
      });
    }
    return itemId;
  },
});
