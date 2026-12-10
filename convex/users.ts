import { ConvexError, v } from "convex/values";
import { vGoogleProfile } from "@convex-dev/auth/methods/google/server";
import { components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";

/**
 * Called by Convex Auth the first time someone signs in with a method: an email sign-up, or a
 * Google account it hasn't seen. Returns the user the method's account belongs to from now on.
 *
 * A Google account whose email Google has verified, and which someone here has verified too (by
 * signing up with it), is theirs: it's linked to that user, and they land in their account. Both
 * sides have proven they own the address. Otherwise it's a new user, who keeps Google's email and
 * name for their profile (an email sign-up gets those from the email component and the form).
 */
export const createUser = internalMutation({
  args: {
    method: v.union(
      v.object({ name: v.literal("emailPassword"), profile: v.object({}) }),
      v.object({ name: v.literal("google"), profile: vGoogleProfile }),
    ),
  },
  returns: v.id("users"),
  handler: async (ctx, { method }) => {
    if (method.name === "emailPassword") return await ctx.db.insert("users", { signUpMethod: "emailPassword" });

    const { email, emailVerified, name } = method.profile;
    if (email && emailVerified) {
      // The lookup has a per-IP limit, like signing in with a password.
      const found = await ctx.runMutation(components.authEmail.verifiedEmails.lookupEmail, { email });
      if (found.success) {
        const userId = ctx.db.normalizeId("users", found.userId);
        if (userId && (await ctx.db.get("users", userId))) return userId;
      } else if (found.userError.error === "RATE_LIMITED") {
        throw new ConvexError("Too many sign-in tries. Wait a few minutes and try again.");
      }
    }
    const userId: Id<"users"> = await ctx.db.insert("users", {
      signUpMethod: "google",
      // An unverified address is still the one they use; it's only not trusted for linking.
      ...(email && { email }),
      ...(name && { name }),
      ...googleEmail(method.profile),
    });
    return userId;
  },
});

/**
 * Called by Convex Auth at every Google sign-in, the first included. Keeps a Google user's email
 * as Google now has it, and whether Google verified it, since that's what stops an email sign-up
 * on the same address. A linked account (an email sign-up) has its address in the email component.
 */
export const googleSignedIn = internalMutation({
  args: { method: v.object({ name: v.literal("google"), profile: vGoogleProfile }), userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { method, userId }) => {
    const user = await ctx.db.get("users", userId);
    if (user?.signUpMethod !== "google") return null;
    const fields = googleEmail(method.profile);
    if (user.emailKey !== fields.emailKey || user.emailVerified !== fields.emailVerified) await ctx.db.patch("users", userId, fields);
    return null;
  },
});

/** How an email address is compared: as the email component does, ignoring case. */
export const emailKey = (email: string) => email.trim().toLowerCase().normalize("NFC");

const googleEmail = (profile: { email?: string; emailVerified: boolean }) => ({
  emailKey: profile.email ? emailKey(profile.email) : undefined,
  emailVerified: !!profile.email && profile.emailVerified,
});
