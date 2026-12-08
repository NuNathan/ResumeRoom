import { getAuthUserId } from "@convex-dev/auth/server";
import { query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { LIMITS, getProfile, toClientItem } from "./model";

/**
 * Everything in the signed-in user's library: profile, addresses and items with their
 * bullets. Null when signed out. `profile` is null until the first visit creates it.
 */
export const get = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;

    const [profile, addresses, items, bullets] = await Promise.all([
      getProfile(ctx, userId),
      ctx.db
        .query("addresses")
        .withIndex("by_userId_and_order", (q) => q.eq("userId", userId))
        .take(LIMITS.addresses),
      ctx.db
        .query("items")
        .withIndex("by_userId", (q) => q.eq("userId", userId))
        .take(LIMITS.items),
      ctx.db
        .query("bullets")
        .withIndex("by_userId", (q) => q.eq("userId", userId))
        .take(LIMITS.bullets),
    ]);

    const byItem = new Map<Id<"items">, Doc<"bullets">[]>();
    for (const b of bullets) byItem.set(b.itemId, [...(byItem.get(b.itemId) ?? []), b]);
    for (const list of byItem.values()) list.sort((a, b) => a.order - b.order);

    return {
      profile: profile && {
        name: profile.name,
        headline: profile.headline,
        email: profile.email,
        phone: profile.phone,
        addresses: addresses.map((a) => ({ id: a._id, label: a.label, text: a.text })),
        defaultAddressId: profile.defaultAddressId,
        defaultResumeId: profile.defaultResumeId ?? null,
      },
      items: items.map((i) => toClientItem(i, byItem.get(i._id) ?? [])),
    };
  },
});
