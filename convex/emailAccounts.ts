import { ConvexError, v } from "convex/values";
import type { RegisteredMutation } from "convex/server";
import { HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { api, components } from "./_generated/api";
import { mutation, type MutationCtx } from "./_generated/server";
import { emailKey } from "./users";
import { GOOGLE_EMAIL_MESSAGE } from "../lib/googleEmail";
import type { signUpWithEmailPassword as convexAuthSignUp } from "./auth";

/** What Convex Auth's sign-up returns. Named from its definition: `api` includes this file. */
type SignUpReturns = typeof convexAuthSignUp extends RegisteredMutation<"public", never, infer R> ? Awaited<R> : never;

/*
 * One account per email, from the email side. A Google sign-in finds an email account with the
 * same verified address and signs into it (users.createUser). The other way round, an email
 * sign-up on an address a Google account has verified is refused, before any account is made or
 * email sent, and the person is pointed to Google. Sign-in and password reset say the same when
 * they find no email account for an address Google uses.
 *
 * Convex Auth's sign-up has no hook for this, so the app's sign-up form calls the one here, which
 * checks and then runs Convex Auth's (auth.signUpWithEmailPassword, still callable directly).
 */

/** Each answer says whether an address has a Google account, so they're limited per IP, as Convex Auth limits its own lookups. */
const limiter = new RateLimiter(components.rateLimiter, {
  googleEmailLookup: { kind: "token bucket", rate: 60, period: HOUR },
});

/**
 * Whether a Google account has verified this address, or how long to wait when the caller has
 * asked too often.
 * Only an address Google verified counts: anyone can put someone else's address on a Google
 * account, and that mustn't lock its owner out.
 */
async function googleHasEmail(ctx: MutationCtx, email: string): Promise<{ retryAfterMs: number } | boolean> {
  const { ip } = await ctx.meta.getRequestMetadata();
  const limit = await limiter.limit(ctx, "googleEmailLookup", { key: ip ?? "no-ip" });
  if (!limit.ok) return { retryAfterMs: limit.retryAfter };
  const users = await ctx.db
    .query("users")
    .withIndex("by_emailKey", (q) => q.eq("emailKey", emailKey(email)))
    .take(10);
  return users.some((u) => u.signUpMethod === "google" && u.emailVerified);
}

/** Start an email sign-up, unless a Google account has the address. Same results as Convex Auth's. */
export const signUpWithEmailPassword = mutation({
  args: { email: v.string(), password: v.string() },
  handler: async (ctx, args): Promise<SignUpReturns> => {
    const google = await googleHasEmail(ctx, args.email);
    if (typeof google === "object") return { success: false, userError: { error: "RATE_LIMITED", retryAfterMs: google.retryAfterMs } };
    if (google) throw new ConvexError(GOOGLE_EMAIL_MESSAGE);
    return await ctx.runMutation(api.auth.signUpWithEmailPassword, args);
  },
});

/**
 * For the sign-in and reset pages, once they've found no email account for an address: whether
 * it signs in with Google instead. False when asked too often.
 */
export const signsInWithGoogle = mutation({
  args: { email: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { email }) => (await googleHasEmail(ctx, email)) === true,
});
