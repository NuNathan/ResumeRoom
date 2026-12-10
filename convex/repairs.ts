import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { addWorkMode, workMode } from "../lib/format";
import { namesSchool, schoolAndRegion } from "../lib/import/parse";

/*
 * One-off repairs to library data that earlier versions of the app got wrong. Run from the
 * dashboard (Functions) or the command line; each is safe to run again.
 */

/**
 * Resume imports used to keep a lowercase "remote" under a job as one of its lines. Move each
 * such line into the job's location ("Toronto, ON · Remote"), and out of any resume that
 * picked it.
 *
 *   npx convex run repairs:workModeToLocation
 *
 * Reads every line in the library in one go, which is fine at this app's size; a much larger
 * deployment would want it done in batches.
 */
export const workModeToLocation = internalMutation({
  args: {},
  returns: v.object({ moved: v.number() }),
  handler: async (ctx) => {
    let moved = 0;
    for await (const line of ctx.db.query("bullets")) {
      const mode = workMode(line.text);
      if (!mode) continue;
      const item = await ctx.db.get("items", line.itemId);
      if (!item || (item.kind !== "experience" && item.kind !== "volunteering")) continue;
      await ctx.db.patch("items", item._id, { location: addWorkMode(item.location, mode) });
      await ctx.db.delete("bullets", line._id);
      for await (const pick of ctx.db.query("picks").withIndex("by_itemId", (q) => q.eq("itemId", item._id))) {
        if (pick.bullets?.includes(line._id))
          await ctx.db.patch("picks", pick._id, { bullets: pick.bullets.filter((b) => b !== line._id) });
      }
      moved++;
    }
    return { moved };
  },
});

/**
 * Resume imports used to read "Bachelor of Science (First Class Honours), Computer Science" over
 * "University of Calgary, Alberta" as the degree "Bachelor of Science (First Class Honours" at the
 * school "Computer Science", with the real school as the entry's first line. Make the "school"
 * the major, the first line the school (and the place after it the location), close the bracket,
 * and take the line out of any resume that picked it.
 *
 *   npx convex run repairs:majorFromSchool
 *
 * Only touches entries without a major whose school names no school and whose first line does.
 */
export const majorFromSchool = internalMutation({
  args: {},
  returns: v.object({ fixed: v.number() }),
  handler: async (ctx) => {
    let fixed = 0;
    for await (const item of ctx.db.query("items")) {
      if (item.kind !== "education" || item.major || !item.school || namesSchool(item.school)) continue;
      const line = await ctx.db
        .query("bullets")
        .withIndex("by_itemId_and_order", (q) => q.eq("itemId", item._id))
        .first();
      if (!line || !namesSchool(line.text)) continue;
      const [school, region] = schoolAndRegion(line.text);
      const open = item.degree.split("(").length - item.degree.split(")").length;
      await ctx.db.patch("items", item._id, {
        degree: open > 0 ? `${item.degree.trim()})` : item.degree,
        major: item.school,
        school,
        ...(region && !item.location && { location: region }),
      });
      await ctx.db.delete("bullets", line._id);
      for await (const pick of ctx.db.query("picks").withIndex("by_itemId", (q) => q.eq("itemId", item._id))) {
        const drop = (ids?: typeof pick.bullets) => ids?.filter((b) => b !== line._id);
        const yours = drop(pick.yours);
        if (pick.bullets?.includes(line._id) || pick.yours?.includes(line._id))
          await ctx.db.patch("picks", pick._id, { bullets: drop(pick.bullets), yours: yours?.length ? yours : undefined });
      }
      fixed++;
    }
    return { fixed };
  },
});
