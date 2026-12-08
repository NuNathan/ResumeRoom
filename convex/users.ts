import { internalMutation } from "./_generated/server";
import { v } from "convex/values";

/** Called by Convex Auth the first time someone signs in with any method. */
export const createUser = internalMutation({
  args: {
    method: v.union(
      v.object({ name: v.literal("emailPassword"), profile: v.object({}) }),
      // Add v.object({ name: v.literal("google"), profile: vGoogleProfile }) when Google sign-in is set up.
    ),
  },
  returns: v.id("users"),
  handler: async (ctx, { method }) => {
    // The profile is made on first visit (see account.ensureProfile).
    return await ctx.db.insert("users", { signUpMethod: method.name });
  },
});
