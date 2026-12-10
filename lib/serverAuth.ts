import { setupConvexAuthServer } from "@convex-dev/auth/ssr";
import { api } from "@/convex/_generated/api";

/**
 * Server half of Convex Auth. Sign-in calls go through /auth/signin, which keeps the
 * refresh token in an httpOnly cookie. Only functions that create a session belong in
 * `signIn`; anything else is refused.
 */
export const auth = setupConvexAuthServer({
  convexUrl: process.env.NEXT_PUBLIC_CONVEX_URL!,
  refreshSession: api.auth.refreshSession,
  signOut: api.auth.signOut,
  signIn: [
    api.auth.signInWithEmailPassword,
    api.auth.completeSignUpWithEmailPassword,
    api.auth.completePasswordRecovery,
    // Google: only the finish makes a session. Starting runs on the plain Convex client.
    api.auth.completeSignInWithGoogle,
  ],
  cookieOptions: { secure: process.env.NODE_ENV === "production" },
});
